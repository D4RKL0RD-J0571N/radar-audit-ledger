import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Download, Search } from 'lucide-react';
import { AuditedRadarResult, PoChain } from '../types/radar';
import { downloadJsonFile } from '../engine/excelExporter';
import { formatInt, formatUsd } from '../utils/formatters';
import { PoChainDrawer } from './PoChainDrawer';
import { InfoTooltip, Tooltip } from './Tooltip';

type MappingFilter =
  | 'ALL'
  | 'PO_AND_REF_CONT'
  | 'PO_REPEATED'
  | 'CLOSED'
  | 'PARTIAL'
  | 'MISMATCH'
  | 'INTER_YEAR';

interface BalanceMappingsViewProps {
  audit: AuditedRadarResult;
}

export function BalanceMappingsView({ audit }: BalanceMappingsViewProps) {
  const [filter, setFilter] = useState<MappingFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPoNorm, setSelectedPoNorm] = useState<string | null>(null);

  const selectedChain: PoChain | null = useMemo(() => {
    if (!selectedPoNorm) return null;
    return audit.po_chains.find((c) => c.po_norm === selectedPoNorm) ?? null;
  }, [audit.po_chains, selectedPoNorm]);

  const counts = useMemo(() => {
    const list = audit.balance_mappings;
    return {
      ALL: list.length,
      PO_AND_REF_CONT: list.filter((m) => m.match_type === 'PO_AND_REF_CONT').length,
      PO_REPEATED: list.filter((m) => m.match_type === 'PO_REPEATED').length,
      CLOSED: list.filter((m) => m.target_status === 'CERRADO').length,
      PARTIAL: list.filter((m) => m.target_status === 'SALDO').length,
      MISMATCH: list.filter((m) => m.has_rollover_mismatch).length,
      INTER_YEAR: list.filter((m) => m.is_inter_year).length,
    };
  }, [audit.balance_mappings]);

  const filteredMappings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audit.balance_mappings.filter((m) => {
      if (filter === 'PO_AND_REF_CONT' && m.match_type !== 'PO_AND_REF_CONT') return false;
      if (filter === 'PO_REPEATED' && m.match_type !== 'PO_REPEATED') return false;
      if (filter === 'CLOSED' && m.target_status !== 'CERRADO') return false;
      if (filter === 'PARTIAL' && m.target_status !== 'SALDO') return false;
      if (filter === 'MISMATCH' && !m.has_rollover_mismatch) return false;
      if (filter === 'INTER_YEAR' && !m.is_inter_year) return false;
      if (!q) return true;
      return (
        m.po_norm.toLowerCase().includes(q) ||
        m.source_container_code.toLowerCase().includes(q) ||
        m.target_container_code.toLowerCase().includes(q) ||
        m.supplier_raw.toLowerCase().includes(q) ||
        m.supplier_sap.toLowerCase().includes(q) ||
        m.ref_container_raw.toLowerCase().includes(q)
      );
    });
  }, [audit.balance_mappings, filter, searchQuery]);

  const filteredTotals = useMemo(() => {
    return {
      sourcePending: filteredMappings.reduce((acc, m) => acc + m.source_pending_usd, 0),
      mappedUsd: filteredMappings.reduce((acc, m) => acc + m.mapped_usd, 0),
      mappedUnits: filteredMappings.reduce((acc, m) => acc + m.mapped_units, 0),
      residual: filteredMappings.reduce((acc, m) => acc + m.residual_after_target_usd, 0),
    };
  }, [filteredMappings]);

  const filterButtons: { id: MappingFilter; label: string }[] = [
    { id: 'ALL', label: `Todos (${counts.ALL})` },
    { id: 'PO_AND_REF_CONT', label: `PO + Ref. Col I (${counts.PO_AND_REF_CONT})` },
    { id: 'PO_REPEATED', label: `Solo PO repetido (${counts.PO_REPEATED})` },
    { id: 'CLOSED', label: `Cerrados en destino (${counts.CLOSED})` },
    { id: 'PARTIAL', label: `Parciales (${counts.PARTIAL})` },
    { id: 'MISMATCH', label: `Desfase arrastre (${counts.MISMATCH})` },
    { id: 'INTER_YEAR', label: `Inter-año (${counts.INTER_YEAR})` },
  ];

  const handleExportMappingsJson = () => {
    const slug = new Date().toISOString().slice(0, 10);
    downloadJsonFile(audit.balance_mappings, `radar-mapeo-saldos-automatico-${slug}.json`);
  };

  return (
    <div className="space-y-5">
      {/* Automatic Detection Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
            <span>Traspasos Detectados</span>
            <InfoTooltip
              label="Información de Traspasos Detectados"
              content="Cruces inferidos automáticamente al leer el RADAR cuando un mismo código PO se repite en otro contenedor (con o sin referencia explícita CONT X en Columna I)."
            />
          </p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {audit.kpis.mapped_balances_count}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {audit.kpis.mapped_with_ref_count} con Ref. Col I · {audit.kpis.mapped_po_only_count} solo PO
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
            <span>Costo Ingresado (USD)</span>
            <InfoTooltip
              label="Información de Costo Ingresado"
              content="Suma del monto facturado en los contenedores destino que corresponde a saldos arrastrados desde contenedores anteriores."
            />
          </p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-sky-700 dark:text-sky-400">
            {formatUsd(audit.kpis.mapped_balances_usd)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Conciliado automáticamente del RADAR
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
            <span>Unidades Recibidas</span>
            <InfoTooltip
              label="Información de Unidades Recibidas"
              content="Total de unidades físicas recibidas en los contenedores destino correspondientes a saldos trasladados desde embarques previos."
            />
          </p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatInt(audit.kpis.mapped_balances_units)} und
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Trazabilidad física automática
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
            <span>Saldos Aún Sin Destino</span>
            <InfoTooltip
              label="Información de Saldos Sin Destino"
              content="Monto total de saldos reales abiertos cuyo PO todavía no registra un contenedor posterior en el RADAR que absorba el remanente."
            />
          </p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-red-700 dark:text-red-400">
            {formatUsd(audit.kpis.open_real_balances_usd)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {audit.kpis.open_real_balances_count} POs abiertos sin cierre
          </p>
        </div>
      </section>

      {/* Automatic Detection Ledger Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Saldos conciliados automáticamente entre contenedores ({filteredMappings.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Detectados de forma automática al cruzar códigos PO repetidos y referencias <span className="font-mono">CONT</span> de la Columna I (ej. <span className="font-mono">EN26M04028-68</span> en <span className="font-mono">IMP-177 → IMP-193</span>). Solo lectura.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportMappingsJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs">
              {filterButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setFilter(btn.id)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    filter === btn.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por PO (ej. EN26M04028-68), contenedor (IMP-177, IMP-193) o proveedor..."
                aria-label="Buscar traspasos automáticos de saldo"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 ml-auto whitespace-nowrap">
              Ingresado: <strong className="text-slate-800 dark:text-slate-200">{formatUsd(filteredTotals.mappedUsd)}</strong> ·{' '}
              <strong className="text-slate-800 dark:text-slate-200">{formatInt(filteredTotals.mappedUnits)} und</strong>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-3 font-semibold">PO / Proveedor</th>
                <th className="py-2.5 px-2.5 font-semibold">
                  <span className="inline-flex items-center">
                    Origen → Destino
                    <InfoTooltip content="Contenedor donde quedó el saldo pendiente (izquierda) y contenedor donde reingresa el mismo PO (derecha), junto con sus fechas ETD." />
                  </span>
                </th>
                <th className="py-2.5 px-2.5 font-semibold">
                  <span className="inline-flex items-center">
                    Detección
                    <InfoTooltip content="PO + Ref. Col I: confirmado por coincidencia de PO y mención explícita CONT X en Columna I. PO repetido: inferido automáticamente al repetirse el mismo PO en contenedores distintos." />
                  </span>
                </th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Saldo Origen</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">
                  <span className="inline-flex items-center justify-end">
                    Ingreso Destino
                    <InfoTooltip content="Monto facturado (USD) y unidades recibidas en el contenedor destino para cubrir el saldo pendiente." />
                  </span>
                </th>
                <th className="py-2.5 px-2.5 font-semibold text-right">
                  <span className="inline-flex items-center justify-end">
                    Arrastre
                    <InfoTooltip content="Compara el Pedido declarado en el contenedor destino contra el Saldo que dejó el contenedor origen. Muestra desfase si supera la tolerancia configurada." />
                  </span>
                </th>
                <th className="py-2.5 px-2.5 font-semibold">Estado Destino</th>
                <th className="py-2.5 px-3 font-semibold text-right">Cadena</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredMappings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    {audit.balance_mappings.length === 0
                      ? 'No se detectaron códigos PO repetidos entre contenedores distintos en los años activos.'
                      : 'No hay traspasos que coincidan con los filtros aplicados.'}
                  </td>
                </tr>
              ) : (
                filteredMappings.map((m) => (
                  <tr
                    key={m.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-2.5 px-3 max-w-[190px]">
                      <button
                        type="button"
                        onClick={() => setSelectedPoNorm(m.po_norm)}
                        className="font-mono font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-700 dark:hover:text-sky-400 hover:underline text-left block"
                      >
                        {m.po_norm}
                      </button>
                      <span
                        className="text-[11px] text-slate-500 dark:text-slate-400 block truncate"
                        title={m.supplier_raw}
                      >
                        {m.supplier_raw}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 font-mono font-semibold">
                        <span className="text-slate-900 dark:text-slate-100">
                          {m.source_container_code}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-sky-700 dark:text-sky-400">
                          {m.target_container_code}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {m.source_etd ?? 'N/D'} → {m.target_etd ?? 'N/D'}
                        {m.is_inter_year ? ' · Inter-año' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      {m.match_type === 'PO_AND_REF_CONT' ? (
                        <div>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            PO + Ref. Col I
                          </span>
                          <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {m.ref_container_raw}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="font-medium text-sky-700 dark:text-sky-400">
                            PO repetido
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Sin ref. en Col I
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      <div>{formatUsd(m.source_pending_usd)}</div>
                      <div className="text-[11px] text-slate-400">Fila {m.source_row_index}</div>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono tabular-nums text-right whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatUsd(m.mapped_usd)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatInt(m.mapped_units)} und · {formatInt(m.mapped_bultos)} blt
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono tabular-nums text-right whitespace-nowrap">
                      {m.has_rollover_mismatch ? (
                        <Tooltip
                          content={`Pedido en destino (${formatUsd(m.carried_pedido_usd)}) difiere del saldo origen (${formatUsd(m.source_pending_usd)}) en ${formatUsd(m.rollover_delta_usd)}.`}
                        >
                          <span className="font-semibold text-amber-700 dark:text-amber-400 cursor-help">
                            Desfase {m.rollover_delta_usd > 0 ? '+' : ''}
                            {formatUsd(m.rollover_delta_usd)}
                          </span>
                        </Tooltip>
                      ) : (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          Exacto
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      {m.target_status === 'CERRADO' ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          Cerrado
                        </span>
                      ) : (
                        <div>
                          <span className="font-semibold text-red-700 dark:text-red-400">
                            Parcial (Saldo)
                          </span>
                          <span className="block font-mono tabular-nums text-[11px] text-red-600 dark:text-red-400">
                            Resta {formatUsd(m.residual_after_target_usd)}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedPoNorm(m.po_norm)}
                        aria-label={`Ver línea de tiempo de ${m.po_norm}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 rounded"
                      >
                        <span>Ver</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <PoChainDrawer chain={selectedChain} onClose={() => setSelectedPoNorm(null)} />
    </div>
  );
}
