import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import { asyncHandler } from '../utils/async-handler.js';

export async function loadAuthenticatedUserContext(userId) {
  const userResult = await query(
    `SELECT
       u."Id",
       u."PrimerNombre",
       u."SegundoNombre",
       u."PrimerApellido",
       u."SegundoApellido",
       u."Telefono",
       u."Email",
       u."Activo",
       u."FechaRegistro",
       u."Documento",
       u."TipoDocumento",
       u."Cargo",
       u."UltimoAcceso",
       u."HistorialAcceso"
     FROM usuario u
     WHERE u."Id" = $1`,
    [userId]
  );

  if (userResult.rowCount === 0) {
    return null;
  }

  const user = userResult.rows[0];

  const rolesResult = await query(
    `SELECT r."Id", r."Nombre", r."Descripcion", r."Activo"
     FROM usuario_rol ur
     INNER JOIN rol r ON r."Id" = ur."RolId"
     WHERE ur."UsuarioId" = $1 AND r."Activo" = true
     ORDER BY r."Id"`,
    [userId]
  );

  const permissionsResult = await query(
    `SELECT DISTINCT p."Id", p."Modulo", p."Accion", p."Nombre"
     FROM usuario_rol ur
     INNER JOIN rol r ON r."Id" = ur."RolId" AND r."Activo" = true
     INNER JOIN rol_permiso rp ON rp."RolId" = r."Id"
     INNER JOIN permiso p ON p."Id" = rp."PermisoId"
     WHERE ur."UsuarioId" = $1
     ORDER BY p."Id"`,
    [userId]
  );

  const fullName = [
    user.PrimerNombre,
    user.SegundoNombre,
    user.PrimerApellido,
    user.SegundoApellido,
  ]
    .filter((part) => part && part.trim() !== '')
    .join(' ');

  return {
    id: user.Id,
    primerNombre: user.PrimerNombre,
    segundoNombre: user.SegundoNombre || '',
    primerApellido: user.PrimerApellido,
    segundoApellido: user.SegundoApellido || '',
    nombreCompleto: fullName,
    telefono: user.Telefono,
    email: user.Email,
    activo: user.Activo,
    fechaRegistro: user.FechaRegistro,
    documento: user.Documento,
    tipoDocumento: user.TipoDocumento,
    cargo: user.Cargo || '',
    ultimoAcceso: user.UltimoAcceso,
    historialAcceso: user.HistorialAcceso,
    roles: rolesResult.rows.map((r) => ({
      id: r.Id,
      nombre: r.Nombre,
      descripcion: r.Descripcion,
    })),
    permisos: permissionsResult.rows.map((p) => p.Nombre),
    permisosDetalle: permissionsResult.rows.map((p) => ({
      id: p.Id,
      modulo: p.Modulo,
      accion: p.Accion,
      nombre: p.Nombre,
    })),
  };
}

export const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AppError('Token de autenticación requerido.', 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError('Token de autenticación requerido.', 401);
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError('Token inválido o expirado.', 401);
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError('Token inválido.', 401);
  }

  const userContext = await loadAuthenticatedUserContext(userId);
  if (!userContext) {
    throw new AppError('Usuario no encontrado.', 401);
  }

  if (!userContext.activo) {
    throw new AppError('Tu cuenta se encuentra inactiva.', 403);
  }

  req.user = userContext;
  next();
});

export function authorizeAny(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('No autenticado.', 401));
    }
    const userPerms = new Set(req.user.permisos || []);
    const allowed = requiredPermissions.some((perm) => userPerms.has(perm));
    if (!allowed) {
      return next(
        new AppError(
          `No tienes permiso para realizar esta acción (requiere: ${requiredPermissions.join(' o ')}).`,
          403
        )
      );
    }
    return next();
  };
}

export function authorizeAll(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('No autenticado.', 401));
    }
    const userPerms = new Set(req.user.permisos || []);
    const missing = requiredPermissions.filter((perm) => !userPerms.has(perm));
    if (missing.length > 0) {
      return next(
        new AppError(
          `Permisos insuficientes. Faltan: ${missing.join(', ')}.`,
          403
        )
      );
    }
    return next();
  };
}
