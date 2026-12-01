import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoRadarWorkbook } from './demoWorkbook';
import { parseRadarWorkbook } from './radarParser';
import { formatImportCode, normalizePo, parseRefContainer, recoverCbmFromCell } from './textUtils';

test('normalizePo trims, collapses double spaces, uppercases, and strips .0', () => {
  assert.equal(normalizePo('  po-2025   8810 '), 'PO-2025 8810');
  assert.equal(normalizePo('45009120.0'), '45009120');
  assert.equal(normalizePo(45009120), '45009120');
  assert.equal(normalizePo(''), '');
});

test('recoverCbmFromCell recovers 1900 Excel date serials (1900-03-08 -> 68)', () => {
  const resDate = recoverCbmFromCell(new Date(Date.UTC(1900, 2, 8)));
  assert.equal(resDate.recoveredFromDate, true);
  assert.equal(resDate.cbm, 68);

  const resStr = recoverCbmFromCell('1900-03-08');
  assert.equal(resStr.recoveredFromDate, true);
  assert.equal(resStr.cbm, 68);

  const resNormal = recoverCbmFromCell(67.8);
  assert.equal(resNormal.recoveredFromDate, false);
  assert.equal(resNormal.cbm, 67.8);
});

test('parseRefContainer extracts single and multi-container references', () => {
  assert.deepEqual(parseRefContainer('CONT 219'), [219]);
  assert.deepEqual(parseRefContainer('cont. 188/189'), [188, 189]);
  assert.deepEqual(parseRefContainer('Saldo de Cont 252-253'), [252, 253]);
  assert.deepEqual(parseRefContainer('sin referencia'), []);
});

test('formatImportCode formats container IDs with IMP- prefix without year', () => {
  assert.equal(formatImportCode('177'), 'IMP-177');
  assert.equal(formatImportCode('1'), 'IMP-1');
  assert.equal(formatImportCode('188/189'), 'IMP-188/189');
  assert.equal(formatImportCode('IMP-177'), 'IMP-177');
  assert.equal(formatImportCode('imp 42'), 'IMP-42');
});

test('parseRadarWorkbook filters hidden/auxiliary sheets and defaults to [maxYear, maxYear-1]', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);

  assert.deepEqual(parsed.available_years, [2026, 2025, 2024]);
  assert.deepEqual(parsed.selected_years, [2026, 2025]);

  const hiddenSheet = parsed.sheets_discovered.find((s) => s.name === 'REPORTE_HIST_OCULTO');
  assert.equal(hiddenSheet?.hidden, true);
  assert.equal(hiddenSheet?.eligible, false);

  const auxSheet = parsed.sheets_discovered.find((s) => s.name === 'FORMATO');
  assert.equal(auxSheet?.eligible, false);

  const sheet2024 = parsed.sheets_discovered.find((s) => s.name === 'RADAR CONT 2024');
  assert.equal(sheet2024?.eligible, true);
  assert.equal(sheet2024?.selected, false);
});

test('parseRadarWorkbook parses Formats A, B, and C plus all mandatory edge cases', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);

  // Verify Formats A, B, C are all present
  const formats = new Set(parsed.containers.map((c) => c.block_format));
  assert.equal(formats.has('A'), true);
  assert.equal(formats.has('B'), true);
  assert.equal(formats.has('C'), true);

  // Format C Cont 38 recovered CBM 68 from 1900-03-08
  const cont38 = parsed.containers.find((c) => c.container_key === '2026:38');
  assert.ok(cont38);
  assert.equal(cont38.container_code, 'IMP-38');
  assert.equal(cont38.block_format, 'C');
  assert.equal(cont38.cbm_header, 68);
  assert.ok(
    parsed.parse_warnings.some(
      (w) => w.code === 'CBM_DATE_SERIAL_RECOVERED' && w.container_code === 'IMP-38'
    )
  );

  // Multi-container blocks & AIR type
  const cont252 = parsed.containers.find((c) => c.container_key === '2026:252/253/254/255');
  assert.ok(cont252);
  assert.equal(cont252.container_code, 'IMP-252/253/254/255');
  assert.equal(cont252.is_multi_container, true);
  assert.deepEqual(cont252.container_numbers, [252, 253, 254, 255]);
  assert.equal(cont252.container_type, '4X40');

  const contAir = parsed.containers.find((c) => c.container_key === '2026:272/273');
  assert.ok(contAir);
  assert.equal(contAir.container_code, 'IMP-272/273');
  assert.equal(contAir.container_type, 'AIR');

  // Ghost row skipped
  assert.ok(parsed.parse_warnings.some((w) => w.code === 'GHOST_ROW_SKIPPED'));

  // Horizontal column shift repaired on Cont 140
  const shiftLine = parsed.po_lines.find((l) => l.po_norm === 'PO-2026-3105');
  assert.ok(shiftLine);
  assert.equal(shiftLine.supplier_raw, 'YIWU PACIFIC TRADING CO.,LTD');
  assert.equal(shiftLine.category, 'Verano');
  assert.ok(parsed.parse_warnings.some((w) => w.code === 'COLUMN_SHIFT_REPAIRED'));

  // Merged supplier + Col D subtotal (490 bultos) on Cont 140
  const cont140 = parsed.containers.find((c) => c.container_key === '2026:140');
  assert.ok(cont140);
  assert.equal(cont140.declared_bultos, 490);
  assert.equal(cont140.integrity.computed_bultos, 490);
  assert.equal(cont140.integrity.bultos_diff, 0);
  // Deliberate footer Monto Fact discrepancy on Cont 140
  assert.equal(cont140.integrity.has_discrepancy, true);

  // Duplicate PO in same container allowed via composite (year, row_index) key
  const dupLines = parsed.po_lines.filter((l) => l.po_norm === 'PO-2026-3112');
  assert.equal(dupLines.length, 2);
  assert.notEqual(dupLines[0].line_key, dupLines[1].line_key);

  // Missing PO warning
  assert.ok(parsed.parse_warnings.some((w) => w.code === 'MISSING_PO'));

  // Status mismatch warning (corrupted numeric Col G on PO-2026-8044 and wrong CERRADO on PO-2025-7731)
  assert.ok(
    parsed.parse_warnings.some(
      (w) => w.code === 'STATUS_MISMATCH' && w.po_norm === 'PO-2026-8044'
    )
  );
  const dustLine = parsed.po_lines.find((l) => l.po_norm === 'PO-2026-8044');
  assert.equal(dustLine?.estado_computed, 'SALDO');
  assert.equal(dustLine?.remaining_balance_usd, 18.75);
});

test('parseRadarWorkbook allows enabling historical year 2024 explicitly', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb, { selectedYears: [2026, 2025, 2024] });

  assert.deepEqual(parsed.selected_years, [2026, 2025, 2024]);
  assert.ok(parsed.containers.some((c) => c.year === 2024 && c.container_id_raw === '115'));
});

test('parseRadarArrayBuffer round-trips binary XLSX including CBM 1900 date recovery and hidden sheets', async () => {
  const { buildDemoRadarArrayBuffer } = await import('./demoWorkbook');
  const { parseRadarArrayBuffer } = await import('./radarParser');
  const buf = buildDemoRadarArrayBuffer();
  const parsed = parseRadarArrayBuffer(buf);

  assert.deepEqual(parsed.selected_years, [2026, 2025]);
  const cont38 = parsed.containers.find((c) => c.container_key === '2026:38');
  assert.ok(cont38);
  assert.equal(cont38.cbm_header, 68);
  assert.ok(
    parsed.parse_warnings.some(
      (w) => w.code === 'CBM_DATE_SERIAL_RECOVERED' && w.container_key === '2026:38'
    )
  );
});
