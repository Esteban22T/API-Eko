import { query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { getZonedParts, parseAppointmentStart, zonedLocalToDate } from '../../utils/datetime.js';
import {
  optionalString,
  parsePositiveInt,
  parsePositiveNumber,
} from '../../utils/validators.js';

const VALID_APPOINTMENT_STATUSES = [
  'Programada',
  'Confirmada',
  'Atendida',
  'Cancelada',
];

function validateAppointmentStatus(status) {
  const text = String(status || '').trim();
  if (!VALID_APPOINTMENT_STATUSES.includes(text)) {
    throw new AppError(
      `Estado inválido. Valores permitidos: ${VALID_APPOINTMENT_STATUSES.join(', ')}.`,
      400
    );
  }
  return text;
}

async function hydrateAppointments(appointmentRows) {
  if (appointmentRows.length === 0) return [];
  const citaIds = appointmentRows.map((c) => c.Id);

  const itemsRes = await query(
    `SELECT
       cs."Id",
       cs."CitaId",
       cs."ServicioId",
       s."Nombre" AS "ServicioNombre",
       cs."EmpleadoId",
       CONCAT_WS(' ',
         NULLIF(u."PrimerNombre", ''),
         NULLIF(u."SegundoNombre", ''),
         NULLIF(u."PrimerApellido", ''),
         NULLIF(u."SegundoApellido", '')
       ) AS "EmpleadoNombre",
       cs."InicioPlanificado",
       cs."FinPlanificado",
       cs."DuracionAplicada",
       cs."PrecioAplicado"
     FROM cita_servicio cs
     INNER JOIN servicio s ON s."Id" = cs."ServicioId"
     INNER JOIN usuario u ON u."Id" = cs."EmpleadoId"
     WHERE cs."CitaId" = ANY($1::int[])
     ORDER BY cs."InicioPlanificado", cs."Id"`,
    [citaIds]
  );

  const itemsByCita = new Map();
  for (const row of itemsRes.rows) {
    if (!itemsByCita.has(row.CitaId)) itemsByCita.set(row.CitaId, []);
    const startLocal = getZonedParts(row.InicioPlanificado, env.appTimezone);
    const endLocal = getZonedParts(row.FinPlanificado, env.appTimezone);
    itemsByCita.get(row.CitaId).push({
      id: row.Id,
      servicioId: row.ServicioId,
      servicioNombre: row.ServicioNombre,
      empleadoId: row.EmpleadoId,
      empleadoNombre: row.EmpleadoNombre,
      inicioPlanificado: row.InicioPlanificado,
      finPlanificado: row.FinPlanificado,
      horaInicio: startLocal.timeStr.slice(0, 5),
      horaFin: endLocal.timeStr.slice(0, 5),
      duracionAplicada: row.DuracionAplicada,
      precioAplicado: Number(row.PrecioAplicado),
    });
  }

  return appointmentRows.map((c) => {
    const servicios = itemsByCita.get(c.Id) || [];
    const montoTotal = Number(
      servicios.reduce((sum, item) => sum + item.precioAplicado, 0).toFixed(2)
    );
    const montoPagado = Number(c.MontoPagado || 0);
    const descuento = Number(c.Descuento || 0);
    const montoNeto = Math.max(0, Number((montoTotal - descuento).toFixed(2)));
    const saldoPendiente =
      c.EstadoPago === 'Anulada'
        ? 0
        : Math.max(0, Number((montoNeto - montoPagado).toFixed(2)));
    const duracionTotal = servicios.reduce(
      (sum, item) => sum + Number(item.duracionAplicada || 0),
      0
    );
    const startLocal = getZonedParts(c.FechaHoraInicio, env.appTimezone);

    return {
      id: c.Id,
      clienteId: c.ClienteId,
      clienteNombre: c.ClienteNombre,
      clienteTelefono: c.ClienteTelefono,
      fechaCreacion: c.FechaCreacion,
      fechaHoraInicio: c.FechaHoraInicio,
      fecha: startLocal.dateStr,
      hora: startLocal.timeStr.slice(0, 5),
      estado: c.Estado,
      observaciones: c.Observaciones || '',
      estadoPago: c.EstadoPago,
      montoTotal,
      descuento,
      montoNeto,
      montoPagado,
      saldoPendiente,
      duracionTotal,
      servicios,
    };
  });
}

export async function listAppointments({
  search,
  estado,
  estadoPago,
  clienteId,
  empleadoId,
  servicioId,
  fecha,
} = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(CONCAT_WS(' ', cl."PrimerNombre", cl."SegundoNombre", cl."PrimerApellido", cl."SegundoApellido")) LIKE ${p}
        OR LOWER(cl."Telefono") LIKE ${p}
        OR EXISTS (
          SELECT 1 FROM cita_servicio cs_s
          INNER JOIN servicio s_s ON s_s."Id" = cs_s."ServicioId"
          INNER JOIN usuario u_s ON u_s."Id" = cs_s."EmpleadoId"
          WHERE cs_s."CitaId" = c."Id"
            AND (
              LOWER(s_s."Nombre") LIKE ${p}
              OR LOWER(CONCAT_WS(' ', u_s."PrimerNombre", u_s."SegundoNombre", u_s."PrimerApellido", u_s."SegundoApellido")) LIKE ${p}
            )
        ))`
    );
  }

  if (estado && String(estado).trim() !== '') {
    params.push(validateAppointmentStatus(estado));
    conditions.push(`c."Estado" = $${params.length}`);
  }

  if (estadoPago && String(estadoPago).trim() !== '') {
    params.push(String(estadoPago).trim());
    conditions.push(`c."EstadoPago" = $${params.length}`);
  }

  if (clienteId !== undefined && clienteId !== '') {
    params.push(parsePositiveInt(clienteId, 'clienteId'));
    conditions.push(`c."ClienteId" = $${params.length}`);
  }

  if (empleadoId !== undefined && empleadoId !== '') {
    params.push(parsePositiveInt(empleadoId, 'empleadoId'));
    conditions.push(
      `EXISTS (SELECT 1 FROM cita_servicio cs_e WHERE cs_e."CitaId" = c."Id" AND cs_e."EmpleadoId" = $${params.length})`
    );
  }

  if (servicioId !== undefined && servicioId !== '') {
    params.push(parsePositiveInt(servicioId, 'servicioId'));
    conditions.push(
      `EXISTS (SELECT 1 FROM cita_servicio cs_sv WHERE cs_sv."CitaId" = c."Id" AND cs_sv."ServicioId" = $${params.length})`
    );
  }

  if (fecha && String(fecha).trim() !== '') {
    const dayStart = zonedLocalToDate(fecha, '00:00:00', env.appTimezone);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    params.push(dayStart.toISOString(), dayEnd.toISOString());
    conditions.push(
      `c."FechaHoraInicio" >= $${params.length - 1} AND c."FechaHoraInicio" < $${params.length}`
    );
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT
       c."Id",
       c."ClienteId",
       CONCAT_WS(' ',
         NULLIF(cl."PrimerNombre", ''),
         NULLIF(cl."SegundoNombre", ''),
         NULLIF(cl."PrimerApellido", ''),
         NULLIF(cl."SegundoApellido", '')
       ) AS "ClienteNombre",
       cl."Telefono" AS "ClienteTelefono",
       c."FechaCreacion",
       c."FechaHoraInicio",
       c."Estado",
       c."Observaciones",
       c."EstadoPago",
       c."MontoPagado",
       COALESCE(p."Descuento", 0) AS "Descuento"
     FROM cita c
     INNER JOIN cliente cl ON cl."Id" = c."ClienteId"
     LEFT JOIN pago p ON p."CitaId" = c."Id"
     ${whereClause}
     ORDER BY c."FechaHoraInicio" DESC, c."Id" DESC`,
    params
  );

  return hydrateAppointments(res.rows);
}

export async function getAppointmentById(id) {
  const citaId = parsePositiveInt(id, 'id');
  const res = await query(
    `SELECT
       c."Id",
       c."ClienteId",
       CONCAT_WS(' ',
         NULLIF(cl."PrimerNombre", ''),
         NULLIF(cl."SegundoNombre", ''),
         NULLIF(cl."PrimerApellido", ''),
         NULLIF(cl."SegundoApellido", '')
       ) AS "ClienteNombre",
       cl."Telefono" AS "ClienteTelefono",
       c."FechaCreacion",
       c."FechaHoraInicio",
       c."Estado",
       c."Observaciones",
       c."EstadoPago",
       c."MontoPagado",
       COALESCE(p."Descuento", 0) AS "Descuento"
     FROM cita c
     INNER JOIN cliente cl ON cl."Id" = c."ClienteId"
     LEFT JOIN pago p ON p."CitaId" = c."Id"
     WHERE c."Id" = $1`,
    [citaId]
  );

  if (res.rowCount === 0) {
    throw new AppError('Cita no encontrada.', 404);
  }

  const [appointment] = await hydrateAppointments(res.rows);
  return appointment;
}

async function validateEmployeeSlot(
  client,
  {
    empleadoId,
    servicioId,
    empleadoNombre,
    inicio,
    fin,
    excludeCitaId = null,
  }
) {
  const startParts = getZonedParts(inicio, env.appTimezone);
  const endParts = getZonedParts(fin, env.appTimezone);

  if (startParts.dateStr !== endParts.dateStr) {
    throw new AppError(
      'Un servicio de la cita no puede cruzar la medianoche.',
      400,
      { field: 'horaInicio', code: 'crosses_midnight' }
    );
  }

  const scheduleCheck = await client.query(
    `SELECT "Id"
     FROM horario_empleado
     WHERE "EmpleadoId" = $1
       AND "DiaSemana" = $2
       AND "Activo" = true
       AND "HoraInicio" <= $3::time
       AND "HoraFin" >= $4::time
     LIMIT 1`,
    [empleadoId, startParts.weekday, startParts.timeStr, endParts.timeStr]
  );

  if (scheduleCheck.rowCount === 0) {
    throw new AppError(
      `${empleadoNombre} no tiene turno laboral disponible el día seleccionado entre ${startParts.timeStr.slice(0, 5)} y ${endParts.timeStr.slice(0, 5)}.`,
      409,
      {
        field: 'empleadoId',
        code: 'employee_schedule_unavailable',
        empleadoId,
        servicioId,
      }
    );
  }

  const overlapCheck = await client.query(
    `SELECT cs."CitaId"
     FROM cita_servicio cs
     INNER JOIN cita c ON c."Id" = cs."CitaId"
     WHERE cs."EmpleadoId" = $1
       AND c."Estado" <> 'Cancelada'
       AND ($2::int IS NULL OR cs."CitaId" <> $2)
       AND cs."InicioPlanificado" < $4
       AND cs."FinPlanificado" > $3
     LIMIT 1`,
    [empleadoId, excludeCitaId, inicio.toISOString(), fin.toISOString()]
  );

  if (overlapCheck.rowCount > 0) {
    throw new AppError(
      `${empleadoNombre} ya tiene una cita (#${overlapCheck.rows[0].CitaId}) que se cruza con el horario solicitado entre ${startParts.timeStr.slice(0, 5)} y ${endParts.timeStr.slice(0, 5)}.`,
      409,
      {
        field: 'empleadoId',
        code: 'employee_appointment_conflict',
        empleadoId,
        servicioId,
      }
    );
  }
}

async function buildPlannedServiceItems(
  client,
  startDate,
  serviciosInput,
  { checkAvailability = true, excludeCitaId = null } = {}
) {
  if (!Array.isArray(serviciosInput) || serviciosInput.length === 0) {
    throw new AppError('Debes incluir al menos un servicio en la cita.', 400);
  }

  let cursor = new Date(startDate.getTime());
  const planned = [];

  for (const rawItem of serviciosInput) {
    const servicioId = parsePositiveInt(rawItem.servicioId, 'servicioId');
    const empleadoId = parsePositiveInt(rawItem.empleadoId, 'empleadoId');

    const serviceRes = await client.query(
      `SELECT "Id", "Nombre", "Precio", "DuracionEstimada", "Activo"
       FROM servicio
       WHERE "Id" = $1`,
      [servicioId]
    );
    if (serviceRes.rowCount === 0) {
      throw new AppError(`El servicio #${servicioId} no existe.`, 400);
    }
    const service = serviceRes.rows[0];
    if (!service.Activo) {
      throw new AppError(`El servicio "${service.Nombre}" está inactivo.`, 400);
    }

    const empRes = await client.query(
      `SELECT "Id", "Activo",
         CONCAT_WS(' ',
           NULLIF("PrimerNombre", ''),
           NULLIF("SegundoNombre", ''),
           NULLIF("PrimerApellido", ''),
           NULLIF("SegundoApellido", '')
         ) AS "NombreCompleto"
       FROM usuario
       WHERE "Id" = $1`,
      [empleadoId]
    );
    if (empRes.rowCount === 0) {
      throw new AppError(`El empleado #${empleadoId} no existe.`, 400);
    }
    const employee = empRes.rows[0];
    if (!employee.Activo) {
      throw new AppError(
        `El empleado "${employee.NombreCompleto}" está inactivo.`,
        400
      );
    }

    const skillCheck = await client.query(
      `SELECT 1 FROM empleado_servicio
       WHERE "EmpleadoId" = $1 AND "ServicioId" = $2`,
      [empleadoId, servicioId]
    );
    if (skillCheck.rowCount === 0) {
      throw new AppError(
        `${employee.NombreCompleto} no tiene asignado el servicio "${service.Nombre}".`,
        400,
        {
          field: 'empleadoId',
          code: 'employee_service_unassigned',
          empleadoId,
          servicioId,
        }
      );
    }

    const duracionAplicada =
      rawItem.duracionAplicada !== undefined && rawItem.duracionAplicada !== null
        ? parsePositiveInt(rawItem.duracionAplicada, 'duracionAplicada')
        : service.DuracionEstimada;

    const precioAplicado =
      rawItem.precioAplicado !== undefined && rawItem.precioAplicado !== null
        ? parsePositiveNumber(rawItem.precioAplicado, 'precioAplicado')
        : Number(service.Precio);

    const inicioPlanificado = new Date(cursor.getTime());
    const finPlanificado = new Date(
      cursor.getTime() + duracionAplicada * 60 * 1000
    );

    if (checkAvailability) {
      await validateEmployeeSlot(client, {
        empleadoId,
        servicioId,
        empleadoNombre: employee.NombreCompleto,
        inicio: inicioPlanificado,
        fin: finPlanificado,
        excludeCitaId,
      });
    }

    planned.push({
      servicioId,
      empleadoId,
      inicioPlanificado,
      finPlanificado,
      duracionAplicada,
      precioAplicado,
    });

    cursor = finPlanificado;
  }

  return planned;
}

export async function createAppointment(payload, userPermissions = []) {
  const clienteId = parsePositiveInt(payload.clienteId, 'clienteId');
  const startDate = parseAppointmentStart(payload, env.appTimezone);
  const estado =
    payload.estado !== undefined
      ? validateAppointmentStatus(payload.estado)
      : 'Programada';

  if (
    estado !== 'Programada' &&
    !userPermissions.includes('Cambiar estado cita')
  ) {
    throw new AppError(
      'No tienes permiso para asignar un estado distinto a Programada.',
      403
    );
  }

  const observaciones = optionalString(payload.observaciones, 'observaciones', {
    maxLength: 120,
    defaultValue: null,
  });

  const createdId = await withTransaction(async (client) => {
    const clientRes = await client.query(
      `SELECT "Id", "Activo" FROM cliente WHERE "Id" = $1`,
      [clienteId]
    );
    if (clientRes.rowCount === 0) {
      throw new AppError('Cliente no encontrado.', 400);
    }
    if (!clientRes.rows[0].Activo) {
      throw new AppError('El cliente seleccionado está inactivo.', 400);
    }

    const plannedItems = await buildPlannedServiceItems(
      client,
      startDate,
      payload.servicios,
      { checkAvailability: estado !== 'Cancelada' }
    );

    const citaRes = await client.query(
      `INSERT INTO cita (
         "ClienteId", "FechaCreacion", "FechaHoraInicio", "Estado",
         "Observaciones", "EstadoPago", "MontoPagado"
       )
       VALUES ($1, CURRENT_TIMESTAMP, $2, $3, $4, 'Sin pago', 0)
       RETURNING "Id"`,
      [clienteId, startDate.toISOString(), estado, observaciones]
    );
    const citaId = citaRes.rows[0].Id;

    for (const item of plannedItems) {
      await client.query(
        `INSERT INTO cita_servicio (
           "CitaId", "ServicioId", "EmpleadoId",
           "InicioPlanificado", "FinPlanificado",
           "DuracionAplicada", "PrecioAplicado"
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          citaId,
          item.servicioId,
          item.empleadoId,
          item.inicioPlanificado.toISOString(),
          item.finPlanificado.toISOString(),
          item.duracionAplicada,
          item.precioAplicado,
        ]
      );
    }

    if (estado === 'Atendida') {
      await client.query(
        `UPDATE cliente SET "Visitas" = "Visitas" + 1 WHERE "Id" = $1`,
        [clienteId]
      );
    }

    return citaId;
  });

  return getAppointmentById(createdId);
}

export async function updateAppointment(id, payload, userPermissions = []) {
  const citaId = parsePositiveInt(id, 'id');

  await withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT * FROM cita WHERE "Id" = $1 FOR UPDATE`,
      [citaId]
    );
    if (existingRes.rowCount === 0) {
      throw new AppError('Cita no encontrada.', 404);
    }
    const current = existingRes.rows[0];

    const clienteId =
      payload.clienteId !== undefined
        ? parsePositiveInt(payload.clienteId, 'clienteId')
        : current.ClienteId;

    if (clienteId !== current.ClienteId) {
      const clRes = await client.query(
        `SELECT "Id", "Activo" FROM cliente WHERE "Id" = $1`,
        [clienteId]
      );
      if (clRes.rowCount === 0 || !clRes.rows[0].Activo) {
        throw new AppError('Cliente inválido o inactivo.', 400);
      }
    }

    const startDate =
      payload.fechaHoraInicio !== undefined ||
      (payload.fecha !== undefined && payload.hora !== undefined)
        ? parseAppointmentStart(payload, env.appTimezone)
        : new Date(current.FechaHoraInicio);

    const estado =
      payload.estado !== undefined
        ? validateAppointmentStatus(payload.estado)
        : current.Estado;

    if (
      estado !== current.Estado &&
      !userPermissions.includes('Cambiar estado cita')
    ) {
      throw new AppError(
        'No tienes permiso para cambiar el estado de la cita.',
        403
      );
    }

    const observaciones =
      payload.observaciones !== undefined
        ? optionalString(payload.observaciones, 'observaciones', {
            maxLength: 120,
            defaultValue: null,
          })
        : current.Observaciones;

    let serviciosSource = payload.servicios;
    if (serviciosSource === undefined) {
      const currentItems = await client.query(
        `SELECT "ServicioId", "EmpleadoId", "DuracionAplicada", "PrecioAplicado"
         FROM cita_servicio
         WHERE "CitaId" = $1
         ORDER BY "InicioPlanificado", "Id"`,
        [citaId]
      );
      serviciosSource = currentItems.rows.map((item) => ({
        servicioId: item.ServicioId,
        empleadoId: item.EmpleadoId,
        duracionAplicada: item.DuracionAplicada,
        precioAplicado: Number(item.PrecioAplicado),
      }));
    }

    const plannedItems = await buildPlannedServiceItems(
      client,
      startDate,
      serviciosSource,
      {
        checkAvailability: estado !== 'Cancelada',
        excludeCitaId: citaId,
      }
    );

    await client.query(
      `UPDATE cita
       SET "ClienteId" = $1,
           "FechaHoraInicio" = $2,
           "Estado" = $3,
           "Observaciones" = $4
       WHERE "Id" = $5`,
      [clienteId, startDate.toISOString(), estado, observaciones, citaId]
    );

    await client.query(`DELETE FROM cita_servicio WHERE "CitaId" = $1`, [
      citaId,
    ]);

    for (const item of plannedItems) {
      await client.query(
        `INSERT INTO cita_servicio (
           "CitaId", "ServicioId", "EmpleadoId",
           "InicioPlanificado", "FinPlanificado",
           "DuracionAplicada", "PrecioAplicado"
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          citaId,
          item.servicioId,
          item.empleadoId,
          item.inicioPlanificado.toISOString(),
          item.finPlanificado.toISOString(),
          item.duracionAplicada,
          item.precioAplicado,
        ]
      );
    }

    // Sincronizar visitas si cambió de/hacia Atendida o cambió el cliente
    if (current.Estado === 'Atendida' && (estado !== 'Atendida' || clienteId !== current.ClienteId)) {
      await client.query(
        `UPDATE cliente SET "Visitas" = GREATEST("Visitas" - 1, 0) WHERE "Id" = $1`,
        [current.ClienteId]
      );
    }
    if (estado === 'Atendida' && (current.Estado !== 'Atendida' || clienteId !== current.ClienteId)) {
      await client.query(
        `UPDATE cliente SET "Visitas" = "Visitas" + 1 WHERE "Id" = $1`,
        [clienteId]
      );
    }
  });

  return getAppointmentById(citaId);
}

export async function updateAppointmentStatus(id, estadoInput) {
  const citaId = parsePositiveInt(id, 'id');
  const nextEstado = validateAppointmentStatus(estadoInput);

  await withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT * FROM cita WHERE "Id" = $1 FOR UPDATE`,
      [citaId]
    );
    if (existingRes.rowCount === 0) {
      throw new AppError('Cita no encontrada.', 404);
    }
    const current = existingRes.rows[0];

    if (current.Estado === 'Cancelada' && nextEstado !== 'Cancelada') {
      const itemsRes = await client.query(
        `SELECT cs."EmpleadoId", cs."ServicioId",
                cs."InicioPlanificado", cs."FinPlanificado",
                CONCAT_WS(' ',
                  NULLIF(u."PrimerNombre", ''),
                  NULLIF(u."SegundoNombre", ''),
                  NULLIF(u."PrimerApellido", ''),
                  NULLIF(u."SegundoApellido", '')
                ) AS "EmpleadoNombre"
         FROM cita_servicio cs
         INNER JOIN usuario u ON u."Id" = cs."EmpleadoId"
         WHERE cs."CitaId" = $1`,
        [citaId]
      );
      for (const item of itemsRes.rows) {
        await validateEmployeeSlot(client, {
          empleadoId: item.EmpleadoId,
          servicioId: item.ServicioId,
          empleadoNombre: item.EmpleadoNombre,
          inicio: new Date(item.InicioPlanificado),
          fin: new Date(item.FinPlanificado),
          excludeCitaId: citaId,
        });
      }
    }

    await client.query(`UPDATE cita SET "Estado" = $1 WHERE "Id" = $2`, [
      nextEstado,
      citaId,
    ]);

    if (current.Estado !== 'Atendida' && nextEstado === 'Atendida') {
      await client.query(
        `UPDATE cliente SET "Visitas" = "Visitas" + 1 WHERE "Id" = $1`,
        [current.ClienteId]
      );
    } else if (current.Estado === 'Atendida' && nextEstado !== 'Atendida') {
      await client.query(
        `UPDATE cliente SET "Visitas" = GREATEST("Visitas" - 1, 0) WHERE "Id" = $1`,
        [current.ClienteId]
      );
    }
  });

  return getAppointmentById(citaId);
}

export async function deleteAppointment(id) {
  const citaId = parsePositiveInt(id, 'id');

  await withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT "Id", "ClienteId", "Estado" FROM cita WHERE "Id" = $1 FOR UPDATE`,
      [citaId]
    );
    if (existingRes.rowCount === 0) {
      throw new AppError('Cita no encontrada.', 404);
    }
    const current = existingRes.rows[0];

    const pagoCheck = await client.query(
      `SELECT 1 FROM pago WHERE "CitaId" = $1 LIMIT 1`,
      [citaId]
    );
    if (pagoCheck.rowCount > 0) {
      throw new AppError(
        'No se puede eliminar una cita que ya tiene pagos o abonos registrados.',
        409
      );
    }

    await client.query(`DELETE FROM cita_servicio WHERE "CitaId" = $1`, [
      citaId,
    ]);
    await client.query(`DELETE FROM cita WHERE "Id" = $1`, [citaId]);

    if (current.Estado === 'Atendida') {
      await client.query(
        `UPDATE cliente SET "Visitas" = GREATEST("Visitas" - 1, 0) WHERE "Id" = $1`,
        [current.ClienteId]
      );
    }
  });
}
