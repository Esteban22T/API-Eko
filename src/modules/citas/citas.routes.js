import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as citasController from './citas.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorizeAny('Ver citas', 'Buscar y filtrar Citas'),
  citasController.listAppointments
);

router.get(
  '/:id',
  authorizeAny('Ver citas'),
  citasController.getAppointmentById
);

router.post(
  '/',
  authorizeAny('Crear citas'),
  citasController.createAppointment
);

router.put(
  '/:id',
  authorizeAny('Editar citas'),
  citasController.updateAppointment
);

router.patch(
  '/:id/estado',
  authorizeAny('Cambiar estado cita'),
  citasController.updateAppointmentStatus
);

router.delete(
  '/:id',
  authorizeAny('Editar citas'),
  citasController.deleteAppointment
);

export default router;
