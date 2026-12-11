import { asyncHandler } from '../../utils/async-handler.js';
import * as usuariosService from './usuarios.service.js';

export const listUsers = asyncHandler(async (req, res) => {
  const usuarios = await usuariosService.listUsers({
    search: req.query.search,
    activo: req.query.activo,
    rol: req.query.rol,
    rolId: req.query.rolId,
  });
  res.json({ ok: true, usuarios });
});

export const getUserById = asyncHandler(async (req, res) => {
  const usuario = await usuariosService.getUserById(req.params.id);
  res.json({ ok: true, usuario });
});

export const createUser = asyncHandler(async (req, res) => {
  const usuario = await usuariosService.createUser(
    req.body || {},
    req.user.permisos
  );
  res.status(201).json({
    ok: true,
    message: 'Usuario creado correctamente.',
    usuario,
  });
});

export const updateUser = asyncHandler(async (req, res) => {
  const usuario = await usuariosService.updateUser(
    req.params.id,
    req.body || {},
    req.user.permisos
  );
  res.json({
    ok: true,
    message: 'Usuario actualizado correctamente.',
    usuario,
  });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const usuario = await usuariosService.updateUserStatus(
    req.params.id,
    req.body?.activo,
    req.user.id
  );
  res.json({
    ok: true,
    message: 'Estado del usuario actualizado.',
    usuario,
  });
});

export const assignUserRoles = asyncHandler(async (req, res) => {
  const usuario = await usuariosService.assignUserRoles(
    req.params.id,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Roles asignados correctamente.',
    usuario,
  });
});

export const assignUserSpecialties = asyncHandler(async (req, res) => {
  const usuario = await usuariosService.assignUserSpecialties(
    req.params.id,
    req.body?.especialidadIds
  );
  res.json({
    ok: true,
    message: 'Especialidades asignadas correctamente.',
    usuario,
  });
});

export const getEmployeeServices = asyncHandler(async (req, res) => {
  const servicios = await usuariosService.getEmployeeServices(req.params.id);
  res.json({ ok: true, servicios });
});

export const assignEmployeeServices = asyncHandler(async (req, res) => {
  const servicios = await usuariosService.assignEmployeeServices(
    req.params.id,
    req.body?.servicioIds
  );
  res.json({
    ok: true,
    message: 'Servicios del empleado actualizados correctamente.',
    servicios,
  });
});

export const deleteUser = asyncHandler(async (req, res) => {
  await usuariosService.deleteUser(req.params.id, req.user.id);
  res.json({
    ok: true,
    message: 'Usuario eliminado correctamente.',
  });
});
