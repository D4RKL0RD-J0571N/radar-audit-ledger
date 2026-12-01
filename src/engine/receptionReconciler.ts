import {
  AuditedRadarResult,
  BalanceMapping,
  OrderGapDisposition,
  PoLine,
  ReceptionAuditInput,
  ReceptionReconciliation,
} from '../types/radar';

function sanitizeUnits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

function sanitizeNullableMoney(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Pure, decoupled reconciliation engine for physical container receiving (CIERRE RECEP).
 *
 * Splits the total difference between Purchase Order (OC), Supplier Invoice, and
 * Physical Warehouse Count into two distinct accounting/logistics buckets:
 *   1. OC vs Factura (order_units - invoiced_units):
 *      Cross-checked strictly against automatic RADAR balance mappings originating from
 *      the container. If no tracked transfer explains those units, they are classified
 *      as cancelled by supplier ("Canceladas sin rastro en RADAR").
 *   2. Factura vs Físico (invoiced_units - physical_received_units):
 *      Invoiced merchandise that did not physically arrive -> requires Supplier Credit Note
 *      (Nota de Crédito) and tracks missing packages (bultos faltantes).
 */
export function reconcileContainerReception(
  audit: AuditedRadarResult,
  input: ReceptionAuditInput
): ReceptionReconciliation {
  const container = audit.containers.find(
    (c) => c.container_key === input.container_key
  );
  const flow = audit.container_balance_flows[input.container_key];
  const containerLines = audit.po_lines.filter(
    (l) => l.container_key === input.container_key
  );

  const containerCode = container?.container_code ?? input.container_code;
  const orderUnits = sanitizeUnits(input.order_units);
  const invoicedUnits = sanitizeUnits(input.invoiced_units);
  const physicalUnits = sanitizeUnits(input.physical_received_units);
  const shortageBultos = sanitizeUnits(input.shortage_bultos);

  const ocVsInvoicedGap = orderUnits - invoicedUnits;
  const invoicedVsPhysicalGap = invoicedUnits - physicalUnits;
  const totalGapVsOrder = orderUnits - physicalUnits;

  const nonInvoicedUnits = Math.max(0, ocVsInvoicedGap);
  const overInvoicedUnits = Math.max(0, -ocVsInvoicedGap);
  const creditNoteUnits = Math.max(0, invoicedVsPhysicalGap);
  const physicalSurplusUnits = Math.max(0, -invoicedVsPhysicalGap);

  const outgoingMappings: BalanceMapping[] = (flow?.mappings ?? []).filter(
    (m) => m.source_container_key === input.container_key
  );
  const incomingMappings: BalanceMapping[] = (flow?.mappings ?? []).filter(
    (m) => m.target_container_key === input.container_key
  );

  const outgoingPoSet = new Set(outgoingMappings.map((m) => m.po_norm));
  const unlinkedOpenPos: PoLine[] = containerLines.filter(
    (l) =>
      l.estado_computed === 'SALDO' &&
      l.remaining_balance_usd > 0.01 &&
      !outgoingPoSet.has(l.po_norm)
  );

  const exactUnitMatchMappings =
    nonInvoicedUnits > 0
      ? outgoingMappings.filter((m) => m.mapped_units === nonInvoicedUnits)
      : [];

  const totalOutgoingUnits = outgoingMappings.reduce(
    (acc, m) => acc + m.mapped_units,
    0
  );

  // Informational safeguard: detect mappings on OTHER unrelated containers with the exact same unit count
  // so auditors never accidentally attribute an unrelated container's transfer (e.g., IMP-157 -> IMP-185) to IMP-177.
  const unrelatedSameUnitMappings =
    nonInvoicedUnits > 0
      ? audit.balance_mappings.filter(
          (m) =>
            m.source_container_key !== input.container_key &&
            m.target_container_key !== input.container_key &&
            m.mapped_units === nonInvoicedUnits
        )
      : [];

  let trackedInOtherImpUnits = 0;
  let cancelledUnits = 0;
  let disposition: OrderGapDisposition = 'SIN_BRECHA';
  let dispositionReason =
    'Las unidades facturadas por el proveedor coinciden exactamente con la Orden de Compra inicial.';

  if (overInvoicedUnits > 0) {
    disposition = 'SOBREFACTURADO';
    dispositionReason = `El proveedor facturó ${overInvoicedUnits.toLocaleString('es-ES')} unidades por encima de la Orden de Compra inicial.`;
  } else if (nonInvoicedUnits > 0) {
    if (input.tracked_in_other_imp_units !== undefined) {
      trackedInOtherImpUnits = Math.min(
        nonInvoicedUnits,
        sanitizeUnits(input.tracked_in_other_imp_units)
      );
    } else if (
      exactUnitMatchMappings.length > 0 ||
      (outgoingMappings.length > 0 && totalOutgoingUnits === nonInvoicedUnits)
    ) {
      trackedInOtherImpUnits = nonInvoicedUnits;
    } else {
      // No exact RADAR match for the non-invoiced units -> default to 0 tracked so untracked units are marked Cancelled
      trackedInOtherImpUnits = 0;
    }

    cancelledUnits = Math.max(0, nonInvoicedUnits - trackedInOtherImpUnits);

    if (trackedInOtherImpUnits === nonInvoicedUnits) {
      disposition = 'RASTREADO_EXACTO_OTRO_IMP';
      const targetCodes = Array.from(
        new Set(
          (exactUnitMatchMappings.length > 0
            ? exactUnitMatchMappings
            : outgoingMappings
          ).map((m) => m.target_container_code)
        )
      );
      dispositionReason =
        targetCodes.length > 0
          ? `Las ${nonInvoicedUnits.toLocaleString('es-ES')} unidades no facturadas en ${containerCode} están rastreadas en ${targetCodes.join(', ')}.`
          : `Las ${nonInvoicedUnits.toLocaleString('es-ES')} unidades no facturadas fueron confirmadas como recibidas en otro contenedor.`;
    } else if (trackedInOtherImpUnits > 0) {
      disposition = 'RASTREADO_PARCIAL_OTRO_IMP';
      dispositionReason = `${trackedInOtherImpUnits.toLocaleString('es-ES')} u. confirmadas en otro contenedor y ${cancelledUnits.toLocaleString('es-ES')} u. sin rastro se clasifican como canceladas por proveedor.`;
    } else {
      disposition = 'CANCELADO_SIN_RASTRO';
      if (outgoingMappings.length > 0) {
        const targetsDesc = outgoingMappings
          .map(
            (m) =>
              `${m.target_container_code} (${m.po_norm}: ${m.mapped_units.toLocaleString('es-ES')} u.)`
          )
          .join(', ');
        dispositionReason = `${containerCode} tiene traspaso(s) RADAR hacia ${targetsDesc}, pero no coinciden con las ${nonInvoicedUnits.toLocaleString('es-ES')} u. de diferencia OC vs Factura. Sin rastro exacto confirmado, se clasifican como canceladas.`;
      } else {
        dispositionReason = `No existe ningún traspaso saliente en el RADAR para ${containerCode}. Sin rastro en otro contenedor, las ${nonInvoicedUnits.toLocaleString('es-ES')} unidades no facturadas se clasifican como canceladas por proveedor.`;
      }
    }
  }

  const explainedOrderUnits =
    physicalUnits +
    creditNoteUnits -
    physicalSurplusUnits +
    trackedInOtherImpUnits +
    cancelledUnits -
    overInvoicedUnits;

  const unexplainedUnits = orderUnits - explainedOrderUnits;

  return {
    container_key: input.container_key,
    container_code: containerCode,
    year: container?.year ?? null,
    radar_invoiced_units: container?.integrity.computed_unidades ?? 0,
    radar_bultos: container?.integrity.computed_bultos ?? 0,
    order_units: orderUnits,
    invoiced_units: invoicedUnits,
    physical_received_units: physicalUnits,
    oc_vs_invoiced_gap: ocVsInvoicedGap,
    invoiced_vs_physical_gap: invoicedVsPhysicalGap,
    total_gap_vs_order: totalGapVsOrder,
    non_invoiced_units: nonInvoicedUnits,
    over_invoiced_units: overInvoicedUnits,
    tracked_in_other_imp_units: trackedInOtherImpUnits,
    cancelled_units: cancelledUnits,
    credit_note_units: creditNoteUnits,
    physical_surplus_units: physicalSurplusUnits,
    shortage_bultos: shortageBultos,
    credit_note_number: input.credit_note_number.trim(),
    credit_note_usd: sanitizeNullableMoney(input.credit_note_usd),
    credit_note_status:
      creditNoteUnits === 0 && input.credit_note_status === 'PENDIENTE'
        ? 'NO_APLICA'
        : input.credit_note_status,
    disposition,
    disposition_reason: dispositionReason,
    outgoing_mappings: outgoingMappings,
    incoming_mappings: incomingMappings,
    exact_unit_match_mappings: exactUnitMatchMappings,
    unlinked_open_pos: unlinkedOpenPos,
    unrelated_same_unit_mappings: unrelatedSameUnitMappings,
    is_balanced: unexplainedUnits === 0,
    unexplained_units: unexplainedUnits,
    notes: input.notes.trim(),
    updated_at: input.updated_at,
  };
}

/**
 * Reconciles all saved container reception inputs against the active RADAR audit.
 */
export function buildAllReceptionReconciliations(
  audit: AuditedRadarResult,
  inputs: Record<string, ReceptionAuditInput>
): ReceptionReconciliation[] {
  return Object.values(inputs)
    .map((inp) => reconcileContainerReception(audit, inp))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
