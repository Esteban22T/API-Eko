import { query } from '../../config/db.js';
import { AppError } from '../../utils/app-error.js';
import { parsePositiveInt, requireString } from '../../utils/validators.js';

function mapPaymentMethod(row) {
  return {
    id: row.Id,
    nombre: row.Nombre,
  };
}

export async function listPaymentMethods() {
  const res = await query(
    `SELECT "Id", "Nombre" FROM metodo_pago ORDER BY "Id"`
  );
  return res.rows.map(mapPaymentMethod);
}

export async function createPaymentMethod(payload) {
  const nombre = requireString(payload.nombre, 'nombre', { maxLength: 20 });

  const duplicate = await query(
    `SELECT "Id" FROM metodo_pago WHERE LOWER("Nombre") = LOWER($1)`,
    [nombre]
  );
  if (duplicate.rowCount > 0) {
    throw new AppError('Ya existe un método de pago con ese nombre.', 409);
  }

  const res = await query(
    `INSERT INTO metodo_pago ("Nombre")
     VALUES ($1)
     RETURNING "Id", "Nombre"`,
    [nombre]
  );
  return mapPaymentMethod(res.rows[0]);
}

export async function updatePaymentMethod(id, payload) {
  const methodId = parsePositiveInt(id, 'id');
  const nombre = requireString(payload.nombre, 'nombre', { maxLength: 20 });

  const existing = await query(
    `SELECT "Id" FROM metodo_pago WHERE "Id" = $1`,
    [methodId]
  );
  if (existing.rowCount === 0) {
    throw new AppError('Método de pago no encontrado.', 404);
  }

  const duplicate = await query(
    `SELECT "Id" FROM metodo_pago WHERE LOWER("Nombre") = LOWER($1) AND "Id" <> $2`,
    [nombre, methodId]
  );
  if (duplicate.rowCount > 0) {
    throw new AppError('Ya existe otro método de pago con ese nombre.', 409);
  }

  const res = await query(
    `UPDATE metodo_pago SET "Nombre" = $1 WHERE "Id" = $2 RETURNING "Id", "Nombre"`,
    [nombre, methodId]
  );
  return mapPaymentMethod(res.rows[0]);
}

export async function deletePaymentMethod(id) {
  const methodId = parsePositiveInt(id, 'id');
  const existing = await query(
    `SELECT "Id" FROM metodo_pago WHERE "Id" = $1`,
    [methodId]
  );
  if (existing.rowCount === 0) {
    throw new AppError('Método de pago no encontrado.', 404);
  }

  const inUse = await query(
    `SELECT 1 FROM detalle_pago WHERE "MetodoPagoId" = $1 LIMIT 1`,
    [methodId]
  );
  if (inUse.rowCount > 0) {
    throw new AppError(
      'No se puede eliminar el método de pago porque tiene movimientos registrados.',
      409
    );
  }

  await query(`DELETE FROM metodo_pago WHERE "Id" = $1`, [methodId]);
}
