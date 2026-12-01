import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileWarning,
  PackageX,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AuditedRadarResult,
  CreditNoteStatus,
  OrderGapDisposition,
  ReceptionAuditInput,
  ReceptionReconciliation,
} from '../types/radar';
import {
  buildAllReceptionReconciliations,
  reconcileContainerReception,
} from '../engine/receptionReconciler';
import { downloadJsonFile } from '../engine/excelExporter';
import { formatInt, formatShortDateTime, formatUsd } from '../utils/formatters';
import { InfoTooltip } from './Tooltip';

interface ReceptionAuditViewProps {
  audit: AuditedRadarResult;
  savedAudits: Record<string, ReceptionAuditInput>;
  onSaveAudit: (input: ReceptionAuditInput) => void;
  onDeleteAudit: (containerKey: string) => void;
  initialContainerKey?: string | null;
  onClearInitialContainer?: () => void;
}

function dispositionBadge(disposition: OrderGapDisposition): {
  label: string;
  className: string;
} {
  switch (disposition) {
    case 'SIN_BRECHA':
      return {
        label: 'Sin brecha OC vs Factura',
        className: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'SOBREFACTURADO':
      return {
        label: 'Sobrefacturado en unidades',
        className: 'text-amber-700 dark:text-amber-400',
      };
    case 'RASTREADO_EXACTO_OTRO_IMP':
      return {
        label: 'Rastreado en otro IMP',
        className: 'text-sky-700 dark:text-sky-400',
      };
    case 'RASTREADO_PARCIAL_OTRO_IMP':
      return {
        label: 'Parcial en otro IMP + Canceladas',
        className: 'text-amber-700 dark:text-amber-400',
      };
    case 'CANCELADO_SIN_RASTRO':
      return {
        label: 'Canceladas (sin rastro RADAR)',
        className: 'text-red-700 dark:text-red-400',
      };
  }
}

function creditNoteStatusLabel(status: CreditNoteStatus): string {
  switch (status) {
    case 'PENDIENTE':
      return 'Pendiente';
    case 'EMITIDA':
      return 'Emitida';
    case 'APLICADA':
      return 'Aplicada';
    case 'NO_APLICA':
      return 'No aplica';
  }
}

function parseNumericInput(raw: string): number {
  const cleaned = raw.replace(/[^\d.-]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function parseNullableUsd(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/,/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export function ReceptionAuditView({
  audit,
  savedAudits,
  onSaveAudit,
  onDeleteAudit,
  initialContainerKey,
  onClearInitialContainer,
}: ReceptionAuditViewProps) {
  const [containerSearch, setContainerSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string>(() => {
    if (
      initialContainerKey &&
      audit.containers.some((c) => c.container_key === initialContainerKey)
    ) {
      return initialContainerKey;
    }
    const savedKeys = Object.keys(savedAudits).filter((k) =>
      audit.containers.some((c) => c.container_key === k)
    );
    if (savedKeys.length > 0) return savedKeys[0];
    return audit.containers[0]?.container_key ?? '';
  });

  // Form states
  const [orderUnitsStr, setOrderUnitsStr] = useState('');
  const [invoicedUnitsStr, setInvoicedUnitsStr] = useState('');
  const [physicalUnitsStr, setPhysicalUnitsStr] = useState('');
  const [shortageBultosStr, setShortageBultosStr] = useState('');
  const [trackedOverrideStr, setTrackedOverrideStr] = useState('');
  const [creditNoteNumber, setCreditNoteNumber] = useState('');
  const [creditNoteUsdStr, setCreditNoteUsdStr] = useState('');
  const [creditNoteStatus, setCreditNoteStatus] =
    useState<CreditNoteStatus>('PENDIENTE');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Sync when deep-linked from ContainersView
  useEffect(() => {
    if (
      initialContainerKey &&
      audit.containers.some((c) => c.container_key === initialContainerKey)
    ) {
      setContainerSearch('');
      setSelectedKey(initialContainerKey);
      onClearInitialContainer?.();
    }
  }, [initialContainerKey, audit.containers, onClearInitialContainer]);

  // Ensure selectedKey stays valid when workbook/years change
  useEffect(() => {
    if (
      selectedKey &&
      audit.containers.some((c) => c.container_key === selectedKey)
    ) {
      return;
    }
    const fallback = audit.containers[0];
    if (fallback) setSelectedKey(fallback.container_key);
  }, [audit.containers, selectedKey]);

  const selectedContainer = useMemo(
    () => audit.containers.find((c) => c.container_key === selectedKey) ?? null,
    [audit.containers, selectedKey]
  );

  // Load saved audit values or prefill from RADAR whenever selected container changes
  useEffect(() => {
    if (!selectedContainer) return;
    setFormError(null);
    setSaveMessage(null);
    const existing = savedAudits[selectedContainer.container_key];
    if (existing) {
      setOrderUnitsStr(String(existing.order_units));
      setInvoicedUnitsStr(String(existing.invoiced_units));
      setPhysicalUnitsStr(String(existing.physical_received_units));
      setShortageBultosStr(String(existing.shortage_bultos));
      setTrackedOverrideStr(
        existing.tracked_in_other_imp_units !== undefined
          ? String(existing.tracked_in_other_imp_units)
          : ''
      );
      setCreditNoteNumber(existing.credit_note_number);
      setCreditNoteUsdStr(
        existing.credit_note_usd !== null ? String(existing.credit_note_usd) : ''
      );
      setCreditNoteStatus(existing.credit_note_status);
      setNotes(existing.notes);
    } else {
      const radarUnits = selectedContainer.integrity.computed_unidades;
      setOrderUnitsStr(radarUnits > 0 ? String(radarUnits) : '');
      setInvoicedUnitsStr(radarUnits > 0 ? String(radarUnits) : '');
      setPhysicalUnitsStr(radarUnits > 0 ? String(radarUnits) : '');
      setShortageBultosStr('0');
      setTrackedOverrideStr('');
      setCreditNoteNumber('');
      setCreditNoteUsdStr('');
      setCreditNoteStatus('PENDIENTE');
      setNotes('');
    }
  }, [selectedContainer, savedAudits]);

  const containerSearchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const line of audit.po_lines) {
      const prev = map.get(line.container_key) ?? '';
      map.set(
        line.container_key,
        `${prev} ${line.po_norm} ${line.supplier_raw}`.toLowerCase()
      );
    }
    return map;
  }, [audit.po_lines]);

  const filteredContainerOptions = useMemo(() => {
    const q = containerSearch.trim().toLowerCase();
    if (!q) return audit.containers;
    return audit.containers.filter((c) => {
      if (
        c.container_code.toLowerCase().includes(q) ||
        c.container_id_raw.toLowerCase().includes(q) ||
        c.container_type.toLowerCase().includes(q) ||
        String(c.year).includes(q)
      ) {
        return true;
      }
      const lineText = containerSearchIndex.get(c.container_key) ?? '';
      return lineText.includes(q);
    });
  }, [audit.containers, containerSearch, containerSearchIndex]);

  // Auto-sync active container when the search filter narrows out the current selection
  useEffect(() => {
    if (filteredContainerOptions.length === 0) return;
    if (!filteredContainerOptions.some((c) => c.container_key === selectedKey)) {
      setSelectedKey(filteredContainerOptions[0].container_key);
    }
  }, [filteredContainerOptions, selectedKey]);

  const activeFilteredIndex = useMemo(
    () => filteredContainerOptions.findIndex((c) => c.container_key === selectedKey),
    [filteredContainerOptions, selectedKey]
  );

  const handleStepContainer = (delta: -1 | 1) => {
    if (filteredContainerOptions.length <= 1 || activeFilteredIndex === -1) return;
    const nextIndex =
      (activeFilteredIndex + delta + filteredContainerOptions.length) %
      filteredContainerOptions.length;
    setSelectedKey(filteredContainerOptions[nextIndex].container_key);
  };

  const handleSelectSavedContainer = (containerKey: string) => {
    setContainerSearch('');
    setSelectedKey(containerKey);
  };

  const liveInput: ReceptionAuditInput | null = useMemo(() => {
    if (!selectedContainer) return null;
    const trimmedTracked = trackedOverrideStr.trim();
    return {
      container_key: selectedContainer.container_key,
      container_code: selectedContainer.container_code,
      order_units: parseNumericInput(orderUnitsStr),
      invoiced_units: parseNumericInput(invoicedUnitsStr),
      physical_received_units: parseNumericInput(physicalUnitsStr),
      shortage_bultos: parseNumericInput(shortageBultosStr),
      tracked_in_other_imp_units:
        trimmedTracked !== '' ? parseNumericInput(trimmedTracked) : undefined,
      credit_note_number: creditNoteNumber,
      credit_note_usd: parseNullableUsd(creditNoteUsdStr),
      credit_note_status: creditNoteStatus,
      notes,
      updated_at: new Date().toISOString(),
    };
  }, [
    selectedContainer,
    orderUnitsStr,
    invoicedUnitsStr,
    physicalUnitsStr,
    shortageBultosStr,
    trackedOverrideStr,
    creditNoteNumber,
    creditNoteUsdStr,
    creditNoteStatus,
    notes,
  ]);

  const liveReconciliation: ReceptionReconciliation | null = useMemo(() => {
    if (!liveInput) return null;
    return reconcileContainerReception(audit, liveInput);
  }, [audit, liveInput]);

  const savedReconciliations = useMemo(
    () => buildAllReceptionReconciliations(audit, savedAudits),
    [audit, savedAudits]
  );

  const summaryTotals = useMemo(() => {
    return savedReconciliations.reduce(
      (acc, r) => {
        acc.cancelled += r.cancelled_units;
        acc.tracked += r.tracked_in_other_imp_units;
        acc.creditNoteUnits += r.credit_note_units;
        acc.shortageBultos += r.shortage_bultos;
        acc.creditNoteUsd += r.credit_note_usd ?? 0;
        return acc;
      },
      {
        cancelled: 0,
        tracked: 0,
        creditNoteUnits: 0,
        shortageBultos: 0,
        creditNoteUsd: 0,
      }
    );
  }, [savedReconciliations]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaveMessage(null);
    if (!selectedContainer || !liveInput) return;

    if (
      orderUnitsStr.trim() === '' ||
      invoicedUnitsStr.trim() === '' ||
      physicalUnitsStr.trim() === ''
    ) {
      setFormError(
        'Ingresa las tres cifras obligatorias: Unidades Orden de Compra, Facturadas Proveedor y Recibidas Físicamente.'
      );
      return;
    }

    onSaveAudit({
      ...liveInput,
      updated_at: new Date().toISOString(),
    });
    setSaveMessage(
      `Conciliación guardada para ${selectedContainer.container_code}. Persistida localmente e incluida en la exportación Excel/JSON.`
    );
  };

  const handleResetToRadar = () => {
    if (!selectedContainer) return;
    const radarUnits = selectedContainer.integrity.computed_unidades;
    setOrderUnitsStr(String(radarUnits));
    setInvoicedUnitsStr(String(radarUnits));
    setPhysicalUnitsStr(String(radarUnits));
    setShortageBultosStr('0');
    setTrackedOverrideStr('');
    setFormError(null);
    setSaveMessage(null);
  };

  const handleExportReconciliationsJson = () => {
    const slug = new Date().toISOString().slice(0, 10);
    downloadJsonFile(
      {
        schema_version: '1.1.0',
        exported_at: new Date().toISOString(),
        source_file: audit.metadata.file_name,
        reconciliations: savedReconciliations,
      },
      `radar-conciliacion-recepcion-${slug}.json`
    );
  };

  const isCurrentlySaved = Boolean(
    selectedContainer && savedAudits[selectedContainer.container_key]
  );

  const unitsPerMissingBulto =
    liveReconciliation &&
    liveReconciliation.credit_note_units > 0 &&
    liveReconciliation.shortage_bultos > 0
      ? (
          liveReconciliation.credit_note_units /
          liveReconciliation.shortage_bultos
        ).toFixed(1)
      : null;

  return (
    <div className="space-y-5">
      {/* KPI strip across saved reconciliations */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Contenedores conciliados
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatInt(savedReconciliations.length)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            De {formatInt(audit.containers.length)} bloques en RADAR
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <span>Faltante físico (Nota de Crédito)</span>
            <InfoTooltip
              label="Qué es el faltante físico"
              content="Diferencia Facturado Proveedor menos Recibido Físicamente. Mercadería cobrada por el proveedor que no llegó a bodega y exige Nota de Crédito."
            />
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-red-700 dark:text-red-400">
            {formatInt(summaryTotals.creditNoteUnits)} u.
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {formatInt(summaryTotals.shortageBultos)} bultos ·{' '}
            {summaryTotals.creditNoteUsd > 0
              ? formatUsd(summaryTotals.creditNoteUsd)
              : 'Sin monto NC'}
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <span>Canceladas (sin rastro IMP)</span>
            <InfoTooltip
              label="Qué son unidades canceladas"
              content="Unidades de la brecha Orden de Compra menos Facturado que no aparecen rastreadas en ningún traspaso saliente de otro contenedor del RADAR."
            />
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatInt(summaryTotals.cancelled)} u.
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            No facturadas ni rastreadas
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <span>Rastreadas en otro IMP</span>
            <InfoTooltip
              label="Unidades rastreadas en otro IMP"
              content="Unidades de la brecha Orden de Compra menos Facturado confirmadas dentro de otro contenedor vinculado automáticamente en el RADAR."
            />
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {formatInt(summaryTotals.tracked)} u.
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Cubiertas por traspaso RADAR
          </p>
        </div>
      </section>

      {/* Container Picker Strip */}
      <section className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label
              htmlFor="reception-container-search"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Filtrar importación (código IMP, año, PO o proveedor)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reception-container-search"
                type="search"
                value={containerSearch}
                onChange={(e) => setContainerSearch(e.target.value)}
                placeholder="Buscar código IMP, año, PO o proveedor..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div className="flex-1 min-w-[260px]">
            <label
              htmlFor="reception-container-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Importación activa a conciliar ({filteredContainerOptions.length} de{' '}
              {audit.containers.length})
            </label>
            <div className="flex items-center gap-1.5">
              <select
                id="reception-container-select"
                value={filteredContainerOptions.length > 0 ? selectedKey : ''}
                disabled={filteredContainerOptions.length === 0}
                onChange={(e) => setSelectedKey(e.target.value)}
                className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-60"
              >
                {filteredContainerOptions.length === 0 ? (
                  <option value="">Sin importaciones que coincidan</option>
                ) : (
                  filteredContainerOptions.map((c) => {
                    const flow = audit.container_balance_flows[c.container_key];
                    const outCount = flow?.outgoing_count ?? 0;
                    const isSaved = Boolean(savedAudits[c.container_key]);
                    return (
                      <option key={c.container_key} value={c.container_key}>
                        {c.container_code} ({c.year} ·{' '}
                        {formatInt(c.integrity.computed_unidades)} u. RADAR
                        {outCount > 0 ? ` · ${outCount} traspaso sal.` : ''}
                        {isSaved ? ' · GUARDADO' : ''})
                      </option>
                    );
                  })
                )}
              </select>
              <button
                type="button"
                onClick={() => handleStepContainer(-1)}
                disabled={filteredContainerOptions.length <= 1}
                aria-label="Importación anterior"
                title="Importación anterior"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleStepContainer(1)}
                disabled={filteredContainerOptions.length <= 1}
                aria-label="Siguiente importación"
                title="Siguiente importación"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedContainer && (
            <button
              type="button"
              onClick={handleResetToRadar}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Usar unidades RADAR</span>
            </button>
          )}
        </div>

        {selectedContainer && liveReconciliation && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Contenedor:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {selectedContainer.container_code}
              </strong>{' '}
              ({selectedContainer.year} · {selectedContainer.container_type})
            </span>
            <span>
              ETD:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {selectedContainer.etd ?? '—'}
              </strong>
            </span>
            <span>
              RADAR calculado:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatInt(selectedContainer.integrity.computed_unidades)} u. /{' '}
                {formatInt(selectedContainer.integrity.computed_bultos)} blt
              </strong>
            </span>
            <span>
              Traspasos RADAR salientes:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {liveReconciliation.outgoing_mappings.length}
              </strong>
            </span>
          </div>
        )}
      </section>

      {/* Main 2-column Reconciliation Workspace */}
      {selectedContainer && liveReconciliation && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Form Inputs */}
          <form
            onSubmit={handleSubmit}
            className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Cierre de Recepción · {selectedContainer.container_code}
                </h2>
              </div>
              {isCurrentlySaved && (
                <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  GUARDADO
                </span>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="input-order-units"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Unidades Orden de Compra (OC inicial)
                </label>
                <input
                  id="input-order-units"
                  type="number"
                  min={0}
                  step={1}
                  value={orderUnitsStr}
                  onChange={(e) => setOrderUnitsStr(e.target.value)}
                  placeholder="Total unidades en OC"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="input-invoiced-units"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Unidades Facturadas Proveedor
                </label>
                <input
                  id="input-invoiced-units"
                  type="number"
                  min={0}
                  step={1}
                  value={invoicedUnitsStr}
                  onChange={(e) => setInvoicedUnitsStr(e.target.value)}
                  placeholder="Total unidades facturadas"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="input-physical-units"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Unidades Recibidas Físicamente (Bodega)
                </label>
                <input
                  id="input-physical-units"
                  type="number"
                  min={0}
                  step={1}
                  value={physicalUnitsStr}
                  onChange={(e) => setPhysicalUnitsStr(e.target.value)}
                  placeholder="Total unidades contadas en bodega"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {/* Order Gap attribution control (shown when OC > Facturado) */}
            {liveReconciliation.non_invoiced_units > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="input-tracked-other-imp"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
                  >
                    <span>
                      De las {formatInt(liveReconciliation.non_invoiced_units)} u. no facturadas, ¿cuántas llegaron en otro IMP?
                    </span>
                    <InfoTooltip
                      label="Atribución de brecha OC vs Factura"
                      content="Por defecto se marca en 0 (Canceladas sin rastro) salvo que exista un traspaso exacto en el RADAR para este contenedor. Si confirmas que parte o el total ingresó en un IMP vinculado, indícalo aquí."
                    />
                  </label>
                </div>
                <input
                  id="input-tracked-other-imp"
                  type="number"
                  min={0}
                  max={liveReconciliation.non_invoiced_units}
                  step={1}
                  value={trackedOverrideStr}
                  onChange={(e) => setTrackedOverrideStr(e.target.value)}
                  placeholder={`Automático: ${liveReconciliation.tracked_in_other_imp_units} u.`}
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTrackedOverrideStr('0')}
                    className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Sin rastro (Cancelar{' '}
                    {formatInt(liveReconciliation.non_invoiced_units)} u.)
                  </button>
                  {liveReconciliation.outgoing_mappings.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setTrackedOverrideStr(
                          String(liveReconciliation.non_invoiced_units)
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-medium rounded border border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                    >
                      Confirmar {formatInt(liveReconciliation.non_invoiced_units)}{' '}
                      u. en{' '}
                      {liveReconciliation.outgoing_mappings[0].target_container_code}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Physical Shortage & Credit Note Section */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Respaldo de Faltante Físico y Nota de Crédito
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="input-shortage-bultos"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Bultos faltantes
                  </label>
                  <input
                    id="input-shortage-bultos"
                    type="number"
                    min={0}
                    step={1}
                    value={shortageBultosStr}
                    onChange={(e) => setShortageBultosStr(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="select-nc-status"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Estado Nota de Crédito
                  </label>
                  <select
                    id="select-nc-status"
                    value={creditNoteStatus}
                    onChange={(e) =>
                      setCreditNoteStatus(e.target.value as CreditNoteStatus)
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  >
                    <option value="PENDIENTE">Pendiente</option>
                    <option value="EMITIDA">Emitida</option>
                    <option value="APLICADA">Aplicada</option>
                    <option value="NO_APLICA">No aplica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="input-nc-number"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    N.º Nota de Crédito
                  </label>
                  <input
                    id="input-nc-number"
                    type="text"
                    value={creditNoteNumber}
                    onChange={(e) => setCreditNoteNumber(e.target.value)}
                    placeholder="Ej. NC-2026-001"
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="input-nc-usd"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Monto NC (USD)
                  </label>
                  <input
                    id="input-nc-usd"
                    type="number"
                    min={0}
                    step="0.01"
                    value={creditNoteUsdStr}
                    onChange={(e) => setCreditNoteUsdStr(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="input-reception-notes"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Observaciones de auditoría
                </label>
                <textarea
                  id="input-reception-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Detalle de bultos faltantes, reclamo de NC o confirmación de unidades en otro contenedor..."
                  className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-medium text-red-700 dark:text-red-400">
                {formError}
              </p>
            )}
            {saveMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {saveMessage}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar conciliación</span>
              </button>
              {isCurrentlySaved && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAudit(selectedContainer.container_key);
                    setSaveMessage(null);
                  }}
                  aria-label={`Eliminar conciliación guardada de ${selectedContainer.container_code}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>
              )}
            </div>
          </form>

          {/* Right: Live Audit Breakdown & RADAR Cross-Check */}
          <div className="xl:col-span-7 space-y-4">
            {/* 1. Closure Equation Card */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ecuación de Cierre · {liveReconciliation.container_code}
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold ${
                    liveReconciliation.is_balanced
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {liveReconciliation.is_balanced
                    ? 'CUADRADO (0 u. sin explicar)'
                    : `DESCUADRE (${formatInt(liveReconciliation.unexplained_units)} u.)`}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    1. Recibido Físico
                  </p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatInt(liveReconciliation.physical_received_units)} u.
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Ingresado a bodega
                  </p>
                </div>

                <div className="p-3 rounded-md bg-red-50/60 dark:bg-red-950/20 border border-red-200/70 dark:border-red-900/50">
                  <p className="text-[11px] text-red-800 dark:text-red-300">
                    2. Faltante Físico (NC)
                  </p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-red-700 dark:text-red-400">
                    {liveReconciliation.physical_surplus_units > 0
                      ? `+${formatInt(liveReconciliation.physical_surplus_units)} u.`
                      : `${formatInt(liveReconciliation.credit_note_units)} u.`}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-red-700/80 dark:text-red-400/80">
                    {liveReconciliation.physical_surplus_units > 0
                      ? 'Sobrante físico'
                      : `${formatInt(liveReconciliation.shortage_bultos)} bultos`}
                  </p>
                </div>

                <div className="p-3 rounded-md bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50">
                  <p className="text-[11px] text-amber-900 dark:text-amber-300">
                    3. Brecha OC vs Factura
                  </p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-amber-800 dark:text-amber-400">
                    {liveReconciliation.over_invoiced_units > 0
                      ? `+${formatInt(liveReconciliation.over_invoiced_units)} u.`
                      : `${formatInt(liveReconciliation.non_invoiced_units)} u.`}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-amber-800/80 dark:text-amber-400/80">
                    {liveReconciliation.over_invoiced_units > 0
                      ? 'Sobrefacturado'
                      : `IMP: ${formatInt(liveReconciliation.tracked_in_other_imp_units)} · Canc.: ${formatInt(liveReconciliation.cancelled_units)}`}
                  </p>
                </div>

                <div className="p-3 rounded-md bg-slate-900 dark:bg-slate-800 text-white">
                  <p className="text-[11px] text-slate-300">
                    = Orden de Compra
                  </p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums">
                    {formatInt(liveReconciliation.order_units)} u.
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-300">
                    Facturado: {formatInt(liveReconciliation.invoiced_units)} u.
                  </p>
                </div>
              </div>

              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded border border-slate-200/70 dark:border-slate-800">
                {formatInt(liveReconciliation.physical_received_units)} (Físico)
                {' + '}
                {formatInt(liveReconciliation.credit_note_units)} (NC Faltante)
                {' + '}
                {formatInt(liveReconciliation.tracked_in_other_imp_units)} (Otro IMP)
                {' + '}
                {formatInt(liveReconciliation.cancelled_units)} (Canceladas)
                {liveReconciliation.physical_surplus_units > 0
                  ? ` - ${formatInt(liveReconciliation.physical_surplus_units)} (Sobrante)`
                  : ''}
                {liveReconciliation.over_invoiced_units > 0
                  ? ` - ${formatInt(liveReconciliation.over_invoiced_units)} (Sobrefact.)`
                  : ''}
                {' = '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {formatInt(liveReconciliation.order_units)} u. OC
                </strong>
              </div>
            </section>

            {/* 2. Stage 1 Analysis: OC vs Invoiced Gap -> Cross-Container RADAR Trace */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <FileWarning className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Etapa 1 · Brecha OC vs Factura (
                    <span className="font-mono tabular-nums">
                      {formatInt(liveReconciliation.order_units)} −{' '}
                      {formatInt(liveReconciliation.invoiced_units)} ={' '}
                      {formatInt(liveReconciliation.oc_vs_invoiced_gap)} u.
                    </span>
                    )
                  </h3>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    dispositionBadge(liveReconciliation.disposition).className
                  }`}
                >
                  {dispositionBadge(liveReconciliation.disposition).label}
                </span>
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {liveReconciliation.disposition_reason}
              </p>

              {/* Outgoing RADAR Balance Mappings for THIS container */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Traspasos automáticos en RADAR saliendo de{' '}
                  {liveReconciliation.container_code} (
                  {liveReconciliation.outgoing_mappings.length})
                </p>

                {liveReconciliation.outgoing_mappings.length === 0 ? (
                  <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-400">
                    No existen POs de {liveReconciliation.container_code}{' '}
                    repetidos ni referenciados como saldo en ningún otro
                    contenedor del libro RADAR cargado.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-800 overflow-hidden">
                    {liveReconciliation.outgoing_mappings.map((m) => {
                      const isExact =
                        liveReconciliation.non_invoiced_units > 0 &&
                        m.mapped_units === liveReconciliation.non_invoiced_units;
                      const diffUnits =
                        m.mapped_units - liveReconciliation.non_invoiced_units;
                      return (
                        <div
                          key={m.id}
                          className="p-3 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2 font-mono">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {m.source_container_code}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                              <span className="font-semibold text-sky-700 dark:text-sky-400">
                                {m.target_container_code}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300">
                                PO {m.po_norm}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {m.supplier_raw} · ETD destino:{' '}
                              <span className="font-mono">
                                {m.target_etd ?? '—'}
                              </span>{' '}
                              ·{' '}
                              {m.match_type === 'PO_AND_REF_CONT'
                                ? `Ref. ${m.ref_container_raw}`
                                : 'PO repetido'}
                            </p>
                          </div>

                          <div className="text-right font-mono tabular-nums">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatInt(m.mapped_units)} u. ·{' '}
                              {formatInt(m.mapped_bultos)} blt ·{' '}
                              {formatUsd(m.mapped_usd)}
                            </p>
                            {liveReconciliation.non_invoiced_units > 0 && (
                              <p
                                className={`text-[11px] font-semibold ${
                                  isExact
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {isExact
                                  ? 'Coincidencia exacta con la brecha'
                                  : `No coincide exacto (${diffUnits > 0 ? '+' : ''}${formatInt(diffUnits)} u. vs brecha de ${formatInt(liveReconciliation.non_invoiced_units)} u.)`}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Unlinked Open POs on this container */}
              {liveReconciliation.unlinked_open_pos.length > 0 && (
                <div className="p-3 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-xs space-y-1">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    POs con SALDO abierto en {liveReconciliation.container_code}{' '}
                    aún sin contenedor destino en RADAR (
                    {liveReconciliation.unlinked_open_pos.length})
                  </p>
                  <div className="font-mono text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
                    {liveReconciliation.unlinked_open_pos.map((l) => (
                      <div key={l.line_key}>
                        PO {l.po_norm} · {l.supplier_raw} · Saldo:{' '}
                        {formatUsd(l.remaining_balance_usd)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Safeguard against false attribution from unrelated containers with same unit count */}
              {liveReconciliation.unrelated_same_unit_mappings.length > 0 && (
                <div className="p-3 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs space-y-1">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      Control de falsos positivos: existen{' '}
                      {liveReconciliation.unrelated_same_unit_mappings.length}{' '}
                      traspaso(s) de exactamente{' '}
                      {formatInt(liveReconciliation.non_invoiced_units)} u. en
                      OTROS contenedores (descartados)
                    </span>
                  </p>
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                    {liveReconciliation.unrelated_same_unit_mappings.map((m) => (
                      <div key={m.id}>
                        {m.source_container_code} → {m.target_container_code} ·
                        PO {m.po_norm} ({m.supplier_raw}) ·{' '}
                        {formatInt(m.mapped_units)} u. — No pertenece a{' '}
                        {liveReconciliation.container_code}.
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* 3. Stage 2 Analysis: Invoiced vs Physical -> Credit Note */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <PackageX className="w-4 h-4 text-red-700 dark:text-red-400" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Etapa 2 · Faltante Físico y Nota de Crédito (
                    <span className="font-mono tabular-nums">
                      {formatInt(liveReconciliation.invoiced_units)} −{' '}
                      {formatInt(liveReconciliation.physical_received_units)} ={' '}
                      {formatInt(liveReconciliation.invoiced_vs_physical_gap)}{' '}
                      u.
                    </span>
                    )
                  </h3>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    liveReconciliation.credit_note_units > 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {liveReconciliation.credit_note_units > 0
                    ? `NC ${creditNoteStatusLabel(liveReconciliation.credit_note_status).toUpperCase()}`
                    : 'SIN FALTANTE FÍSICO'}
                </span>
              </div>

              {liveReconciliation.credit_note_units > 0 ? (
                <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  <p className="leading-relaxed">
                    El proveedor facturó{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatInt(liveReconciliation.invoiced_units)} u.
                    </strong>
                    , pero a bodega ingresaron físicamente{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatInt(liveReconciliation.physical_received_units)} u.
                    </strong>
                    . Las{' '}
                    <strong className="font-mono tabular-nums text-red-700 dark:text-red-400">
                      {formatInt(liveReconciliation.credit_note_units)} u.
                      faltantes
                    </strong>
                    {liveReconciliation.shortage_bultos > 0
                      ? ` (${formatInt(liveReconciliation.shortage_bultos)} bultos${unitsPerMissingBulto ? ` · prom. ${unitsPerMissingBulto} u./bulto` : ''})`
                      : ''}{' '}
                    corresponden a reclamo por{' '}
                    <strong>Nota de Crédito</strong> y se mantienen separadas de
                    la brecha de Orden de Compra.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-[11px] tabular-nums">
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Documento NC
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {liveReconciliation.credit_note_number || 'Sin número'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Monto NC USD
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {liveReconciliation.credit_note_usd !== null
                          ? formatUsd(liveReconciliation.credit_note_usd)
                          : 'Por definir'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Bultos / Unidades NC
                      </span>
                      <span className="font-semibold text-red-700 dark:text-red-400">
                        {formatInt(liveReconciliation.shortage_bultos)} blt ·{' '}
                        {formatInt(liveReconciliation.credit_note_units)} u.
                      </span>
                    </div>
                  </div>
                </div>
              ) : liveReconciliation.physical_surplus_units > 0 ? (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Sobrante físico detectado: llegaron{' '}
                  <strong className="font-mono tabular-nums">
                    +{formatInt(liveReconciliation.physical_surplus_units)} u.
                  </strong>{' '}
                  adicionales sobre lo facturado por el proveedor.
                </p>
              ) : (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Recepción física exacta: el conteo físico en bodega coincide
                  al 100 % con las unidades facturadas por el proveedor.
                </p>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Saved Reconciliations Ledger Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Bitácora de Conciliaciones de Recepción ({savedReconciliations.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Guardadas localmente en tu navegador e incluidas en la pestaña{' '}
              <span className="font-mono">Conciliacion Recepcion</span> del
              Excel ejecutivo y en el JSON canónico.
            </p>
          </div>
          {savedReconciliations.length > 0 && (
            <button
              type="button"
              onClick={handleExportReconciliationsJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON Recepción</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-3 font-semibold">Contenedor</th>
                <th className="py-2.5 px-2 font-semibold text-right">OC</th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  Facturado
                </th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  Físico
                </th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  Brecha OC-Fact
                </th>
                <th className="py-2.5 px-2 font-semibold">Dictamen OC</th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  Faltante Físico (NC)
                </th>
                <th className="py-2.5 px-2 font-semibold">Nota de Crédito</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {savedReconciliations.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    Aún no has guardado conciliaciones físicas. Ingresa las
                    cifras de Orden de Compra, Facturado y Recibido Físicamente
                    arriba y haz clic en{' '}
                    <strong>Guardar conciliación</strong>.
                  </td>
                </tr>
              ) : (
                savedReconciliations.map((r) => {
                  const badge = dispositionBadge(r.disposition);
                  return (
                    <tr
                      key={r.container_key}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSelectSavedContainer(r.container_key)}
                          className="hover:underline text-left"
                        >
                          {r.container_code}
                        </button>
                        <span className="block text-[10px] font-normal text-slate-400">
                          {formatShortDateTime(r.updated_at)}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                        {formatInt(r.order_units)}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                        {formatInt(r.invoiced_units)}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right font-medium text-emerald-700 dark:text-emerald-400">
                        {formatInt(r.physical_received_units)}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right whitespace-nowrap">
                        <div className="font-semibold text-amber-700 dark:text-amber-400">
                          {formatInt(r.oc_vs_invoiced_gap)} u.
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          IMP: {formatInt(r.tracked_in_other_imp_units)} ·
                          Canc.: {formatInt(r.cancelled_units)}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className={`font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right whitespace-nowrap">
                        <div
                          className={`font-semibold ${
                            r.credit_note_units > 0
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {formatInt(r.credit_note_units)} u.
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatInt(r.shortage_bultos)} bultos
                        </div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap font-mono text-[11px]">
                        <div className="text-slate-900 dark:text-slate-100">
                          {r.credit_note_number || '—'} ·{' '}
                          {creditNoteStatusLabel(r.credit_note_status)}
                        </div>
                        {r.credit_note_usd !== null && (
                          <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatUsd(r.credit_note_usd)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectSavedContainer(r.container_key)}
                            className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAudit(r.container_key)}
                            aria-label={`Eliminar conciliación de ${r.container_code}`}
                            className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
