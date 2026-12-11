import cors from 'cors';
import express from 'express';
import { testDatabaseConnection } from './config/db.js';
import { env } from './config/env.js';
import { authenticate, authorizeAny } from './middlewares/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';

import authRoutes from './modules/auth/auth.routes.js';
import citasRoutes from './modules/citas/citas.routes.js';
import clientesRoutes from './modules/clientes/clientes.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import especialidadesRoutes from './modules/especialidades/especialidades.routes.js';
import horariosRoutes from './modules/horarios/horarios.routes.js';
import metodosPagoRoutes from './modules/metodos-pago/metodos-pago.routes.js';
import pagosRoutes from './modules/pagos/pagos.routes.js';
import rolesRoutes from './modules/roles/roles.routes.js';
import serviciosRoutes from './modules/servicios/servicios.routes.js';
import * as usuariosController from './modules/usuarios/usuarios.controller.js';
import usuariosRoutes from './modules/usuarios/usuarios.routes.js';

const app = express();

app.use(
  cors({
    origin: env.corsOrigin,
    credentials: env.corsOrigin !== '*',
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    name: 'API_Eko',
    version: '1.0.0',
    timezone: env.appTimezone,
  });
});

app.get('/health', async (_req, res, next) => {
  try {
    const db = await testDatabaseConnection();
    res.json({
      ok: true,
      status: 'up',
      database: 'connected',
      timestamp: db.now,
    });
  } catch (error) {
    next(error);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api', rolesRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.get(
  '/api/empleados/:id/servicios',
  authenticate,
  authorizeAny('Ver empleados', 'Ver usuarios', 'Ver servicios'),
  usuariosController.getEmployeeServices
);
app.put(
  '/api/empleados/:id/servicios',
  authenticate,
  authorizeAny('Editar empleados', 'Editar usuarios'),
  usuariosController.assignEmployeeServices
);
app.use('/api/especialidades', especialidadesRoutes);
app.use('/api/servicios', serviciosRoutes);
app.use('/api/horarios', horariosRoutes);
app.use('/api/citas', citasRoutes);
app.use('/api/clientes', clientesRoutes);
app.use('/api/metodos-pago', metodosPagoRoutes);
app.use('/api/pagos', pagosRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
