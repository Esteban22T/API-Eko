import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/app-error.js';
import {
  optionalString,
  parseBoolean,
  parseIntArray,
  parsePositiveInt,
  requireString,
} from '../../utils/validators.js';

export async function listPermissions() {
  const res = await query(
    `SELECT "Id", "Modulo", "Accion", "Nombre"
     FROM permiso
     ORDER BY "Id"`
  );

  const permisos = res.rows.map((p) => ({
    id: p.Id,
    modulo: p.Modulo,
    accion: p.Accion,
    nombre: p.Nombre,
  }));

  const groupedMap = new Map();
  for (const perm of permisos) {
    if (!groupedMap.has(perm.modulo)) {
      groupedMap.set(perm.modulo, []);
    }
    groupedMap.get(perm.modulo).push(perm);
  }

  const grupos = [...groupedMap.entries()].map(([modulo, items]) => ({
    modulo,
    items,
  }));

  return { permisos, grupos };
}

async function attachPermissionsToRoles(rolesRows) {
  if (rolesRows.length === 0) return [];
  const roleIds = rolesRows.map((r) => r.Id);

  const permsRes = await query(
    `SELECT rp."RolId", p."Id", p."Modulo", p."Accion", p."Nombre"
     FROM rol_permiso rp
     INNER JOIN permiso p ON p."Id" = rp."PermisoId"
     WHERE rp."RolId" = ANY($1::int[])
     ORDER BY p."Id"`,
    [roleIds]
  );

  const permsByRole = new Map();
  for (const row of permsRes.rows) {
    if (!permsByRole.has(row.RolId)) {
      permsByRole.set(row.RolId, []);
    }
    permsByRole.get(row.RolId).push({
      id: row.Id,
      modulo: row.Modulo,
      accion: row.Accion,
      nombre: row.Nombre,
    });
  }

  return rolesRows.map((role) => {
    const permisosDetalle = permsByRole.get(role.Id) || [];
    return {
      id: role.Id,
      nombre: role.Nombre,
      descripcion: role.Descripcion,
      activo: role.Activo,
      usuariosCount: Number(role.UsuariosCount || 0),
      permisos: permisosDetalle.map((p) => p.nombre),
      permisosDetalle,
    };
  });
}

export async function listRoles({ search, activo } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    conditions.push(
      `(LOWER(r."Nombre") LIKE $${params.length} OR LOWER(r."Descripcion") LIKE $${params.length})`
    );
  }

  if (activo !== undefined && activo !== '') {
    params.push(parseBoolean(activo, 'activo'));
    conditions.push(`r."Activo" = $${params.length}`);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT
       r."Id",
       r."Nombre",
       r."Descripcion",
       r."Activo",
       COUNT(ur."UsuarioId")::int AS "UsuariosCount"
     FROM rol r
     LEFT JOIN usuario_rol ur ON ur."RolId" = r."Id"
     ${whereClause}
     GROUP BY r."Id"
     ORDER BY r."Id"`,
    params
  );

  return attachPermissionsToRoles(res.rows);
}

export async function getRoleById(id) {
  const roleId = parsePositiveInt(id, 'id');
  const res = await query(
    `SELECT
       r."Id",
       r."Nombre",
       r."Descripcion",
       r."Activo",
       COUNT(ur."UsuarioId")::int AS "UsuariosCount"
     FROM rol r
     LEFT JOIN usuario_rol ur ON ur."RolId" = r."Id"
     WHERE r."Id" = $1
     GROUP BY r."Id"`,
    [roleId]
  );

  if (res.rowCount === 0) {
    throw new AppError('Rol no encontrado.', 404);
  }

  const [role] = await attachPermissionsToRoles(res.rows);
  return role;
}

async function validatePermissionIds(client, permisoIds) {
  if (permisoIds.length === 0) return;
  const check = await client.query(
    `SELECT "Id" FROM permiso WHERE "Id" = ANY($1::int[])`,
    [permisoIds]
  );
  if (check.rowCount !== permisoIds.length) {
    throw new AppError('Uno o más permisos enviados no existen.', 400);
  }
}

export async function createRole(payload, userPermissions = []) {
  const nombre = requireString(payload.nombre, 'nombre', { maxLength: 15 });
  const descripcion = optionalString(payload.descripcion, 'descripcion', {
    maxLength: 60,
    defaultValue: '',
  });
  const activo =
    payload.activo !== undefined ? parseBoolean(payload.activo, 'activo') : true;

  let permisoIds = null;
  if (payload.permisoIds !== undefined) {
    if (!userPermissions.includes('Asignar permisos')) {
      throw new AppError('No tienes permiso para asignar permisos.', 403);
    }
    permisoIds = parseIntArray(payload.permisoIds, 'permisoIds');
  }

  const createdId = await withTransaction(async (client) => {
    const duplicate = await client.query(
      `SELECT "Id" FROM rol WHERE LOWER("Nombre") = LOWER($1)`,
      [nombre]
    );
    if (duplicate.rowCount > 0) {
      throw new AppError('Ya existe un rol con ese nombre.', 409);
    }

    const insertRes = await client.query(
      `INSERT INTO rol ("Nombre", "Descripcion", "Activo")
       VALUES ($1, $2, $3)
       RETURNING "Id"`,
      [nombre, descripcion, activo]
    );
    const newRoleId = insertRes.rows[0].Id;

    if (permisoIds && permisoIds.length > 0) {
      await validatePermissionIds(client, permisoIds);
      for (const permisoId of permisoIds) {
        await client.query(
          `INSERT INTO rol_permiso ("RolId", "PermisoId") VALUES ($1, $2)`,
          [newRoleId, permisoId]
        );
      }
    }

    return newRoleId;
  });

  return getRoleById(createdId);
}

export async function updateRole(id, payload, userPermissions = []) {
  const roleId = parsePositiveInt(id, 'id');

  const existing = await query(`SELECT * FROM rol WHERE "Id" = $1`, [roleId]);
  if (existing.rowCount === 0) {
    throw new AppError('Rol no encontrado.', 404);
  }
  const current = existing.rows[0];

  const nombre =
    payload.nombre !== undefined
      ? requireString(payload.nombre, 'nombre', { maxLength: 15 })
      : current.Nombre;
  const descripcion =
    payload.descripcion !== undefined
      ? optionalString(payload.descripcion, 'descripcion', {
          maxLength: 60,
          defaultValue: '',
        })
      : current.Descripcion;
  const activo =
    payload.activo !== undefined
      ? parseBoolean(payload.activo, 'activo')
      : current.Activo;

  let permisoIds = null;
  if (payload.permisoIds !== undefined) {
    if (!userPermissions.includes('Asignar permisos')) {
      throw new AppError('No tienes permiso para asignar permisos.', 403);
    }
    permisoIds = parseIntArray(payload.permisoIds, 'permisoIds');
  }

  await withTransaction(async (client) => {
    const duplicate = await client.query(
      `SELECT "Id" FROM rol WHERE LOWER("Nombre") = LOWER($1) AND "Id" <> $2`,
      [nombre, roleId]
    );
    if (duplicate.rowCount > 0) {
      throw new AppError('Ya existe otro rol con ese nombre.', 409);
    }

    await client.query(
      `UPDATE rol
       SET "Nombre" = $1, "Descripcion" = $2, "Activo" = $3
       WHERE "Id" = $4`,
      [nombre, descripcion, activo, roleId]
    );

    if (permisoIds !== null) {
      await validatePermissionIds(client, permisoIds);
      await client.query(`DELETE FROM rol_permiso WHERE "RolId" = $1`, [roleId]);
      for (const permisoId of permisoIds) {
        await client.query(
          `INSERT INTO rol_permiso ("RolId", "PermisoId") VALUES ($1, $2)`,
          [roleId, permisoId]
        );
      }
    }
  });

  return getRoleById(roleId);
}

export async function updateRoleStatus(id, activo) {
  const roleId = parsePositiveInt(id, 'id');
  const nextActive = parseBoolean(activo, 'activo');

  const res = await query(
    `UPDATE rol SET "Activo" = $1 WHERE "Id" = $2 RETURNING "Id"`,
    [nextActive, roleId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Rol no encontrado.', 404);
  }
  return getRoleById(roleId);
}

export async function assignRolePermissions(id, permisoIdsInput) {
  const roleId = parsePositiveInt(id, 'id');
  const permisoIds = parseIntArray(permisoIdsInput, 'permisoIds');

  await withTransaction(async (client) => {
    const exists = await client.query(`SELECT "Id" FROM rol WHERE "Id" = $1`, [
      roleId,
    ]);
    if (exists.rowCount === 0) {
      throw new AppError('Rol no encontrado.', 404);
    }

    await validatePermissionIds(client, permisoIds);
    await client.query(`DELETE FROM rol_permiso WHERE "RolId" = $1`, [roleId]);
    for (const permisoId of permisoIds) {
      await client.query(
        `INSERT INTO rol_permiso ("RolId", "PermisoId") VALUES ($1, $2)`,
        [roleId, permisoId]
      );
    }
  });

  return getRoleById(roleId);
}

export async function deleteRole(id) {
  const roleId = parsePositiveInt(id, 'id');

  const roleRes = await query(`SELECT "Id", "Nombre" FROM rol WHERE "Id" = $1`, [
    roleId,
  ]);
  if (roleRes.rowCount === 0) {
    throw new AppError('Rol no encontrado.', 404);
  }
  if (
    ['administrador', 'administradora'].includes(
      roleRes.rows[0].Nombre.trim().toLowerCase()
    )
  ) {
    throw new AppError('No se puede eliminar el rol Administrador.', 409);
  }

  const usersAssigned = await query(
    `SELECT 1 FROM usuario_rol WHERE "RolId" = $1 LIMIT 1`,
    [roleId]
  );
  if (usersAssigned.rowCount > 0) {
    throw new AppError(
      'No se puede eliminar el rol porque tiene usuarios asignados.',
      409
    );
  }

  await withTransaction(async (client) => {
    await client.query(`DELETE FROM rol_permiso WHERE "RolId" = $1`, [roleId]);
    await client.query(`DELETE FROM rol WHERE "Id" = $1`, [roleId]);
  });
}
