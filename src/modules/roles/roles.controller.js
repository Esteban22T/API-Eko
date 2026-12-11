import { asyncHandler } from '../../utils/async-handler.js';
import * as rolesService from './roles.service.js';

export const listPermissions = asyncHandler(async (_req, res) => {
  const data = await rolesService.listPermissions();
  res.json({ ok: true, ...data });
});

export const listRoles = asyncHandler(async (req, res) => {
  const roles = await rolesService.listRoles({
    search: req.query.search,
    activo: req.query.activo,
  });
  res.json({ ok: true, roles });
});

export const getRoleById = asyncHandler(async (req, res) => {
  const rol = await rolesService.getRoleById(req.params.id);
  res.json({ ok: true, rol });
});

export const createRole = asyncHandler(async (req, res) => {
  const rol = await rolesService.createRole(req.body || {}, req.user.permisos);
  res.status(201).json({
    ok: true,
    message: 'Rol creado correctamente.',
    rol,
  });
});

export const updateRole = asyncHandler(async (req, res) => {
  const rol = await rolesService.updateRole(
    req.params.id,
    req.body || {},
    req.user.permisos
  );
  res.json({
    ok: true,
    message: 'Rol actualizado correctamente.',
    rol,
  });
});

export const updateRoleStatus = asyncHandler(async (req, res) => {
  const rol = await rolesService.updateRoleStatus(
    req.params.id,
    req.body?.activo
  );
  res.json({
    ok: true,
    message: 'Estado del rol actualizado.',
    rol,
  });
});

export const assignRolePermissions = asyncHandler(async (req, res) => {
  const rol = await rolesService.assignRolePermissions(
    req.params.id,
    req.body?.permisoIds
  );
  res.json({
    ok: true,
    message: 'Permisos asignados correctamente.',
    rol,
  });
});

export const deleteRole = asyncHandler(async (req, res) => {
  await rolesService.deleteRole(req.params.id);
  res.json({
    ok: true,
    message: 'Rol eliminado correctamente.',
  });
});
