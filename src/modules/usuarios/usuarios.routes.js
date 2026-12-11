import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as usuariosController from './usuarios.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorizeAny(
    'Ver usuarios',
    'Buscar y filtrar Usuarios',
    'Ver empleados',
    'Buscar y filtrar Empleado'
  ),
  usuariosController.listUsers
);

router.get(
  '/:id',
  authorizeAny('Ver usuarios', 'Ver empleados'),
  usuariosController.getUserById
);

router.post(
  '/',
  authorizeAny('Crear usuarios', 'Crear empleados'),
  usuariosController.createUser
);

router.put(
  '/:id',
  authorizeAny('Editar usuarios', 'Editar empleados'),
  usuariosController.updateUser
);

router.patch(
  '/:id/estado',
  authorizeAny('Cambiar estado usuario', 'Cambiar estado empleado'),
  usuariosController.updateUserStatus
);

router.put(
  '/:id/roles',
  authorizeAny('Asignar rol'),
  usuariosController.assignUserRoles
);

router.put(
  '/:id/especialidades',
  authorizeAny('Editar usuarios', 'Editar empleados'),
  usuariosController.assignUserSpecialties
);

router.get(
  '/:id/servicios',
  authorizeAny('Ver empleados', 'Ver usuarios', 'Ver servicios'),
  usuariosController.getEmployeeServices
);

router.put(
  '/:id/servicios',
  authorizeAny('Editar empleados', 'Editar usuarios'),
  usuariosController.assignEmployeeServices
);

router.delete(
  '/:id',
  authorizeAny('Eliminar usuarios'),
  usuariosController.deleteUser
);

export default router;
