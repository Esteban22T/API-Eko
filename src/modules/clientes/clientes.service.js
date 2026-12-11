import { query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { getZonedParts } from '../../utils/datetime.js';
import {
  optionalString,
  parseBoolean,
  parsePositiveInt,
  requireString,
  validateEmail,
  validatePhone,
} from '../../utils/validators.js';

function mapClient(row) {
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
    email: row.Email || '',
    activo: row.Activo,
    fechaRegistro: row.FechaRegistro,
    documento: row.Documento,
    tipoDocumento: row.TipoDocumento,
    notas: row.Notas || '',
    visitas: row.Visitas,
    esVip: row.Visitas >= 10,
  };
}

export async function listClients({ search, activo } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(CONCAT_WS(' ', "PrimerNombre", "SegundoNombre", "PrimerApellido", "SegundoApellido")) LIKE ${p}
        OR LOWER("Documento") LIKE ${p}
        OR LOWER("Telefono") LIKE ${p}
        OR LOWER(COALESCE("Email", '')) LIKE ${p})`
    );
  }

  if (activo !== undefined && activo !== '') {
    params.push(parseBoolean(activo, 'activo'));
    conditions.push(`"Activo" = $${params.length}`);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT *
     FROM cliente
     ${whereClause}
     ORDER BY "Id"`,
    params
  );

  return res.rows.map(mapClient);
}

export async function getClientById(id) {
  const clientId = parsePositiveInt(id, 'id');
  const res = await query(`SELECT * FROM cliente WHERE "Id" = $1`, [clientId]);
  if (res.rowCount === 0) {
    throw new AppError('Cliente no encontrado.', 404);
  }

  const historyRes = await query(
    `SELECT
       c."Id",
       c."FechaHoraInicio",
       c."Estado",
       c."EstadoPago",
       c."Observaciones",
       COALESCE(
         STRING_AGG(s."Nombre", ', ' ORDER BY cs."InicioPlanificado"),
         ''
       ) AS "Servicios"
     FROM cita c
     LEFT JOIN cita_servicio cs ON cs."CitaId" = c."Id"
     LEFT JOIN servicio s ON s."Id" = cs."ServicioId"
     WHERE c."ClienteId" = $1
     GROUP BY c."Id"
     ORDER BY c."FechaHoraInicio" DESC`,
    [clientId]
  );

  const client = mapClient(res.rows[0]);
  client.historialCitas = historyRes.rows.map((h) => {
    const local = getZonedParts(h.FechaHoraInicio, env.appTimezone);
    return {
      citaId: h.Id,
      fechaHoraInicio: h.FechaHoraInicio,
      fecha: local.dateStr,
      hora: local.timeStr.slice(0, 5),
      servicios: h.Servicios,
      estado: h.Estado,
      estadoPago: h.EstadoPago,
      observaciones: h.Observaciones || '',
    };
  });

  return client;
}

export async function createClient(payload) {
  const primerNombre = requireString(payload.primerNombre, 'primerNombre', {
    maxLength: 25,
  });
  const segundoNombre = optionalString(payload.segundoNombre, 'segundoNombre', {
    maxLength: 25,
    defaultValue: null,
  });
  const primerApellido = requireString(payload.primerApellido, 'primerApellido', {
    maxLength: 25,
  });
  const segundoApellido = optionalString(
    payload.segundoApellido,
    'segundoApellido',
    { maxLength: 25, defaultValue: null }
  );
  const telefono = validatePhone(payload.telefono);
  const email = validateEmail(payload.email, { required: false });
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
  const notas = optionalString(payload.notas, 'notas', {
    maxLength: 120,
    defaultValue: null,
  });

  if (email) {
    const dup = await query(
      `SELECT "Id" FROM cliente WHERE LOWER("Email") = $1`,
      [email]
    );
    if (dup.rowCount > 0) {
      throw new AppError('Ya existe un cliente registrado con ese correo.', 409);
    }
  }

  const res = await query(
    `INSERT INTO cliente (
       "PrimerNombre", "SegundoNombre", "PrimerApellido", "SegundoApellido",
       "Telefono", "Email", "Activo", "FechaRegistro",
       "Documento", "TipoDocumento", "Notas", "Visitas"
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, $8, $9, $10, 0)
     RETURNING "Id"`,
    [
      primerNombre,
      segundoNombre,
      primerApellido,
      segundoApellido,
      telefono,
      email,
      activo,
      documento,
      tipoDocumento,
      notas,
    ]
  );

  return getClientById(res.rows[0].Id);
}

export async function updateClient(id, payload) {
  const clientId = parsePositiveInt(id, 'id');
  const existing = await query(`SELECT * FROM cliente WHERE "Id" = $1`, [
    clientId,
  ]);
  if (existing.rowCount === 0) {
    throw new AppError('Cliente no encontrado.', 404);
  }
  const current = existing.rows[0];

  const primerNombre =
    payload.primerNombre !== undefined
      ? requireString(payload.primerNombre, 'primerNombre', { maxLength: 25 })
      : current.PrimerNombre;
  const segundoNombre =
    payload.segundoNombre !== undefined
      ? optionalString(payload.segundoNombre, 'segundoNombre', {
          maxLength: 25,
          defaultValue: null,
        })
      : current.SegundoNombre;
  const primerApellido =
    payload.primerApellido !== undefined
      ? requireString(payload.primerApellido, 'primerApellido', { maxLength: 25 })
      : current.PrimerApellido;
  const segundoApellido =
    payload.segundoApellido !== undefined
      ? optionalString(payload.segundoApellido, 'segundoApellido', {
          maxLength: 25,
          defaultValue: null,
        })
      : current.SegundoApellido;
  const telefono =
    payload.telefono !== undefined
      ? validatePhone(payload.telefono)
      : current.Telefono;
  const email =
    payload.email !== undefined
      ? validateEmail(payload.email, { required: false })
      : current.Email;
  const activo =
    payload.activo !== undefined
      ? parseBoolean(payload.activo, 'activo')
      : current.Activo;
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
  const notas =
    payload.notas !== undefined
      ? optionalString(payload.notas, 'notas', {
          maxLength: 120,
          defaultValue: null,
        })
      : current.Notas;

  if (email) {
    const dup = await query(
      `SELECT "Id" FROM cliente WHERE LOWER("Email") = $1 AND "Id" <> $2`,
      [email.toLowerCase(), clientId]
    );
    if (dup.rowCount > 0) {
      throw new AppError('Ese correo ya está asignado a otro cliente.', 409);
    }
  }

  await query(
    `UPDATE cliente
     SET "PrimerNombre" = $1,
         "SegundoNombre" = $2,
         "PrimerApellido" = $3,
         "SegundoApellido" = $4,
         "Telefono" = $5,
         "Email" = $6,
         "Activo" = $7,
         "Documento" = $8,
         "TipoDocumento" = $9,
         "Notas" = $10
     WHERE "Id" = $11`,
    [
      primerNombre,
      segundoNombre,
      primerApellido,
      segundoApellido,
      telefono,
      email,
      activo,
      documento,
      tipoDocumento,
      notas,
      clientId,
    ]
  );

  return getClientById(clientId);
}

export async function updateClientStatus(id, activo) {
  const clientId = parsePositiveInt(id, 'id');
  const nextActive = parseBoolean(activo, 'activo');

  const res = await query(
    `UPDATE cliente SET "Activo" = $1 WHERE "Id" = $2 RETURNING "Id"`,
    [nextActive, clientId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Cliente no encontrado.', 404);
  }
  return getClientById(clientId);
}

export async function deleteClient(id) {
  const clientId = parsePositiveInt(id, 'id');
  await withTransaction(async (client) => {
    const exists = await client.query(
      `SELECT "Id" FROM cliente WHERE "Id" = $1 FOR UPDATE`,
      [clientId]
    );
    if (exists.rowCount === 0) {
      throw new AppError('Cliente no encontrado.', 404);
    }

    const refs = await client.query(
      `SELECT
         EXISTS(
           SELECT 1 FROM cita
           WHERE "ClienteId" = $1
             AND "Estado" IN ('Pendiente', 'Programada', 'Confirmada', 'Activo')
         ) AS has_active_citas,
         EXISTS(
           SELECT 1 FROM cita WHERE "ClienteId" = $1
         ) AS has_citas,
         EXISTS(
           SELECT 1
           FROM pago p
           INNER JOIN cita c ON c."Id" = p."CitaId"
           WHERE c."ClienteId" = $1
         ) AS has_pagos`,
      [clientId]
    );

    if (refs.rows[0].has_active_citas) {
      throw new AppError(
        'No se puede eliminar el cliente porque tiene citas pendientes o activas. Cancela, reasigna o concluye primero esas citas; si conservan historial, inactiva el cliente en lugar de eliminarlo.',
        409
      );
    }

    if (refs.rows[0].has_citas || refs.rows[0].has_pagos) {
      throw new AppError(
        'No se puede eliminar el cliente porque conserva historial de citas o pagos. Puedes inactivarlo.',
        409
      );
    }

    await client.query(`DELETE FROM cliente WHERE "Id" = $1`, [clientId]);
  });
}
