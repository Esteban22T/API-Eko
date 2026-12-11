import { Router } from 'express';
import { authenticate, authorizeAny } from '../../middlewares/auth.middleware.js';
import * as dashboardController from './dashboard.controller.js';

const router = Router();

router.use(authenticate);

router.get(
  '/resumen',
  authorizeAny('Ver dashboard'),
  dashboardController.getSummary
);

router.get(
  '/reportes',
  authorizeAny('Generar reportes'),
  dashboardController.getReports
);

export default router;
