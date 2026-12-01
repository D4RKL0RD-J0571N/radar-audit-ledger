import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardCheck, Search } from 'lucide-react';
import { AuditedRadarResult, ContainerBlock, PoLine } from '../types/radar';
import { formatCbm, formatInt, formatUsd } from '../utils/formatters';
import { InfoTooltip, Tooltip } from './Tooltip';

interface ContainersViewProps {
  audit: AuditedRadarResult;
  reconciledKeys?: Set<string>;
  onOpenReceptionAudit?: (containerKey: string) => void;
}

export function ContainersView({
  audit,
  reconciledKeys,
  onOpenReceptionAudit,
}: ContainersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [onlyDiscrepancies, setOnlyDiscrepancies] = useState(false);
  const [onlyWithMappings, setOnlyWithMappings] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const linesByContainer = useMemo(() => {
    const map = new Map<string, PoLine[]>();
    for (const line of audit.po_lines) {
      const arr = map.get(line.container_key) ?? [];
      arr.push(line);
      map.set(line.container_key, arr);
    }
    return map;
  }, [audit.po_lines]);

  const filteredContainers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audit.containers.filter((c) => {
      if (yearFilter !== 'ALL' && String(c.year) !== yearFilter) return false;
      if (onlyDiscrepancies && !c.integrity.has_discrepancy) return false;
      if (onlyWithMappings) {
        const flow = audit.container_balance_flows[c.container_key];
        if (!flow || flow.mappings.length === 0) return false;
      }
      if (!q) return true;
      const matchHeader =
        c.container_code.toLowerCase().includes(q) ||
        c.container_id_raw.toLowerCase().includes(q) ||
        c.container_type.toLowerCase().includes(q);
      if (matchHeader) return true;
      const lines = linesByContainer.get(c.container_key) ?? [];
      return lines.some(
        (l) =>
          l.po_norm.toLowerCase().includes(q) ||
          l.supplier_raw.toLowerCase().includes(q)
      );
    });
  }, [
    audit.containers,
    audit.container_balance_flows,
    yearFilter,
    onlyDiscrepancies,
    onlyWithMappings,
    searchQuery,
    linesByContainer,
  ]);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderExpandedLines = (c: ContainerBlock) => {
    const lines = linesByContainer.get(c.container_key) ?? [];
    const flow = audit.container_balance_flows[c.container_key];

    return (
      <tr className="bg-slate-50/90 dark:bg-slate-950/70">
        <td colSpan={10} className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-4">
            {/* Logistics footer summary strip */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400 pb-3 border-b border-slate-200 dark:border-slate-800">
              <span>
                Apertura:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-200">
                  {c.fecha_apertura ?? '—'}
                </strong>
              </span>
              <span>
                TT Nav / Prom:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {c.tt_nav ?? '—'}d / {c.tt_prom ?? '—'}d
                </strong>
              </span>
              <span>
                Proy. Pagos:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-200">
                  {c.fecha_proyeccion_pagos ?? '—'}
                </strong>
              </span>
              <span>
                Costos pie — Inland:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {formatUsd(c.footer_costs.inland_freight)}
                </strong>{' '}
                · Gtos Orig:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {formatUsd(c.footer_costs.gtos_orig)}
                </strong>{' '}
                · Freight:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {formatUsd(c.footer_costs.freight)}
                </strong>{' '}
                · Bodegaje:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {formatUsd(c.footer_costs.bodegaje)}
                </strong>{' '}
                · CEDI:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {formatUsd(c.footer_costs.cedi)}
                </strong>{' '}
                · AG:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {formatUsd(c.footer_costs.ag)}
                </strong>
              </span>
              {onOpenReceptionAudit && (
                <button
                  type="button"
                  onClick={() => onOpenReceptionAudit(c.container_key)}
                  className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 whitespace-nowrap"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>
                    {reconciledKeys?.has(c.container_key)
                      ? 'Ver conciliación física / NC'
                      : 'Conciliar recepción / NC'}
                  </span>
                </button>
              )}
            </div>

            {c.integrity.has_discrepancy && (
              <div className="text-xs font-medium text-red-700 dark:text-red-400">
                Descuadre detectado: {c.integrity.discrepancy_reasons.join(' · ')}
              </div>
            )}

            {/* Automatic Cross-Container Balance Mappings linked to this container */}
            {flow && flow.mappings.length > 0 && (
              <div className="rounded-md border border-sky-200 dark:border-sky-900/60 bg-sky-50/50 dark:bg-sky-950/20 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sky-900 dark:text-sky-200">
                    Traspasos automáticos de saldo vinculados a {c.container_code} ({flow.mappings.length})
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                    Salida: {formatUsd(flow.outgoing_usd)} ({formatInt(flow.outgoing_units)} u.) · Entrada:{' '}
                    {formatUsd(flow.incoming_usd)} ({formatInt(flow.incoming_units)} u.)
                  </span>
                </div>
                <div className="divide-y divide-sky-200/60 dark:divide-sky-900/40 text-[11px]">
                  {flow.mappings.map((m) => {
                    const isOutgoing = m.source_container_key === c.container_key;
                    return (
                      <div key={m.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-semibold ${
                              isOutgoing
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isOutgoing ? 'SALIDA' : 'ENTRADA'}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {m.source_container_code} → {m.target_container_code}
                          </span>
                          <span className="font-mono text-slate-700 dark:text-slate-300">
                            PO {m.po_norm}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            ({m.match_type === 'PO_AND_REF_CONT' ? `Ref. ${m.ref_container_raw}` : 'PO repetido'})
                          </span>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatUsd(m.mapped_usd)} · {formatInt(m.mapped_units)} u. ·{' '}
                          <span
                            className={
                              m.target_status === 'CERRADO'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {m.target_status === 'CERRADO'
                              ? 'Cerrado'
                              : `Resta ${formatUsd(m.residual_after_target_usd)}`}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inner PO lines table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-1.5 pr-3 font-semibold">Fila · PO</th>
                    <th className="py-1.5 px-2 font-semibold">Proveedor / Temporada</th>
                    <th className="py-1.5 px-2 font-semibold">Categoría / Fact.</th>
                    <th className="py-1.5 px-2 font-semibold text-right">Bultos</th>
                    <th className="py-1.5 px-2 font-semibold text-right">Unid.</th>
                    <th className="py-1.5 px-2 font-semibold text-right">Pedido USD</th>
                    <th className="py-1.5 px-2 font-semibold text-right">Fact. USD</th>
                    <th className="py-1.5 px-2 font-semibold text-right">Dif USD</th>
                    <th className="py-1.5 px-2 font-semibold">Estado</th>
                    <th className="py-1.5 px-2 font-semibold text-right">CBM</th>
                    <th className="py-1.5 pl-2 font-semibold text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 justify-end">
                        <span>Costos Log.</span>
                        <InfoTooltip
                          label="Detalle de costos logísticos prorrateados"
                          content="Costos logísticos por línea en orden: Inland Freight (transporte interno), Gastos de Origen, Freight (flete internacional), Bodegaje, CEDI (centro de distribución) y AG (agencia de aduana)."
                        />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {lines.map((l) => (
                    <tr key={l.line_key} className="hover:bg-white dark:hover:bg-slate-900">
                      <td className="py-2 pr-3 font-mono whitespace-nowrap">
                        <span className="text-slate-400">F{l.row_index}</span>{' '}
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {l.po_norm}
                        </span>
                        {l.ref_container_raw && (
                          <span className="block text-[10px] text-sky-700 dark:text-sky-400">
                            Ref: {l.ref_container_raw}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 max-w-[200px]">
                        <span
                          className="text-slate-800 dark:text-slate-200 block truncate"
                          title={l.supplier_raw}
                        >
                          {l.supplier_raw}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 block truncate">
                          {l.season}
                        </span>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {l.category || '—'} ·{' '}
                        <span className="font-mono">{l.invoice_or_line || '—'}</span>
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                        {formatInt(l.bultos)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                        {formatInt(l.unidades)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                        {formatUsd(l.pedido_usd)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                        {formatUsd(l.monto_fact_usd)}
                      </td>
                      <td
                        className={`py-2 px-2 font-mono tabular-nums text-right font-semibold ${
                          l.dif_usd_computed < -0.01
                            ? 'text-red-700 dark:text-red-400'
                            : l.dif_usd_computed > 1.0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatUsd(l.dif_usd_computed)}
                      </td>
                      <td className="py-2 px-2 font-semibold whitespace-nowrap">
                        <span
                          className={
                            l.estado_computed === 'SALDO'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {l.estado_computed}
                        </span>
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                        {formatCbm(l.cbm)}
                      </td>
                      <td className="py-2 pl-2 font-mono tabular-nums text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {l.costs.inland_freight}/{l.costs.gtos_orig}/{l.costs.freight}/
                        {l.costs.bodegaje}/{l.costs.cedi}/{l.costs.ag}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por contenedor (IMP-177), tipo (4X40, AIR), PO o proveedor..."
              aria-label="Buscar contenedores"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filtrar contenedores por año"
            className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Todos los años</option>
            {audit.metadata.selected_years.map((y) => (
              <option key={y} value={String(y)}>
                RADAR {y}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyDiscrepancies}
              onChange={(e) => setOnlyDiscrepancies(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            <span>Solo con descuadre</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyWithMappings}
              onChange={(e) => setOnlyWithMappings(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            <span>Solo con traspasos</span>
          </label>

          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 ml-auto whitespace-nowrap">
            {filteredContainers.length} bloques
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 pl-3 pr-1 font-semibold w-8"></th>
                <th className="py-2.5 px-2 font-semibold">Contenedor</th>
                <th className="py-2.5 px-2 font-semibold">Tipo · Fmt</th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <span>CBM</span>
                    <InfoTooltip
                      label="Explicación de CBM"
                      content="Volumen cúbico (metros cúbicos) declarado en encabezado o recalculado por suma de líneas. Recupera automáticamente fechas falsas de 1900 cuando Excel formatea el CBM como fecha."
                    />
                  </span>
                </th>
                <th className="py-2.5 px-2 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <span>ETD / ETA Nav · Prom</span>
                    <InfoTooltip
                      label="Fechas logísticas del embarque"
                      content="ETD: fecha estimada de zarpe en origen. ETA Nav: llegada estimada por naviera. Prom: llegada estimada según tiempo de tránsito promedio histórico."
                    />
                  </span>
                </th>
                <th className="py-2.5 px-2 font-semibold text-right">Flete USD</th>
                <th className="py-2.5 px-2 font-semibold text-right">Bultos / Unid.</th>
                <th className="py-2.5 px-2 font-semibold text-right">Facturado USD</th>
                <th className="py-2.5 px-2 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <span>Saldos mapeados</span>
                    <InfoTooltip
                      label="Flujo automático de saldos"
                      content="Detectado automáticamente al leer el RADAR: muestra saldos que salen hacia otro contenedor (Sal), ingresan desde un contenedor previo (Ent) o permanecen abiertos sin contenedor destino aún."
                    />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <span>Cuadre</span>
                    <InfoTooltip
                      label="Validación de cuadre del bloque"
                      content="Compara los totales declarados en el pie del contenedor (bultos, facturado, diferencia y CBM) contra la suma recalculada de sus líneas PO válidas."
                    />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredContainers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No hay bloques de contenedor que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                filteredContainers.map((c) => {
                  const isOpen = expandedKeys.has(c.container_key);
                  const flow = audit.container_balance_flows[c.container_key];
                  const hasOut = Boolean(flow && flow.outgoing_count > 0);
                  const hasIn = Boolean(flow && flow.incoming_count > 0);
                  const hasUnlinked = Boolean(flow && flow.unlinked_pending_usd > 0);

                  return (
                    <React.Fragment key={c.container_key}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2.5 pl-3 pr-1">
                          <button
                            type="button"
                            onClick={() => toggleExpand(c.container_key)}
                            aria-expanded={isOpen}
                            aria-label={`Expandir líneas de ${c.container_code}`}
                            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleExpand(c.container_key)}
                            className="hover:underline text-left"
                          >
                            {c.container_code}
                          </button>
                          <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                            {c.line_count} líneas PO{c.is_multi_container ? ' · Multi-cont.' : ''}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <span className="font-mono font-medium">{c.container_type}</span>
                          <span className="text-slate-400"> · Fmt {c.block_format}</span>
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {formatCbm(c.cbm_header ?? c.integrity.computed_cbm)}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <div>ETD: {c.etd ?? '—'}</div>
                          <div className="text-slate-500 dark:text-slate-400">
                            ETA: {c.eta_naviera ?? '—'} · {c.eta_promedio ?? '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatUsd(c.freight_footer_usd)}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right whitespace-nowrap">
                          <div className="text-slate-800 dark:text-slate-200">
                            {formatInt(c.integrity.computed_bultos)} blt
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatInt(c.integrity.computed_unidades)} und
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatUsd(c.integrity.computed_monto_fact_usd)}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {hasOut || hasIn || hasUnlinked ? (
                            <div className="space-y-0.5 font-mono tabular-nums text-[11px]">
                              {hasOut && (
                                <div>
                                  <Tooltip
                                    content={`${flow.outgoing_count} saldo(s) detectado(s) saliendo de ${c.container_code} hacia otro contenedor del RADAR.`}
                                  >
                                    <span className="text-amber-700 dark:text-amber-400 font-medium cursor-help">
                                      Sal: {formatUsd(flow.outgoing_usd)}
                                      {flow.outgoing_units > 0
                                        ? ` · ${formatInt(flow.outgoing_units)}u`
                                        : ''}
                                    </span>
                                  </Tooltip>
                                </div>
                              )}
                              {hasIn && (
                                <div>
                                  <Tooltip
                                    content={`${flow.incoming_count} saldo(s) detectado(s) ingresando en ${c.container_code} desde un contenedor previo.`}
                                  >
                                    <span className="text-emerald-700 dark:text-emerald-400 font-medium cursor-help">
                                      Ent: {formatUsd(flow.incoming_usd)}
                                      {flow.incoming_units > 0
                                        ? ` · ${formatInt(flow.incoming_units)}u`
                                        : ''}
                                    </span>
                                  </Tooltip>
                                </div>
                              )}
                              {hasUnlinked && (
                                <div>
                                  <Tooltip
                                    content={`Saldo abierto en ${c.container_code} que aún no figura en un contenedor posterior en el RADAR.`}
                                  >
                                    <span className="text-red-700 dark:text-red-400 cursor-help">
                                      Sin dest.: {formatUsd(flow.unlinked_pending_usd)}
                                    </span>
                                  </Tooltip>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {c.integrity.has_discrepancy ? (
                            <Tooltip content={c.integrity.discrepancy_reasons.join(' · ')}>
                              <span className="font-semibold text-red-700 dark:text-red-400 cursor-help">
                                Descuadre
                              </span>
                            </Tooltip>
                          ) : (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              OK
                            </span>
                          )}
                        </td>
                      </tr>
                      {isOpen && renderExpandedLines(c)}
                    </React.Fragment>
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
