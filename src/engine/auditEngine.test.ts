import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoRadarWorkbook } from './demoWorkbook';
import { parseRadarWorkbook } from './radarParser';
import { DEFAULT_SUPPLIER_ALIASES, runAuditEngine } from './auditEngine';
import { generateExecutiveExcelBuffer } from './excelExporter';
import { ImportMetadata } from '../types/radar';

function createMeta(selectedYears: number[], availableYears: number[]): ImportMetadata {
  return {
    file_name: 'RADAR 13 NOV 2026 (DEMO).xlsx',
    file_size: 12345,
    sha256: 'abc123def456',
    imported_at: '2026-11-21T12:00:00.000Z',
    is_demo: true,
    sheets_discovered: [],
    available_years: availableYears,
    selected_years: selectedYears,
  };
}

test('auditEngine reconciles inter-year chains, open balances, stagnant aging, dust, rollover mismatch, broken refs, and over-invoicing', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);
  const audit = runAuditEngine(
    parsed,
    createMeta(parsed.selected_years, parsed.available_years),
    { dustThresholdUsd: 50, rolloverToleranceUsd: 2.0, referenceDateIso: '2026-11-21' },
    DEFAULT_SUPPLIER_ALIASES
  );

  // Inter-year chain PO-2025-8810 (2025 Cont 219 -> 2026 Cont 38) closed cleanly
  const interYear = audit.po_chains.find((c) => c.po_norm === 'PO-2025-8810');
  assert.ok(interYear);
  assert.equal(interYear.is_inter_year, true);
  assert.equal(interYear.shipment_count, 2);
  assert.equal(interYear.status, 'CLOSED');
  assert.equal(interYear.has_rollover_mismatch, false);
  assert.equal(interYear.primary_supplier_sap, 'NINGBO LATAM INTERNATIONAL TRADE CO.,LTD');

  // IMP-219 -> IMP-264 chain open and stagnant >90 days
  const impChain = audit.po_chains.find((c) => c.po_norm === 'IMP-219-4420');
  assert.ok(impChain);
  assert.equal(impChain.shipment_count, 2);
  assert.equal(impChain.status, 'OPEN_REAL_BALANCE');
  assert.equal(impChain.remaining_balance_usd, 4250);
  assert.equal(impChain.is_stagnant_90, true);
  assert.equal(impChain.has_rollover_mismatch, false);

  // Rollover mismatch on PO-2025-7731 (prev saldo 8400 vs next pedido 8950 => delta +550)
  const rolloverChain = audit.po_chains.find((c) => c.po_norm === 'PO-2025-7731');
  assert.ok(rolloverChain);
  assert.equal(rolloverChain.has_rollover_mismatch, true);
  assert.equal(rolloverChain.rollover_checks[0].delta_usd, 550);

  // Dust balance (< 50 USD) on PO-2026-8044 ($18.75) and PO-2025-7740 ($32.40)
  const dust1 = audit.po_chains.find((c) => c.po_norm === 'PO-2026-8044');
  assert.equal(dust1?.status, 'DUST_BALANCE');
  const dust2 = audit.po_chains.find((c) => c.po_norm === 'PO-2025-7740');
  assert.equal(dust2?.status, 'DUST_BALANCE');

  // Broken reference container on PO-2026-5518 (cites CONT 175)
  const brokenRefChain = audit.po_chains.find((c) => c.po_norm === 'PO-2026-5518');
  assert.ok(brokenRefChain);
  assert.equal(brokenRefChain.has_broken_ref, true);
  assert.deepEqual(brokenRefChain.broken_refs[0].ref_numbers, [175]);

  // Over-invoiced on PO-2026-3112 (+780 USD), split in same container should NOT trigger false rollover mismatch
  const overInv = audit.po_chains.find((c) => c.po_norm === 'PO-2026-3112');
  assert.ok(overInv);
  assert.equal(overInv.has_over_invoiced, true);
  assert.equal(overInv.total_over_invoiced_usd, 780);
  assert.equal(overInv.has_rollover_mismatch, false);

  // Fuzzy supplier duplicates detected (>= 85% similarity)
  assert.ok(
    audit.duplicate_suppliers.some(
      (d) =>
        (d.name_a.includes('SUNRISE') && d.name_b.includes('SUNRISE')) &&
        d.similarity >= 0.85
    )
  );
  assert.ok(
    audit.duplicate_suppliers.some(
      (d) =>
        (d.name_a.includes('PACIFIC') && d.name_b.includes('PACIFIC')) &&
        d.similarity >= 0.85
    )
  );
});

test('auditEngine dynamically reclassifies balances when dustThresholdUsd changes', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);

  const auditLow = runAuditEngine(
    parsed,
    createMeta(parsed.selected_years, parsed.available_years),
    { dustThresholdUsd: 10, rolloverToleranceUsd: 2.0, referenceDateIso: '2026-11-21' }
  );

  // With threshold $10, $18.75 and $32.40 become OPEN_REAL_BALANCE
  assert.equal(auditLow.kpis.dust_balances_count, 0);
  const c8044 = auditLow.po_chains.find((c) => c.po_norm === 'PO-2026-8044');
  assert.equal(c8044?.status, 'OPEN_REAL_BALANCE');
});

test('generateExecutiveExcelBuffer produces a valid non-empty XLSX buffer', async () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);
  const audit = runAuditEngine(
    parsed,
    createMeta(parsed.selected_years, parsed.available_years),
    { dustThresholdUsd: 50, rolloverToleranceUsd: 2.0, referenceDateIso: '2026-11-21' }
  );

  const buf = await generateExecutiveExcelBuffer(audit);
  assert.ok(buf.byteLength > 4000, 'Expected ExcelJS output buffer > 4KB');
});

test('auditEngine automatically infers cross-container balance mappings from RADAR (PO + Col I ref and repeated PO)', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);

  const audit = runAuditEngine(
    parsed,
    createMeta(parsed.selected_years, parsed.available_years),
    { dustThresholdUsd: 50, rolloverToleranceUsd: 2.0, referenceDateIso: '2026-11-21' },
    DEFAULT_SUPPLIER_ALIASES
  );

  // Automatic mapping for EN26M04028-68: IMP-177 (SALDO -$7,850) -> IMP-193 (CERRADO, Ref CONT 177, 1,150 und)
  const enMap = audit.balance_mappings.find((m) => m.po_norm === 'EN26M04028-68');
  assert.ok(enMap, 'Expected automatic mapping for EN26M04028-68');
  assert.equal(enMap.source_container_code, 'IMP-177');
  assert.equal(enMap.target_container_code, 'IMP-193');
  assert.equal(enMap.match_type, 'PO_AND_REF_CONT');
  assert.equal(enMap.source_pending_usd, 7850);
  assert.equal(enMap.mapped_usd, 7850);
  assert.equal(enMap.mapped_units, 1150);
  assert.equal(enMap.target_status, 'CERRADO');
  assert.equal(enMap.residual_after_target_usd, 0);
  assert.equal(enMap.has_rollover_mismatch, false);
  assert.equal(enMap.direction, 'FUTURE');

  // Container flows automatically populated for IMP-177 (outgoing) and IMP-193 (incoming)
  const flow177 = audit.container_balance_flows['2026:177'];
  assert.equal(flow177.outgoing_usd, 7850);
  assert.equal(flow177.outgoing_units, 1150);
  assert.equal(flow177.unlinked_pending_usd, 0);

  const flow193 = audit.container_balance_flows['2026:193'];
  assert.equal(flow193.incoming_usd, 7850);
  assert.equal(flow193.incoming_units, 1150);

  // Inter-year automatic mapping PO-2025-8810: IMP-219 (2025) -> IMP-38 (2026)
  const interMap = audit.balance_mappings.find((m) => m.po_norm === 'PO-2025-8810');
  assert.ok(interMap);
  assert.equal(interMap.is_inter_year, true);
  assert.equal(interMap.source_container_code, 'IMP-219');
  assert.equal(interMap.target_container_code, 'IMP-38');

  // Same-container split PO-2026-3112 in IMP-140 must NOT produce a false cross-container mapping
  assert.equal(
    audit.balance_mappings.some((m) => m.po_norm === 'PO-2026-3112'),
    false
  );

  // KPIs reflect automatic detection (5 transfers in demo: EN26M04028-68, IMP-219-4420, PO-2025-8810, PO-2025-7731, PO-2026-5501)
  assert.equal(audit.kpis.mapped_balances_count, 5);
  assert.equal(audit.kpis.mapped_with_ref_count, 5);
  assert.ok(audit.kpis.mapped_balances_usd > 0);
  assert.ok(audit.kpis.mapped_balances_units > 0);
});

test('auditEngine infers PO_REPEATED mapping automatically even when Col I reference is empty', () => {
  const wb = buildDemoRadarWorkbook();
  const parsed = parseRadarWorkbook(wb);

  // Clear ref_container_raw / ref_container_numbers on EN26M04028-68 in IMP-193 to simulate missing Col I
  const line193 = parsed.po_lines.find(
    (l) => l.po_norm === 'EN26M04028-68' && l.container_code === 'IMP-193'
  );
  assert.ok(line193);
  line193.ref_container_raw = '';
  line193.ref_container_numbers = [];

  const audit = runAuditEngine(
    parsed,
    createMeta(parsed.selected_years, parsed.available_years),
    { dustThresholdUsd: 50, rolloverToleranceUsd: 2.0, referenceDateIso: '2026-11-21' },
    DEFAULT_SUPPLIER_ALIASES
  );

  const enMap = audit.balance_mappings.find((m) => m.po_norm === 'EN26M04028-68');
  assert.ok(enMap);
  assert.equal(enMap.match_type, 'PO_REPEATED');
  assert.equal(enMap.source_container_code, 'IMP-177');
  assert.equal(enMap.target_container_code, 'IMP-193');
  assert.equal(enMap.mapped_usd, 7850);
  assert.equal(enMap.mapped_units, 1150);
  assert.equal(audit.kpis.mapped_po_only_count, 1);
});
