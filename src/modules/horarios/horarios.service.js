import { query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import {
  getZonedParts,
  timeStringToMinutes,
  zonedLocalToDate,
} from '../../utils/datetime.js';
import {
  normalizeTime,
  parseBoolean,
  parsePositiveInt,
} from '../../utils/validators.js';

const DAY_NAMES = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo',
};

function validateDayOfWeek(value) {
  const day = Number(value);
  if (!Number.isInteger(day) || day < 1 || day > 7) {
    throw new AppError(
      'diaSemana debe ser un entero entre 1 (Lunes) y 7 (Domingo).',
      400
    );
  }
  return day;
}

function formatShift(row) {
  const horaInicio = String(row.HoraInicio).slice(0, 5);
  const horaFin = String(row.HoraFin).slice(0, 5);
  return {
    id: row.Id,
    empleadoId: row.EmpleadoId,
    empleadoNombre: row.EmpleadoNombre || undefined,
    diaSemana: row.DiaSemana,
    diaNombre: DAY_NAMES[row.DiaSemana] || '',
    horaInicio,
    horaFin,
    activo: row.Activo,
  };
}

export async function listSchedules({ empleadoId, diaSemana, activo } = {}) {
  const conditions = [];
  const params = [];

  if (empleadoId !== undefined && empleadoId !== '') {
    params.push(parsePositiveInt(empleadoId, 'empleadoId'));
    conditions.push(`h."EmpleadoId" = $${params.length}`);
  }
  if (diaSemana !== undefined && diaSemana !== '') {
    params.push(validateDayOfWeek(diaSemana));
    conditions.push(`h."DiaSemana" = $${params.length}`);
  }
  if (activo !== undefined && activo !== '') {
    params.push(parseBoolean(activo, 'activo'));
    conditions.push(`h."Activo" = $${params.length}`);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT
       h."Id",
       h."EmpleadoId",
       h."DiaSemana",
       h."HoraInicio",
       h."HoraFin",
       h."Activo",
       CONCAT_WS(' ',
         NULLIF(u."PrimerNombre", ''),
         NULLIF(u."SegundoNombre", ''),
         NULLIF(u."PrimerApellido", ''),
         NULLIF(u."SegundoApellido", '')
       ) AS "EmpleadoNombre",
       u."Activo" AS "EmpleadoActivo"
     FROM horario_empleado h
     INNER JOIN usuario u ON u."Id" = h."EmpleadoId"
     ${whereClause}
     ORDER BY h."EmpleadoId", h."DiaSemana", h."HoraInicio"`,
    params
  );

  const horarios = res.rows.map(formatShift);

  const groupedMap = new Map();
  for (const row of res.rows) {
    if (!groupedMap.has(row.EmpleadoId)) {
      groupedMap.set(row.EmpleadoId, {
        empleadoId: row.EmpleadoId,
        empleadoNombre: row.EmpleadoNombre,
        empleadoActivo: row.EmpleadoActivo,
        turnos: [],
      });
    }
    groupedMap.get(row.EmpleadoId).turnos.push(formatShift(row));
  }

  return {
    horarios,
    porEmpleado: [...groupedMap.values()],
  };
}

export async function getEmployeeSchedule(empleadoIdInput) {
  const empleadoId = parsePositiveInt(empleadoIdInput, 'empleadoId');
  const userRes = await query(
    `SELECT "Id",
       CONCAT_WS(' ',
         NULLIF("PrimerNombre", ''),
         NULLIF("SegundoNombre", ''),
         NULLIF("PrimerApellido", ''),
         NULLIF("SegundoApellido", '')
       ) AS "NombreCompleto",
       "Activo"
     FROM usuario
     WHERE "Id" = $1`,
    [empleadoId]
  );

  if (userRes.rowCount === 0) {
    throw new AppError('Empleado no encontrado.', 404);
  }

  const shiftsRes = await query(
    `SELECT "Id", "EmpleadoId", "DiaSemana", "HoraInicio", "HoraFin", "Activo"
     FROM horario_empleado
     WHERE "EmpleadoId" = $1
     ORDER BY "DiaSemana", "HoraInicio"`,
    [empleadoId]
  );

  return {
    empleadoId,
    empleadoNombre: userRes.rows[0].NombreCompleto,
    empleadoActivo: userRes.rows[0].Activo,
    turnos: shiftsRes.rows.map(formatShift),
  };
}

export async function replaceEmployeeSchedule(empleadoIdInput, payload) {
  const empleadoId = parsePositiveInt(empleadoIdInput, 'empleadoId');
  const turnosInput = payload.turnos ?? payload.shifts;
  if (!Array.isArray(turnosInput)) {
    throw new AppError('Debes enviar un arreglo en turnos.', 400);
  }

  const seenDays = new Set();
  const normalizedShifts = turnosInput.map((item) => {
    const diaSemana = validateDayOfWeek(item.diaSemana);
    if (seenDays.has(diaSemana)) {
      throw new AppError(
        `El día ${DAY_NAMES[diaSemana]} está repetido en el horario.`,
        400
      );
    }
    seenDays.add(diaSemana);

    const horaInicio = normalizeTime(item.horaInicio, 'horaInicio');
    const horaFin = normalizeTime(item.horaFin, 'horaFin');
    if (timeStringToMinutes(horaInicio) >= timeStringToMinutes(horaFin)) {
      throw new AppError(
        `La hora de fin debe ser mayor a la hora de inicio en ${DAY_NAMES[diaSemana]}.`,
        400
      );
    }
    const activo =
      item.activo !== undefined ? parseBoolean(item.activo, 'activo') : true;

    return { diaSemana, horaInicio, horaFin, activo };
  });

  await withTransaction(async (client) => {
    const empRes = await client.query(
      `SELECT "Id" FROM usuario WHERE "Id" = $1`,
      [empleadoId]
    );
    if (empRes.rowCount === 0) {
      throw new AppError('Empleado no encontrado.', 404);
    }

    await client.query(
      `DELETE FROM horario_empleado WHERE "EmpleadoId" = $1`,
      [empleadoId]
    );

    for (const shift of normalizedShifts) {
      await client.query(
        `INSERT INTO horario_empleado ("EmpleadoId", "DiaSemana", "HoraInicio", "HoraFin", "Activo")
         VALUES ($1, $2, $3::time, $4::time, $5)`,
        [
          empleadoId,
          shift.diaSemana,
          shift.horaInicio,
          shift.horaFin,
          shift.activo,
        ]
      );
    }
  });

  return getEmployeeSchedule(empleadoId);
}

export async function createScheduleShift(payload) {
  const empleadoId = parsePositiveInt(payload.empleadoId, 'empleadoId');
  const diaSemana = validateDayOfWeek(payload.diaSemana);
  const horaInicio = normalizeTime(payload.horaInicio, 'horaInicio');
  const horaFin = normalizeTime(payload.horaFin, 'horaFin');
  const activo =
    payload.activo !== undefined ? parseBoolean(payload.activo, 'activo') : true;

  if (timeStringToMinutes(horaInicio) >= timeStringToMinutes(horaFin)) {
    throw new AppError(
      'La hora de fin debe ser mayor a la hora de inicio.',
      400
    );
  }

  const empRes = await query(`SELECT "Id" FROM usuario WHERE "Id" = $1`, [
    empleadoId,
  ]);
  if (empRes.rowCount === 0) {
    throw new AppError('Empleado no encontrado.', 404);
  }

  const overlap = await query(
    `SELECT "Id"
     FROM horario_empleado
     WHERE "EmpleadoId" = $1
       AND "DiaSemana" = $2
       AND "HoraInicio" < $4::time
       AND "HoraFin" > $3::time`,
    [empleadoId, diaSemana, horaInicio, horaFin]
  );
  if (overlap.rowCount > 0) {
    throw new AppError(
      'Ya existe un turno que se cruza para ese empleado en ese día.',
      409
    );
  }

  const insertRes = await query(
    `INSERT INTO horario_empleado ("EmpleadoId", "DiaSemana", "HoraInicio", "HoraFin", "Activo")
     VALUES ($1, $2, $3::time, $4::time, $5)
     RETURNING "Id", "EmpleadoId", "DiaSemana", "HoraInicio", "HoraFin", "Activo"`,
    [empleadoId, diaSemana, horaInicio, horaFin, activo]
  );

  return formatShift(insertRes.rows[0]);
}

export async function updateScheduleShift(id, payload) {
  const shiftId = parsePositiveInt(id, 'id');
  const existing = await query(
    `SELECT * FROM horario_empleado WHERE "Id" = $1`,
    [shiftId]
  );
  if (existing.rowCount === 0) {
    throw new AppError('Turno de horario no encontrado.', 404);
  }
  const current = existing.rows[0];

  const diaSemana =
    payload.diaSemana !== undefined
      ? validateDayOfWeek(payload.diaSemana)
      : current.DiaSemana;
  const horaInicio =
    payload.horaInicio !== undefined
      ? normalizeTime(payload.horaInicio, 'horaInicio')
      : String(current.HoraInicio);
  const horaFin =
    payload.horaFin !== undefined
      ? normalizeTime(payload.horaFin, 'horaFin')
      : String(current.HoraFin);
  const activo =
    payload.activo !== undefined
      ? parseBoolean(payload.activo, 'activo')
      : current.Activo;

  if (timeStringToMinutes(horaInicio) >= timeStringToMinutes(horaFin)) {
    throw new AppError(
      'La hora de fin debe ser mayor a la hora de inicio.',
      400
    );
  }

  const overlap = await query(
    `SELECT "Id"
     FROM horario_empleado
     WHERE "EmpleadoId" = $1
       AND "DiaSemana" = $2
       AND "Id" <> $3
       AND "HoraInicio" < $5::time
       AND "HoraFin" > $4::time`,
    [current.EmpleadoId, diaSemana, shiftId, horaInicio, horaFin]
  );
  if (overlap.rowCount > 0) {
    throw new AppError(
      'El turno se cruza con otro horario registrado para ese empleado.',
      409
    );
  }

  const res = await query(
    `UPDATE horario_empleado
     SET "DiaSemana" = $1,
         "HoraInicio" = $2::time,
         "HoraFin" = $3::time,
         "Activo" = $4
     WHERE "Id" = $5
     RETURNING "Id", "EmpleadoId", "DiaSemana", "HoraInicio", "HoraFin", "Activo"`,
    [diaSemana, horaInicio, horaFin, activo, shiftId]
  );

  return formatShift(res.rows[0]);
}

export async function updateScheduleShiftStatus(id, activo) {
  const shiftId = parsePositiveInt(id, 'id');
  const nextActive = parseBoolean(activo, 'activo');

  const res = await query(
    `UPDATE horario_empleado
     SET "Activo" = $1
     WHERE "Id" = $2
     RETURNING "Id", "EmpleadoId", "DiaSemana", "HoraInicio", "HoraFin", "Activo"`,
    [nextActive, shiftId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Turno de horario no encontrado.', 404);
  }
  return formatShift(res.rows[0]);
}

export async function deleteScheduleShift(id) {
  const shiftId = parsePositiveInt(id, 'id');
  const res = await query(
    `DELETE FROM horario_empleado WHERE "Id" = $1 RETURNING "Id"`,
    [shiftId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Turno de horario no encontrado.', 404);
  }
}

export async function getAvailability({ fecha, empleadoId, servicioId } = {}) {
  if (!fecha) {
    throw new AppError('El parámetro fecha (YYYY-MM-DD) es obligatorio.', 400);
  }

  const dayStart = zonedLocalToDate(fecha, '00:00:00', env.appTimezone);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const { weekday } = getZonedParts(dayStart, env.appTimezone);

  const conditions = [`h."DiaSemana" = $1`, `h."Activo" = true`, `u."Activo" = true`];
  const params = [weekday];

  if (empleadoId !== undefined && empleadoId !== '') {
    params.push(parsePositiveInt(empleadoId, 'empleadoId'));
    conditions.push(`h."EmpleadoId" = $${params.length}`);
  }

  if (servicioId !== undefined && servicioId !== '') {
    params.push(parsePositiveInt(servicioId, 'servicioId'));
    conditions.push(
      `EXISTS (
         SELECT 1 FROM empleado_servicio es
         WHERE es."EmpleadoId" = h."EmpleadoId" AND es."ServicioId" = $${params.length}
       )`
    );
  }

  const shiftsRes = await query(
    `SELECT
       h."Id",
       h."EmpleadoId",
       h."DiaSemana",
       h."HoraInicio",
       h."HoraFin",
       CONCAT_WS(' ',
         NULLIF(u."PrimerNombre", ''),
         NULLIF(u."SegundoNombre", ''),
         NULLIF(u."PrimerApellido", ''),
         NULLIF(u."SegundoApellido", '')
       ) AS "EmpleadoNombre"
     FROM horario_empleado h
     INNER JOIN usuario u ON u."Id" = h."EmpleadoId"
     WHERE ${conditions.join(' AND ')}
     ORDER BY u."PrimerNombre", h."HoraInicio"`,
    params
  );

  const bookedRes = await query(
    `SELECT
       cs."EmpleadoId",
       cs."CitaId",
       cs."InicioPlanificado",
       cs."FinPlanificado",
       s."Nombre" AS "ServicioNombre"
     FROM cita_servicio cs
     INNER JOIN cita c ON c."Id" = cs."CitaId"
     INNER JOIN servicio s ON s."Id" = cs."ServicioId"
     WHERE c."Estado" <> 'Cancelada'
       AND cs."InicioPlanificado" < $2
       AND cs."FinPlanificado" > $1
     ORDER BY cs."InicioPlanificado"`,
    [dayStart.toISOString(), dayEnd.toISOString()]
  );

  const bookedByEmployee = new Map();
  for (const row of bookedRes.rows) {
    if (!bookedByEmployee.has(row.EmpleadoId)) {
      bookedByEmployee.set(row.EmpleadoId, []);
    }
    const startLocal = getZonedParts(row.InicioPlanificado, env.appTimezone);
    const endLocal = getZonedParts(row.FinPlanificado, env.appTimezone);
    bookedByEmployee.get(row.EmpleadoId).push({
      citaId: row.CitaId,
      servicio: row.ServicioNombre,
      inicio: row.InicioPlanificado,
      fin: row.FinPlanificado,
      horaInicio: startLocal.timeStr.slice(0, 5),
      horaFin: endLocal.timeStr.slice(0, 5),
    });
  }

  return {
    fecha,
    diaSemana: weekday,
    diaNombre: DAY_NAMES[weekday],
    zonaHoraria: env.appTimezone,
    disponibilidad: shiftsRes.rows.map((shift) => ({
      empleadoId: shift.EmpleadoId,
      empleadoNombre: shift.EmpleadoNombre,
      horarioInicio: String(shift.HoraInicio).slice(0, 5),
      horarioFin: String(shift.HoraFin).slice(0, 5),
      bloquesOcupados: bookedByEmployee.get(shift.EmpleadoId) || [],
    })),
  };
}
