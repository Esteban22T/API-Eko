import { asyncHandler } from '../../utils/async-handler.js';
import * as horariosService from './horarios.service.js';

export const listSchedules = asyncHandler(async (req, res) => {
  const data = await horariosService.listSchedules({
    empleadoId: req.query.empleadoId,
    diaSemana: req.query.diaSemana,
    activo: req.query.activo,
  });
  res.json({ ok: true, ...data });
});

export const getEmployeeSchedule = asyncHandler(async (req, res) => {
  const horario = await horariosService.getEmployeeSchedule(
    req.params.empleadoId
  );
  res.json({ ok: true, horario });
});

export const replaceEmployeeSchedule = asyncHandler(async (req, res) => {
  const horario = await horariosService.replaceEmployeeSchedule(
    req.params.empleadoId,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Horario semanal actualizado correctamente.',
    horario,
  });
});

export const createScheduleShift = asyncHandler(async (req, res) => {
  const turno = await horariosService.createScheduleShift(req.body || {});
  res.status(201).json({
    ok: true,
    message: 'Turno creado correctamente.',
    turno,
  });
});

export const updateScheduleShift = asyncHandler(async (req, res) => {
  const turno = await horariosService.updateScheduleShift(
    req.params.id,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Turno actualizado correctamente.',
    turno,
  });
});

export const updateScheduleShiftStatus = asyncHandler(async (req, res) => {
  const turno = await horariosService.updateScheduleShiftStatus(
    req.params.id,
    req.body?.activo
  );
  res.json({
    ok: true,
    message: 'Estado del turno actualizado.',
    turno,
  });
});

export const deleteScheduleShift = asyncHandler(async (req, res) => {
  await horariosService.deleteScheduleShift(req.params.id);
  res.json({
    ok: true,
    message: 'Turno eliminado correctamente.',
  });
});

export const getAvailability = asyncHandler(async (req, res) => {
  const data = await horariosService.getAvailability({
    fecha: req.query.fecha,
    empleadoId: req.query.empleadoId,
    servicioId: req.query.servicioId,
  });
  res.json({ ok: true, ...data });
});
