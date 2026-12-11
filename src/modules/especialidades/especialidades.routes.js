import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as especialidadesController from './especialidades.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorizeAny(
    'Ver servicios',
    'Buscar y filtrar Servicio',
    'Ver empleados',
    'Buscar y filtrar Empleado',
    'Editar usuarios',
    'Editar empleados'
  ),
  especialidadesController.listSpecialties
);

router.get(
  '/:id',
  authorizeAny('Ver servicios', 'Ver empleados'),
  especialidadesController.getSpecialtyById
);

router.post(
  '/',
  authorizeAny('Crear servicios'),
  especialidadesController.createSpecialty
);

router.put(
  '/:id',
  authorizeAny('Editar servicios'),
  especialidadesController.updateSpecialty
);

router.patch(
  '/:id/estado',
  authorizeAny('Cambiar estado servicio'),
  especialidadesController.updateSpecialtyStatus
);

router.delete(
  '/:id',
  authorizeAny('Eliminar servicios'),
  especialidadesController.deleteSpecialty
);

export default router;
