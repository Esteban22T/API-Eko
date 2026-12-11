import { query } from '../../config/db.js';
import { AppError } from '../../utils/app-error.js';
import {
  optionalString,
  parseBoolean,
  parsePositiveInt,
  parsePositiveNumber,
  requireString,
} from '../../utils/validators.js';

function mapService(row) {
  return {
    id: row.Id,
    nombre: row.Nombre,
    precio: Number(row.Precio),
    duracionEstimada: row.DuracionEstimada,
    activo: row.Activo,
    fechaCreacion: row.FechaCreacion,
    fechaActualizacion: row.FechaActualizacion,
    descripcion: row.Descripcion || '',
    especialidadId: row.EspecialidadId,
    especialidadNombre: row.EspecialidadNombre || null,
  };
}

export async function listServices({ search, activo, especialidadId } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(s."Nombre") LIKE ${p}
        OR LOWER(COALESCE(s."Descripcion", '')) LIKE ${p}
        OR LOWER(COALESCE(e."Nombre", '')) LIKE ${p})`
    );
  }

  if (activo !== undefined && activo !== '') {
    params.push(parseBoolean(activo, 'activo'));
    conditions.push(`s."Activo" = $${params.length}`);
  }

  if (especialidadId !== undefined && especialidadId !== '') {
    params.push(parsePositiveInt(especialidadId, 'especialidadId'));
    conditions.push(`s."EspecialidadId" = $${params.length}`);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT
       s."Id", s."Nombre", s."Precio", s."DuracionEstimada", s."Activo",
       s."FechaCreacion", s."FechaActualizacion", s."Descripcion",
       s."EspecialidadId", e."Nombre" AS "EspecialidadNombre"
     FROM servicio s
     LEFT JOIN especialidad e ON e."Id" = s."EspecialidadId"
     ${whereClause}
     ORDER BY s."Id"`,
    params
  );

  return res.rows.map(mapService);
}

export async function getServiceById(id) {
  const serviceId = parsePositiveInt(id, 'id');
  const res = await query(
    `SELECT
       s."Id", s."Nombre", s."Precio", s."DuracionEstimada", s."Activo",
       s."FechaCreacion", s."FechaActualizacion", s."Descripcion",
       s."EspecialidadId", e."Nombre" AS "EspecialidadNombre"
     FROM servicio s
     LEFT JOIN especialidad e ON e."Id" = s."EspecialidadId"
     WHERE s."Id" = $1`,
    [serviceId]
  );

  if (res.rowCount === 0) {
    throw new AppError('Servicio no encontrado.', 404);
  }
  return mapService(res.rows[0]);
}

async function assertSpecialtyExists(especialidadId) {
  if (especialidadId === null || especialidadId === undefined) return null;
  const parsed = parsePositiveInt(especialidadId, 'especialidadId');
  const check = await query(
    `SELECT "Id" FROM especialidad WHERE "Id" = $1`,
    [parsed]
  );
  if (check.rowCount === 0) {
    throw new AppError('La especialidad seleccionada no existe.', 400);
  }
  return parsed;
}

export async function createService(payload) {
  const nombre = requireString(payload.nombre, 'nombre', { maxLength: 40 });
  const precio = parsePositiveNumber(payload.precio, 'precio');
  if (precio > 999999.99) {
    throw new AppError('El precio supera el límite permitido (999999.99).', 400);
  }
  const duracionEstimada = parsePositiveInt(
    payload.duracionEstimada,
    'duracionEstimada'
  );
  const activo =
    payload.activo !== undefined ? parseBoolean(payload.activo, 'activo') : true;
  const descripcion = optionalString(payload.descripcion, 'descripcion', {
    maxLength: 100,
    defaultValue: null,
  });
  const especialidadId = await assertSpecialtyExists(payload.especialidadId);

  const res = await query(
    `INSERT INTO servicio (
       "Nombre", "Precio", "DuracionEstimada", "Activo",
       "FechaCreacion", "FechaActualizacion", "Descripcion", "EspecialidadId"
     )
     VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, $5, $6)
     RETURNING "Id"`,
    [nombre, precio, duracionEstimada, activo, descripcion, especialidadId]
  );

  return getServiceById(res.rows[0].Id);
}

export async function updateService(id, payload) {
  const serviceId = parsePositiveInt(id, 'id');
  const existing = await query(`SELECT * FROM servicio WHERE "Id" = $1`, [
    serviceId,
  ]);
  if (existing.rowCount === 0) {
    throw new AppError('Servicio no encontrado.', 404);
  }
  const current = existing.rows[0];

  const nombre =
    payload.nombre !== undefined
      ? requireString(payload.nombre, 'nombre', { maxLength: 40 })
      : current.Nombre;
  const precio =
    payload.precio !== undefined
      ? parsePositiveNumber(payload.precio, 'precio')
      : Number(current.Precio);
  if (precio > 999999.99) {
    throw new AppError('El precio supera el límite permitido (999999.99).', 400);
  }
  const duracionEstimada =
    payload.duracionEstimada !== undefined
      ? parsePositiveInt(payload.duracionEstimada, 'duracionEstimada')
      : current.DuracionEstimada;
  const activo =
    payload.activo !== undefined
      ? parseBoolean(payload.activo, 'activo')
      : current.Activo;
  const descripcion =
    payload.descripcion !== undefined
      ? optionalString(payload.descripcion, 'descripcion', {
          maxLength: 100,
          defaultValue: null,
        })
      : current.Descripcion;
  const especialidadId =
    payload.especialidadId !== undefined
      ? await assertSpecialtyExists(payload.especialidadId)
      : current.EspecialidadId;

  await query(
    `UPDATE servicio
     SET "Nombre" = $1,
         "Precio" = $2,
         "DuracionEstimada" = $3,
         "Activo" = $4,
         "FechaActualizacion" = CURRENT_TIMESTAMP,
         "Descripcion" = $5,
         "EspecialidadId" = $6
     WHERE "Id" = $7`,
    [
      nombre,
      precio,
      duracionEstimada,
      activo,
      descripcion,
      especialidadId,
      serviceId,
    ]
  );

  return getServiceById(serviceId);
}

export async function updateServiceStatus(id, activo) {
  const serviceId = parsePositiveInt(id, 'id');
  const nextActive = parseBoolean(activo, 'activo');

  const res = await query(
    `UPDATE servicio
     SET "Activo" = $1, "FechaActualizacion" = CURRENT_TIMESTAMP
     WHERE "Id" = $2
     RETURNING "Id"`,
    [nextActive, serviceId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Servicio no encontrado.', 404);
  }
  return getServiceById(serviceId);
}

export async function deleteService(id) {
  const serviceId = parsePositiveInt(id, 'id');
  const exists = await query(`SELECT "Id" FROM servicio WHERE "Id" = $1`, [
    serviceId,
  ]);
  if (exists.rowCount === 0) {
    throw new AppError('Servicio no encontrado.', 404);
  }

  const refs = await query(
    `SELECT
       EXISTS(SELECT 1 FROM cita_servicio WHERE "ServicioId" = $1) AS used_citas,
       EXISTS(SELECT 1 FROM empleado_servicio WHERE "ServicioId" = $1) AS used_emp`,
    [serviceId]
  );
  if (refs.rows[0].used_citas || refs.rows[0].used_emp) {
    throw new AppError(
      'No se puede eliminar el servicio porque está asociado a empleados o citas. Puedes inactivarlo.',
      409
    );
  }

  await query(`DELETE FROM servicio WHERE "Id" = $1`, [serviceId]);
}
