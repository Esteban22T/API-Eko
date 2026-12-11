import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as metodosPagoController from './metodos-pago.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorizeAny('Ver ventas', 'Crear ventas', 'Editar ventas'),
  metodosPagoController.listPaymentMethods
);

router.post(
  '/',
  authorizeAny('Editar ventas', 'Crear ventas'),
  metodosPagoController.createPaymentMethod
);

router.put(
  '/:id',
  authorizeAny('Editar ventas'),
  metodosPagoController.updatePaymentMethod
);

router.delete(
  '/:id',
  authorizeAny('Editar ventas'),
  metodosPagoController.deletePaymentMethod
);

export default router;
