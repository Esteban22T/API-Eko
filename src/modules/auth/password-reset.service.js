import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { AppError } from '../../utils/app-error.js';
import {
  requireString,
  validateEmail,
} from '../../utils/validators.js';

const RESET_CODE_TTL_MINUTES = 15;
const REQUEST_COOLDOWN_SECONDS = 60;
const GENERIC_RESET_MESSAGE =
  'Si el correo existe y está activo, recibirás un código de restablecimiento.';

function hashCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function parseHistory(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildHistory(raw, entry) {
  return JSON.stringify([entry, ...parseHistory(raw)].slice(0, 20));
}

export function createPasswordResetService({
  query,
  withTransaction,
  sendCode,
  isMailConfigured,
  exposeCodeInDevelopment,
  nodeEnv,
  randomInt = crypto.randomInt,
  hashPassword = (password) => bcrypt.hash(password, 12),
  now = () => new Date(),
}) {
  async function requestPasswordReset(email) {
    const normalizedEmail = validateEmail(email);
    const userRes = await query(
      `SELECT "Id", "Activo" FROM usuario WHERE LOWER("Email") = $1`,
      [normalizedEmail]
    );

    if (userRes.rowCount === 0 || !userRes.rows[0].Activo) {
      return { message: GENERIC_RESET_MESSAGE };
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashCode(code);
    const userId = userRes.rows[0].Id;

    const request = await withTransaction(async (client) => {
      const lockedUser = await client.query(
        `SELECT "Id", "Activo"
         FROM usuario
         WHERE "Id" = $1
         FOR UPDATE`,
        [userId]
      );

      if (lockedUser.rowCount === 0 || !lockedUser.rows[0].Activo) {
        return { shouldSend: false };
      }

      const latestRes = await client.query(
        `SELECT "CreatedAt"
         FROM password_reset_tokens
         WHERE "UsuarioId" = $1 AND "UsedAt" IS NULL
         ORDER BY "CreatedAt" DESC
         LIMIT 1`,
        [userId]
      );

      if (latestRes.rowCount > 0) {
        const elapsedSeconds =
          (now().getTime() - new Date(latestRes.rows[0].CreatedAt).getTime()) /
          1000;
        if (elapsedSeconds < REQUEST_COOLDOWN_SECONDS) {
          return { shouldSend: false };
        }
      }

      await client.query(
        `UPDATE password_reset_tokens
         SET "UsedAt" = CURRENT_TIMESTAMP
         WHERE "UsuarioId" = $1 AND "UsedAt" IS NULL`,
        [userId]
      );
      await client.query(
        `INSERT INTO password_reset_tokens ("TokenHash", "UsuarioId", "ExpiresAt")
         VALUES ($1, $2, CURRENT_TIMESTAMP + ($3 || ' minutes')::interval)`,
        [codeHash, userId, String(RESET_CODE_TTL_MINUTES)]
      );

      return { shouldSend: true };
    });

    if (!request.shouldSend) {
      return { message: GENERIC_RESET_MESSAGE };
    }

    if (isMailConfigured()) {
      try {
        await sendCode(normalizedEmail, code);
      } catch (error) {
        await query(
          `UPDATE password_reset_tokens
           SET "UsedAt" = CURRENT_TIMESTAMP
           WHERE "TokenHash" = $1`,
          [codeHash]
        );
        console.error('No se pudo enviar el código de restablecimiento:', error);
      }
    } else {
      console.error(
        'SMTP no configurado: no se pudo enviar el código de restablecimiento.'
      );
    }

    return {
      message: GENERIC_RESET_MESSAGE,
      ...(nodeEnv !== 'production' &&
      exposeCodeInDevelopment &&
      !isMailConfigured()
        ? { resetCodeDev: code }
        : {}),
    };
  }

  async function resetPassword({ email, token, code, newPassword, confirmPassword }) {
    const rawCode = requireString(token ?? code, 'code', { maxLength: 6 });
    if (!/^\d{6}$/.test(rawCode)) {
      throw new AppError('El código de restablecimiento debe tener 6 dígitos.', 400);
    }

    const normalizedEmail =
      email === undefined || email === null || String(email).trim() === ''
        ? null
        : validateEmail(email);
    const rawPassword = requireString(newPassword, 'newPassword');
    if (rawPassword.length < 6) {
      throw new AppError(
        'La nueva contraseña debe tener al menos 6 caracteres.',
        400
      );
    }
    if (
      confirmPassword !== undefined &&
      confirmPassword !== null &&
      rawPassword !== String(confirmPassword)
    ) {
      throw new AppError('La confirmación de contraseña no coincide.', 400);
    }

    const codeHash = hashCode(rawCode);
    const hashedPassword = await hashPassword(rawPassword);

    await withTransaction(async (client) => {
      const tokenRes = await client.query(
        `SELECT
           prt."UsuarioId",
           prt."ExpiresAt",
           prt."UsedAt",
           u."Email",
           u."HistorialAcceso"
         FROM password_reset_tokens prt
         INNER JOIN usuario u ON u."Id" = prt."UsuarioId"
         WHERE prt."TokenHash" = $1
           AND ($2::varchar IS NULL OR LOWER(u."Email") = $2)
         FOR UPDATE OF prt`,
        [codeHash, normalizedEmail]
      );

      if (tokenRes.rowCount === 0) {
        throw new AppError('Código de restablecimiento inválido.', 400);
      }

      const row = tokenRes.rows[0];
      if (row.UsedAt) {
        throw new AppError('Este código ya fue utilizado.', 400);
      }
      if (new Date(row.ExpiresAt) <= now()) {
        throw new AppError('El código de restablecimiento ha expirado.', 400);
      }

      const history = buildHistory(row.HistorialAcceso, {
        evento: 'Restablecimiento de contraseña',
        fecha: now().toISOString(),
        resultado: 'Exitoso',
      });

      await client.query(
        `UPDATE usuario
         SET "Password" = $1, "HistorialAcceso" = $2
         WHERE "Id" = $3`,
        [hashedPassword, history, row.UsuarioId]
      );
      await client.query(
        `UPDATE password_reset_tokens
         SET "UsedAt" = CURRENT_TIMESTAMP
         WHERE "TokenHash" = $1`,
        [codeHash]
      );
      await client.query(
        `DELETE FROM auth_login_attempts WHERE LOWER("Email") = LOWER($1)`,
        [row.Email]
      );
    });
  }

  return {
    requestPasswordReset,
    resetPassword,
  };
}
