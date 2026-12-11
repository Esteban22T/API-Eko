import app from './app.js';
import { testDatabaseConnection } from './config/db.js';
import { assertRequiredEnv, env } from './config/env.js';

async function bootstrap() {
  assertRequiredEnv();
  await testDatabaseConnection();

  app.listen(env.port, () => {
    console.log(`API_Eko escuchando en http://localhost:${env.port}`);
  });
}

bootstrap().catch((error) => {
  console.error('No se pudo iniciar API_Eko:', error.message);
  process.exit(1);
});
