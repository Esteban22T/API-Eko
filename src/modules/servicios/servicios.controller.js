import { asyncHandler } from '../../utils/async-handler.js';
import * as serviciosService from './servicios.service.js';

export const listServices = asyncHandler(async (req, res) => {
  const servicios = await serviciosService.listServices({
    search: req.query.search,
    activo: req.query.activo,
    especialidadId: req.query.especialidadId,
  });
  res.json({ ok: true, servicios });
});

export const getServiceById = asyncHandler(async (req, res) => {
  const servicio = await serviciosService.getServiceById(req.params.id);
  res.json({ ok: true, servicio });
});

export const createService = asyncHandler(async (req, res) => {
  const servicio = await serviciosService.createService(req.body || {});
  res.status(201).json({
    ok: true,
    message: 'Servicio creado correctamente.',
    servicio,
  });
});

export const updateService = asyncHandler(async (req, res) => {
  const servicio = await serviciosService.updateService(
    req.params.id,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Servicio actualizado correctamente.',
    servicio,
  });
});

export const updateServiceStatus = asyncHandler(async (req, res) => {
  const servicio = await serviciosService.updateServiceStatus(
    req.params.id,
    req.body?.activo
  );
  res.json({
    ok: true,
    message: 'Estado del servicio actualizado.',
    servicio,
  });
});

export const deleteService = asyncHandler(async (req, res) => {
  await serviciosService.deleteService(req.params.id);
  res.json({
    ok: true,
    message: 'Servicio eliminado correctamente.',
  });
});
