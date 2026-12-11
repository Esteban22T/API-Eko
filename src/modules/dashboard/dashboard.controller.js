import { asyncHandler } from '../../utils/async-handler.js';
import * as dashboardService from './dashboard.service.js';

export const getSummary = asyncHandler(async (_req, res) => {
  const resumen = await dashboardService.getDashboardSummary();
  res.json({ ok: true, resumen });
});

export const getReports = asyncHandler(async (req, res) => {
  const reporte = await dashboardService.getReports({
    desde: req.query.desde,
    hasta: req.query.hasta,
  });
  res.json({ ok: true, reporte });
});
