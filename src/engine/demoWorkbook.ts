import * as XLSX from 'xlsx';

function makeRow(cells: Record<number, unknown>): unknown[] {
  const row = new Array<unknown>(20).fill(null);
  for (const [colIdx, val] of Object.entries(cells)) {
    row[Number(colIdx)] = val;
  }
  return row;
}

export function buildDemoRadarWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Sheets: [] };

  const addSheet = (name: string, rows: unknown[][], hidden: 0 | 1 | 2 = 0) => {
    const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true });
    XLSX.utils.book_append_sheet(wb, ws, name);
    wb.Workbook!.Sheets!.push({ name, Hidden: hidden });
  };

  // 1. Auxiliary & Hidden sheets (must be ignored automatically by parser)
  addSheet('FORMATO', [
    ['PLANTILLA BASE RADAR', null, null, 'Bultos', 'und', 'PO'],
    ['NO PROCESAR', null, null, 10, 100, 'DUMMY-001'],
  ], 0);

  addSheet('RADAR MUESTRAS', [
    ['MUESTRAS COMERCIALES 2026'],
    ['AIR', 2, 'M-01', 3, 40, 'MUE-100'],
  ], 0);

  addSheet('CONTRATO JUGUETES MARKET', [
    ['CONTRATO ANUAL PROVEEDORES'],
    ['MINAYA UNITRADE L.T.D.', '2026'],
  ], 0);

  addSheet('Hoja3', [['Notas internas temporales']], 0);

  addSheet('REPORTE_HIST_OCULTO', [
    ['1X40', 68, null, null, 500, null, null, '2024-01-10', '10', 'PEDIDO'],
    [null, null, 'Línea', 'Bultos', 'und', 'PO', 'Estado'],
  ], 1);

  // 2. Historical sheet RADAR CONT 2024 (visible, deselected by default, toggleable in UI)
  const rows2024: unknown[][] = [
    ['RADAR DE IMPORTACIONES 2024 — HISTÓRICO'],
    makeRow({ 0: '1X40', 1: 66.5, 4: 1800, 7: '2024-08-12', 8: '115', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Cont Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '4.NAVIDAD 2024', 1: 'MINAYA UNITRADE L.T.D.' }),
    makeRow({
      0: 'Lote inicial', 1: 'Navidad', 2: 'INV-24-115', 3: 420, 4: 1800, 5: 'PO-2024-9901',
      6: 'CERRADO', 7: 0, 9: 38500, 10: 38500, 11: 0, 13: 66.5,
      14: 480, 15: 310, 16: 4100, 17: 220, 18: 195, 19: 350,
    }),
    makeRow({ 3: 420 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2024-08-25', 1: '2024-09-29', 2: 35, 3: '2024-10-03', 4: 39, 5: '2024-09-18', 7: 4100,
      10: 38500, 11: 0, 13: 66.5, 14: 480, 15: 310, 16: 4100, 17: 220, 18: 195, 19: 350,
    }),
  ];
  addSheet('RADAR CONT 2024', rows2024, 0);

  // 3. RADAR CONT 2025 (Default active year N-1)
  const rows2025: unknown[][] = [
    ['RADAR CONTROL DE CONTENEDORES 2025'],
    // Block 1 (2025): Format B — Cont 219 (starts IMP-219 -> IMP-264 chain + inter-year chain)
    makeRow({ 0: '1X40', 1: 67.8, 4: 4600, 7: '2025-10-18', 8: '219', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Monto Fact', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '5.ESCOLAR', 1: 'MINAYA UNITRADE L.T.D.' }),
    makeRow({
      0: 'Despacho parcial 1', 1: 'Escolar', 2: 'FAC-25-219A', 3: 310, 4: 2400, 5: 'IMP-219-4420',
      6: 'SALDO', 7: 18450, 9: 46200, 10: 27750, 11: -18450, 13: 36.2,
      14: 320, 15: 240, 16: 2250, 17: 180, 18: 150, 19: 290,
    }),
    makeRow({
      0: 'Cierre campaña 2025', 1: 'Jugueteria', 2: 'FAC-25-219B', 3: 245, 4: 2200, 5: 'PO-2025-8810',
      6: 'SALDO', 7: 12600, 9: 31400, 10: 18800, 11: -12600, 13: 31.6,
      14: 290, 15: 210, 16: 1950, 17: 145, 18: 130, 19: 250,
    }),
    // Ghost template row to trigger GHOST_ROW_SKIPPED
    makeRow({ 6: 'CERRADO', 7: 0 }),
    makeRow({ 3: 555 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2025-11-04', 1: '2025-12-09', 2: 35, 3: '2025-12-14', 4: 40, 5: '2025-11-28', 7: 4200,
      10: 46550, 11: -31050, 13: 67.8, 14: 610, 15: 450, 16: 4200, 17: 325, 18: 280, 19: 540,
    }),
    [],
    // Block 2 (2025): Format A — Cont 220 (gap-free next container, starts rollover mismatch + supplier typo)
    makeRow({ 0: '1X40', 1: null, 4: 3150, 7: 'FECHA APERTURA', 8: '# CONT', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 0: '1X40', 1: 64.2, 2: '# FACTURA', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: '2025-11-22', 8: '220' }),
    makeRow({ 0: '3.1 FIN DE AÑO (BLACK)', 1: 'NINGBO SUNRISE CO.,LTD' }),
    makeRow({
      0: 'Embarque inicial', 1: 'Hogar', 2: 'NS-25-901', 3: 410, 4: 1950, 5: 'PO-2025-7731',
      6: 'SALDO', 7: 8400, 9: 29400, 10: 21000, 11: -8400, 13: 39.4,
      14: 360, 15: 280, 16: 2600, 17: 190, 18: 165, 19: 310,
    }),
    makeRow({
      0: 'Saldo residual 2025', 1: 'Decoracion', 2: 'NS-25-902', 3: 190, 4: 1200, 5: 'PO-2025-7740',
      6: 'SALDO', 7: 32.4, 9: 15200, 10: 15167.6, 11: -32.4, 13: 24.8,
      14: 240, 15: 170, 16: 1650, 17: 120, 18: 105, 19: 210,
    }),
    makeRow({ 3: 600 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2025-12-08', 1: '2026-01-13', 2: 36, 3: '2026-01-18', 4: 41, 5: '2026-01-02', 7: 4250,
      10: 36167.6, 11: -8432.4, 13: 64.2, 14: 600, 15: 450, 16: 4250, 17: 310, 18: 270, 19: 520,
    }),
    [],
    // Block 3 (2025): Cont 264 — Continuation of IMP-219-4420 (leaves open balance stagnant >90d)
    makeRow({ 0: '1X40', 1: 68.0, 4: 2900, 7: '2025-12-10', 8: '264', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '5.ESCOLAR', 1: 'MINAYA UNITRADE L.T.D.' }),
    makeRow({
      0: 'Despacho parcial 2', 1: 'Escolar', 2: 'FAC-25-264A', 3: 220, 4: 1500, 5: 'IMP-219-4420',
      6: 'SALDO', 7: 4250, 8: 'CONT 219', 9: 18450, 10: 14200, 11: -4250, 13: 34.5,
      14: 300, 15: 220, 16: 2150, 17: 160, 18: 140, 19: 260,
    }),
    makeRow({
      0: 'Lote cerrado', 1: 'Papeleria', 2: 'FAC-25-264B', 3: 210, 4: 1400, 5: '45009120.0',
      6: 'CERRADO', 7: 0, 9: 19800, 10: 19800, 11: 0, 13: 33.5,
      14: 290, 15: 210, 16: 2050, 17: 155, 18: 135, 19: 250,
    }),
    makeRow({ 3: 430 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2025-12-27', 1: '2026-02-01', 2: 36, 3: '2026-02-06', 4: 41, 5: '2026-01-20', 7: 4200,
      10: 34000, 11: -4250, 13: 68.0, 14: 590, 15: 430, 16: 4200, 17: 315, 18: 275, 19: 510,
    }),
  ];
  addSheet('RADAR CONT 2025', rows2025, 0);

  // 4. RADAR CONT 2026 (Default active max year — rich with all edge cases!)
  const rows2026: unknown[][] = [
    ['RADAR CONTROL DE CONTENEDORES 2026 — CORTE 13 NOV 2026'],
    // Block 1 (2026): Format C (no top row, like Cont. 38) + CBM stored as Excel 1900 date (1900-03-08 = 68)
    makeRow({
      0: '1X40',
      1: new Date(Date.UTC(1900, 2, 8)), // 1900-03-08 -> serial 68!
      2: '# FACTURA',
      3: 'Bultos',
      4: 'und',
      5: 'PO',
      6: 'Estado',
      7: '2026-01-14',
      8: '38',
    }),
    makeRow({ 0: '5.ESCOLAR', 1: 'MINAYA UNITRADE L.T.D.' }),
    // Inter-year continuation of PO-2025-8810 from Cont 219 (2025) -> fully closed in 2026
    makeRow({
      0: 'Arrastre interanual 2025', 1: 'Jugueteria', 2: 'FAC-26-038A', 3: 180, 4: 1350, 5: '  po-2025-8810  ',
      6: 'CERRADO', 7: 0, 8: 'CONT 219', 9: 12600, 10: 12600, 11: 0, 13: 29.4,
      14: 260, 15: 190, 16: 1850, 17: 140, 18: 120, 19: 215,
    }),
    // Rollover mismatch from PO-2025-7731 (prev saldo 8400, next pedido 8950 -> delta +550!) + supplier typo variant!
    makeRow({ 0: '3.1 FIN DE AÑO (BLACK)', 1: 'NINGBO SUNRISE CO.,LTED' }),
    makeRow({
      0: 'Saldo con ajuste precio', 1: 'Hogar', 2: 'NS-26-038B', 3: 240, 4: 1120, 5: 'PO-2025-7731',
      6: 'CERRADO', 7: 0, 8: 'CONT 220', 9: 8950, 10: 8100, 11: -850, 13: 38.6,
      14: 340, 15: 250, 16: 2450, 17: 180, 18: 155, 19: 285,
    }),
    makeRow({ 3: 420 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-02-02', 1: '2026-03-08', 2: 34, 3: '2026-03-13', 4: 39, 5: '2026-02-26', 7: 4300,
      10: 20700, 11: -850, 13: 68.0, 14: 600, 15: 440, 16: 4300, 17: 320, 18: 275, 19: 500,
    }),
    [],
    // Block 2 (2026): Format B — Cont 140 (merged supplier + Col D subtotal, horizontal column shift, missing PO)
    makeRow({ 0: '1X40', 1: 65.4, 4: 3800, 7: '2026-06-05', 8: '140', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '2.VERANO / PLAYA' }),
    // Horizontal column shift line BEFORE any supplier header is set: Col B = supplier, Col C = category
    makeRow({
      0: 'Urgente campaña verano', 1: 'YIWU PACIFIC TRADING CO.,LTD', 2: 'Verano', 3: 150, 4: 1100, 5: 'PO-2026-3105',
      6: 'SALDO', 7: 6420, 9: 24800, 10: 18380, 11: -6420, 13: 24.4,
      14: 230, 15: 175, 16: 1650, 17: 130, 18: 110, 19: 205,
    }),
    // Separator row merged with Col D subtotal (490 bultos total in block!)
    makeRow({ 0: '2.VERANO / PLAYA', 1: 'YIWU PACIFIC TRDG CO.,LTD', 3: 490 }),
    // Over-invoiced PO + duplicate PO in same container
    makeRow({
      0: 'Lote A', 1: 'Playa', 2: 'YP-26-140A', 3: 180, 4: 1400, 5: 'PO-2026-3112',
      6: 'CERRADO', 7: 0, 9: 16500, 10: 17280, 11: 780, 13: 21.0,
      14: 210, 15: 160, 16: 1450, 17: 115, 18: 98, 19: 180,
    }),
    makeRow({
      0: 'Lote B (mismo PO)', 1: 'Playa', 2: 'YP-26-140B', 3: 110, 4: 900, 5: 'PO-2026-3112',
      6: 'CERRADO', 7: 0, 9: 9400, 10: 9400, 11: 0, 13: 13.5,
      14: 130, 15: 95, 16: 900, 17: 75, 18: 62, 19: 115,
    }),
    // Missing PO row
    makeRow({
      0: 'Reposición sin orden', 1: 'Accesorios', 2: 'YP-26-140C', 3: 50, 4: 400, 5: null,
      6: null, 7: 0, 9: 3200, 10: 3200, 11: 0, 13: 6.5,
      14: 65, 15: 48, 16: 450, 17: 40, 18: 35, 19: 60,
    }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-06-22', 1: '2026-07-28', 2: 36, 3: '2026-08-02', 4: 41, 5: '2026-07-15', 7: 4450,
      // Deliberate minor discrepancy on footer Monto Fact ($48,000 declared vs $48,260 computed)
      10: 48000, 11: -5640, 13: 65.4, 14: 635, 15: 478, 16: 4450, 17: 360, 18: 305, 19: 560,
    }),
    [],
    // Block 3 (2026): Cont 177 — Leaves pending balance on EN26M04028-68 (closed later in Cont 193 with Ref CONT 177)
    makeRow({ 0: '1X40', 1: 66.2, 4: 3200, 7: '2026-07-02', 8: '177', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '3.1 FIN DE AÑO (BLACK)', 1: 'MINAYA UNITRADE L.T.D.' }),
    makeRow({
      0: 'Despacho parcial 1', 1: 'Jugueteria', 2: 'FAC-26-177A', 3: 380, 4: 3200, 5: 'EN26M04028-68',
      6: 'SALDO', 7: 7850, 9: 31850, 10: 24000, 11: -7850, 13: 66.2,
      14: 580, 15: 420, 16: 4350, 17: 310, 18: 265, 19: 490,
    }),
    makeRow({ 3: 380 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-07-14', 1: '2026-08-19', 2: 36, 3: '2026-08-24', 4: 41, 5: '2026-08-05', 7: 4350,
      10: 24000, 11: -7850, 13: 66.2, 14: 580, 15: 420, 16: 4350, 17: 310, 18: 265, 19: 490,
    }),
    [],
    // Block 4 (2026): Multi-container 188/189 (2X40) — Stagnant >60d open balance & broken ref
    makeRow({ 0: '2X40', 1: 134.5, 4: 7400, 7: '2026-08-04', 8: '188/189', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '3.1 FIN DE AÑO (BLACK)', 1: 'SHENZHEN NOVA TRADING CO.,LTD' }),
    makeRow({
      0: 'Embarque principal Black', 1: 'Electronica', 2: 'SN-26-188A', 3: 520, 4: 4100, 5: 'PO-2026-5501',
      6: 'SALDO', 7: 14800, 9: 68500, 10: 53700, 11: -14800, 13: 74.0,
      14: 710, 15: 530, 16: 4850, 17: 410, 18: 350, 19: 640,
    }),
    // Broken ref container (mentions CONT 175 where PO-2026-5518 does not appear)
    makeRow({
      0: 'Referencia inconsistente', 1: 'Tecnologia', 2: 'SN-26-189B', 3: 390, 4: 3300, 5: 'PO-2026-5518',
      6: 'SALDO', 7: 9120, 8: 'CONT 175', 9: 41200, 10: 32080, 11: -9120, 13: 60.5,
      14: 590, 15: 440, 16: 3950, 17: 330, 18: 290, 19: 520,
    }),
    makeRow({ 3: 910 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-08-20', 1: '2026-09-25', 2: 36, 3: '2026-09-30', 4: 41, 5: '2026-09-12', 7: 8800,
      10: 85780, 11: -23920, 13: 134.5, 14: 1300, 15: 970, 16: 8800, 17: 740, 18: 640, 19: 1160,
    }),
    [],
    // Block 5 (2026): Cont 193 — Closes EN26M04028-68 from Cont 177 with explicit Ref CONT 177
    makeRow({ 0: '1X40', 1: 65.0, 4: 1150, 7: '2026-07-24', 8: '193', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '3.1 FIN DE AÑO (BLACK)', 1: 'MINAYA UNITRADE L.T.D.' }),
    makeRow({
      0: 'Ingreso saldo Cont 177', 1: 'Jugueteria', 2: 'FAC-26-193A', 3: 145, 4: 1150, 5: 'EN26M04028-68',
      6: 'CERRADO', 7: 0, 8: 'CONT 177', 9: 7850, 10: 7850, 11: 0, 13: 65.0,
      14: 590, 15: 430, 16: 6707, 17: 315, 18: 270, 19: 510,
    }),
    makeRow({ 3: 145 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-08-29', 1: '2026-10-03', 2: 35, 3: '2026-10-08', 4: 40, 5: '2026-09-20', 7: 6707,
      10: 7850, 11: 0, 13: 65.0, 14: 590, 15: 430, 16: 6707, 17: 315, 18: 270, 19: 510,
    }),
    [],
    // Block 6 (2026): Multi-container 252/253/254/255 (4X40) — Recent open balance + dust balance
    makeRow({ 0: '4X40', 1: 268.0, 4: 15200, 7: '2026-09-28', 8: '252/253/254/255', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 2: 'Línea', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: 'Saldo', 8: 'Ref', 9: 'Pedido', 10: 'Facturado', 11: 'Dif', 13: 'CBM' }),
    makeRow({ 0: '4.NAVIDAD 2026', 1: 'MINAYA UNITRADE L.T.D.' }),
    makeRow({
      0: 'Consolidado Navidad 4x40', 1: 'Navidad', 2: 'FAC-26-252A', 3: 1240, 4: 10800, 5: 'PO-2026-8010',
      6: 'SALDO', 7: 22650, 9: 148500, 10: 125850, 11: -22650, 13: 192.0,
      14: 1850, 15: 1340, 16: 12600, 17: 980, 18: 840, 19: 1520,
    }),
    // Dust balance (<50 USD: 18.75 USD) with corrupted numeric status in Col G
    makeRow({
      0: 'Saldo polvo cierre admin', 1: 'Jugueteria', 2: 'FAC-26-255B', 3: 540, 4: 4400, 5: 'PO-2026-8044',
      6: 18.75, 7: 18.75, 9: 52400, 10: 52381.25, 11: -18.75, 13: 76.0,
      14: 740, 15: 530, 16: 4900, 17: 390, 18: 330, 19: 610,
    }),
    makeRow({ 3: 1780 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-10-16', 1: '2026-11-20', 2: 35, 3: '2026-11-24', 4: 39, 5: '2026-11-10', 7: 17500,
      10: 178231.25, 11: -22668.75, 13: 268.0, 14: 2590, 15: 1870, 16: 17500, 17: 1370, 18: 1170, 19: 2130,
    }),
    [],
    // Block 5 (2026): AIR shipment — Cont 272/273 (Format A)
    makeRow({ 0: 'AIR', 1: null, 4: 850, 7: 'FECHA APERTURA', 8: '# CONT', 9: 'PEDIDO', 10: 'MONTO FACT', 11: 'DIF' }),
    makeRow({ 0: 'AIR', 1: 11.4, 2: '# FACTURA', 3: 'Bultos', 4: 'und', 5: 'PO', 6: 'Estado', 7: '2026-10-28', 8: '272/273' }),
    makeRow({ 0: '4.NAVIDAD 2026', 1: 'SHENZHEN NOVA TRDG CO.,LTD' }),
    makeRow({
      0: 'Despacho aéreo reposición', 1: 'Electronica', 2: 'AWB-26-272', 3: 68, 4: 850, 5: 'PO-2026-5501',
      6: 'SALDO', 7: 5300, 8: 'CONT 188/189', 9: 14800, 10: 9500, 11: -5300, 13: 11.4,
      14: 180, 15: 220, 16: 3650, 17: 140, 18: 110, 19: 280,
    }),
    makeRow({ 3: 68 }),
    makeRow({ 0: 'ETD', 1: 'ETA Naviera', 2: 'TT Nav', 3: 'ETA Promedio', 4: 'TT Prom', 5: 'Proy Pagos', 7: 'Freight' }),
    makeRow({
      0: '2026-11-05', 1: '2026-11-11', 2: 6, 3: '2026-11-12', 4: 7, 5: '2026-11-18', 7: 3650,
      10: 9500, 11: -5300, 13: 11.4, 14: 180, 15: 220, 16: 3650, 17: 140, 18: 110, 19: 280,
    }),
  ];
  addSheet('RADAR CONT 2026', rows2026, 0);

  return wb;
}

export function buildDemoRadarArrayBuffer(): ArrayBuffer {
  const wb = buildDemoRadarWorkbook();
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
}
