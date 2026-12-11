import { asyncHandler } from '../../utils/async-handler.js';
import * as citasService from './citas.service.js';

export const listAppointments = asyncHandler(async (req, res) => {
  const citas = await citasService.listAppointments({
    search: req.query.search,
    estado: req.query.estado,
    estadoPago: req.query.estadoPago,
    clienteId: req.query.clienteId,
    empleadoId: req.query.empleadoId,
    servicioId: req.query.servicioId,
    fecha: req.query.fecha,
  });
  res.json({ ok: true, citas });
});

export const getAppointmentById = asyncHandler(async (req, res) => {
  const cita = await citasService.getAppointmentById(req.params.id);
  res.json({ ok: true, cita });
});

export const createAppointment = asyncHandler(async (req, res) => {
  const cita = await citasService.createAppointment(
    req.body || {},
    req.user.permisos
  );
  res.status(201).json({
    ok: true,
    message: 'Cita creada correctamente.',
    cita,
  });
});

export const updateAppointment = asyncHandler(async (req, res) => {
  const cita = await citasService.updateAppointment(
    req.params.id,
    req.body || {},
    req.user.permisos
  );
  res.json({
    ok: true,
    message: 'Cita actualizada correctamente.',
    cita,
  });
});

export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const cita = await citasService.updateAppointmentStatus(
    req.params.id,
    req.body?.estado
  );
  res.json({
    ok: true,
    message: 'Estado de la cita actualizado.',
    cita,
  });
});

export const deleteAppointment = asyncHandler(async (req, res) => {
  await citasService.deleteAppointment(req.params.id);
  res.json({
    ok: true,
    message: 'Cita eliminada correctamente.',
  });
});
