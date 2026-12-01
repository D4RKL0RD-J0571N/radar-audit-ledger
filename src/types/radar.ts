export type WarningSeverity = 'ERROR' | 'WARNING' | 'INFO';

export type WarningCode =
  | 'CBM_DATE_SERIAL_RECOVERED'
  | 'GHOST_ROW_SKIPPED'
  | 'COLUMN_SHIFT_REPAIRED'
  | 'STATUS_MISMATCH'
  | 'MISSING_PO'
  | 'BLOCK_FOOTER_MISSING'
  | 'CONTAINER_TOTAL_MISMATCH'
  | 'SEQUENCE_GAP'
  | 'SEQUENCE_DUPLICATE'
  | 'MULTI_CONTAINER_BLOCK';

export type BlockFormat = 'A' | 'B' | 'C';

export interface ParseWarning {
  id: string;
  code: WarningCode;
  severity: WarningSeverity;
  year: number;
  sheet_name: string;
  row_index: number;
  container_key?: string;
  container_code?: string; // e.g., "IMP-177", "IMP-188/189"
  po_norm?: string;
  message: string;
  raw_value?: string;
  repaired_value?: string;
}

export interface SheetInfo {
  name: string;
  year: number | null;
  hidden: boolean;
  eligible: boolean;
  selected: boolean;
  reason?: string;
}

export interface LogisticsCosts {
  inland_freight: number;
  gtos_orig: number;
  freight: number;
  bodegaje: number;
  cedi: number;
  ag: number;
}

export interface ContainerIntegrity {
  computed_unidades: number;
  computed_bultos: number;
  computed_pedido_usd: number;
  computed_monto_fact_usd: number;
  computed_dif_usd: number;
  computed_cbm: number;
  unidades_diff: number | null;
  bultos_diff: number | null;
  monto_fact_diff: number | null;
  has_discrepancy: boolean;
  discrepancy_reasons: string[];
}

export interface ContainerBlock {
  container_key: string; // internal unique key e.g., "2026:188/189"
  container_code: string; // display import code e.g., "IMP-188/189"
  year: number;
  sheet_name: string;
  block_format: BlockFormat;
  header_row_index: number;
  footer_row_index: number | null;
  container_id_raw: string;
  container_numbers: number[];
  is_multi_container: boolean;
  container_type: string; // e.g., "1X40", "4X40", "AIR"
  cbm_header: number | null;
  fecha_apertura: string | null; // ISO YYYY-MM-DD
  declared_unidades: number | null;
  declared_bultos: number | null;
  // Footer fields
  etd: string | null;
  eta_naviera: string | null;
  tt_nav: number | null;
  eta_promedio: string | null;
  tt_prom: number | null;
  fecha_proyeccion_pagos: string | null;
  freight_footer_usd: number | null;
  declared_monto_fact_usd: number | null;
  declared_dif_usd: number | null;
  declared_cbm_footer: number | null;
  footer_costs: LogisticsCosts;
  line_count: number;
  integrity: ContainerIntegrity;
}

export type ComputedStatus = 'SALDO' | 'CERRADO';

export interface PoLine {
  line_key: string; // `${year}:${row_index}`
  year: number;
  sheet_name: string;
  row_index: number;
  container_key: string;
  container_code: string;
  container_id_raw: string;
  container_numbers: number[];
  etd: string | null;
  fecha_apertura: string | null;
  season: string;
  supplier_raw: string;
  notes: string;
  category: string;
  invoice_or_line: string;
  bultos: number;
  unidades: number;
  po_raw: string;
  po_norm: string;
  estado_raw: string;
  saldo_raw_usd: number | null;
  ref_container_raw: string;
  ref_container_numbers: number[];
  pedido_usd: number;
  monto_fact_usd: number;
  dif_raw_usd: number | null;
  dif_usd_computed: number;
  estado_computed: ComputedStatus;
  remaining_balance_usd: number;
  cbm: number;
  costs: LogisticsCosts;
}

export type ChainStatus =
  | 'OPEN_REAL_BALANCE'
  | 'DUST_BALANCE'
  | 'CLOSED'
  | 'OVER_INVOICED';

export interface RolloverHopCheck {
  from_line_key: string;
  to_line_key: string;
  from_container: string;
  to_container: string;
  prev_saldo_usd: number;
  next_pedido_usd: number;
  delta_usd: number;
  is_mismatch: boolean;
}

export interface BrokenRefCheck {
  line_key: string;
  container_key: string;
  ref_container_raw: string;
  ref_numbers: number[];
  reason: string;
}

export type BalanceMappingDirection = 'FUTURE' | 'PAST';

export type BalanceMappingMatchType = 'PO_AND_REF_CONT' | 'PO_REPEATED';

export interface BalanceMapping {
  id: string;
  po_norm: string;
  supplier_raw: string;
  supplier_sap: string;
  season: string;
  match_type: BalanceMappingMatchType;
  ref_container_raw: string;
  source_container_key: string;
  source_container_code: string;
  source_year: number;
  source_etd: string | null;
  source_row_index: number;
  source_pending_usd: number;
  target_container_key: string;
  target_container_code: string;
  target_year: number;
  target_etd: string | null;
  target_row_index: number;
  carried_pedido_usd: number;
  mapped_usd: number;
  mapped_units: number;
  mapped_bultos: number;
  residual_after_target_usd: number;
  target_status: ComputedStatus;
  rollover_delta_usd: number;
  has_rollover_mismatch: boolean;
  is_inter_year: boolean;
  direction: BalanceMappingDirection;
}

export interface ContainerBalanceFlow {
  outgoing_usd: number;
  outgoing_units: number;
  outgoing_count: number;
  incoming_usd: number;
  incoming_units: number;
  incoming_count: number;
  unlinked_pending_usd: number;
  mappings: BalanceMapping[];
}

export interface PoChain {
  po_norm: string;
  years: number[];
  is_inter_year: boolean;
  seasons: string[];
  suppliers_raw: string[];
  primary_supplier_raw: string;
  primary_supplier_sap: string;
  shipments: PoLine[];
  shipment_count: number;
  total_unidades: number;
  total_bultos: number;
  initial_pedido_usd: number;
  total_monto_fact_usd: number;
  remaining_balance_usd: number;
  mapped_out_usd: number;
  mapped_out_units: number;
  mapped_in_usd: number;
  mapped_in_units: number;
  balance_mappings: BalanceMapping[];
  total_over_invoiced_usd: number;
  last_etd: string | null;
  aging_days: number | null;
  is_stagnant_60: boolean;
  is_stagnant_90: boolean;
  status: ChainStatus;
  has_rollover_mismatch: boolean;
  has_broken_ref: boolean;
  has_over_invoiced: boolean;
  rollover_checks: RolloverHopCheck[];
  broken_refs: BrokenRefCheck[];
}

export interface SupplierAlias {
  id: string;
  radar_name: string;
  sap_legal_name: string;
  notes?: string;
}

export interface SupplierDuplicateSuggestion {
  id: string;
  name_a: string;
  name_b: string;
  similarity: number; // 0..1
  count_a: number;
  count_b: number;
}

export interface SupplierFinancialSummary {
  supplier_raw: string;
  sap_legal_name: string;
  has_alias: boolean;
  line_count: number;
  open_po_count: number;
  dust_po_count: number;
  total_pedido_usd: number;
  total_monto_fact_usd: number;
  open_real_balance_usd: number;
  dust_balance_usd: number;
  years: number[];
}

export interface SequenceAuditIssue {
  year: number;
  type: 'GAP' | 'DUPLICATE' | 'MULTI_CONTAINER';
  container_numbers: number[];
  message: string;
}

export interface AuditConfig {
  dustThresholdUsd: number;
  rolloverToleranceUsd: number;
  referenceDateIso?: string;
}

export interface AuditKpis {
  sheets_processed: number;
  containers_count: number;
  po_lines_count: number;
  po_chains_count: number;
  open_real_balances_count: number;
  open_real_balances_usd: number;
  stagnant_60_count: number;
  stagnant_60_usd: number;
  stagnant_90_count: number;
  stagnant_90_usd: number;
  dust_balances_count: number;
  dust_balances_usd: number;
  rollover_mismatches_count: number;
  broken_refs_count: number;
  over_invoiced_count: number;
  container_discrepancies_count: number;
  parse_warnings_count: number;
  total_monto_fact_usd: number;
  mapped_balances_count: number;
  mapped_balances_usd: number;
  mapped_balances_units: number;
  mapped_with_ref_count: number;
  mapped_po_only_count: number;
}

export interface ImportMetadata {
  file_name: string;
  file_size: number;
  sha256: string;
  imported_at: string;
  is_demo: boolean;
  sheets_discovered: SheetInfo[];
  available_years: number[];
  selected_years: number[];
}

export interface ParsedRadarDataset {
  sheets_discovered: SheetInfo[];
  available_years: number[];
  selected_years: number[];
  containers: ContainerBlock[];
  po_lines: PoLine[];
  parse_warnings: ParseWarning[];
}

export interface AuditedRadarResult {
  metadata: ImportMetadata;
  config: AuditConfig;
  containers: ContainerBlock[];
  container_balance_flows: Record<string, ContainerBalanceFlow>;
  po_lines: PoLine[];
  po_chains: PoChain[];
  balance_mappings: BalanceMapping[];
  parse_warnings: ParseWarning[];
  sequence_issues: SequenceAuditIssue[];
  supplier_summaries: SupplierFinancialSummary[];
  duplicate_suppliers: SupplierDuplicateSuggestion[];
  kpis: AuditKpis;
}

export type CreditNoteStatus = 'PENDIENTE' | 'EMITIDA' | 'APLICADA' | 'NO_APLICA';

export type OrderGapDisposition =
  | 'SIN_BRECHA'
  | 'SOBREFACTURADO'
  | 'RASTREADO_EXACTO_OTRO_IMP'
  | 'RASTREADO_PARCIAL_OTRO_IMP'
  | 'CANCELADO_SIN_RASTRO';

export interface ReceptionAuditInput {
  container_key: string;
  container_code: string;
  order_units: number;
  invoiced_units: number;
  physical_received_units: number;
  shortage_bultos: number;
  tracked_in_other_imp_units?: number;
  credit_note_number: string;
  credit_note_usd: number | null;
  credit_note_status: CreditNoteStatus;
  notes: string;
  updated_at: string;
}

export interface ReceptionReconciliation {
  container_key: string;
  container_code: string;
  year: number | null;
  radar_invoiced_units: number;
  radar_bultos: number;
  order_units: number;
  invoiced_units: number;
  physical_received_units: number;
  oc_vs_invoiced_gap: number;
  invoiced_vs_physical_gap: number;
  total_gap_vs_order: number;
  non_invoiced_units: number;
  over_invoiced_units: number;
  tracked_in_other_imp_units: number;
  cancelled_units: number;
  credit_note_units: number;
  physical_surplus_units: number;
  shortage_bultos: number;
  credit_note_number: string;
  credit_note_usd: number | null;
  credit_note_status: CreditNoteStatus;
  disposition: OrderGapDisposition;
  disposition_reason: string;
  outgoing_mappings: BalanceMapping[];
  incoming_mappings: BalanceMapping[];
  exact_unit_match_mappings: BalanceMapping[];
  unlinked_open_pos: PoLine[];
  unrelated_same_unit_mappings: BalanceMapping[];
  is_balanced: boolean;
  unexplained_units: number;
  notes: string;
  updated_at: string;
}

export interface CanonicalExportPayload {
  schema_version: string;
  exported_at: string;
  import_metadata: ImportMetadata;
  audit_config: AuditConfig;
  kpis: AuditKpis;
  containers: ContainerBlock[];
  container_balance_flows: Record<string, ContainerBalanceFlow>;
  po_lines: PoLine[];
  po_chains: PoChain[];
  balance_mappings: BalanceMapping[];
  parse_warnings: ParseWarning[];
  sequence_issues: SequenceAuditIssue[];
  supplier_aliases: SupplierAlias[];
  reception_reconciliations: ReceptionReconciliation[];
}
