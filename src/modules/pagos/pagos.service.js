import { query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { getZonedParts, zonedLocalToDate } from '../../utils/datetime.js';
import {
  parseNonNegativeNumber,
  parsePositiveInt,
  parsePositiveNumber,
} from '../../utils/validators.js';

async function hydratePayments(paymentRows) {
  if (paymentRows.length === 0) return [];
  const pagoIds = paymentRows.map((p) => p.Id);
  const citaIds = paymentRows.map((p) => p.CitaId);

  const [detailsRes, servicesRes] = await Promise.all([
    query(
      `SELECT
         dp."Id",
         dp."PagoId",
         dp."MetodoPagoId",
         mp."Nombre" AS "MetodoPagoNombre",
         dp."FechaPago",
         dp."Monto",
         dp."Abono",
         dp."SaldoDeber"
       FROM detalle_pago dp
       INNER JOIN metodo_pago mp ON mp."Id" = dp."MetodoPagoId"
       WHERE dp."PagoId" = ANY($1::int[])
       ORDER BY dp."FechaPago", dp."Id"`,
      [pagoIds]
    ),
    query(
      `SELECT
         cs."CitaId",
         s."Nombre" AS "ServicioNombre",
         CONCAT_WS(' ',
           NULLIF(u."PrimerNombre", ''),
           NULLIF(u."SegundoNombre", ''),
           NULLIF(u."PrimerApellido", ''),
           NULLIF(u."SegundoApellido", '')
         ) AS "EmpleadoNombre"
       FROM cita_servicio cs
       INNER JOIN servicio s ON s."Id" = cs."ServicioId"
       INNER JOIN usuario u ON u."Id" = cs."EmpleadoId"
       WHERE cs."CitaId" = ANY($1::int[])
       ORDER BY cs."InicioPlanificado", cs."Id"`,
      [citaIds]
    ),
  ]);

  const detailsByPago = new Map();
  for (const d of detailsRes.rows) {
    if (!detailsByPago.has(d.PagoId)) detailsByPago.set(d.PagoId, []);
    detailsByPago.get(d.PagoId).push({
      id: d.Id,
      metodoPagoId: d.MetodoPagoId,
      metodoPagoNombre: d.MetodoPagoNombre,
      fechaPago: d.FechaPago,
      monto: Number(d.Monto),
      abono: Number(d.Abono),
      saldoDeber: Number(d.SaldoDeber),
    });
  }

  const servicesByCita = new Map();
  for (const s of servicesRes.rows) {
    if (!servicesByCita.has(s.CitaId)) {
      servicesByCita.set(s.CitaId, { servicios: [], empleados: new Set() });
    }
    const entry = servicesByCita.get(s.CitaId);
    entry.servicios.push(s.ServicioNombre);
    entry.empleados.add(s.EmpleadoNombre);
  }

  return paymentRows.map((p) => {
    const detalles = detailsByPago.get(p.Id) || [];
    const meta = servicesByCita.get(p.CitaId) || {
      servicios: [],
      empleados: new Set(),
    };
    const montoTotal = Number(p.MontoTotal);
    const descuento = Number(p.Descuento);
    const montoNeto = Math.max(0, Number((montoTotal - descuento).toFixed(2)));
    const esAnulada = p.CitaEstadoPago === 'Anulada';
    const montoPagado = esAnulada
      ? 0
      : Number(detalles.reduce((sum, d) => sum + d.abono, 0).toFixed(2));
    const saldoPendiente = esAnulada
      ? 0
      : Math.max(0, Number((montoNeto - montoPagado).toFixed(2)));

    let estado = 'Pendiente';
    if (esAnulada) {
      estado = 'Anulada';
    } else if (saldoPendiente === 0 && montoNeto > 0) {
      estado = 'Pagada';
    } else if (montoPagado > 0) {
      estado = 'Abono';
    }

    const citaStart = getZonedParts(p.CitaFechaHoraInicio, env.appTimezone);

    return {
      id: p.Id,
      citaId: p.CitaId,
      clienteId: p.ClienteId,
      clienteNombre: p.ClienteNombre,
      servicioNombre: meta.servicios.join(', '),
      empleadoNombre: [...meta.empleados].join(', '),
      fechaCita: citaStart.dateStr,
      horaCita: citaStart.timeStr.slice(0, 5),
      fecha: p.Fecha,
      montoTotal,
      descuento,
      montoNeto,
      montoPagado,
      saldoPendiente,
      estado,
      citaEstado: p.CitaEstado,
      citaEstadoPago: p.CitaEstadoPago,
      ultimoMetodoPago:
        detalles.length > 0
          ? detalles[detalles.length - 1].metodoPagoNombre
          : null,
      detalles,
    };
  });
}

export async function listPayments({ search, estado, empleadoId, fecha } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(CONCAT_WS(' ', cl."PrimerNombre", cl."SegundoNombre", cl."PrimerApellido", cl."SegundoApellido")) LIKE ${p}
        OR EXISTS (
          SELECT 1 FROM cita_servicio cs_s
          INNER JOIN servicio s_s ON s_s."Id" = cs_s."ServicioId"
          INNER JOIN usuario u_s ON u_s."Id" = cs_s."EmpleadoId"
          WHERE cs_s."CitaId" = c."Id"
            AND (
              LOWER(s_s."Nombre") LIKE ${p}
              OR LOWER(CONCAT_WS(' ', u_s."PrimerNombre", u_s."SegundoNombre", u_s."PrimerApellido", u_s."SegundoApellido")) LIKE ${p}
            )
        ))`
    );
  }

  if (empleadoId !== undefined && empleadoId !== '') {
    params.push(parsePositiveInt(empleadoId, 'empleadoId'));
    conditions.push(
      `EXISTS (SELECT 1 FROM cita_servicio cs_e WHERE cs_e."CitaId" = c."Id" AND cs_e."EmpleadoId" = $${params.length})`
    );
  }

  if (fecha && String(fecha).trim() !== '') {
    const dayStart = zonedLocalToDate(fecha, '00:00:00', env.appTimezone);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    params.push(dayStart.toISOString(), dayEnd.toISOString());
    conditions.push(
      `c."FechaHoraInicio" >= $${params.length - 1} AND c."FechaHoraInicio" < $${params.length}`
    );
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT
       p."Id",
       p."CitaId",
       p."Fecha",
       p."MontoTotal",
       p."Descuento",
       c."ClienteId",
       c."FechaHoraInicio" AS "CitaFechaHoraInicio",
       c."Estado" AS "CitaEstado",
       c."EstadoPago" AS "CitaEstadoPago",
       CONCAT_WS(' ',
         NULLIF(cl."PrimerNombre", ''),
         NULLIF(cl."SegundoNombre", ''),
         NULLIF(cl."PrimerApellido", ''),
         NULLIF(cl."SegundoApellido", '')
       ) AS "ClienteNombre"
     FROM pago p
     INNER JOIN cita c ON c."Id" = p."CitaId"
     INNER JOIN cliente cl ON cl."Id" = c."ClienteId"
     ${whereClause}
     ORDER BY p."Fecha" DESC, p."Id" DESC`,
    params
  );

  const hydrated = await hydratePayments(res.rows);
  if (estado && String(estado).trim() !== '') {
    const normalized = String(estado).trim().toLowerCase();
    return hydrated.filter((p) => p.estado.toLowerCase() === normalized);
  }
  return hydrated;
}

export async function listPayableAppointments() {
  const res = await query(
    `SELECT
       c."Id" AS "CitaId",
       c."FechaHoraInicio",
       c."Estado",
       c."EstadoPago",
       c."MontoPagado",
       CONCAT_WS(' ',
         NULLIF(cl."PrimerNombre", ''),
         NULLIF(cl."SegundoNombre", ''),
         NULLIF(cl."PrimerApellido", ''),
         NULLIF(cl."SegundoApellido", '')
       ) AS "ClienteNombre",
       COALESCE(SUM(cs."PrecioAplicado"), 0)::numeric(10,2) AS "ValorServicios",
       COALESCE(p."Descuento", 0)::numeric(10,2) AS "Descuento",
       COALESCE(STRING_AGG(DISTINCT s."Nombre", ', '), '') AS "Servicios",
       COALESCE(STRING_AGG(DISTINCT CONCAT_WS(' ',
         NULLIF(u."PrimerNombre", ''),
         NULLIF(u."PrimerApellido", '')
       ), ', '), '') AS "Empleados"
     FROM cita c
     INNER JOIN cliente cl ON cl."Id" = c."ClienteId"
     LEFT JOIN cita_servicio cs ON cs."CitaId" = c."Id"
     LEFT JOIN servicio s ON s."Id" = cs."ServicioId"
     LEFT JOIN usuario u ON u."Id" = cs."EmpleadoId"
     LEFT JOIN pago p ON p."CitaId" = c."Id"
     WHERE c."Estado" <> 'Cancelada'
       AND c."EstadoPago" <> 'Anulada'
     GROUP BY c."Id", cl."Id", p."Id"
     ORDER BY c."FechaHoraInicio" DESC`
  );

  const options = [];
  for (const row of res.rows) {
    const valorServicios = Number(row.ValorServicios);
    const descuento = Number(row.Descuento);
    const montoNeto = Math.max(0, Number((valorServicios - descuento).toFixed(2)));
    const montoPagado = Number(row.MontoPagado || 0);
    const saldoPendiente = Math.max(
      0,
      Number((montoNeto - montoPagado).toFixed(2))
    );
    if (saldoPendiente <= 0) continue;

    const local = getZonedParts(row.FechaHoraInicio, env.appTimezone);
    options.push({
      citaId: row.CitaId,
      clienteNombre: row.ClienteNombre,
      servicios: row.Servicios,
      empleados: row.Empleados,
      fecha: local.dateStr,
      hora: local.timeStr.slice(0, 5),
      montoTotal: valorServicios,
      descuento,
      montoNeto,
      montoPagado,
      saldoPendiente,
      estadoPago: row.EstadoPago,
    });
  }
  return options;
}

export async function getPaymentById(id) {
  const pagoId = parsePositiveInt(id, 'id');
  const res = await query(
    `SELECT
       p."Id",
       p."CitaId",
       p."Fecha",
       p."MontoTotal",
       p."Descuento",
       c."ClienteId",
       c."FechaHoraInicio" AS "CitaFechaHoraInicio",
       c."Estado" AS "CitaEstado",
       c."EstadoPago" AS "CitaEstadoPago",
       CONCAT_WS(' ',
         NULLIF(cl."PrimerNombre", ''),
         NULLIF(cl."SegundoNombre", ''),
         NULLIF(cl."PrimerApellido", ''),
         NULLIF(cl."SegundoApellido", '')
       ) AS "ClienteNombre"
     FROM pago p
     INNER JOIN cita c ON c."Id" = p."CitaId"
     INNER JOIN cliente cl ON cl."Id" = c."ClienteId"
     WHERE p."Id" = $1`,
    [pagoId]
  );

  if (res.rowCount === 0) {
    throw new AppError('Pago no encontrado.', 404);
  }

  const [payment] = await hydratePayments(res.rows);
  return payment;
}

async function applyPaymentToCita(client, { citaId, metodoPagoId, monto, descuento, fechaPago }) {
  const citaRes = await client.query(
    `SELECT * FROM cita WHERE "Id" = $1 FOR UPDATE`,
    [citaId]
  );
  if (citaRes.rowCount === 0) {
    throw new AppError('Cita no encontrada.', 404);
  }
  const cita = citaRes.rows[0];

  if (cita.Estado === 'Cancelada') {
    throw new AppError('No se pueden registrar pagos para una cita cancelada.', 400);
  }
  if (cita.EstadoPago === 'Anulada') {
    throw new AppError('El pago de esta cita se encuentra anulado. Restáuralo antes de registrar nuevos abonos.', 409);
  }

  const methodRes = await client.query(
    `SELECT "Id", "Nombre" FROM metodo_pago WHERE "Id" = $1`,
    [metodoPagoId]
  );
  if (methodRes.rowCount === 0) {
    throw new AppError('Método de pago no encontrado.', 400);
  }

  const totalRes = await client.query(
    `SELECT COALESCE(SUM("PrecioAplicado"), 0) AS total
     FROM cita_servicio
     WHERE "CitaId" = $1`,
    [citaId]
  );
  const valorServicios = Number(Number(totalRes.rows[0].total).toFixed(2));
  if (valorServicios <= 0) {
    throw new AppError('La cita no tiene servicios con valor a cobrar.', 400);
  }

  let pagoRes = await client.query(
    `SELECT * FROM pago WHERE "CitaId" = $1 FOR UPDATE`,
    [citaId]
  );

  let pago;
  if (pagoRes.rowCount === 0) {
    const discountValue =
      descuento !== undefined && descuento !== null
        ? parseNonNegativeNumber(descuento, 'descuento')
        : 0;
    if (discountValue >= valorServicios) {
      throw new AppError(
        'El descuento debe ser menor al valor total de la cita.',
        400
      );
    }

    const insertPago = await client.query(
      `INSERT INTO pago ("CitaId", "Fecha", "MontoTotal", "Descuento")
       VALUES ($1, CURRENT_TIMESTAMP, $2, $3)
       RETURNING *`,
      [citaId, valorServicios, discountValue]
    );
    pago = insertPago.rows[0];
  } else {
    pago = pagoRes.rows[0];
  }

  const paidBeforeRes = await client.query(
    `SELECT COALESCE(SUM("Abono"), 0) AS total_pagado
     FROM detalle_pago
     WHERE "PagoId" = $1`,
    [pago.Id]
  );
  const pagadoAntes = Number(
    Number(paidBeforeRes.rows[0].total_pagado).toFixed(2)
  );
  const montoNeto = Math.max(
    0,
    Number((Number(pago.MontoTotal) - Number(pago.Descuento)).toFixed(2))
  );
  const saldoAntes = Math.max(
    0,
    Number((montoNeto - pagadoAntes).toFixed(2))
  );

  if (saldoAntes <= 0) {
    throw new AppError('Esta cita ya se encuentra pagada en su totalidad.', 400);
  }

  if (monto > saldoAntes) {
    throw new AppError(
      `El monto (${monto}) supera el saldo pendiente (${saldoAntes}).`,
      400
    );
  }

  const nuevoPagado = Number((pagadoAntes + monto).toFixed(2));
  const nuevoSaldo = Math.max(
    0,
    Number((montoNeto - nuevoPagado).toFixed(2))
  );

  let fechaMovimiento = new Date();
  if (fechaPago) {
    const parsed = new Date(fechaPago);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError('fechaPago inválida.', 400);
    }
    fechaMovimiento = parsed;
  }

  await client.query(
    `INSERT INTO detalle_pago (
       "PagoId", "MetodoPagoId", "FechaPago", "Monto", "Abono", "SaldoDeber"
     )
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [pago.Id, metodoPagoId, fechaMovimiento.toISOString(), monto, monto, nuevoSaldo]
  );

  const nuevoEstadoPago = nuevoSaldo === 0 ? 'Pagada' : 'Abono';
  const debeMarcarAtendida = nuevoSaldo === 0 && cita.Estado !== 'Atendida';
  const nuevoEstadoCita = nuevoSaldo === 0 ? 'Atendida' : cita.Estado;

  await client.query(
    `UPDATE cita
     SET "EstadoPago" = $1,
         "MontoPagado" = $2,
         "Estado" = $3
     WHERE "Id" = $4`,
    [nuevoEstadoPago, nuevoPagado, nuevoEstadoCita, citaId]
  );

  if (debeMarcarAtendida) {
    await client.query(
      `UPDATE cliente SET "Visitas" = "Visitas" + 1 WHERE "Id" = $1`,
      [cita.ClienteId]
    );
  }

  return pago.Id;
}

export async function registerPayment(payload) {
  const citaId = parsePositiveInt(payload.citaId, 'citaId');
  const metodoPagoId = parsePositiveInt(payload.metodoPagoId, 'metodoPagoId');
  const monto = parsePositiveNumber(payload.monto, 'monto');

  const pagoId = await withTransaction((client) =>
    applyPaymentToCita(client, {
      citaId,
      metodoPagoId,
      monto,
      descuento: payload.descuento,
      fechaPago: payload.fechaPago,
    })
  );

  return getPaymentById(pagoId);
}

export async function addAbonoToPayment(id, payload) {
  const pagoId = parsePositiveInt(id, 'id');
  const metodoPagoId = parsePositiveInt(payload.metodoPagoId, 'metodoPagoId');
  const monto = parsePositiveNumber(payload.monto, 'monto');

  await withTransaction(async (client) => {
    const pagoRes = await client.query(
      `SELECT "CitaId" FROM pago WHERE "Id" = $1`,
      [pagoId]
    );
    if (pagoRes.rowCount === 0) {
      throw new AppError('Pago no encontrado.', 404);
    }

    await applyPaymentToCita(client, {
      citaId: pagoRes.rows[0].CitaId,
      metodoPagoId,
      monto,
      fechaPago: payload.fechaPago,
    });
  });

  return getPaymentById(pagoId);
}

export async function toggleVoidPayment(id) {
  const pagoId = parsePositiveInt(id, 'id');

  await withTransaction(async (client) => {
    const pagoRes = await client.query(
      `SELECT * FROM pago WHERE "Id" = $1 FOR UPDATE`,
      [pagoId]
    );
    if (pagoRes.rowCount === 0) {
      throw new AppError('Pago no encontrado.', 404);
    }
    const pago = pagoRes.rows[0];

    const citaRes = await client.query(
      `SELECT * FROM cita WHERE "Id" = $1 FOR UPDATE`,
      [pago.CitaId]
    );
    const cita = citaRes.rows[0];

    if (cita.EstadoPago !== 'Anulada') {
      await client.query(
        `UPDATE cita
         SET "EstadoPago" = 'Anulada',
             "MontoPagado" = 0
         WHERE "Id" = $1`,
        [cita.Id]
      );
    } else {
      const sumRes = await client.query(
        `SELECT COALESCE(SUM("Abono"), 0) AS total_pagado
         FROM detalle_pago
         WHERE "PagoId" = $1`,
        [pago.Id]
      );
      const totalPagado = Number(
        Number(sumRes.rows[0].total_pagado).toFixed(2)
      );
      const montoNeto = Math.max(
        0,
        Number((Number(pago.MontoTotal) - Number(pago.Descuento)).toFixed(2))
      );
      const saldo = Math.max(0, Number((montoNeto - totalPagado).toFixed(2)));
      const nextEstadoPago =
        saldo === 0 && montoNeto > 0
          ? 'Pagada'
          : totalPagado > 0
            ? 'Abono'
            : 'Sin pago';

      const markAttended = saldo === 0 && cita.Estado !== 'Atendida';
      const nextCitaEstado = saldo === 0 ? 'Atendida' : cita.Estado;

      await client.query(
        `UPDATE cita
         SET "EstadoPago" = $1,
             "MontoPagado" = $2,
             "Estado" = $3
         WHERE "Id" = $4`,
        [nextEstadoPago, totalPagado, nextCitaEstado, cita.Id]
      );

      if (markAttended) {
        await client.query(
          `UPDATE cliente SET "Visitas" = "Visitas" + 1 WHERE "Id" = $1`,
          [cita.ClienteId]
        );
      }
    }
  });

  return getPaymentById(pagoId);
}
