import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/app-error.js';
import {
  optionalString,
  parseBoolean,
  parseIntArray,
  parsePositiveInt,
  requireString,
  validateEmail,
  validatePhone,
} from '../../utils/validators.js';

function formatUserRow(row, roles = [], especialidades = [], servicios = []) {
  const nombreCompleto = [
    row.PrimerNombre,
    row.SegundoNombre,
    row.PrimerApellido,
    row.SegundoApellido,
  ]
    .filter((p) => p && p.trim() !== '')
    .join(' ');

  return {
    id: row.Id,
    primerNombre: row.PrimerNombre,
    segundoNombre: row.SegundoNombre || '',
    primerApellido: row.PrimerApellido,
    segundoApellido: row.SegundoApellido || '',
    nombreCompleto,
    telefono: row.Telefono,
    email: row.Email,
    activo: row.Activo,
    fechaRegistro: row.FechaRegistro,
    documento: row.Documento,
    tipoDocumento: row.TipoDocumento,
    cargo: row.Cargo || '',
    ultimoAcceso: row.UltimoAcceso,
    roles,
    especialidades,
    servicios,
  };
}

async function hydrateUsers(userRows) {
  if (userRows.length === 0) return [];
  const userIds = userRows.map((u) => u.Id);

  const [rolesRes, specRes, servRes] = await Promise.all([
    query(
      `SELECT ur."UsuarioId", r."Id", r."Nombre", r."Activo"
       FROM usuario_rol ur
       INNER JOIN rol r ON r."Id" = ur."RolId"
       WHERE ur."UsuarioId" = ANY($1::int[])
       ORDER BY r."Id"`,
      [userIds]
    ),
    query(
      `SELECT ue."UsuarioId", e."Id", e."Nombre", e."Activo"
       FROM usuario_especialidad ue
       INNER JOIN especialidad e ON e."Id" = ue."EspecialidadId"
       WHERE ue."UsuarioId" = ANY($1::int[])
       ORDER BY e."Nombre"`,
      [userIds]
    ),
    query(
      `SELECT es."EmpleadoId", s."Id", s."Nombre", s."Precio", s."DuracionEstimada", s."Activo"
       FROM empleado_servicio es
       INNER JOIN servicio s ON s."Id" = es."ServicioId"
       WHERE es."EmpleadoId" = ANY($1::int[])
       ORDER BY s."Nombre"`,
      [userIds]
    ),
  ]);

  const rolesMap = new Map();
  for (const r of rolesRes.rows) {
    if (!rolesMap.has(r.UsuarioId)) rolesMap.set(r.UsuarioId, []);
    rolesMap.get(r.UsuarioId).push({
      id: r.Id,
      nombre: r.Nombre,
      activo: r.Activo,
    });
  }

  const specMap = new Map();
  for (const s of specRes.rows) {
    if (!specMap.has(s.UsuarioId)) specMap.set(s.UsuarioId, []);
    specMap.get(s.UsuarioId).push({
      id: s.Id,
      nombre: s.Nombre,
      activo: s.Activo,
    });
  }

  const servMap = new Map();
  for (const s of servRes.rows) {
    if (!servMap.has(s.EmpleadoId)) servMap.set(s.EmpleadoId, []);
    servMap.get(s.EmpleadoId).push({
      id: s.Id,
      nombre: s.Nombre,
      precio: Number(s.Precio),
      duracionEstimada: s.DuracionEstimada,
      activo: s.Activo,
    });
  }

  return userRows.map((row) =>
    formatUserRow(
      row,
      rolesMap.get(row.Id) || [],
      specMap.get(row.Id) || [],
      servMap.get(row.Id) || []
    )
  );
}

export async function listUsers({ search, activo, rol, rolId } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(CONCAT_WS(' ', u."PrimerNombre", u."SegundoNombre", u."PrimerApellido", u."SegundoApellido")) LIKE ${p}
        OR LOWER(u."Email") LIKE ${p}
        OR LOWER(u."Documento") LIKE ${p}
        OR LOWER(u."Telefono") LIKE ${p})`
    );
  }

  if (activo !== undefined && activo !== '') {
    params.push(parseBoolean(activo, 'activo'));
    conditions.push(`u."Activo" = $${params.length}`);
  }

  if (rol && String(rol).trim() !== '') {
    params.push(String(rol).trim().toLowerCase());
    conditions.push(
      `EXISTS (
         SELECT 1 FROM usuario_rol ur2
         INNER JOIN rol r2 ON r2."Id" = ur2."RolId"
         WHERE ur2."UsuarioId" = u."Id" AND LOWER(r2."Nombre") = $${params.length}
       )`
    );
  }

  if (rolId !== undefined && rolId !== '') {
    params.push(parsePositiveInt(rolId, 'rolId'));
    conditions.push(
      `EXISTS (
         SELECT 1 FROM usuario_rol ur3
         WHERE ur3."UsuarioId" = u."Id" AND ur3."RolId" = $${params.length}
       )`
    );
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT
       u."Id", u."PrimerNombre", u."SegundoNombre", u."PrimerApellido",
       u."SegundoApellido", u."Telefono", u."Email", u."Activo",
       u."FechaRegistro", u."Documento", u."TipoDocumento", u."Cargo",
       u."UltimoAcceso"
     FROM usuario u
     ${whereClause}
     ORDER BY u."Id"`,
    params
  );

  return hydrateUsers(res.rows);
}

export async function getUserById(id) {
  const userId = parsePositiveInt(id, 'id');
  const res = await query(
    `SELECT
       u."Id", u."PrimerNombre", u."SegundoNombre", u."PrimerApellido",
       u."SegundoApellido", u."Telefono", u."Email", u."Activo",
       u."FechaRegistro", u."Documento", u."TipoDocumento", u."Cargo",
       u."UltimoAcceso"
     FROM usuario u
     WHERE u."Id" = $1`,
    [userId]
  );

  if (res.rowCount === 0) {
    throw new AppError('Usuario no encontrado.', 404);
  }

  const [user] = await hydrateUsers(res.rows);
  return user;
}

async function validateAndSyncRoles(client, userId, rolIds) {
  if (rolIds.length === 0) {
    throw new AppError('El usuario debe tener al menos un rol asignado.', 400);
  }
  const check = await client.query(
    `SELECT "Id" FROM rol WHERE "Id" = ANY($1::int[])`,
    [rolIds]
  );
  if (check.rowCount !== rolIds.length) {
    throw new AppError('Uno o más roles enviados no existen.', 400);
  }

  await client.query(`DELETE FROM usuario_rol WHERE "UsuarioId" = $1`, [userId]);
  for (const rolId of rolIds) {
    await client.query(
      `INSERT INTO usuario_rol ("UsuarioId", "RolId") VALUES ($1, $2)`,
      [userId, rolId]
    );
  }
}

async function validateAndSyncSpecialties(client, userId, especialidadIds) {
  if (especialidadIds.length > 0) {
    const check = await client.query(
      `SELECT "Id" FROM especialidad WHERE "Id" = ANY($1::int[])`,
      [especialidadIds]
    );
    if (check.rowCount !== especialidadIds.length) {
      throw new AppError('Una o más especialidades enviadas no existen.', 400);
    }
  }

  await client.query(
    `DELETE FROM usuario_especialidad WHERE "UsuarioId" = $1`,
    [userId]
  );
  for (const espId of especialidadIds) {
    await client.query(
      `INSERT INTO usuario_especialidad ("UsuarioId", "EspecialidadId") VALUES ($1, $2)`,
      [userId, espId]
    );
  }

  const serviceRes = await client.query(
    `SELECT "Id"
     FROM servicio
     WHERE "EspecialidadId" = ANY($1::int[])`,
    [especialidadIds]
  );
  await validateAndSyncEmployeeServices(
    client,
    userId,
    serviceRes.rows.map((service) => service.Id)
  );
}

async function validateAndSyncEmployeeServices(client, userId, servicioIds) {
  if (servicioIds.length > 0) {
    const check = await client.query(
      `SELECT "Id" FROM servicio WHERE "Id" = ANY($1::int[])`,
      [servicioIds]
    );
    if (check.rowCount !== servicioIds.length) {
      throw new AppError('Uno o más servicios enviados no existen.', 400);
    }
  }

  const currentRes = await client.query(
    `SELECT "ServicioId"
     FROM empleado_servicio
     WHERE "EmpleadoId" = $1`,
    [userId]
  );
  const currentIds = new Set(currentRes.rows.map((row) => row.ServicioId));
  const requestedIds = new Set(servicioIds);
  const removedIds = [...currentIds].filter((id) => !requestedIds.has(id));

  if (removedIds.length > 0) {
    const appointmentRes = await client.query(
      `SELECT 1
       FROM cita_servicio
       WHERE "EmpleadoId" = $1
         AND "ServicioId" = ANY($2::int[])
       LIMIT 1`,
      [userId, removedIds]
    );
    if (appointmentRes.rowCount > 0) {
      throw new AppError(
        'No se pueden quitar servicios asociados a citas existentes.',
        409
      );
    }

    await client.query(
      `DELETE FROM empleado_servicio
       WHERE "EmpleadoId" = $1
         AND "ServicioId" = ANY($2::int[])`,
      [userId, removedIds]
    );
  }

  for (const servId of requestedIds) {
    if (currentIds.has(servId)) continue;
    await client.query(
      `INSERT INTO empleado_servicio ("EmpleadoId", "ServicioId") VALUES ($1, $2)`,
      [userId, servId]
    );
  }
}

function resolveRoleIdsInput(payload) {
  if (payload.rolIds !== undefined) {
    return parseIntArray(payload.rolIds, 'rolIds');
  }
  if (payload.rolId !== undefined) {
    return [parsePositiveInt(payload.rolId, 'rolId')];
  }
  return null;
}

export async function createUser(payload, userPermissions = []) {
  const primerNombre = requireString(payload.primerNombre, 'primerNombre', {
    maxLength: 25,
  });
  const segundoNombre = optionalString(payload.segundoNombre, 'segundoNombre', {
    maxLength: 25,
    defaultValue: '',
  });
  const primerApellido = requireString(payload.primerApellido, 'primerApellido', {
    maxLength: 25,
  });
  const segundoApellido = optionalString(
    payload.segundoApellido,
    'segundoApellido',
    { maxLength: 25, defaultValue: '' }
  );
  const telefono = validatePhone(payload.telefono);
  const email = validateEmail(payload.email);
  const rawPassword = requireString(payload.password, 'password');
  if (rawPassword.length < 6) {
    throw new AppError('La contraseña debe tener al menos 6 caracteres.', 400);
  }

  const activo =
    payload.activo !== undefined ? parseBoolean(payload.activo, 'activo') : true;
  const documento = optionalString(payload.documento, 'documento', {
    maxLength: 20,
    defaultValue: '',
  });
  const tipoDocumento = optionalString(payload.tipoDocumento, 'tipoDocumento', {
    maxLength: 40,
    defaultValue: '',
  });
  const cargo = optionalString(payload.cargo, 'cargo', {
    maxLength: 25,
    defaultValue: null,
  });

  const rolIds = resolveRoleIdsInput(payload);
  if (!rolIds || rolIds.length === 0) {
    throw new AppError('Debes asignar al menos un rol (rolId o rolIds).', 400);
  }
  if (!userPermissions.includes('Asignar rol')) {
    throw new AppError('No tienes permiso para asignar roles.', 403);
  }

  const especialidadIds =
    payload.especialidadIds !== undefined
      ? parseIntArray(payload.especialidadIds, 'especialidadIds')
      : [];

  const passwordHash = await bcrypt.hash(rawPassword, 12);

  const createdId = await withTransaction(async (client) => {
    const duplicate = await client.query(
      `SELECT "Id" FROM usuario WHERE LOWER("Email") = $1`,
      [email.toLowerCase()]
    );
    if (duplicate.rowCount > 0) {
      throw new AppError('Ese correo ya está registrado.', 409);
    }

    const insertRes = await client.query(
      `INSERT INTO usuario (
         "PrimerNombre", "SegundoNombre", "PrimerApellido", "SegundoApellido",
         "Telefono", "Email", "Password", "Activo", "FechaRegistro",
         "Documento", "TipoDocumento", "Cargo"
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP, $9, $10, $11)
       RETURNING "Id"`,
      [
        primerNombre,
        segundoNombre,
        primerApellido,
        segundoApellido,
        telefono,
        email,
        passwordHash,
        activo,
        documento,
        tipoDocumento,
        cargo,
      ]
    );
    const newUserId = insertRes.rows[0].Id;

    await validateAndSyncRoles(client, newUserId, rolIds);
    await validateAndSyncSpecialties(client, newUserId, especialidadIds);

    return newUserId;
  });

  return getUserById(createdId);
}

export async function updateUser(id, payload, userPermissions = []) {
  const userId = parsePositiveInt(id, 'id');

  const existingRes = await query(`SELECT * FROM usuario WHERE "Id" = $1`, [
    userId,
  ]);
  if (existingRes.rowCount === 0) {
    throw new AppError('Usuario no encontrado.', 404);
  }
  const current = existingRes.rows[0];

  const primerNombre =
    payload.primerNombre !== undefined
      ? requireString(payload.primerNombre, 'primerNombre', { maxLength: 25 })
      : current.PrimerNombre;
  const segundoNombre =
    payload.segundoNombre !== undefined
      ? optionalString(payload.segundoNombre, 'segundoNombre', {
          maxLength: 25,
          defaultValue: '',
        })
      : current.SegundoNombre || '';
  const primerApellido =
    payload.primerApellido !== undefined
      ? requireString(payload.primerApellido, 'primerApellido', { maxLength: 25 })
      : current.PrimerApellido;
  const segundoApellido =
    payload.segundoApellido !== undefined
      ? optionalString(payload.segundoApellido, 'segundoApellido', {
          maxLength: 25,
          defaultValue: '',
        })
      : current.SegundoApellido || '';
  const telefono =
    payload.telefono !== undefined
      ? validatePhone(payload.telefono)
      : current.Telefono;
  const email =
    payload.email !== undefined
      ? validateEmail(payload.email)
      : current.Email;
  const documento =
    payload.documento !== undefined
      ? optionalString(payload.documento, 'documento', {
          maxLength: 20,
          defaultValue: '',
        })
      : current.Documento;
  const tipoDocumento =
    payload.tipoDocumento !== undefined
      ? optionalString(payload.tipoDocumento, 'tipoDocumento', {
          maxLength: 40,
          defaultValue: '',
        })
      : current.TipoDocumento;
  const cargo =
    payload.cargo !== undefined
      ? optionalString(payload.cargo, 'cargo', {
          maxLength: 25,
          defaultValue: null,
        })
      : current.Cargo;

  let activo = current.Activo;
  if (payload.activo !== undefined) {
    const requestedActive = parseBoolean(payload.activo, 'activo');
    if (
      requestedActive !== current.Activo &&
      !userPermissions.includes('Cambiar estado usuario') &&
      !userPermissions.includes('Cambiar estado empleado')
    ) {
      throw new AppError(
        'No tienes permiso para cambiar el estado del usuario.',
        403
      );
    }
    activo = requestedActive;
  }

  const rolIds = resolveRoleIdsInput(payload);
  if (rolIds !== null && !userPermissions.includes('Asignar rol')) {
    throw new AppError('No tienes permiso para asignar roles.', 403);
  }

  const especialidadIds =
    payload.especialidadIds !== undefined
      ? parseIntArray(payload.especialidadIds, 'especialidadIds')
      : null;

  let nextPasswordHash = current.Password;
  if (payload.password !== undefined && String(payload.password).length > 0) {
    if (String(payload.password).length < 6) {
      throw new AppError(
        'La contraseña debe tener al menos 6 caracteres.',
        400
      );
    }
    nextPasswordHash = await bcrypt.hash(String(payload.password), 12);
  }

  await withTransaction(async (client) => {
    const duplicate = await client.query(
      `SELECT "Id" FROM usuario WHERE LOWER("Email") = $1 AND "Id" <> $2`,
      [email.toLowerCase(), userId]
    );
    if (duplicate.rowCount > 0) {
      throw new AppError('Ese correo ya está registrado por otro usuario.', 409);
    }

    await client.query(
      `UPDATE usuario
       SET "PrimerNombre" = $1,
           "SegundoNombre" = $2,
           "PrimerApellido" = $3,
           "SegundoApellido" = $4,
           "Telefono" = $5,
           "Email" = $6,
           "Password" = $7,
           "Activo" = $8,
           "Documento" = $9,
           "TipoDocumento" = $10,
           "Cargo" = $11
       WHERE "Id" = $12`,
      [
        primerNombre,
        segundoNombre,
        primerApellido,
        segundoApellido,
        telefono,
        email,
        nextPasswordHash,
        activo,
        documento,
        tipoDocumento,
        cargo,
        userId,
      ]
    );

    if (rolIds !== null) {
      await validateAndSyncRoles(client, userId, rolIds);
    }
    if (especialidadIds !== null) {
      await validateAndSyncSpecialties(client, userId, especialidadIds);
    }
  });

  return getUserById(userId);
}

export async function updateUserStatus(id, activo, authenticatedUserId) {
  const userId = parsePositiveInt(id, 'id');
  const nextActive = parseBoolean(activo, 'activo');

  if (userId === authenticatedUserId && !nextActive) {
    throw new AppError('No puedes desactivar tu propio usuario.', 400);
  }

  const res = await query(
    `UPDATE usuario SET "Activo" = $1 WHERE "Id" = $2 RETURNING "Id"`,
    [nextActive, userId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Usuario no encontrado.', 404);
  }
  return getUserById(userId);
}

export async function assignUserRoles(id, payload) {
  const userId = parsePositiveInt(id, 'id');
  const rolIds = resolveRoleIdsInput(payload);
  if (!rolIds) {
    throw new AppError('Debes enviar rolIds (arreglo) o rolId.', 400);
  }

  await withTransaction(async (client) => {
    const exists = await client.query(
      `SELECT "Id" FROM usuario WHERE "Id" = $1`,
      [userId]
    );
    if (exists.rowCount === 0) {
      throw new AppError('Usuario no encontrado.', 404);
    }
    await validateAndSyncRoles(client, userId, rolIds);
  });

  return getUserById(userId);
}

export async function assignUserSpecialties(id, especialidadIdsInput) {
  const userId = parsePositiveInt(id, 'id');
  const especialidadIds = parseIntArray(
    especialidadIdsInput,
    'especialidadIds'
  );

  await withTransaction(async (client) => {
    const exists = await client.query(
      `SELECT "Id" FROM usuario WHERE "Id" = $1`,
      [userId]
    );
    if (exists.rowCount === 0) {
      throw new AppError('Usuario no encontrado.', 404);
    }
    await validateAndSyncSpecialties(client, userId, especialidadIds);
  });

  return getUserById(userId);
}

export async function getEmployeeServices(id) {
  const userId = parsePositiveInt(id, 'id');
  const exists = await query(`SELECT "Id" FROM usuario WHERE "Id" = $1`, [
    userId,
  ]);
  if (exists.rowCount === 0) {
    throw new AppError('Empleado no encontrado.', 404);
  }

  const res = await query(
    `SELECT s."Id", s."Nombre", s."Precio", s."DuracionEstimada", s."Activo",
            e."Id" AS "EspecialidadId", e."Nombre" AS "EspecialidadNombre"
     FROM empleado_servicio es
     INNER JOIN servicio s ON s."Id" = es."ServicioId"
     LEFT JOIN especialidad e ON e."Id" = s."EspecialidadId"
     WHERE es."EmpleadoId" = $1
     ORDER BY s."Nombre"`,
    [userId]
  );

  return res.rows.map((s) => ({
    id: s.Id,
    nombre: s.Nombre,
    precio: Number(s.Precio),
    duracionEstimada: s.DuracionEstimada,
    activo: s.Activo,
    especialidadId: s.EspecialidadId,
    especialidadNombre: s.EspecialidadNombre,
  }));
}

export async function assignEmployeeServices(id, servicioIdsInput) {
  const userId = parsePositiveInt(id, 'id');
  const servicioIds = parseIntArray(servicioIdsInput, 'servicioIds');

  await withTransaction(async (client) => {
    const exists = await client.query(
      `SELECT "Id" FROM usuario WHERE "Id" = $1`,
      [userId]
    );
    if (exists.rowCount === 0) {
      throw new AppError('Empleado no encontrado.', 404);
    }
    await validateAndSyncEmployeeServices(client, userId, servicioIds);
  });

  return getEmployeeServices(userId);
}

export async function deleteUser(id, authenticatedUserId) {
  const userId = parsePositiveInt(id, 'id');
  if (userId === authenticatedUserId) {
    throw new AppError('No puedes eliminar tu propio usuario en sesión.', 400);
  }

  await withTransaction(async (client) => {
    const exists = await client.query(
      `SELECT "Id" FROM usuario WHERE "Id" = $1 FOR UPDATE`,
      [userId]
    );
    if (exists.rowCount === 0) {
      throw new AppError('Usuario no encontrado.', 404);
    }

    const refs = await client.query(
      `SELECT
         EXISTS(
           SELECT 1
           FROM cita_servicio cs
           INNER JOIN cita c ON c."Id" = cs."CitaId"
           WHERE cs."EmpleadoId" = $1
             AND c."Estado" IN ('Pendiente', 'Programada', 'Confirmada', 'Activo')
         ) AS has_active_citas,
         EXISTS(
           SELECT 1 FROM cita_servicio WHERE "EmpleadoId" = $1
         ) AS has_citas,
         EXISTS(
           SELECT 1 FROM horario_empleado WHERE "EmpleadoId" = $1
         ) AS has_horarios`,
      [userId]
    );

    if (refs.rows[0].has_active_citas) {
      throw new AppError(
        'No se puede eliminar el usuario porque tiene citas pendientes o activas. Cancela, reasigna o concluye primero esas citas; si conservan historial, inactiva el usuario en lugar de eliminarlo.',
        409
      );
    }

    if (refs.rows[0].has_citas || refs.rows[0].has_horarios) {
      throw new AppError(
        'No se puede eliminar el usuario porque conserva historial de citas o tiene horarios asociados. Puedes inactivarlo.',
        409
      );
    }

    await client.query(`DELETE FROM usuario_rol WHERE "UsuarioId" = $1`, [
      userId,
    ]);
    await client.query(
      `DELETE FROM usuario_especialidad WHERE "UsuarioId" = $1`,
      [userId]
    );
    await client.query(
      `DELETE FROM empleado_servicio WHERE "EmpleadoId" = $1`,
      [userId]
    );
    await client.query(
      `DELETE FROM password_reset_tokens WHERE "UsuarioId" = $1`,
      [userId]
    );
    await client.query(`DELETE FROM usuario WHERE "Id" = $1`, [userId]);
  });
}
