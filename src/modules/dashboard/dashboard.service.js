import { query } from '../../config/db.js';
import { env } from '../../config/env.js';
import { zonedLocalToDate } from '../../utils/datetime.js';

export async function getDashboardSummary() {
  const [financeRes, apptRes, clientRes, userRes] = await Promise.all([
    query(`
      WITH cita_totales AS (
        SELECT
          c."Id",
          c."Estado",
          c."EstadoPago",
          c."MontoPagado",
          COALESCE(SUM(cs."PrecioAplicado"), 0) AS valor_servicios,
          COALESCE(p."Descuento", 0) AS descuento
        FROM cita c
        LEFT JOIN cita_servicio cs ON cs."CitaId" = c."Id"
        LEFT JOIN pago p ON p."CitaId" = c."Id"
        GROUP BY c."Id", p."Id"
      )
      SELECT
        COALESCE(SUM(CASE WHEN "EstadoPago" <> 'Anulada' THEN "MontoPagado" ELSE 0 END), 0)::numeric(12,2) AS ingresos_recibidos,
        COALESCE(SUM(
          CASE
            WHEN "Estado" <> 'Cancelada' AND "EstadoPago" <> 'Anulada'
              THEN GREATEST(valor_servicios - descuento - "MontoPagado", 0)
            ELSE 0
          END
        ), 0)::numeric(12,2) AS saldo_pendiente,
        COUNT(*) FILTER (WHERE "EstadoPago" = 'Pagada')::int AS ventas_pagadas,
        COUNT(*) FILTER (WHERE "EstadoPago" = 'Abono')::int AS ventas_abono,
        COUNT(*) FILTER (WHERE "EstadoPago" = 'Anulada')::int AS ventas_anuladas
      FROM cita_totales
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE "Estado" IN ('Programada', 'Confirmada'))::int AS citas_por_atender,
        COUNT(*) FILTER (WHERE "Estado" = 'Atendida')::int AS citas_atendidas,
        COUNT(*) FILTER (WHERE "Estado" = 'Cancelada')::int AS citas_canceladas,
        COUNT(*)::int AS citas_totales
      FROM cita
    `),
    query(`
      SELECT
        COUNT(*)::int AS clientes_registrados,
        COUNT(*) FILTER (WHERE "Activo" = true)::int AS clientes_activos,
        COALESCE(SUM("Visitas"), 0)::int AS total_visitas,
        COUNT(*) FILTER (WHERE "Visitas" >= 10)::int AS clientes_vip
      FROM cliente
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE "Activo" = true)::int AS usuarios_activos,
        COUNT(*)::int AS usuarios_totales
      FROM usuario
    `),
  ]);

  const finance = financeRes.rows[0];
  const appts = apptRes.rows[0];
  const clients = clientRes.rows[0];
  const users = userRes.rows[0];

  return {
    ingresosRecibidos: Number(finance.ingresos_recibidos),
    saldoPendiente: Number(finance.saldo_pendiente),
    ventasPagadas: finance.ventas_pagadas,
    ventasAbono: finance.ventas_abono,
    ventasAnuladas: finance.ventas_anuladas,
    citasPorAtender: appts.citas_por_atender,
    citasAtendidas: appts.citas_atendidas,
    citasCanceladas: appts.citas_canceladas,
    citasTotales: appts.citas_totales,
    clientesRegistrados: clients.clientes_registrados,
    clientesActivos: clients.clientes_activos,
    totalVisitas: clients.total_visitas,
    clientesVip: clients.clientes_vip,
    usuariosActivos: users.usuarios_activos,
    usuariosTotales: users.usuarios_totales,
  };
}

export async function getReports({ desde, hasta } = {}) {
  const params = [];
  const dateFilterPago = [];
  const dateFilterCita = [];

  if (desde) {
    const start = zonedLocalToDate(desde, '00:00:00', env.appTimezone);
    params.push(start.toISOString());
    dateFilterPago.push(`dp."FechaPago" >= $${params.length}`);
    dateFilterCita.push(`c."FechaHoraInicio" >= $${params.length}`);
  }
  if (hasta) {
    const endStart = zonedLocalToDate(hasta, '00:00:00', env.appTimezone);
    const endExclusive = new Date(endStart.getTime() + 24 * 60 * 60 * 1000);
    params.push(endExclusive.toISOString());
    dateFilterPago.push(`dp."FechaPago" < $${params.length}`);
    dateFilterCita.push(`c."FechaHoraInicio" < $${params.length}`);
  }

  const wherePago =
    dateFilterPago.length > 0 ? `AND ${dateFilterPago.join(' AND ')}` : '';
  const whereCita =
    dateFilterCita.length > 0 ? `WHERE ${dateFilterCita.join(' AND ')}` : '';
  const whereCitaAnd =
    dateFilterCita.length > 0 ? `AND ${dateFilterCita.join(' AND ')}` : '';

  const [byMethod, byStatus, topServices, topEmployees] = await Promise.all([
    query(
      `SELECT
         mp."Nombre" AS metodo,
         COUNT(dp."Id")::int AS movimientos,
         COALESCE(SUM(dp."Abono"), 0)::numeric(12,2) AS total
       FROM detalle_pago dp
       INNER JOIN pago p ON p."Id" = dp."PagoId"
       INNER JOIN cita c ON c."Id" = p."CitaId"
       INNER JOIN metodo_pago mp ON mp."Id" = dp."MetodoPagoId"
       WHERE c."EstadoPago" <> 'Anulada' ${wherePago}
       GROUP BY mp."Nombre"
       ORDER BY total DESC`,
      params
    ),
    query(
      `SELECT c."Estado" AS estado, COUNT(*)::int AS cantidad
       FROM cita c
       ${whereCita}
       GROUP BY c."Estado"
       ORDER BY cantidad DESC`,
      params
    ),
    query(
      `SELECT
         s."Id" AS servicio_id,
         s."Nombre" AS servicio,
         COUNT(cs."Id")::int AS veces_agendado,
         COALESCE(SUM(cs."PrecioAplicado"), 0)::numeric(12,2) AS monto_generado
       FROM cita_servicio cs
       INNER JOIN cita c ON c."Id" = cs."CitaId"
       INNER JOIN servicio s ON s."Id" = cs."ServicioId"
       WHERE c."Estado" <> 'Cancelada' ${whereCitaAnd}
       GROUP BY s."Id", s."Nombre"
       ORDER BY veces_agendado DESC, monto_generado DESC
       LIMIT 10`,
      params
    ),
    query(
      `SELECT
         u."Id" AS empleado_id,
         CONCAT_WS(' ',
           NULLIF(u."PrimerNombre", ''),
           NULLIF(u."PrimerApellido", '')
         ) AS empleado,
         COUNT(cs."Id")::int AS servicios_atendidos,
         COALESCE(SUM(cs."PrecioAplicado"), 0)::numeric(12,2) AS monto_generado
       FROM cita_servicio cs
       INNER JOIN cita c ON c."Id" = cs."CitaId"
       INNER JOIN usuario u ON u."Id" = cs."EmpleadoId"
       WHERE c."Estado" <> 'Cancelada' ${whereCitaAnd}
       GROUP BY u."Id", u."PrimerNombre", u."PrimerApellido"
       ORDER BY servicios_atendidos DESC, monto_generado DESC
       LIMIT 10`,
      params
    ),
  ]);

  return {
    rango: { desde: desde || null, hasta: hasta || null },
    ingresosPorMetodoPago: byMethod.rows.map((r) => ({
      metodo: r.metodo,
      movimientos: r.movimientos,
      total: Number(r.total),
    })),
    citasPorEstado: byStatus.rows,
    serviciosMasSolicitados: topServices.rows.map((r) => ({
      servicioId: r.servicio_id,
      servicio: r.servicio,
      vecesAgendado: r.veces_agendado,
      montoGenerado: Number(r.monto_generado),
    })),
    rendimientoEmpleados: topEmployees.rows.map((r) => ({
      empleadoId: r.empleado_id,
      empleado: r.empleado,
      serviciosAtendidos: r.servicios_atendidos,
      montoGenerado: Number(r.monto_generado),
    })),
  };
}
