import { AppError } from './app-error.js';

export function parsePositiveInt(value, fieldName = 'id') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(
      `El campo ${fieldName} debe ser un entero positivo.`,
      400,
      { field: fieldName }
    );
  }
  return num;
}

export function parseNonNegativeNumber(value, fieldName) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(
      `El campo ${fieldName} debe ser un número mayor o igual a 0.`,
      400,
      { field: fieldName }
    );
  }
  return Number(num.toFixed(2));
}

export function parsePositiveNumber(value, fieldName) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError(
      `El campo ${fieldName} debe ser un número mayor a 0.`,
      400,
      { field: fieldName }
    );
  }
  return Number(num.toFixed(2));
}

export function requireString(value, fieldName, { maxLength } = {}) {
  if (value === undefined || value === null) {
    throw new AppError(`El campo ${fieldName} es obligatorio.`, 400, {
      field: fieldName,
    });
  }
  const text = String(value).trim();
  if (!text) {
    throw new AppError(`El campo ${fieldName} es obligatorio.`, 400, {
      field: fieldName,
    });
  }
  if (maxLength && text.length > maxLength) {
    throw new AppError(
      `El campo ${fieldName} no puede superar ${maxLength} caracteres.`,
      400,
      { field: fieldName }
    );
  }
  return text;
}

export function optionalString(value, fieldName, { maxLength, defaultValue = null } = {}) {
  if (value === undefined || value === null) return defaultValue;
  const text = String(value).trim();
  if (maxLength && text.length > maxLength) {
    throw new AppError(
      `El campo ${fieldName} no puede superar ${maxLength} caracteres.`,
      400,
      { field: fieldName }
    );
  }
  return text;
}

export function validateEmail(email, { required = true } = {}) {
  if (email === undefined || email === null || String(email).trim() === '') {
    if (required) {
      throw new AppError('El correo electrónico es obligatorio.', 400, {
        field: 'email',
      });
    }
    return null;
  }
  const normalized = String(email).trim().toLowerCase();
  if (normalized.length > 80) {
    throw new AppError('El correo no puede superar 80 caracteres.', 400, {
      field: 'email',
    });
  }
  if (!/^\S+@\S+\.\S+$/.test(normalized)) {
    throw new AppError('El formato del correo electrónico no es válido.', 400, {
      field: 'email',
    });
  }
  return normalized;
}

export function validatePhone(phone) {
  const cleaned = requireString(phone, 'telefono', { maxLength: 15 });
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    throw new AppError(
      'El teléfono debe tener entre 7 y 15 dígitos.',
      400,
      { field: 'telefono' }
    );
  }
  return cleaned;
}

export function normalizeTime(value, fieldName = 'hora') {
  const text = requireString(value, fieldName);
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) {
    throw new AppError(
      `El campo ${fieldName} debe tener formato HH:mm o HH:mm:ss.`,
      400,
      { field: fieldName }
    );
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = Number(match[3] || 0);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    throw new AppError(`El campo ${fieldName} contiene una hora inválida.`, 400, {
      field: fieldName,
    });
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function parseIntArray(values, fieldName) {
  if (!Array.isArray(values)) {
    throw new AppError(`El campo ${fieldName} debe ser un arreglo de IDs.`, 400, {
      field: fieldName,
    });
  }
  const unique = new Set();
  for (const item of values) {
    unique.add(parsePositiveInt(item, fieldName));
  }
  return [...unique];
}

export function parseBoolean(value, fieldName = 'activo') {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1 || value === '1') return true;
  if (value === 'false' || value === 0 || value === '0') return false;
  throw new AppError(`El campo ${fieldName} debe ser booleano.`, 400, {
    field: fieldName,
  });
}
