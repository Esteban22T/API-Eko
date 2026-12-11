import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as rolesController from './roles.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/permisos',
  authorizeAny('Ver roles', 'Asignar permisos'),
  rolesController.listPermissions
);

router.get(
  '/roles',
  authorizeAny('Ver roles', 'Buscar y filtrar Roles', 'Asignar rol'),
  rolesController.listRoles
);

router.get(
  '/roles/:id',
  authorizeAny('Ver roles'),
  rolesController.getRoleById
);

router.post(
  '/roles',
  authorizeAny('Crear roles'),
  rolesController.createRole
);

router.put(
  '/roles/:id',
  authorizeAny('Editar roles'),
  rolesController.updateRole
);

router.patch(
  '/roles/:id/estado',
  authorizeAny('Cambiar estado rol'),
  rolesController.updateRoleStatus
);

router.put(
  '/roles/:id/permisos',
  authorizeAny('Asignar permisos'),
  rolesController.assignRolePermissions
);

router.delete(
  '/roles/:id',
  authorizeAny('Eliminar roles'),
  rolesController.deleteRole
);

export default router;
