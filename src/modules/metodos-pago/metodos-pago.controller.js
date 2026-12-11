import { asyncHandler } from '../../utils/async-handler.js';
import * as metodosPagoService from './metodos-pago.service.js';

export const listPaymentMethods = asyncHandler(async (_req, res) => {
  const metodosPago = await metodosPagoService.listPaymentMethods();
  res.json({ ok: true, metodosPago });
});

export const createPaymentMethod = asyncHandler(async (req, res) => {
  const metodoPago = await metodosPagoService.createPaymentMethod(
    req.body || {}
  );
  res.status(201).json({
    ok: true,
    message: 'Método de pago creado correctamente.',
    metodoPago,
  });
});

export const updatePaymentMethod = asyncHandler(async (req, res) => {
  const metodoPago = await metodosPagoService.updatePaymentMethod(
    req.params.id,
    req.body || {}
  );
  res.json({
    ok: true,
    message: 'Método de pago actualizado correctamente.',
    metodoPago,
  });
});

export const deletePaymentMethod = asyncHandler(async (req, res) => {
  await metodosPagoService.deletePaymentMethod(req.params.id);
  res.json({
    ok: true,
    message: 'Método de pago eliminado correctamente.',
  });
});
