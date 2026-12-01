import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoRadarArrayBuffer } from './demoWorkbook';
import { parseRadarArrayBuffer } from './radarParser';
import { DEFAULT_AUDIT_CONFIG, DEFAULT_SUPPLIER_ALIASES, runAuditEngine } from './auditEngine';
import {
  buildAllReceptionReconciliations,
  reconcileContainerReception,
} from './receptionReconciler';
import { AuditedRadarResult, BalanceMapping, ReceptionAuditInput } from '../types/radar';

function getDemoAudit(): AuditedRadarResult {
  const buf = buildDemoRadarArrayBuffer();
  const parsed = parseRadarArrayBuffer(buf, {
    knownSupplierNames: DEFAULT_SUPPLIER_ALIASES.map((a) => a.radar_name),
  });
  return runAuditEngine(
    parsed,
    {
      file_name: 'DEMO.xlsx',
      file_size: buf.byteLength,
      sha256: 'demo-hash',
      imported_at: '2026-11-23T08:00:00.000Z',
      is_demo: true,
      sheets_discovered: parsed.sheets_discovered,
      available_years: parsed.available_years,
      selected_years: parsed.selected_years,
    },
    DEFAULT_AUDIT_CONFIG,
    DEFAULT_SUPPLIER_ALIASES
  );
}

test('IMP-177 exact scenario: 51540 OC, 51426 Facturado, 50820 Físico, 27 bultos NC + 114 sin rastro exacto -> Cancelado', () => {
  const audit = getDemoAudit();
  const c177 = audit.containers.find((c) => c.container_code === 'IMP-177');
  assert.ok(c177, 'Demo should contain IMP-177');

  const input: ReceptionAuditInput = {
    container_key: c177.container_key,
    container_code: c177.container_code,
    order_units: 51540,
    invoiced_units: 51426,
    physical_received_units: 50820,
    shortage_bultos: 27,
    credit_note_number: 'NC-177-2026',
    credit_note_usd: 3636,
    credit_note_status: 'EMITIDA',
    notes: '27 bultos faltantes físicos en bodega; 114 u no facturadas.',
    updated_at: '2026-11-23T08:15:00.000Z',
  };

  const rec = reconcileContainerReception(audit, input);

  // Stage 1: OC vs Factura = 114
  assert.equal(rec.oc_vs_invoiced_gap, 114);
  assert.equal(rec.non_invoiced_units, 114);
  assert.equal(rec.over_invoiced_units, 0);

  // Stage 2: Factura vs Físico = 606 -> Credit Note (27 bultos)
  assert.equal(rec.invoiced_vs_physical_gap, 606);
  assert.equal(rec.credit_note_units, 606);
  assert.equal(rec.shortage_bultos, 27);
  assert.equal(rec.physical_surplus_units, 0);

  // Total gap vs OC = 720 (606 + 114)
  assert.equal(rec.total_gap_vs_order, 720);

  // IMP-177 has outgoing mapping to IMP-193 (1,150 u in demo), NOT 114 u -> defaults to 0 tracked, 114 cancelled
  assert.equal(rec.outgoing_mappings.length, 1);
  assert.equal(rec.outgoing_mappings[0].target_container_code, 'IMP-193');
  assert.equal(rec.exact_unit_match_mappings.length, 0);
  assert.equal(rec.tracked_in_other_imp_units, 0);
  assert.equal(rec.cancelled_units, 114);
  assert.equal(rec.disposition, 'CANCELADO_SIN_RASTRO');

  // Closure equation balanced: 50820 + 606 + 0 + 114 = 51540
  assert.equal(rec.is_balanced, true);
  assert.equal(rec.unexplained_units, 0);
});

test('IMP-177 auditor confirms partial or full 114 units inside linked IMP-193 updates disposition cleanly', () => {
  const audit = getDemoAudit();
  const c177 = audit.containers.find((c) => c.container_code === 'IMP-177')!;

  const partial = reconcileContainerReception(audit, {
    container_key: c177.container_key,
    container_code: c177.container_code,
    order_units: 51540,
    invoiced_units: 51426,
    physical_received_units: 50820,
    shortage_bultos: 27,
    tracked_in_other_imp_units: 50,
    credit_note_number: 'NC-177',
    credit_note_usd: 3600,
    credit_note_status: 'EMITIDA',
    notes: '',
    updated_at: '2026-11-23T08:15:00.000Z',
  });
  assert.equal(partial.tracked_in_other_imp_units, 50);
  assert.equal(partial.cancelled_units, 64);
  assert.equal(partial.disposition, 'RASTREADO_PARCIAL_OTRO_IMP');
  assert.equal(partial.is_balanced, true);

  const full = reconcileContainerReception(audit, {
    container_key: c177.container_key,
    container_code: c177.container_code,
    order_units: 51540,
    invoiced_units: 51426,
    physical_received_units: 50820,
    shortage_bultos: 27,
    tracked_in_other_imp_units: 114,
    credit_note_number: 'NC-177',
    credit_note_usd: 3600,
    credit_note_status: 'EMITIDA',
    notes: '',
    updated_at: '2026-11-23T08:15:00.000Z',
  });
  assert.equal(full.tracked_in_other_imp_units, 114);
  assert.equal(full.cancelled_units, 0);
  assert.equal(full.disposition, 'RASTREADO_EXACTO_OTRO_IMP');
  assert.equal(full.is_balanced, true);
});

test('Auto-attributes exact unit match when outgoing RADAR mapping equals non-invoiced gap', () => {
  const audit = getDemoAudit();
  const c177 = audit.containers.find((c) => c.container_code === 'IMP-177')!;
  // Demo IMP-177 -> IMP-193 has mapped_units = 1150
  const rec = reconcileContainerReception(audit, {
    container_key: c177.container_key,
    container_code: c177.container_code,
    order_units: 4350,
    invoiced_units: 3200,
    physical_received_units: 3200,
    shortage_bultos: 0,
    credit_note_number: '',
    credit_note_usd: null,
    credit_note_status: 'PENDIENTE',
    notes: '',
    updated_at: '2026-11-23T08:15:00.000Z',
  });

  assert.equal(rec.non_invoiced_units, 1150);
  assert.equal(rec.exact_unit_match_mappings.length, 1);
  assert.equal(rec.tracked_in_other_imp_units, 1150);
  assert.equal(rec.cancelled_units, 0);
  assert.equal(rec.disposition, 'RASTREADO_EXACTO_OTRO_IMP');
  assert.equal(rec.credit_note_units, 0);
  assert.equal(rec.credit_note_status, 'NO_APLICA');
  assert.equal(rec.is_balanced, true);
});

test('Safeguard separates unrelated containers that happen to share 114 units', () => {
  const audit = getDemoAudit();
  const c177 = audit.containers.find((c) => c.container_code === 'IMP-177')!;

  // Inject an unrelated mapping IMP-157 -> IMP-185 with 114 units (mirroring real RADAR JSON)
  const unrelatedMapping: BalanceMapping = {
    id: 'AUTO-UNRELATED-114',
    po_norm: 'R26TM09009-26F1',
    supplier_raw: 'MARKET UNION CO. LTD',
    supplier_sap: 'MARKET UNION CO. LTD',
    season: '2.VERANO',
    match_type: 'PO_REPEATED',
    ref_container_raw: '',
    source_container_key: '2026:157',
    source_container_code: 'IMP-157',
    source_year: 2026,
    source_etd: '2026-06-20',
    source_row_index: 100,
    source_pending_usd: 1500,
    target_container_key: '2026:185',
    target_container_code: 'IMP-185',
    target_year: 2026,
    target_etd: '2026-07-15',
    target_row_index: 200,
    carried_pedido_usd: 1500,
    mapped_usd: 1500,
    mapped_units: 114,
    mapped_bultos: 3,
    residual_after_target_usd: 0,
    target_status: 'CERRADO',
    rollover_delta_usd: 0,
    has_rollover_mismatch: false,
    is_inter_year: false,
    direction: 'FUTURE',
  };
  const augmentedAudit: AuditedRadarResult = {
    ...audit,
    balance_mappings: [...audit.balance_mappings, unrelatedMapping],
  };

  const rec = reconcileContainerReception(augmentedAudit, {
    container_key: c177.container_key,
    container_code: c177.container_code,
    order_units: 51540,
    invoiced_units: 51426,
    physical_received_units: 50820,
    shortage_bultos: 27,
    credit_note_number: '',
    credit_note_usd: null,
    credit_note_status: 'PENDIENTE',
    notes: '',
    updated_at: '2026-11-23T08:15:00.000Z',
  });

  // Unrelated 114-unit mapping must NOT be attributed to IMP-177
  assert.equal(rec.tracked_in_other_imp_units, 0);
  assert.equal(rec.cancelled_units, 114);
  assert.equal(rec.disposition, 'CANCELADO_SIN_RASTRO');
  // But it IS flagged in unrelated_same_unit_mappings as an audit safeguard
  assert.equal(rec.unrelated_same_unit_mappings.length, 1);
  assert.equal(rec.unrelated_same_unit_mappings[0].source_container_code, 'IMP-157');
});

test('Handles over-invoiced and physical surplus edge cases without breaking closure equation', () => {
  const audit = getDemoAudit();
  const c140 = audit.containers.find((c) => c.container_code === 'IMP-140')!;

  const list = buildAllReceptionReconciliations(audit, {
    [c140.container_key]: {
      container_key: c140.container_key,
      container_code: c140.container_code,
      order_units: 3800,
      invoiced_units: 3850,
      physical_received_units: 3870,
      shortage_bultos: 0,
      credit_note_number: '',
      credit_note_usd: null,
      credit_note_status: 'NO_APLICA',
      notes: 'Sobrante físico + sobrefacturado',
      updated_at: '2026-11-23T08:20:00.000Z',
    },
  });

  assert.equal(list.length, 1);
  const rec = list[0];
  assert.equal(rec.over_invoiced_units, 50);
  assert.equal(rec.physical_surplus_units, 20);
  assert.equal(rec.credit_note_units, 0);
  assert.equal(rec.cancelled_units, 0);
  assert.equal(rec.disposition, 'SOBREFACTURADO');
  assert.equal(rec.is_balanced, true);
});
