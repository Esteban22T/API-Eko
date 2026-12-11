import { asyncHandler } from '../../utils/async-handler.js';
import * as pagosService from './pagos.service.js';

export const listPayments = asyncHandler(async (req, res) => {
  const pagos = await pagosService.listPayments({
    search: req.query.search,
    estado: req.query.estado,
    empleadoId: req.query.empleadoId,
    fecha: req.query.fecha,
  });
  res.json({ ok: true, pagos });
});

export const listPayableAppointments = asyncHandler(async (_req, res) => {
  const citasPendientes = await pagosService.listPayableAppointments();
  res.json({ ok: true, citasPendientes });
});

export const getPaymentById = asyncHandler(async (req, res) => {
  const pago = await pagosService.getPaymentById(req.params.id);
  res.json({ ok: true, pago });
});

export const registerPayment = asyncHandler(async (req, res) => {
  const pago = await pagosService.registerPayment(req.body || {});
  res.status(201).json({
    ok: true,
    message:
      pago.saldoPendiente === 0
        ? 'Pago completado. La cita pasó automáticamente a estado Atendida.'
        : 'Abono registrado correctamente.',
    pago,
  });
});

export const addAbono = asyncHandler(async (req, res) => {
  const pago = await pagosService.addAbonoToPayment(
    req.params.id,
    req.body || {}
  );
  res.status(201).json({
    ok: true,
    message:
      pago.saldoPendiente === 0
        ? 'Pago completado. La cita pasó automáticamente a estado Atendida.'
        : 'Abono adicional registrado correctamente.',
    pago,
  });
});

export const toggleVoidPayment = asyncHandler(async (req, res) => {
  const pago = await pagosService.toggleVoidPayment(req.params.id);
  res.json({
    ok: true,
    message:
      pago.estado === 'Anulada'
        ? 'Pago anulado correctamente.'
        : 'Pago restaurado correctamente.',
    pago,
  });
});
