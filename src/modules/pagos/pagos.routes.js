import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as pagosController from './pagos.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/citas-pendientes',
  authorizeAny('Ver ventas', 'Crear ventas'),
  pagosController.listPayableAppointments
);

router.get(
  '/',
  authorizeAny('Ver ventas', 'Buscar y filtrar Ventas'),
  pagosController.listPayments
);

router.get(
  '/:id',
  authorizeAny('Ver ventas'),
  pagosController.getPaymentById
);

router.post(
  '/',
  authorizeAny('Crear ventas'),
  pagosController.registerPayment
);

router.post(
  '/:id/abonos',
  authorizeAny('Crear ventas', 'Editar ventas'),
  pagosController.addAbono
);

router.patch(
  '/:id/anular',
  authorizeAny('Anular ventas'),
  pagosController.toggleVoidPayment
);

export default router;
