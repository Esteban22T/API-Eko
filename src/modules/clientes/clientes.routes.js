import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as clientesController from './clientes.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorizeAny('Ver clientes', 'Buscar y filtrar Clientes', 'Ver citas', 'Crear citas'),
  clientesController.listClients
);

router.get(
  '/:id',
  authorizeAny('Ver clientes'),
  clientesController.getClientById
);

router.post(
  '/',
  authorizeAny('Crear clientes'),
  clientesController.createClient
);

router.put(
  '/:id',
  authorizeAny('Editar clientes'),
  clientesController.updateClient
);

router.patch(
  '/:id/estado',
  authorizeAny('Cambiar estado cliente'),
  clientesController.updateClientStatus
);

router.delete(
  '/:id',
  authorizeAny('Eliminar clientes'),
  clientesController.deleteClient
);

export default router;
