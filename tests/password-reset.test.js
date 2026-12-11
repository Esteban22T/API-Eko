import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createPasswordResetService } from '../src/modules/auth/password-reset.service.js';
import { AppError } from '../src/utils/app-error.js';

function createHarness({ now = new Date('2026-12-09T12:00:00Z') } = {}) {
  const state = {
    user: {
      Id: 7,
      Email: 'cliente@example.com',
      Activo: true,
      Password: 'old-hash',
      HistorialAcceso: '[]',
    },
    tokens: [],
    attempts: ['cliente@example.com'],
    sent: [],
  };

  const query = async (text, params = []) => {
    if (text.includes('FROM usuario WHERE LOWER("Email")')) {
      return {
        rowCount: 1,
        rows: [{ Id: state.user.Id, Activo: state.user.Activo }],
      };
    }
    if (text.includes('UPDATE password_reset_tokens') && text.includes('TokenHash')) {
      const token = state.tokens.find((item) => item.TokenHash === params[0]);
      if (token) token.UsedAt = now;
      return { rowCount: token ? 1 : 0, rows: [] };
    }
    throw new Error(`Consulta no esperada fuera de la transacción: ${text}`);
  };

  const client = {
    query: async (text, params = []) => {
      if (text.includes('FROM usuario') && text.includes('FOR UPDATE')) {
        return {
          rowCount: 1,
          rows: [{ Id: state.user.Id, Activo: state.user.Activo }],
        };
      }
      if (text.includes('FROM password_reset_tokens') && text.includes('CreatedAt')) {
        const pending = state.tokens
          .filter(
            (item) =>
              item.UsuarioId === params[0] && item.UsedAt === null
          )
          .sort((a, b) => b.CreatedAt - a.CreatedAt);
        return {
          rowCount: pending.length,
          rows: pending.length ? [{ CreatedAt: pending[0].CreatedAt }] : [],
        };
      }
      if (
        text.includes('UPDATE password_reset_tokens') &&
        text.includes('UsedAt')
      ) {
        if (text.includes('WHERE "UsuarioId"')) {
          state.tokens.forEach((item) => {
            if (item.UsuarioId === params[0] && item.UsedAt === null) {
              item.UsedAt = now;
            }
          });
          return { rowCount: state.tokens.length, rows: [] };
        }

        const token = state.tokens.find(
          (item) => item.TokenHash === params[0]
        );
        if (token) token.UsedAt = now;
        return { rowCount: token ? 1 : 0, rows: [] };
      }
      if (text.includes('INSERT INTO password_reset_tokens')) {
        state.tokens.push({
          TokenHash: params[0],
          UsuarioId: params[1],
          ExpiresAt: new Date(now.getTime() + 15 * 60 * 1000),
          UsedAt: null,
          CreatedAt: now,
        });
        assert.equal(params[2], '15');
        return { rowCount: 1, rows: [] };
      }
      if (text.includes('FROM password_reset_tokens prt')) {
        const token = state.tokens.find(
          (item) =>
            item.TokenHash === params[0] &&
            (params[1] === null ||
              state.user.Email.toLowerCase() === params[1])
        );
        return {
          rowCount: token ? 1 : 0,
          rows: token
            ? [
                {
                  UsuarioId: token.UsuarioId,
                  ExpiresAt: token.ExpiresAt,
                  UsedAt: token.UsedAt,
                  Email: state.user.Email,
                  HistorialAcceso: state.user.HistorialAcceso,
                },
              ]
            : [],
        };
      }
      if (text.includes('UPDATE usuario')) {
        state.user.Password = params[0];
        state.user.HistorialAcceso = params[1];
        return { rowCount: 1, rows: [] };
      }
      if (text.includes('DELETE FROM auth_login_attempts')) {
        state.attempts = [];
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`Consulta no esperada dentro de la transacción: ${text}`);
    },
  };

  const service = createPasswordResetService({
    query,
    withTransaction: async (callback) => callback(client),
    sendCode: async (email, code) => state.sent.push({ email, code }),
    isMailConfigured: () => true,
    exposeCodeInDevelopment: false,
    nodeEnv: 'production',
    randomInt: () => 482913,
    hashPassword: async (password) => `hashed:${password}`,
    now: () => now,
  });

  return { service, state };
}

test('forgot-password genera un código de 6 dígitos y invalida el anterior', async () => {
  const { service, state } = createHarness();
  const previousHash = crypto
    .createHash('sha256')
    .update('111111')
    .digest('hex');
  state.tokens.push({
    TokenHash: previousHash,
    UsuarioId: state.user.Id,
    ExpiresAt: new Date('2026-12-09T12:30:00Z'),
    UsedAt: null,
    CreatedAt: new Date('2026-12-09T11:00:00Z'),
  });

  const result = await service.requestPasswordReset('Cliente@example.com');

  assert.equal(result.message, 'Si el correo existe y está activo, recibirás un código de restablecimiento.');
  assert.equal(state.tokens[0].UsedAt instanceof Date, true);
  assert.equal(state.tokens.length, 2);
  assert.equal(state.tokens[1].TokenHash, crypto.createHash('sha256').update('482913').digest('hex'));
  assert.deepEqual(state.sent, [
    { email: 'cliente@example.com', code: '482913' },
  ]);
});

test('forgot-password aplica cooldown y no genera otro código', async () => {
  const { service, state } = createHarness();
  state.tokens.push({
    TokenHash: crypto.createHash('sha256').update('123456').digest('hex'),
    UsuarioId: state.user.Id,
    ExpiresAt: new Date('2026-12-09T12:30:00Z'),
    UsedAt: null,
    CreatedAt: new Date('2026-12-09T11:59:30Z'),
  });

  await service.requestPasswordReset('cliente@example.com');

  assert.equal(state.tokens.length, 1);
  assert.equal(state.sent.length, 0);
});

test('reset-password cambia la contraseña, limpia bloqueos y registra el evento', async () => {
  const { service, state } = createHarness();
  state.tokens.push({
    TokenHash: crypto.createHash('sha256').update('482913').digest('hex'),
    UsuarioId: state.user.Id,
    ExpiresAt: new Date('2026-12-09T12:10:00Z'),
    UsedAt: null,
    CreatedAt: new Date('2026-12-09T11:59:00Z'),
  });

  await service.resetPassword({
    email: 'cliente@example.com',
    code: '482913',
    newPassword: 'nueva-segura',
    confirmPassword: 'nueva-segura',
  });

  assert.equal(state.user.Password, 'hashed:nueva-segura');
  assert.equal(state.tokens[0].UsedAt instanceof Date, true);
  assert.deepEqual(state.attempts, []);
  assert.match(state.user.HistorialAcceso, /Restablecimiento de contraseña/);
});

test('reset-password rechaza códigos expirados y reutilizados', async () => {
  const { service, state } = createHarness();
  state.tokens.push({
    TokenHash: crypto.createHash('sha256').update('482913').digest('hex'),
    UsuarioId: state.user.Id,
    ExpiresAt: new Date('2026-12-09T11:59:59Z'),
    UsedAt: null,
    CreatedAt: new Date('2026-12-09T11:44:59Z'),
  });

  await assert.rejects(
    () =>
      service.resetPassword({
        code: '482913',
        newPassword: 'nueva-segura',
      }),
    (error) =>
      error instanceof AppError &&
      error.message === 'El código de restablecimiento ha expirado.'
  );

  state.tokens[0].ExpiresAt = new Date('2026-12-09T12:10:00Z');
  await service.resetPassword({
    code: '482913',
    newPassword: 'nueva-segura',
  });
  await assert.rejects(
    () =>
      service.resetPassword({
        code: '482913',
        newPassword: 'otra-segura',
      }),
    (error) =>
      error instanceof AppError &&
      error.message === 'Este código ya fue utilizado.'
  );
});
