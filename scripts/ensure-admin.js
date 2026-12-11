import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../src/config/db.js';
import { assertRequiredEnv } from '../src/config/env.js';

const ADMIN_EMAIL = 'admin@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_ROLE_NAME = 'Administrador';
const BCRYPT_ROUNDS = 12;

async function ensureAdmin() {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 16) {
    throw new Error(
      'Define ADMIN_PASSWORD con al menos 16 caracteres antes de ejecutar este script.'
    );
  }
  assertRequiredEnv();

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, BCRYPT_ROUNDS);
  const hashMatches = await bcrypt.compare(ADMIN_PASSWORD, passwordHash);
  if (!hashMatches) {
    throw new Error('La verificación del hash bcrypt falló inesperadamente.');
  }

  const result = await withTransaction(async (client) => {
    await client.query(
      `UPDATE rol
       SET "Nombre" = $1
       WHERE LOWER("Nombre") = LOWER($2)
         AND NOT EXISTS (
           SELECT 1 FROM rol WHERE LOWER("Nombre") = LOWER($1)
         )`,
      [ADMIN_ROLE_NAME, 'Administradora']
    );
    await client.query(
      `UPDATE usuario
       SET "Cargo" = 'Administrador'
       WHERE LOWER("Cargo") = 'administradora'`
    );

    let roleRes = await client.query(
      `SELECT "Id", "Nombre", "Activo"
       FROM rol
       WHERE LOWER("Nombre") = LOWER($1)
       LIMIT 1`,
      [ADMIN_ROLE_NAME]
    );

    let roleId;
    if (roleRes.rowCount === 0) {
      const insertedRole = await client.query(
        `INSERT INTO rol ("Nombre", "Descripcion", "Activo")
         VALUES ($1, $2, true)
         RETURNING "Id"`,
        [ADMIN_ROLE_NAME, 'Acceso total al sistema']
      );
      roleId = insertedRole.rows[0].Id;
    } else {
      roleId = roleRes.rows[0].Id;
      if (!roleRes.rows[0].Activo) {
        await client.query(`UPDATE rol SET "Activo" = true WHERE "Id" = $1`, [roleId]);
      }
    }

    const userRes = await client.query(
      `SELECT "Id", "Email", "Activo"
       FROM usuario
       WHERE LOWER("Email") = LOWER($1)
       LIMIT 1`,
      [ADMIN_EMAIL]
    );

    let userId;
    let action;
    if (userRes.rowCount === 0) {
      const insertedUser = await client.query(
        `INSERT INTO usuario (
           "PrimerNombre", "SegundoNombre", "PrimerApellido", "SegundoApellido",
           "Telefono", "Email", "Password", "Activo", "FechaRegistro",
           "Documento", "TipoDocumento", "Cargo"
         ) VALUES (
           'Administración', '', 'EKO+', '',
           '3104567890', $1, $2, true, CURRENT_TIMESTAMP,
           'ADMIN-001', 'Interno', 'Administrador'
         )
         RETURNING "Id"`,
        [ADMIN_EMAIL, passwordHash]
      );
      userId = insertedUser.rows[0].Id;
      action = 'creado';
    } else {
      userId = userRes.rows[0].Id;
      await client.query(
        `UPDATE usuario
         SET "Email" = $1,
             "Password" = $2,
             "Activo" = true
         WHERE "Id" = $3`,
        [ADMIN_EMAIL, passwordHash, userId]
      );
      action = 'actualizado';
    }

    await client.query(
      `INSERT INTO usuario_rol ("UsuarioId", "RolId")
       VALUES ($1, $2)
       ON CONFLICT ("UsuarioId", "RolId") DO NOTHING`,
      [userId, roleId]
    );

    await client.query(
      `DELETE FROM auth_login_attempts WHERE LOWER("Email") = LOWER($1)`,
      [ADMIN_EMAIL]
    );

    return { userId, roleId, action };
  });

  console.log(
    `Usuario ${ADMIN_EMAIL} ${result.action} (Id=${result.userId}), Activo=true, RolId=${result.roleId} (${ADMIN_ROLE_NAME}), contraseña hasheada con bcryptjs.`
  );
}

ensureAdmin()
  .catch((err) => {
    console.error('Error asegurando usuario administrador:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
