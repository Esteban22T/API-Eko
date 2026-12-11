import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as serviciosController from './servicios.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorizeAny('Ver servicios', 'Buscar y filtrar Servicio', 'Ver citas'),
  serviciosController.listServices
);

router.get(
  '/:id',
  authorizeAny('Ver servicios', 'Ver citas'),
  serviciosController.getServiceById
);

router.post(
  '/',
  authorizeAny('Crear servicios'),
  serviciosController.createService
);

router.put(
  '/:id',
  authorizeAny('Editar servicios'),
  serviciosController.updateService
);

router.patch(
  '/:id/estado',
  authorizeAny('Cambiar estado servicio'),
  serviciosController.updateServiceStatus
);

router.delete(
  '/:id',
  authorizeAny('Eliminar servicios'),
  serviciosController.deleteService
);

export default router;
