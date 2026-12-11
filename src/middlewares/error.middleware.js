import { AppError } from '../utils/app-error.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    message: `Ruta no encontrada: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      ok: false,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // Errores comunes de PostgreSQL
  if (err && err.code) {
    if (err.code === '23505') {
      return res.status(409).json({
        ok: false,
        message: 'Ya existe un registro con ese valor único.',
        ...(env.nodeEnv !== 'production' ? { detail: err.detail } : {}),
      });
    }
    if (err.code === '23503') {
      return res.status(409).json({
        ok: false,
        message: 'No se puede completar la operación por una referencia activa en otro registro.',
        ...(env.nodeEnv !== 'production' ? { detail: err.detail } : {}),
      });
    }
    if (err.code === '22P02' || err.code === '22001') {
      return res.status(400).json({
        ok: false,
        message: 'Formato o longitud de datos inválido para la base de datos.',
      });
    }
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      ok: false,
      message: 'JSON inválido en el cuerpo de la petición.',
    });
  }

  console.error('Error no controlado:', err);
  return res.status(500).json({
    ok: false,
    message: 'Error interno del servidor.',
  });
}
