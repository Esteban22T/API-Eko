import { asyncHandler } from '../../utils/async-handler.js';
import * as authService from './auth.service.js';

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body || {}, {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json({
    ok: true,
    ...result,
  });
});

export const getProfile = asyncHandler(async (req, res) => {
  const usuario = await authService.getProfile(req.user.id);
  res.json({
    ok: true,
    usuario,
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const usuario = await authService.updateProfile(req.user.id, req.body || {});
  res.json({
    ok: true,
    message: 'Perfil actualizado correctamente.',
    usuario,
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user.id, req.body || {}, {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json({
    ok: true,
    message: 'Contraseña actualizada correctamente.',
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body?.email);
  res.json({
    ok: true,
    ...result,
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword({
    email: req.body?.email,
    token: req.body?.token ?? req.body?.code,
    newPassword: req.body?.newPassword ?? req.body?.passwordNueva,
    confirmPassword: req.body?.confirmPassword,
  });
  res.json({
    ok: true,
    message: 'Contraseña restablecida correctamente.',
  });
});
