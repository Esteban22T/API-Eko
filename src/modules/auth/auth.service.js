import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { loadAuthenticatedUserContext } from '../../middlewares/auth.middleware.js';
import { AppError } from '../../utils/app-error.js';
import {
  isMailConfigured,
  sendPasswordResetCode,
} from '../../services/mail.service.js';
import {
  optionalString,
  requireString,
  validateEmail,
  validatePhone,
} from '../../utils/validators.js';
import { createPasswordResetService } from './password-reset.service.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 15;
const MAX_ACCESS_HISTORY = 20;

function parseAccessHistory(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildUpdatedHistory(raw, entry) {
  const current = parseAccessHistory(raw);
  return JSON.stringify([entry, ...current].slice(0, MAX_ACCESS_HISTORY));
}

async function recordLoginFailure(email, { ip, userAgent } = {}) {
  await query(
    `INSERT INTO auth_login_attempts ("Email", "FailedAttempts", "LockedUntil", "UpdatedAt")
     VALUES ($1, 1, NULL, CURRENT_TIMESTAMP)
     ON CONFLICT ("Email") DO UPDATE SET
       "FailedAttempts" = CASE
         WHEN auth_login_attempts."LockedUntil" IS NOT NULL
              AND auth_login_attempts."LockedUntil" <= CURRENT_TIMESTAMP
           THEN 1
         ELSE auth_login_attempts."FailedAttempts" + 1
       END,
       "LockedUntil" = CASE
         WHEN (
           CASE
             WHEN auth_login_attempts."LockedUntil" IS NOT NULL
                  AND auth_login_attempts."LockedUntil" <= CURRENT_TIMESTAMP
               THEN 1
             ELSE auth_login_attempts."FailedAttempts" + 1
           END
         ) >= $2
           THEN CURRENT_TIMESTAMP + ($3 || ' minutes')::interval
         ELSE NULL
       END,
       "UpdatedAt" = CURRENT_TIMESTAMP`,
    [email, MAX_FAILED_ATTEMPTS, String(LOCK_DURATION_MINUTES)]
  );

  // Registrar intento fallido si el usuario existe
  const userRow = await query(
    `SELECT "Id", "HistorialAcceso" FROM usuario WHERE LOWER("Email") = $1`,
    [email]
  );
  if (userRow.rowCount > 0) {
    const history = buildUpdatedHistory(userRow.rows[0].HistorialAcceso, {
      evento: 'Intento de inicio de sesión',
      fecha: new Date().toISOString(),
      ip: ip || null,
      dispositivo: userAgent || null,
      resultado: 'Fallido',
    });
    await query(
      `UPDATE usuario SET "HistorialAcceso" = $1 WHERE "Id" = $2`,
      [history, userRow.rows[0].Id]
    );
  }
}

export async function login({ email, password }, meta = {}) {
  const normalizedEmail = validateEmail(email);
  const rawPassword = requireString(password, 'password');

  const lockCheck = await query(
    `SELECT "FailedAttempts", "LockedUntil"
     FROM auth_login_attempts
     WHERE "Email" = $1`,
    [normalizedEmail]
  );

  if (lockCheck.rowCount > 0 && lockCheck.rows[0].LockedUntil) {
    const lockedUntil = new Date(lockCheck.rows[0].LockedUntil);
    if (lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil(
        (lockedUntil.getTime() - Date.now()) / 60000
      );
      throw new AppError(
        `Cuenta bloqueada temporalmente por intentos fallidos. Intenta de nuevo en ${remainingMinutes} minuto(s).`,
        429
      );
    }
  }

  const userRes = await query(
    `SELECT "Id", "Email", "Password", "Activo", "HistorialAcceso"
     FROM usuario
     WHERE LOWER("Email") = $1`,
    [normalizedEmail]
  );

  if (userRes.rowCount === 0) {
    await recordLoginFailure(normalizedEmail, meta);
    throw new AppError('Correo o contraseña incorrectos.', 401);
  }

  const user = userRes.rows[0];

  if (!user.Activo) {
    throw new AppError(
      'No existe un usuario activo con ese correo o la cuenta está inactiva.',
      403
    );
  }

  const isPasswordValid = await bcrypt.compare(rawPassword, user.Password);
  if (!isPasswordValid) {
    await recordLoginFailure(normalizedEmail, meta);
    throw new AppError('Correo o contraseña incorrectos.', 401);
  }

  const nextHistory = buildUpdatedHistory(user.HistorialAcceso, {
    evento: 'Inicio de sesión',
    fecha: new Date().toISOString(),
    ip: meta.ip || null,
    dispositivo: meta.userAgent || null,
    resultado: 'Exitoso',
  });

  await withTransaction(async (client) => {
    await client.query(
      `DELETE FROM auth_login_attempts WHERE "Email" = $1`,
      [normalizedEmail]
    );
    await client.query(
      `UPDATE usuario
       SET "UltimoAcceso" = CURRENT_TIMESTAMP,
           "HistorialAcceso" = $1
       WHERE "Id" = $2`,
      [nextHistory, user.Id]
    );
  });

  const userContext = await loadAuthenticatedUserContext(user.Id);
  const specialtiesRes = await query(
    `SELECT e."Id", e."Nombre"
     FROM usuario_especialidad ue
     INNER JOIN especialidad e ON e."Id" = ue."EspecialidadId"
     WHERE ue."UsuarioId" = $1
     ORDER BY e."Nombre"`,
    [user.Id]
  );

  const token = jwt.sign(
    { sub: user.Id, email: user.Email },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return {
    token,
    usuario: {
      ...userContext,
      historialAcceso: parseAccessHistory(userContext.historialAcceso),
      especialidades: specialtiesRes.rows.map((e) => ({
        id: e.Id,
        nombre: e.Nombre,
      })),
    },
  };
}

export async function getProfile(userId) {
  const userContext = await loadAuthenticatedUserContext(userId);
  if (!userContext) {
    throw new AppError('Usuario no encontrado.', 404);
  }

  const specialtiesRes = await query(
    `SELECT e."Id", e."Nombre"
     FROM usuario_especialidad ue
     INNER JOIN especialidad e ON e."Id" = ue."EspecialidadId"
     WHERE ue."UsuarioId" = $1
     ORDER BY e."Nombre"`,
    [userId]
  );

  return {
    ...userContext,
    historialAcceso: parseAccessHistory(userContext.historialAcceso),
    especialidades: specialtiesRes.rows.map((e) => ({
      id: e.Id,
      nombre: e.Nombre,
    })),
  };
}

export async function updateProfile(userId, payload) {
  const currentRes = await query(
    `SELECT * FROM usuario WHERE "Id" = $1`,
    [userId]
  );
  if (currentRes.rowCount === 0) {
    throw new AppError('Usuario no encontrado.', 404);
  }
  const current = currentRes.rows[0];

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

  const duplicateEmail = await query(
    `SELECT "Id" FROM usuario WHERE LOWER("Email") = $1 AND "Id" <> $2`,
    [email.toLowerCase(), userId]
  );
  if (duplicateEmail.rowCount > 0) {
    throw new AppError('Ese correo ya está registrado por otro usuario.', 409);
  }

  await query(
    `UPDATE usuario
     SET "PrimerNombre" = $1,
         "SegundoNombre" = $2,
         "PrimerApellido" = $3,
         "SegundoApellido" = $4,
         "Telefono" = $5,
         "Email" = $6,
         "Documento" = $7,
         "TipoDocumento" = $8
     WHERE "Id" = $9`,
    [
      primerNombre,
      segundoNombre,
      primerApellido,
      segundoApellido,
      telefono,
      email,
      documento,
      tipoDocumento,
      userId,
    ]
  );

  return getProfile(userId);
}

export async function changePassword(userId, payload, meta = {}) {
  const currentPassword =
    payload.currentPassword ?? payload.passwordActual ?? '';
  const newPassword = payload.newPassword ?? payload.passwordNueva ?? '';
  const confirmPassword =
    payload.confirmPassword ?? payload.confirmarPassword;

  requireString(currentPassword, 'currentPassword');
  requireString(newPassword, 'newPassword');

  if (String(newPassword).length < 6) {
    throw new AppError(
      'La nueva contraseña debe tener al menos 6 caracteres.',
      400
    );
  }

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw new AppError('La confirmación de contraseña no coincide.', 400);
  }

  const userRes = await query(
    `SELECT "Id", "Password", "HistorialAcceso" FROM usuario WHERE "Id" = $1`,
    [userId]
  );
  if (userRes.rowCount === 0) {
    throw new AppError('Usuario no encontrado.', 404);
  }

  const user = userRes.rows[0];
  const matches = await bcrypt.compare(String(currentPassword), user.Password);
  if (!matches) {
    throw new AppError('La contraseña actual es incorrecta.', 400);
  }

  const hashed = await bcrypt.hash(String(newPassword), 12);
  const nextHistory = buildUpdatedHistory(user.HistorialAcceso, {
    evento: 'Cambio de contraseña',
    fecha: new Date().toISOString(),
    ip: meta.ip || null,
    dispositivo: meta.userAgent || null,
    resultado: 'Exitoso',
  });

  await query(
    `UPDATE usuario
     SET "Password" = $1,
         "HistorialAcceso" = $2
     WHERE "Id" = $3`,
    [hashed, nextHistory, userId]
  );
}

const passwordResetService = createPasswordResetService({
  query,
  withTransaction,
  sendCode: sendPasswordResetCode,
  isMailConfigured,
  exposeCodeInDevelopment: env.devExposeResetCode,
  nodeEnv: env.nodeEnv,
});

export const requestPasswordReset =
  passwordResetService.requestPasswordReset;
export const resetPassword = passwordResetService.resetPassword;
