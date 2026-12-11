import { env } from '../config/env.js';
import { AppError } from './app-error.js';

const WEEKDAY_MAP = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function getZonedParts(dateInput, timeZone = env.appTimezone) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('Fecha inválida.', 400);
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    timeStr: `${parts.hour}:${parts.minute}:${parts.second}`,
    weekday: WEEKDAY_MAP[parts.weekday] || 1,
  };
}

function getTimeZoneOffsetMs(utcDate, timeZone) {
  const parts = getZonedParts(utcDate, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  return asUtc - utcDate.getTime();
}

export function zonedLocalToDate(
  dateStr,
  timeStr = '00:00:00',
  timeZone = env.appTimezone
) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr).trim());
  if (!dateMatch) {
    throw new AppError('Formato de fecha inválido. Usa YYYY-MM-DD.', 400);
  }

  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    String(timeStr).trim()
  );
  if (!timeMatch) {
    throw new AppError('Formato de hora inválido. Usa HH:mm o HH:mm:ss.', 400);
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] || 0);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new AppError('Fecha fuera de rango.', 400);
  }
  if (hour > 23 || minute > 59 || second > 59) {
    throw new AppError('Hora fuera de rango.', 400);
  }

  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const offset1 = getTimeZoneOffsetMs(utcGuess, timeZone);
  const candidate = new Date(utcGuess.getTime() - offset1);
  const offset2 = getTimeZoneOffsetMs(candidate, timeZone);

  if (offset1 !== offset2) {
    return new Date(utcGuess.getTime() - offset2);
  }
  return candidate;
}

export function parseAppointmentStart(
  { fechaHoraInicio, fecha, hora },
  timeZone = env.appTimezone
) {
  if (fechaHoraInicio) {
    const raw = String(fechaHoraInicio).trim();
    const hasExplicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    if (hasExplicitOffset) {
      const parsed = new Date(raw);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError('fechaHoraInicio inválida.', 400);
      }
      return parsed;
    }

    const localMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(raw);
    if (localMatch) {
      return zonedLocalToDate(localMatch[1], localMatch[2], timeZone);
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError('fechaHoraInicio inválida.', 400);
    }
    return parsed;
  }

  if (fecha && hora) {
    return zonedLocalToDate(fecha, hora, timeZone);
  }

  throw new AppError(
    'Debes enviar fechaHoraInicio o los campos fecha y hora.',
    400
  );
}

export function timeStringToMinutes(timeStr) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(timeStr).trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}
