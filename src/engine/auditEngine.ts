import {
  AuditConfig,
  AuditedRadarResult,
  AuditKpis,
  BalanceMapping,
  BalanceMappingDirection,
  BalanceMappingMatchType,
  BrokenRefCheck,
  ChainStatus,
  ContainerBalanceFlow,
  ContainerBlock,
  ImportMetadata,
  ParsedRadarDataset,
  ParseWarning,
  PoChain,
  PoLine,
  RolloverHopCheck,
  SequenceAuditIssue,
  SupplierAlias,
  SupplierDuplicateSuggestion,
  SupplierFinancialSummary,
} from '../types/radar';
import { cleanText, diffDays, round2, supplierSimilarity } from './textUtils';

export const DEFAULT_SUPPLIER_ALIASES: SupplierAlias[] = [
  {
    id: 'alias-default-minaya',
    radar_name: 'MINAYA UNITRADE L.T.D.',
    sap_legal_name: 'NINGBO LATAM INTERNATIONAL TRADE CO.,LTD',
    notes: 'Broker comercial RADAR mapeado a razón social en facturas/SAP',
  },
];

export const DEFAULT_AUDIT_CONFIG: AuditConfig = {
  dustThresholdUsd: 50,
  rolloverToleranceUsd: 2.0,
};

function getMinContainerNumber(nums: number[]): number {
  if (!nums || nums.length === 0) return Number.MAX_SAFE_INTEGER;
  return Math.min(...nums);
}

function compareShipmentsChronologically(a: PoLine, b: PoLine): number {
  if (a.year !== b.year) return a.year - b.year;
  const minA = getMinContainerNumber(a.container_numbers);
  const minB = getMinContainerNumber(b.container_numbers);
  if (minA !== minB) return minA - minB;
  return a.row_index - b.row_index;
}

export function resolveSupplierSap(
  supplierRaw: string,
  aliases: SupplierAlias[]
): { sapName: string; hasAlias: boolean } {
  const target = cleanText(supplierRaw);
  const found = aliases.find((a) => cleanText(a.radar_name) === target);
  if (found) {
    return { sapName: found.sap_legal_name, hasAlias: true };
  }
  return { sapName: supplierRaw, hasAlias: false };
}

export function auditContainerSequences(containers: ContainerBlock[]): SequenceAuditIssue[] {
  const issues: SequenceAuditIssue[] = [];
  const byYear = new Map<number, ContainerBlock[]>();

  for (const c of containers) {
    const arr = byYear.get(c.year) ?? [];
    arr.push(c);
    byYear.set(c.year, arr);
  }

  for (const [year, yearContainers] of Array.from(byYear.entries()).sort((a, b) => a[0] - b[0])) {
    const numberCounts = new Map<number, number>();
    const allNumbers: number[] = [];

    for (const c of yearContainers) {
      if (c.is_multi_container) {
        issues.push({
          year,
          type: 'MULTI_CONTAINER',
          container_numbers: c.container_numbers,
          message: `Bloque multi-contenedor ${c.container_code} (${c.container_type}) en hoja ${year}.`,
        });
      }
      for (const n of c.container_numbers) {
        numberCounts.set(n, (numberCounts.get(n) ?? 0) + 1);
        allNumbers.push(n);
      }
    }

    for (const [num, count] of Array.from(numberCounts.entries()).sort((a, b) => a[0] - b[0])) {
      if (count > 1) {
        issues.push({
          year,
          type: 'DUPLICATE',
          container_numbers: [num],
          message: `Contenedor IMP-${num} aparece ${count} veces en hoja ${year}.`,
        });
      }
    }

    const uniqueSorted = Array.from(new Set(allNumbers)).sort((a, b) => a - b);
    for (let i = 1; i < uniqueSorted.length; i++) {
      const prev = uniqueSorted[i - 1];
      const curr = uniqueSorted[i];
      if (curr - prev > 1) {
        const missing: number[] = [];
        for (let m = prev + 1; m < curr; m++) {
          missing.push(m);
        }
        const label =
          missing.length <= 4
            ? missing.map((m) => `IMP-${m}`).join(', ')
            : `IMP-${missing[0]}..IMP-${missing[missing.length - 1]} (${missing.length} faltantes)`;
        issues.push({
          year,
          type: 'GAP',
          container_numbers: missing,
          message: `Salto de secuencia en hoja ${year} entre IMP-${prev} e IMP-${curr}: falta ${label}.`,
        });
      }
    }
  }

  return issues;
}

export function detectDuplicateSuppliers(
  lines: PoLine[],
  threshold = 0.85
): SupplierDuplicateSuggestion[] {
  const counts = new Map<string, { raw: string; count: number }>();

  for (const line of lines) {
    if (!line.supplier_raw || line.supplier_raw === 'SIN PROVEEDOR') continue;
    const key = cleanText(line.supplier_raw);
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { raw: line.supplier_raw, count: 1 });
    }
  }

  const entries = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  const suggestions: SupplierDuplicateSuggestion[] = [];

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      const sim = supplierSimilarity(a.raw, b.raw);
      if (sim >= threshold && cleanText(a.raw) !== cleanText(b.raw)) {
        suggestions.push({
          id: `DUP-${i}-${j}`,
          name_a: a.raw,
          name_b: b.raw,
          similarity: Math.round(sim * 1000) / 1000,
          count_a: a.count,
          count_b: b.count,
        });
      }
    }
  }

  return suggestions.sort((a, b) => b.similarity - a.similarity);
}

/**
 * Automatically infers cross-container balance transfers from a PO's chronological shipments.
 *
 * Rules:
 * 1. When a PO line in container B explicitly references container A in Col I (e.g., "CONT 177"
 *    for PO EN26M04028-68 inside IMP-193) and container A also carries the same PO, we create a
 *    high-confidence `PO_AND_REF_CONT` transfer A -> B (supporting both FUTURE and PAST order).
 * 2. Otherwise, when the same PO repeats across distinct containers chronologically, we link
 *    the most recent previous distinct container A -> B as `PO_REPEATED` whenever A left a
 *    pending balance or B carries an order/invoice continuation.
 * 3. Same-container split lines of the same PO are never treated as cross-container transfers.
 */
function inferChainBalanceMappings(
  poNorm: string,
  shipments: PoLine[],
  primarySupplierRaw: string,
  primarySupplierSap: string,
  rolloverToleranceUsd: number
): BalanceMapping[] {
  if (shipments.length < 2) return [];

  const mappings: BalanceMapping[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < shipments.length; i++) {
    const target = shipments[i];

    // 1. Check explicit Col I container reference pointing to another container in this PO chain
    let matchedSource: PoLine | null = null;
    let matchType: BalanceMappingMatchType = 'PO_REPEATED';

    if (target.ref_container_numbers.length > 0) {
      // Prefer an earlier shipment matching the referenced container number; fallback to any distinct container
      const candidates = shipments.filter(
        (s, idx) =>
          idx !== i &&
          s.container_key !== target.container_key &&
          s.container_numbers.some((n) => target.ref_container_numbers.includes(n))
      );

      if (candidates.length > 0) {
        const earlier = candidates.filter((s) => compareShipmentsChronologically(s, target) < 0);
        matchedSource =
          earlier.length > 0 ? earlier[earlier.length - 1] : candidates[candidates.length - 1];
        matchType = 'PO_AND_REF_CONT';
      }
    }

    // 2. Fallback: chronological repeat of same PO in a new container (skip first shipment & same-container splits)
    if (!matchedSource && i > 0) {
      if (shipments[i - 1].container_key === target.container_key) {
        continue;
      }
      // Find the most recent shipment in a different container before i
      let prevDistinct: PoLine | null = null;
      for (let j = i - 1; j >= 0; j--) {
        if (shipments[j].container_key !== target.container_key) {
          prevDistinct = shipments[j];
          break;
        }
      }
      if (prevDistinct) {
        matchedSource = prevDistinct;
        matchType = 'PO_REPEATED';
      }
    }

    if (!matchedSource) continue;

    const pairKey = `${matchedSource.line_key}->${target.line_key}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const isTargetAfterSource = compareShipmentsChronologically(matchedSource, target) <= 0;
    const direction: BalanceMappingDirection = isTargetAfterSource ? 'FUTURE' : 'PAST';
    const rolloverDelta = round2(target.pedido_usd - matchedSource.remaining_balance_usd);
    const hasRolloverMismatch = Math.abs(rolloverDelta) > rolloverToleranceUsd;

    mappings.push({
      id: `AUTO-${poNorm}-${matchedSource.container_key}-${target.container_key}-${target.row_index}`,
      po_norm: poNorm,
      supplier_raw: target.supplier_raw || primarySupplierRaw,
      supplier_sap: primarySupplierSap,
      season: target.season || matchedSource.season || '',
      match_type: matchType,
      ref_container_raw: target.ref_container_raw || '',
      source_container_key: matchedSource.container_key,
      source_container_code: matchedSource.container_code,
      source_year: matchedSource.year,
      source_etd: matchedSource.etd ?? matchedSource.fecha_apertura ?? null,
      source_row_index: matchedSource.row_index,
      source_pending_usd: matchedSource.remaining_balance_usd,
      target_container_key: target.container_key,
      target_container_code: target.container_code,
      target_year: target.year,
      target_etd: target.etd ?? target.fecha_apertura ?? null,
      target_row_index: target.row_index,
      carried_pedido_usd: target.pedido_usd,
      mapped_usd: target.monto_fact_usd,
      mapped_units: target.unidades,
      mapped_bultos: target.bultos,
      residual_after_target_usd: target.remaining_balance_usd,
      target_status: target.estado_computed,
      rollover_delta_usd: rolloverDelta,
      has_rollover_mismatch: hasRolloverMismatch,
      is_inter_year: matchedSource.year !== target.year,
      direction,
    });
  }

  return mappings;
}

export function runAuditEngine(
  parsed: ParsedRadarDataset,
  metadata: ImportMetadata,
  config: AuditConfig = DEFAULT_AUDIT_CONFIG,
  aliases: SupplierAlias[] = DEFAULT_SUPPLIER_ALIASES
): AuditedRadarResult {
  const referenceDateIso =
    config.referenceDateIso ?? new Date().toISOString().slice(0, 10);

  // Group lines by po_norm
  const grouped = new Map<string, PoLine[]>();
  for (const line of parsed.po_lines) {
    const arr = grouped.get(line.po_norm) ?? [];
    arr.push(line);
    grouped.set(line.po_norm, arr);
  }

  const po_chains: PoChain[] = [];
  const allBalanceMappings: BalanceMapping[] = [];

  for (const [po_norm, lines] of grouped.entries()) {
    // Chronological order: year ASC, min(container_numbers) ASC, row_index ASC
    const shipments = [...lines].sort(compareShipmentsChronologically);

    const years = Array.from(new Set(shipments.map((s) => s.year))).sort((a, b) => a - b);
    const seasons = Array.from(new Set(shipments.map((s) => s.season).filter(Boolean)));
    const suppliersRaw = Array.from(
      new Set(shipments.map((s) => s.supplier_raw).filter((s) => s && s !== 'SIN PROVEEDOR'))
    );
    const primarySupplierRaw = suppliersRaw[0] ?? 'SIN PROVEEDOR';
    const { sapName: primarySupplierSap } = resolveSupplierSap(primarySupplierRaw, aliases);

    // Check consecutive rollover continuity across distinct containers: |Pedido_{i+1} - Saldo_i| <= rolloverToleranceUsd
    // Parallel split lines of the same PO inside the same container are not rollovers.
    const rollover_checks: RolloverHopCheck[] = [];
    for (let i = 0; i < shipments.length - 1; i++) {
      const prev = shipments[i];
      const next = shipments[i + 1];
      if (prev.container_key === next.container_key) {
        continue;
      }
      const prevSaldo = prev.remaining_balance_usd;
      const nextPedido = next.pedido_usd;
      const delta = round2(nextPedido - prevSaldo);
      const isMismatch = Math.abs(delta) > config.rolloverToleranceUsd;

      rollover_checks.push({
        from_line_key: prev.line_key,
        to_line_key: next.line_key,
        from_container: prev.container_code,
        to_container: next.container_code,
        prev_saldo_usd: prevSaldo,
        next_pedido_usd: nextPedido,
        delta_usd: delta,
        is_mismatch: isMismatch,
      });
    }

    // Automatic cross-container balance mappings inferred directly from the RADAR
    const chainMappings = inferChainBalanceMappings(
      po_norm,
      shipments,
      primarySupplierRaw,
      primarySupplierSap,
      config.rolloverToleranceUsd
    );
    allBalanceMappings.push(...chainMappings);

    // Check broken container references: Col I mentions CONT X where this po_norm does NOT appear
    const chainContainerNums = new Set<number>();
    for (const s of shipments) {
      for (const n of s.container_numbers) {
        chainContainerNums.add(n);
      }
    }

    const broken_refs: BrokenRefCheck[] = [];
    for (const s of shipments) {
      if (s.ref_container_numbers.length > 0) {
        const missingNums = s.ref_container_numbers.filter((n) => !chainContainerNums.has(n));
        if (missingNums.length > 0) {
          broken_refs.push({
            line_key: s.line_key,
            container_key: s.container_key,
            ref_container_raw: s.ref_container_raw,
            ref_numbers: missingNums,
            reason: `Referencia "${s.ref_container_raw}" apunta a contenedor(es) ${missingNums.join('/')} donde no existe ${po_norm}.`,
          });
        }
      }
    }

    const lastShipment = shipments[shipments.length - 1];
    const remainingBalance = lastShipment.remaining_balance_usd;
    const totalOverInvoiced = round2(
      shipments.reduce((acc, s) => acc + (s.dif_usd_computed > 1.0 ? s.dif_usd_computed : 0), 0)
    );
    const hasOverInvoiced = shipments.some((s) => s.dif_usd_computed > 1.0);

    // Find last available ETD (fallback to last fecha_apertura)
    const lastEtd =
      [...shipments].reverse().find((s) => s.etd)?.etd ??
      [...shipments].reverse().find((s) => s.fecha_apertura)?.fecha_apertura ??
      null;

    let status: ChainStatus;
    if (lastShipment.estado_computed === 'SALDO' && remainingBalance >= config.dustThresholdUsd) {
      status = 'OPEN_REAL_BALANCE';
    } else if (lastShipment.estado_computed === 'SALDO' && remainingBalance > 0) {
      status = 'DUST_BALANCE';
    } else if (hasOverInvoiced) {
      status = 'OVER_INVOICED';
    } else {
      status = 'CLOSED';
    }

    const agingDays =
      (status === 'OPEN_REAL_BALANCE' || status === 'DUST_BALANCE') && lastEtd
        ? diffDays(lastEtd, referenceDateIso)
        : null;

    const isStagnant60 =
      status === 'OPEN_REAL_BALANCE' && agingDays !== null && agingDays > 60;
    const isStagnant90 =
      status === 'OPEN_REAL_BALANCE' && agingDays !== null && agingDays > 90;

    const mappedUsd = round2(chainMappings.reduce((acc, m) => acc + m.mapped_usd, 0));
    const mappedUnits = round2(chainMappings.reduce((acc, m) => acc + m.mapped_units, 0));

    po_chains.push({
      po_norm,
      years,
      is_inter_year: years.length > 1,
      seasons,
      suppliers_raw: suppliersRaw,
      primary_supplier_raw: primarySupplierRaw,
      primary_supplier_sap: primarySupplierSap,
      shipments,
      shipment_count: shipments.length,
      total_unidades: round2(shipments.reduce((acc, s) => acc + s.unidades, 0)),
      total_bultos: round2(shipments.reduce((acc, s) => acc + s.bultos, 0)),
      initial_pedido_usd: shipments[0].pedido_usd,
      total_monto_fact_usd: round2(shipments.reduce((acc, s) => acc + s.monto_fact_usd, 0)),
      remaining_balance_usd: remainingBalance,
      mapped_out_usd: mappedUsd,
      mapped_out_units: mappedUnits,
      mapped_in_usd: mappedUsd,
      mapped_in_units: mappedUnits,
      balance_mappings: chainMappings,
      total_over_invoiced_usd: totalOverInvoiced,
      last_etd: lastEtd,
      aging_days: agingDays,
      is_stagnant_60: isStagnant60,
      is_stagnant_90: isStagnant90,
      status,
      has_rollover_mismatch: rollover_checks.some((r) => r.is_mismatch),
      has_broken_ref: broken_refs.length > 0,
      has_over_invoiced: hasOverInvoiced,
      rollover_checks,
      broken_refs,
    });
  }

  // Sort automatic balance mappings: target year DESC, target container DESC, then PO
  allBalanceMappings.sort((a, b) => {
    if (b.target_year !== a.target_year) return b.target_year - a.target_year;
    if (b.mapped_usd !== a.mapped_usd) return b.mapped_usd - a.mapped_usd;
    return a.po_norm.localeCompare(b.po_norm);
  });

  // Sort PO chains: open real balances descending by balance, then anomalies, then dust, then closed
  const statusWeight: Record<ChainStatus, number> = {
    OPEN_REAL_BALANCE: 0,
    OVER_INVOICED: 1,
    DUST_BALANCE: 2,
    CLOSED: 3,
  };
  po_chains.sort((a, b) => {
    const wa = statusWeight[a.status];
    const wb = statusWeight[b.status];
    if (wa !== wb) return wa - wb;
    if (b.remaining_balance_usd !== a.remaining_balance_usd) {
      return b.remaining_balance_usd - a.remaining_balance_usd;
    }
    return a.po_norm.localeCompare(b.po_norm);
  });

  // Sequence audit
  const sequence_issues = auditContainerSequences(parsed.containers);

  // Merge sequence warnings into warnings list for complete visibility without mutating parsed
  const allWarnings: ParseWarning[] = [...parsed.parse_warnings];
  let seqWarnIdx = allWarnings.length;
  for (const issue of sequence_issues) {
    if (issue.type === 'GAP' || issue.type === 'DUPLICATE') {
      seqWarnIdx += 1;
      allWarnings.push({
        id: `W-${String(seqWarnIdx).padStart(4, '0')}`,
        code: issue.type === 'GAP' ? 'SEQUENCE_GAP' : 'SEQUENCE_DUPLICATE',
        severity: issue.type === 'DUPLICATE' ? 'ERROR' : 'WARNING',
        year: issue.year,
        sheet_name: `RADAR CONT ${issue.year}`,
        row_index: 0,
        message: issue.message,
      });
    }
  }

  // Supplier financial summary
  const supplierMap = new Map<string, SupplierFinancialSummary>();
  for (const line of parsed.po_lines) {
    const raw = line.supplier_raw || 'SIN PROVEEDOR';
    const key = cleanText(raw) || 'sin proveedor';
    let entry = supplierMap.get(key);
    if (!entry) {
      const { sapName, hasAlias } = resolveSupplierSap(raw, aliases);
      entry = {
        supplier_raw: raw,
        sap_legal_name: sapName,
        has_alias: hasAlias,
        line_count: 0,
        open_po_count: 0,
        dust_po_count: 0,
        total_pedido_usd: 0,
        total_monto_fact_usd: 0,
        open_real_balance_usd: 0,
        dust_balance_usd: 0,
        years: [],
      };
      supplierMap.set(key, entry);
    }
    entry.line_count += 1;
    entry.total_pedido_usd = round2(entry.total_pedido_usd + line.pedido_usd);
    entry.total_monto_fact_usd = round2(entry.total_monto_fact_usd + line.monto_fact_usd);
    if (!entry.years.includes(line.year)) {
      entry.years.push(line.year);
      entry.years.sort((a, b) => a - b);
    }
  }

  for (const chain of po_chains) {
    const key = cleanText(chain.primary_supplier_raw) || 'sin proveedor';
    const entry = supplierMap.get(key);
    if (!entry) continue;
    if (chain.status === 'OPEN_REAL_BALANCE') {
      entry.open_po_count += 1;
      entry.open_real_balance_usd = round2(
        entry.open_real_balance_usd + chain.remaining_balance_usd
      );
    } else if (chain.status === 'DUST_BALANCE') {
      entry.dust_po_count += 1;
      entry.dust_balance_usd = round2(entry.dust_balance_usd + chain.remaining_balance_usd);
    }
  }

  const supplier_summaries = Array.from(supplierMap.values()).sort(
    (a, b) =>
      b.open_real_balance_usd - a.open_real_balance_usd ||
      b.total_monto_fact_usd - a.total_monto_fact_usd
  );

  const duplicate_suppliers = detectDuplicateSuppliers(parsed.po_lines, 0.85);

  const openRealChains = po_chains.filter((c) => c.status === 'OPEN_REAL_BALANCE');
  const stagnant60Chains = openRealChains.filter((c) => c.is_stagnant_60);
  const stagnant90Chains = openRealChains.filter((c) => c.is_stagnant_90);
  const dustChains = po_chains.filter((c) => c.status === 'DUST_BALANCE');

  // Container balance transfer flows (outgoing / incoming + unlinked open balances)
  const container_balance_flows: Record<string, ContainerBalanceFlow> = {};
  const ensureFlow = (key: string): ContainerBalanceFlow => {
    if (!container_balance_flows[key]) {
      container_balance_flows[key] = {
        outgoing_usd: 0,
        outgoing_units: 0,
        outgoing_count: 0,
        incoming_usd: 0,
        incoming_units: 0,
        incoming_count: 0,
        unlinked_pending_usd: 0,
        mappings: [],
      };
    }
    return container_balance_flows[key];
  };

  for (const c of parsed.containers) {
    ensureFlow(c.container_key);
  }

  for (const m of allBalanceMappings) {
    const src = ensureFlow(m.source_container_key);
    src.outgoing_usd = round2(src.outgoing_usd + (m.mapped_usd || 0));
    src.outgoing_units = round2(src.outgoing_units + (m.mapped_units || 0));
    src.outgoing_count += 1;
    src.mappings.push(m);

    const tgt = ensureFlow(m.target_container_key);
    tgt.incoming_usd = round2(tgt.incoming_usd + (m.mapped_usd || 0));
    tgt.incoming_units = round2(tgt.incoming_units + (m.mapped_units || 0));
    tgt.incoming_count += 1;
    if (m.target_container_key !== m.source_container_key) {
      tgt.mappings.push(m);
    }
  }

  // Track open real balances whose last container has no subsequent container mapping yet
  for (const chain of openRealChains) {
    const last = chain.shipments[chain.shipments.length - 1];
    const flow = ensureFlow(last.container_key);
    flow.unlinked_pending_usd = round2(
      flow.unlinked_pending_usd + chain.remaining_balance_usd
    );
  }

  const mappedBalancesUsd = round2(
    allBalanceMappings.reduce((acc, m) => acc + (m.mapped_usd || 0), 0)
  );
  const mappedBalancesUnits = round2(
    allBalanceMappings.reduce((acc, m) => acc + (m.mapped_units || 0), 0)
  );
  const mappedWithRefCount = allBalanceMappings.filter(
    (m) => m.match_type === 'PO_AND_REF_CONT'
  ).length;
  const mappedPoOnlyCount = allBalanceMappings.filter(
    (m) => m.match_type === 'PO_REPEATED'
  ).length;

  const kpis: AuditKpis = {
    sheets_processed: parsed.selected_years.length,
    containers_count: parsed.containers.length,
    po_lines_count: parsed.po_lines.length,
    po_chains_count: po_chains.length,
    open_real_balances_count: openRealChains.length,
    open_real_balances_usd: round2(
      openRealChains.reduce((acc, c) => acc + c.remaining_balance_usd, 0)
    ),
    stagnant_60_count: stagnant60Chains.length,
    stagnant_60_usd: round2(
      stagnant60Chains.reduce((acc, c) => acc + c.remaining_balance_usd, 0)
    ),
    stagnant_90_count: stagnant90Chains.length,
    stagnant_90_usd: round2(
      stagnant90Chains.reduce((acc, c) => acc + c.remaining_balance_usd, 0)
    ),
    dust_balances_count: dustChains.length,
    dust_balances_usd: round2(dustChains.reduce((acc, c) => acc + c.remaining_balance_usd, 0)),
    rollover_mismatches_count: po_chains.filter((c) => c.has_rollover_mismatch).length,
    broken_refs_count: po_chains.filter((c) => c.has_broken_ref).length,
    over_invoiced_count: po_chains.filter((c) => c.has_over_invoiced).length,
    container_discrepancies_count: parsed.containers.filter((c) => c.integrity.has_discrepancy)
      .length,
    parse_warnings_count: allWarnings.length,
    total_monto_fact_usd: round2(
      parsed.po_lines.reduce((acc, l) => acc + l.monto_fact_usd, 0)
    ),
    mapped_balances_count: allBalanceMappings.length,
    mapped_balances_usd: mappedBalancesUsd,
    mapped_balances_units: mappedBalancesUnits,
    mapped_with_ref_count: mappedWithRefCount,
    mapped_po_only_count: mappedPoOnlyCount,
  };

  return {
    metadata,
    config: { ...config, referenceDateIso },
    containers: parsed.containers,
    container_balance_flows,
    po_lines: parsed.po_lines,
    po_chains,
    balance_mappings: allBalanceMappings,
    parse_warnings: allWarnings,
    sequence_issues,
    supplier_summaries,
    duplicate_suppliers,
    kpis,
  };
}
