import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export function isMailConfigured() {
  return Boolean(env.smtpHost && env.smtpUser && env.smtpPass && env.mailFrom);
}

function createTransport() {
  if (!isMailConfigured()) {
    throw new Error('La configuración SMTP está incompleta.');
  }

  return nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });
}

export function buildPasswordResetEmail(code) {
  return {
    subject: 'Código para restablecer tu contraseña - EKO+',
    text: `Tu código de restablecimiento de contraseña es ${code}. Vence en 15 minutos.`,
    html: `
      <div style="background:#f9f9fb;padding:32px 16px;font-family:Arial,sans-serif;color:#221f20;">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7;">
          <div style="background:#b8405e;padding:24px;text-align:center;">
            <h1 style="margin:0;color:#ffffff;font-size:26px;">EKO+</h1>
          </div>
          <div style="padding:32px 28px;">
            <h2 style="margin:0 0 12px;font-size:22px;">Restablece tu contraseña</h2>
            <p style="margin:0 0 24px;line-height:1.6;color:#52525b;">
              Usa el siguiente código en la aplicación. Por seguridad, vence en <strong>15 minutos</strong>.
            </p>
            <div style="background:#fce8ee;border:1px solid #e88099;border-radius:12px;padding:20px;text-align:center;">
              <span style="font-size:34px;font-weight:700;letter-spacing:10px;color:#b8405e;">${code}</span>
            </div>
            <p style="margin:24px 0 0;line-height:1.6;color:#71717a;font-size:13px;">
              Si no solicitaste este código, puedes ignorar este correo. Tu contraseña actual seguirá siendo válida.
            </p>
          </div>
        </div>
      </div>
    `,
  };
}

export async function sendPasswordResetCode(to, code) {
  const transport = createTransport();
  const email = buildPasswordResetEmail(code);

  await transport.sendMail({
    from: env.mailFrom,
    to,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });
}
