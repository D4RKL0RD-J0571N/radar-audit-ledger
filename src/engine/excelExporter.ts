import ExcelJS from 'exceljs';
import {
  AuditedRadarResult,
  CanonicalExportPayload,
  ReceptionReconciliation,
  SupplierAlias,
} from '../types/radar';

export function buildCanonicalJsonPayload(
  audit: AuditedRadarResult,
  aliases: SupplierAlias[],
  receptionReconciliations: ReceptionReconciliation[] = []
): CanonicalExportPayload {
  return {
    schema_version: '1.1.0',
    exported_at: new Date().toISOString(),
    import_metadata: audit.metadata,
    audit_config: audit.config,
    kpis: audit.kpis,
    containers: audit.containers,
    container_balance_flows: audit.container_balance_flows,
    po_lines: audit.po_lines,
    po_chains: audit.po_chains,
    balance_mappings: audit.balance_mappings,
    parse_warnings: audit.parse_warnings,
    sequence_issues: audit.sequence_issues,
    supplier_aliases: aliases,
    reception_reconciliations: receptionReconciliations,
  };
}

export function buildContainerSummaryJson(audit: AuditedRadarResult) {
  return {
    schema_version: '1.0.0',
    exported_at: new Date().toISOString(),
    source_file: audit.metadata.file_name,
    source_sha256: audit.metadata.sha256,
    years: audit.metadata.selected_years,
    containers: audit.containers.map((c) => ({
      container_code: c.container_code,
      container_key: c.container_key,
      year: c.year,
      container_id_raw: c.container_id_raw,
      container_numbers: c.container_numbers,
      is_multi_container: c.is_multi_container,
      container_type: c.container_type,
      cbm_header: c.cbm_header,
      cbm_computed: c.integrity.computed_cbm,
      fecha_apertura: c.fecha_apertura,
      etd: c.etd,
      eta_naviera: c.eta_naviera,
      tt_nav: c.tt_nav,
      eta_promedio: c.eta_promedio,
      tt_prom: c.tt_prom,
      fecha_proyeccion_pagos: c.fecha_proyeccion_pagos,
      freight_usd: c.freight_footer_usd,
      bultos_computed: c.integrity.computed_bultos,
      unidades_computed: c.integrity.computed_unidades,
      pedido_usd: c.integrity.computed_pedido_usd,
      monto_fact_usd: c.integrity.computed_monto_fact_usd,
      dif_usd: c.integrity.computed_dif_usd,
      line_count: c.line_count,
      has_discrepancy: c.integrity.has_discrepancy,
      discrepancy_reasons: c.integrity.discrepancy_reasons,
      footer_costs: c.footer_costs,
      balance_flow: audit.container_balance_flows[c.container_key] ?? null,
    })),
  };
}

export function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJsonFile(data: unknown, fileName: string): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerFileDownload(blob, fileName);
}

const CURRENCY_FMT = '"$"#,##0.00;("$"#,##0.00);"-"';
const INT_FMT = '#,##0';
const CBM_FMT = '#,##0.00';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 10,
  bold: true,
  color: { argb: 'FFFFFFFF' },
};

function styleHeaderRow(ws: ExcelJS.Worksheet, rowNumber = 1) {
  const row = ws.getRow(rowNumber);
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });
}

function autoFitColumns(ws: ExcelJS.Worksheet, minWidth = 10, maxWidth = 44) {
  ws.columns.forEach((col) => {
    if (!col || !col.eachCell) return;
    let maxLen = minWidth;
    col.eachCell({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      const text =
        val === null || val === undefined
          ? ''
          : typeof val === 'object' && 'text' in val
            ? String((val as { text: string }).text)
            : String(val);
      maxLen = Math.max(maxLen, Math.min(maxWidth, text.length + 3));
    });
    col.width = maxLen;
  });
}

function chainStatusLabel(status: string): string {
  switch (status) {
    case 'OPEN_REAL_BALANCE':
      return 'Saldo Real Abierto';
    case 'DUST_BALANCE':
      return 'Saldo Polvo';
    case 'OVER_INVOICED':
      return 'Sobrefacturado';
    case 'CLOSED':
      return 'Cerrado';
    default:
      return status;
  }
}

function dispositionLabel(disposition: string): string {
  switch (disposition) {
    case 'SIN_BRECHA':
      return 'Sin brecha OC vs Factura';
    case 'SOBREFACTURADO':
      return 'Sobrefacturado en unidades';
    case 'RASTREADO_EXACTO_OTRO_IMP':
      return 'Rastreado en otro IMP';
    case 'RASTREADO_PARCIAL_OTRO_IMP':
      return 'Parcial otro IMP + Cancelado';
    case 'CANCELADO_SIN_RASTRO':
      return 'Cancelado (sin rastro RADAR)';
    default:
      return disposition;
  }
}

export async function generateExecutiveExcelBuffer(
  audit: AuditedRadarResult,
  receptionReconciliations: ReceptionReconciliation[] = []
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'RADAR Audit & Ledger';
  wb.created = new Date();

  // =========================================================================
  // 1. Resumen Auditoria
  // =========================================================================
  const wsSummary = wb.addWorksheet('Resumen Auditoria', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  wsSummary.mergeCells('A1:D1');
  const titleCell = wsSummary.getCell('A1');
  titleCell.value = 'RADAR Audit & Ledger — Reporte Ejecutivo de Auditoría';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = HEADER_FILL;
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSummary.getRow(1).height = 30;

  wsSummary.getCell('A2').value = `Archivo fuente: ${audit.metadata.file_name} · Años: ${audit.metadata.selected_years.join(', ')} · Corte: ${audit.config.referenceDateIso ?? ''} · SHA-256: ${audit.metadata.sha256.slice(0, 16)}...`;
  wsSummary.getCell('A2').font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF475569' } };
  wsSummary.mergeCells('A2:D2');

  wsSummary.getRow(3).values = ['Indicador de Auditoría', 'Valor', 'Monto USD', 'Observación'];
  styleHeaderRow(wsSummary, 3);

  const summaryRows: [string, number | string, number | null, string][] = [
    ['Hojas RADAR procesadas', audit.kpis.sheets_processed, null, audit.metadata.selected_years.join(', ')],
    ['Bloques / Contenedores', audit.kpis.containers_count, null, `${audit.kpis.container_discrepancies_count} con descuadre`],
    ['Líneas de PO normalizadas', audit.kpis.po_lines_count, audit.kpis.total_monto_fact_usd, 'Monto total facturado'],
    ['Cadenas PO únicas', audit.kpis.po_chains_count, null, 'Agrupadas cronológicamente'],
    ['Saldos Reales Abiertos', audit.kpis.open_real_balances_count, audit.kpis.open_real_balances_usd, `Umbral >= $${audit.config.dustThresholdUsd} USD`],
    ['Saldos Estancados (> 60 días)', audit.kpis.stagnant_60_count, audit.kpis.stagnant_60_usd, 'Desde último ETD'],
    ['Saldos Estancados (> 90 días)', audit.kpis.stagnant_90_count, audit.kpis.stagnant_90_usd, 'Prioridad crítica de seguimiento'],
    ['Saldos Polvo / Residuales', audit.kpis.dust_balances_count, audit.kpis.dust_balances_usd, `Candidatos a cierre administrativo (< $${audit.config.dustThresholdUsd})`],
    ['Rupturas de Arrastre (Rollover)', audit.kpis.rollover_mismatches_count, null, `Tolerancia +/- $${audit.config.rolloverToleranceUsd.toFixed(2)} USD`],
    ['Referencias de Contenedor Rotas', audit.kpis.broken_refs_count, null, 'Col I apunta a contenedor sin el PO'],
    ['POs con Sobrefacturación', audit.kpis.over_invoiced_count, null, 'Líneas con Dif > +$1.00 USD'],
    ['Alertas de Parsing e Integridad', audit.kpis.parse_warnings_count, null, 'Reparaciones automáticas y hallazgos'],
  ];

  summaryRows.forEach((r, idx) => {
    const row = wsSummary.addRow(r);
    row.getCell(2).numFmt = INT_FMT;
    if (r[2] !== null) row.getCell(3).numFmt = CURRENCY_FMT;
    if (idx === 4 || idx === 5 || idx === 6) {
      row.getCell(1).font = { bold: true, color: { argb: 'FFB91C1C' } };
      row.getCell(3).font = { bold: true, color: { argb: 'FFB91C1C' } };
    }
  });
  autoFitColumns(wsSummary, 14, 48);

  // =========================================================================
  // 2. Saldos Abiertos PO
  // =========================================================================
  const wsOpen = wb.addWorksheet('Saldos Abiertos PO', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsOpen.columns = [
    { header: 'PO Normalizado', key: 'po_norm' },
    { header: 'Estado', key: 'status' },
    { header: 'Proveedor RADAR', key: 'supplier_raw' },
    { header: 'Razón Social SAP', key: 'supplier_sap' },
    { header: 'Temporada', key: 'season' },
    { header: 'Años', key: 'years' },
    { header: 'Embarques', key: 'shipments' },
    { header: 'Último Contenedor', key: 'last_cont' },
    { header: 'Último ETD', key: 'last_etd' },
    { header: 'Antigüedad (días)', key: 'aging' },
    { header: 'Pedido Inicial USD', key: 'initial_pedido' },
    { header: 'Facturado Acum USD', key: 'total_fact' },
    { header: 'Saldo Pendiente USD', key: 'remaining' },
    { header: 'Ruptura Arrastre', key: 'rollover' },
    { header: 'Ref Rota', key: 'broken_ref' },
  ];
  styleHeaderRow(wsOpen, 1);

  const openAndDust = audit.po_chains.filter(
    (c) => c.status === 'OPEN_REAL_BALANCE' || c.status === 'DUST_BALANCE'
  );
  for (const chain of openAndDust) {
    const last = chain.shipments[chain.shipments.length - 1];
    const row = wsOpen.addRow({
      po_norm: chain.po_norm,
      status: chainStatusLabel(chain.status),
      supplier_raw: chain.primary_supplier_raw,
      supplier_sap: chain.primary_supplier_sap,
      season: chain.seasons.join(' / '),
      years: chain.years.join(', '),
      shipments: chain.shipment_count,
      last_cont: last.container_code,
      last_etd: chain.last_etd ?? '',
      aging: chain.aging_days ?? '',
      initial_pedido: chain.initial_pedido_usd,
      total_fact: chain.total_monto_fact_usd,
      remaining: chain.remaining_balance_usd,
      rollover: chain.has_rollover_mismatch ? 'SÍ' : 'NO',
      broken_ref: chain.has_broken_ref ? 'SÍ' : 'NO',
    });

    row.getCell('initial_pedido').numFmt = CURRENCY_FMT;
    row.getCell('total_fact').numFmt = CURRENCY_FMT;
    row.getCell('remaining').numFmt = CURRENCY_FMT;

    if (chain.is_stagnant_90) {
      row.getCell('aging').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      row.getCell('aging').font = { bold: true, color: { argb: 'FFB91C1C' } };
    } else if (chain.is_stagnant_60) {
      row.getCell('aging').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell('aging').font = { bold: true, color: { argb: 'FFB45309' } };
    }
  }
  wsOpen.autoFilter = { from: 'A1', to: 'O1' };
  autoFitColumns(wsOpen);

  // =========================================================================
  // 3. Cadenas PO
  // =========================================================================
  const wsChains = wb.addWorksheet('Cadenas PO', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsChains.columns = [
    { header: 'PO Normalizado', key: 'po_norm' },
    { header: 'Estado Cadena', key: 'status' },
    { header: 'Inter-Año', key: 'inter_year' },
    { header: 'Proveedor RADAR', key: 'supplier_raw' },
    { header: 'Razón Social SAP', key: 'supplier_sap' },
    { header: 'Secuencia Contenedores', key: 'seq' },
    { header: 'Unidades Total', key: 'units' },
    { header: 'Bultos Total', key: 'bultos' },
    { header: 'Pedido Inicial USD', key: 'initial_pedido' },
    { header: 'Facturado Total USD', key: 'total_fact' },
    { header: 'Saldo Restante USD', key: 'remaining' },
    { header: 'Sobrefacturación USD', key: 'over_inv' },
    { header: 'Último ETD', key: 'last_etd' },
    { header: 'Ruptura Arrastre', key: 'rollover' },
    { header: 'Ref Rota', key: 'broken_ref' },
  ];
  styleHeaderRow(wsChains, 1);

  for (const chain of audit.po_chains) {
    const seq = chain.shipments
      .map((s) => s.container_code)
      .join(' -> ');
    const row = wsChains.addRow({
      po_norm: chain.po_norm,
      status: chainStatusLabel(chain.status),
      inter_year: chain.is_inter_year ? 'SÍ' : 'NO',
      supplier_raw: chain.primary_supplier_raw,
      supplier_sap: chain.primary_supplier_sap,
      seq,
      units: chain.total_unidades,
      bultos: chain.total_bultos,
      initial_pedido: chain.initial_pedido_usd,
      total_fact: chain.total_monto_fact_usd,
      remaining: chain.remaining_balance_usd,
      over_inv: chain.total_over_invoiced_usd,
      last_etd: chain.last_etd ?? '',
      rollover: chain.has_rollover_mismatch ? 'SÍ' : 'NO',
      broken_ref: chain.has_broken_ref ? 'SÍ' : 'NO',
    });

    row.getCell('units').numFmt = INT_FMT;
    row.getCell('bultos').numFmt = INT_FMT;
    row.getCell('initial_pedido').numFmt = CURRENCY_FMT;
    row.getCell('total_fact').numFmt = CURRENCY_FMT;
    row.getCell('remaining').numFmt = CURRENCY_FMT;
    row.getCell('over_inv').numFmt = CURRENCY_FMT;
  }
  wsChains.autoFilter = { from: 'A1', to: 'O1' };
  autoFitColumns(wsChains);

  // =========================================================================
  // 4. Contenedores
  // =========================================================================
  const wsCont = wb.addWorksheet('Contenedores', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsCont.columns = [
    { header: 'Contenedor', key: 'code' },
    { header: 'Año', key: 'year' },
    { header: 'ID Original', key: 'id' },
    { header: 'Formato', key: 'format' },
    { header: 'Tipo', key: 'type' },
    { header: 'CBM Encabezado', key: 'cbm_h' },
    { header: 'CBM Calculado', key: 'cbm_c' },
    { header: 'ETD', key: 'etd' },
    { header: 'ETA Naviera', key: 'eta_nav' },
    { header: 'ETA Promedio', key: 'eta_prom' },
    { header: 'Flete Pie USD', key: 'freight' },
    { header: 'Líneas PO', key: 'lines' },
    { header: 'Bultos Calc', key: 'bultos' },
    { header: 'Unidades Calc', key: 'unidades' },
    { header: 'Monto Fact Calc USD', key: 'fact_calc' },
    { header: 'Monto Fact Pie USD', key: 'fact_decl' },
    { header: 'Cuadre Integridad', key: 'cuadre' },
  ];
  styleHeaderRow(wsCont, 1);

  for (const c of audit.containers) {
    const row = wsCont.addRow({
      code: c.container_code,
      year: c.year,
      id: c.container_id_raw,
      format: `Formato ${c.block_format}`,
      type: c.container_type,
      cbm_h: c.cbm_header ?? '',
      cbm_c: c.integrity.computed_cbm,
      etd: c.etd ?? '',
      eta_nav: c.eta_naviera ?? '',
      eta_prom: c.eta_promedio ?? '',
      freight: c.freight_footer_usd ?? 0,
      lines: c.line_count,
      bultos: c.integrity.computed_bultos,
      unidades: c.integrity.computed_unidades,
      fact_calc: c.integrity.computed_monto_fact_usd,
      fact_decl: c.declared_monto_fact_usd ?? '',
      cuadre: c.integrity.has_discrepancy
        ? `DESCUADRE: ${c.integrity.discrepancy_reasons.join(' | ')}`
        : 'OK',
    });

    if (typeof c.cbm_header === 'number') row.getCell('cbm_h').numFmt = CBM_FMT;
    row.getCell('cbm_c').numFmt = CBM_FMT;
    row.getCell('freight').numFmt = CURRENCY_FMT;
    row.getCell('bultos').numFmt = INT_FMT;
    row.getCell('unidades').numFmt = INT_FMT;
    row.getCell('fact_calc').numFmt = CURRENCY_FMT;
    if (c.declared_monto_fact_usd !== null) row.getCell('fact_decl').numFmt = CURRENCY_FMT;

    if (c.integrity.has_discrepancy) {
      row.getCell('cuadre').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      row.getCell('cuadre').font = { bold: true, color: { argb: 'FFB91C1C' } };
    } else {
      row.getCell('cuadre').font = { color: { argb: 'FF15803D' } };
    }
  }
  wsCont.autoFilter = { from: 'A1', to: 'Q1' };
  autoFitColumns(wsCont);

  // =========================================================================
  // 5. Alertas Parsing
  // =========================================================================
  const wsWarn = wb.addWorksheet('Alertas Parsing', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsWarn.columns = [
    { header: 'ID', key: 'id' },
    { header: 'Severidad', key: 'severity' },
    { header: 'Código', key: 'code' },
    { header: 'Año', key: 'year' },
    { header: 'Hoja', key: 'sheet' },
    { header: 'Fila', key: 'row' },
    { header: 'Contenedor', key: 'cont' },
    { header: 'PO', key: 'po' },
    { header: 'Valor Original', key: 'raw' },
    { header: 'Valor Reparado', key: 'repaired' },
    { header: 'Detalle', key: 'msg' },
  ];
  styleHeaderRow(wsWarn, 1);

  for (const w of audit.parse_warnings) {
    const row = wsWarn.addRow({
      id: w.id,
      severity: w.severity,
      code: w.code,
      year: w.year,
      sheet: w.sheet_name,
      row: w.row_index || '',
      cont: w.container_code ?? '',
      po: w.po_norm ?? '',
      raw: w.raw_value ?? '',
      repaired: w.repaired_value ?? '',
      msg: w.message,
    });

    const sevCell = row.getCell('severity');
    if (w.severity === 'ERROR') {
      sevCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      sevCell.font = { bold: true, color: { argb: 'FFB91C1C' } };
    } else if (w.severity === 'WARNING') {
      sevCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      sevCell.font = { bold: true, color: { argb: 'FFB45309' } };
    } else {
      sevCell.font = { color: { argb: 'FF0369A1' } };
    }
  }
  wsWarn.autoFilter = { from: 'A1', to: 'K1' };
  autoFitColumns(wsWarn, 10, 56);

  // =========================================================================
  // 6. Mapeo Saldos (Automatic Cross-Container Balance Transfers)
  // =========================================================================
  const wsMap = wb.addWorksheet('Mapeo Saldos', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsMap.columns = [
    { header: 'PO Normalizado', key: 'po_norm' },
    { header: 'Proveedor RADAR', key: 'supplier' },
    { header: 'Contenedor Origen', key: 'src_code' },
    { header: 'ETD Origen', key: 'src_etd' },
    { header: 'Saldo Origen USD', key: 'src_pending' },
    { header: 'Contenedor Destino', key: 'tgt_code' },
    { header: 'ETD Destino', key: 'tgt_etd' },
    { header: 'Criterio Detección', key: 'match_type' },
    { header: 'Ref. Col I', key: 'ref_col' },
    { header: 'Pedido Arrastre USD', key: 'carried_pedido' },
    { header: 'Facturado Ingresado USD', key: 'usd' },
    { header: 'Unidades Ingresadas', key: 'units' },
    { header: 'Desfase Arrastre USD', key: 'delta' },
    { header: 'Estado en Destino', key: 'tgt_status' },
    { header: 'Saldo Residual USD', key: 'residual' },
  ];
  styleHeaderRow(wsMap, 1);

  for (const m of audit.balance_mappings) {
    const row = wsMap.addRow({
      po_norm: m.po_norm,
      supplier: m.supplier_raw,
      src_code: m.source_container_code,
      src_etd: m.source_etd ?? '',
      src_pending: m.source_pending_usd,
      tgt_code: m.target_container_code,
      tgt_etd: m.target_etd ?? '',
      match_type:
        m.match_type === 'PO_AND_REF_CONT'
          ? 'PO + Ref. Contenedor'
          : 'PO Repetido',
      ref_col: m.ref_container_raw || '—',
      carried_pedido: m.carried_pedido_usd,
      usd: m.mapped_usd,
      units: m.mapped_units,
      delta: m.rollover_delta_usd,
      tgt_status: m.target_status === 'CERRADO' ? 'Cerrado en destino' : 'Parcial (Saldo)',
      residual: m.residual_after_target_usd,
    });
    row.getCell('src_pending').numFmt = CURRENCY_FMT;
    row.getCell('carried_pedido').numFmt = CURRENCY_FMT;
    row.getCell('usd').numFmt = CURRENCY_FMT;
    row.getCell('units').numFmt = INT_FMT;
    row.getCell('delta').numFmt = CURRENCY_FMT;
    row.getCell('residual').numFmt = CURRENCY_FMT;
    if (m.has_rollover_mismatch) {
      row.getCell('delta').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell('delta').font = { bold: true, color: { argb: 'FFB45309' } };
    }
  }
  wsMap.autoFilter = { from: 'A1', to: 'O1' };
  autoFitColumns(wsMap, 12, 42);

  // =========================================================================
  // 7. Conciliacion Recepcion (Cierre Físico vs OC / Factura / Nota de Crédito)
  // =========================================================================
  const wsRec = wb.addWorksheet('Conciliacion Recepcion', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsRec.columns = [
    { header: 'Contenedor', key: 'code' },
    { header: 'Unid. Orden Compra', key: 'oc' },
    { header: 'Unid. Facturadas', key: 'fact' },
    { header: 'Unid. Recibidas Físico', key: 'fisico' },
    { header: 'Brecha OC-Fact', key: 'oc_gap' },
    { header: 'En Otro IMP (u.)', key: 'tracked' },
    { header: 'Canceladas (u.)', key: 'cancelled' },
    { header: 'Dictamen Brecha OC', key: 'disposition' },
    { header: 'IMPs Vinculados RADAR', key: 'linked_imps' },
    { header: 'Faltante Físico / NC (u.)', key: 'nc_units' },
    { header: 'Bultos Faltantes', key: 'bultos' },
    { header: 'N.º Nota de Crédito', key: 'nc_num' },
    { header: 'Monto NC USD', key: 'nc_usd' },
    { header: 'Estado NC', key: 'nc_status' },
    { header: 'Cuadre', key: 'balanced' },
    { header: 'Observaciones', key: 'notes' },
  ];
  styleHeaderRow(wsRec, 1);

  for (const r of receptionReconciliations) {
    const linkedImps =
      r.outgoing_mappings.length > 0
        ? r.outgoing_mappings
            .map((m) => `${m.target_container_code} (${m.po_norm}: ${m.mapped_units} u.)`)
            .join(' | ')
        : 'Sin traspasos salientes';

    const row = wsRec.addRow({
      code: r.container_code,
      oc: r.order_units,
      fact: r.invoiced_units,
      fisico: r.physical_received_units,
      oc_gap: r.oc_vs_invoiced_gap,
      tracked: r.tracked_in_other_imp_units,
      cancelled: r.cancelled_units,
      disposition: dispositionLabel(r.disposition),
      linked_imps: linkedImps,
      nc_units: r.credit_note_units,
      bultos: r.shortage_bultos,
      nc_num: r.credit_note_number || '—',
      nc_usd: r.credit_note_usd ?? '',
      nc_status: r.credit_note_status,
      balanced: r.is_balanced ? 'CUADRADO' : `DESCUADRE (${r.unexplained_units})`,
      notes: r.notes,
    });

    row.getCell('oc').numFmt = INT_FMT;
    row.getCell('fact').numFmt = INT_FMT;
    row.getCell('fisico').numFmt = INT_FMT;
    row.getCell('oc_gap').numFmt = INT_FMT;
    row.getCell('tracked').numFmt = INT_FMT;
    row.getCell('cancelled').numFmt = INT_FMT;
    row.getCell('nc_units').numFmt = INT_FMT;
    row.getCell('bultos').numFmt = INT_FMT;
    if (r.credit_note_usd !== null) row.getCell('nc_usd').numFmt = CURRENCY_FMT;

    if (r.credit_note_units > 0) {
      row.getCell('nc_units').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      row.getCell('nc_units').font = { bold: true, color: { argb: 'FFB91C1C' } };
    }
    if (r.cancelled_units > 0) {
      row.getCell('cancelled').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell('cancelled').font = { bold: true, color: { argb: 'FFB45309' } };
    }
  }
  wsRec.autoFilter = { from: 'A1', to: 'P1' };
  autoFitColumns(wsRec, 12, 48);

  const outBuffer = await wb.xlsx.writeBuffer();
  if (outBuffer instanceof ArrayBuffer) {
    return outBuffer;
  }
  const bytes = new Uint8Array(outBuffer as ArrayBufferLike);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function downloadExecutiveExcel(
  audit: AuditedRadarResult,
  fileName: string,
  receptionReconciliations: ReceptionReconciliation[] = []
): Promise<void> {
  const buffer = await generateExecutiveExcelBuffer(audit, receptionReconciliations);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerFileDownload(blob, fileName);
}
