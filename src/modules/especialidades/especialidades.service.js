import { query } from '../../config/db.js';
import { AppError } from '../../utils/app-error.js';
import {
  parseBoolean,
  parsePositiveInt,
  requireString,
} from '../../utils/validators.js';

function mapSpecialty(row) {
  return {
    id: row.Id,
    nombre: row.Nombre,
    activo: row.Activo,
  };
}

export async function listSpecialties({ search, activo } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    conditions.push(`LOWER("Nombre") LIKE $${params.length}`);
  }

  if (activo !== undefined && activo !== '') {
    params.push(parseBoolean(activo, 'activo'));
    conditions.push(`"Activo" = $${params.length}`);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT "Id", "Nombre", "Activo"
     FROM especialidad
     ${whereClause}
     ORDER BY "Id"`,
    params
  );

  return res.rows.map(mapSpecialty);
}

export async function getSpecialtyById(id) {
  const specId = parsePositiveInt(id, 'id');
  const res = await query(
    `SELECT "Id", "Nombre", "Activo" FROM especialidad WHERE "Id" = $1`,
    [specId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Especialidad no encontrada.', 404);
  }
  return mapSpecialty(res.rows[0]);
}

export async function createSpecialty(payload) {
  const nombre = requireString(payload.nombre, 'nombre', { maxLength: 25 });
  const activo =
    payload.activo !== undefined ? parseBoolean(payload.activo, 'activo') : true;

  const duplicate = await query(
    `SELECT "Id" FROM especialidad WHERE LOWER("Nombre") = LOWER($1)`,
    [nombre]
  );
  if (duplicate.rowCount > 0) {
    throw new AppError('Ya existe una especialidad con ese nombre.', 409);
  }

  const res = await query(
    `INSERT INTO especialidad ("Nombre", "Activo")
     VALUES ($1, $2)
     RETURNING "Id", "Nombre", "Activo"`,
    [nombre, activo]
  );
  return mapSpecialty(res.rows[0]);
}

export async function updateSpecialty(id, payload) {
  const specId = parsePositiveInt(id, 'id');
  const existing = await query(
    `SELECT "Id", "Nombre", "Activo" FROM especialidad WHERE "Id" = $1`,
    [specId]
  );
  if (existing.rowCount === 0) {
    throw new AppError('Especialidad no encontrada.', 404);
  }
  const current = existing.rows[0];

  const nombre =
    payload.nombre !== undefined
      ? requireString(payload.nombre, 'nombre', { maxLength: 25 })
      : current.Nombre;
  const activo =
    payload.activo !== undefined
      ? parseBoolean(payload.activo, 'activo')
      : current.Activo;

  const duplicate = await query(
    `SELECT "Id" FROM especialidad WHERE LOWER("Nombre") = LOWER($1) AND "Id" <> $2`,
    [nombre, specId]
  );
  if (duplicate.rowCount > 0) {
    throw new AppError('Ya existe otra especialidad con ese nombre.', 409);
  }

  const res = await query(
    `UPDATE especialidad
     SET "Nombre" = $1, "Activo" = $2
     WHERE "Id" = $3
     RETURNING "Id", "Nombre", "Activo"`,
    [nombre, activo, specId]
  );
  return mapSpecialty(res.rows[0]);
}

export async function updateSpecialtyStatus(id, activo) {
  const specId = parsePositiveInt(id, 'id');
  const nextActive = parseBoolean(activo, 'activo');

  const res = await query(
    `UPDATE especialidad
     SET "Activo" = $1
     WHERE "Id" = $2
     RETURNING "Id", "Nombre", "Activo"`,
    [nextActive, specId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Especialidad no encontrada.', 404);
  }
  return mapSpecialty(res.rows[0]);
}

export async function deleteSpecialty(id) {
  const specId = parsePositiveInt(id, 'id');
  const exists = await query(
    `SELECT "Id" FROM especialidad WHERE "Id" = $1`,
    [specId]
  );
  if (exists.rowCount === 0) {
    throw new AppError('Especialidad no encontrada.', 404);
  }

  const refs = await query(
    `SELECT
       EXISTS(SELECT 1 FROM servicio WHERE "EspecialidadId" = $1) AS used_service,
       EXISTS(SELECT 1 FROM usuario_especialidad WHERE "EspecialidadId" = $1) AS used_user`,
    [specId]
  );
  if (refs.rows[0].used_service || refs.rows[0].used_user) {
    throw new AppError(
      'No se puede eliminar la especialidad porque está asociada a servicios o usuarios.',
      409
    );
  }

  await query(`DELETE FROM especialidad WHERE "Id" = $1`, [specId]);
}
