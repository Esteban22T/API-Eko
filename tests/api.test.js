import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizeAll, authorizeAny } from '../src/middlewares/auth.middleware.js';
import { AppError } from '../src/utils/app-error.js';
import {
  getZonedParts,
  parseAppointmentStart,
  timeStringToMinutes,
  zonedLocalToDate,
} from '../src/utils/datetime.js';
import {
  normalizeTime,
  parsePositiveInt,
  validateEmail,
  validatePhone,
} from '../src/utils/validators.js';

test('zonedLocalToDate y getZonedParts convierten correctamente en America/Bogota', () => {
  const date = zonedLocalToDate('2026-12-07', '09:30:00', 'America/Bogota');
  const parts = getZonedParts(date, 'America/Bogota');
  assert.equal(parts.dateStr, '2026-12-07');
  assert.equal(parts.timeStr, '09:30:00');
  assert.equal(parts.weekday, 1); // Lunes
});

test('parseAppointmentStart soporta fecha + hora y fechaHoraInicio ISO', () => {
  const fromParts = parseAppointmentStart(
    { fecha: '2026-12-08', hora: '14:15' },
    'America/Bogota'
  );
  const parts = getZonedParts(fromParts, 'America/Bogota');
  assert.equal(parts.dateStr, '2026-12-08');
  assert.equal(parts.timeStr, '14:15:00');

  const fromIso = parseAppointmentStart(
    { fechaHoraInicio: '2026-12-08T14:15:00-05:00' },
    'America/Bogota'
  );
  assert.equal(fromIso.getTime(), fromParts.getTime());
});

test('validadores validan correos, teléfonos, tiempos y enteros positivos', () => {
  assert.equal(validateEmail('  ADMIN@Gmail.com '), 'admin@gmail.com');
  assert.throws(() => validateEmail('no-valido'), AppError);

  assert.equal(validatePhone('3104567890'), '3104567890');
  assert.throws(() => validatePhone('123'), AppError);

  assert.equal(normalizeTime('8:05'), '08:05:00');
  assert.equal(timeStringToMinutes('08:30:00'), 510);

  assert.equal(parsePositiveInt('42'), 42);
  assert.throws(() => parsePositiveInt(0), AppError);
});

test('middlewares authorizeAny y authorizeAll validan permisos correctamente', () => {
  const req = { user: { permisos: ['Ver citas', 'Crear citas'] } };

  let calledWith = null;
  authorizeAny('Crear citas', 'Editar citas')(req, {}, (err) => {
    calledWith = err ?? 'ok';
  });
  assert.equal(calledWith, 'ok');

  authorizeAny('Eliminar roles')(req, {}, (err) => {
    calledWith = err;
  });
  assert.ok(calledWith instanceof AppError);
  assert.equal(calledWith.statusCode, 403);

  authorizeAll('Ver citas', 'Editar citas')(req, {}, (err) => {
    calledWith = err;
  });
  assert.ok(calledWith instanceof AppError);
  assert.equal(calledWith.statusCode, 403);
});
