import { asyncHandler } from '../../utils/async-handler.js';
import * as especialidadesService from './especialidades.service.js';

export const listSpecialties = asyncHandler(async (req, res) => {
  const especialidades = await especialidadesService.listSpecialties({
    search: req.query.search,
    activo: req.query.activo,
  });
  res.json({ ok: true, especialidades });
});

export const getSpecialtyById = asyncHandler(async (req, res) => {
  const especialidad = await especialidadesService.getSpecialtyById(
    req.params.id
  );
  res.json({ ok: true, especialidad });
});

export const createSpecialty = asyncHandler(async (req, res) => {
  const especialidad = await especialidadesService.createSpecialty(
    req.body || {}
  );
  res.status(201).json({
    ok: true,
    message: 'Especialidad creada correctamente.',
    especialidad,
  });
});

export const updateSpecialty = asyncHandler(async (req, res) => {
  const especialidad = await especialidadesService.updateSpecialty(
    req.params.id,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Especialidad actualizada correctamente.',
    especialidad,
  });
});

export const updateSpecialtyStatus = asyncHandler(async (req, res) => {
  const especialidad = await especialidadesService.updateSpecialtyStatus(
    req.params.id,
    req.body?.activo
  );
  res.json({
    ok: true,
    message: 'Estado de la especialidad actualizado.',
    especialidad,
  });
});

export const deleteSpecialty = asyncHandler(async (req, res) => {
  await especialidadesService.deleteSpecialty(req.params.id);
  res.json({
    ok: true,
    message: 'Especialidad eliminada correctamente.',
  });
});
