import { asyncHandler } from '../../utils/async-handler.js';
import * as clientesService from './clientes.service.js';

export const listClients = asyncHandler(async (req, res) => {
  const clientes = await clientesService.listClients({
    search: req.query.search,
    activo: req.query.activo,
  });
  res.json({ ok: true, clientes });
});

export const getClientById = asyncHandler(async (req, res) => {
  const cliente = await clientesService.getClientById(req.params.id);
  res.json({ ok: true, cliente });
});

export const createClient = asyncHandler(async (req, res) => {
  const cliente = await clientesService.createClient(req.body || {});
  res.status(201).json({
    ok: true,
    message: 'Cliente creado correctamente.',
    cliente,
  });
});

export const updateClient = asyncHandler(async (req, res) => {
  const cliente = await clientesService.updateClient(
    req.params.id,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Cliente actualizado correctamente.',
    cliente,
  });
});

export const updateClientStatus = asyncHandler(async (req, res) => {
  const cliente = await clientesService.updateClientStatus(
    req.params.id,
    req.body?.activo
  );
  res.json({
    ok: true,
    message: 'Estado del cliente actualizado.',
    cliente,
  });
});

export const deleteClient = asyncHandler(async (req, res) => {
  await clientesService.deleteClient(req.params.id);
  res.json({
    ok: true,
    message: 'Cliente eliminado correctamente.',
  });
});
