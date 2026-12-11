import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as horariosController from './horarios.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/disponibilidad',
  authorizeAny('Ver disponibilidad', 'Ver empleados', 'Ver citas', 'Crear citas'),
  horariosController.getAvailability
);

router.get(
  '/',
  authorizeAny('Ver disponibilidad', 'Ver empleados', 'Buscar y filtrar Empleado'),
  horariosController.listSchedules
);

router.get(
  '/empleado/:empleadoId',
  authorizeAny('Ver disponibilidad', 'Ver empleados'),
  horariosController.getEmployeeSchedule
);

router.put(
  '/empleado/:empleadoId',
  authorizeAny('Crear empleados', 'Editar empleados'),
  horariosController.replaceEmployeeSchedule
);

router.post(
  '/',
  authorizeAny('Crear empleados', 'Editar empleados'),
  horariosController.createScheduleShift
);

router.put(
  '/:id',
  authorizeAny('Editar empleados'),
  horariosController.updateScheduleShift
);

router.patch(
  '/:id/estado',
  authorizeAny('Cambiar estado empleado', 'Editar empleados'),
  horariosController.updateScheduleShiftStatus
);

router.delete(
  '/:id',
  authorizeAny('Editar empleados'),
  horariosController.deleteScheduleShift
);

export default router;
