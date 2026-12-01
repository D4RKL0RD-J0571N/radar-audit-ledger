import React, { useMemo, useState } from 'react';
import { ChevronRight, RotateCcw, Search } from 'lucide-react';
import { AuditConfig, AuditedRadarResult, PoChain } from '../types/radar';
import { chainStatusText, formatInt, formatUsd } from '../utils/formatters';
import { PoChainDrawer } from './PoChainDrawer';
import { InfoTooltip, Tooltip } from './Tooltip';

type ChainFilter =
  | 'ALL'
  | 'OPEN_REAL_BALANCE'
  | 'STAGNANT_60'
  | 'DUST_BALANCE'
  | 'ROLLOVER_MISMATCH'
  | 'OVER_INVOICED'
  | 'CLOSED';

interface PoChainsViewProps {
  audit: AuditedRadarResult;
  config: AuditConfig;
  onChangeConfig: (next: AuditConfig) => void;
}

export function PoChainsView({
  audit,
  config,
  onChangeConfig,
}: PoChainsViewProps) {
  const [statusFilter, setStatusFilter] = useState<ChainFilter>('ALL');
  const [supplierFilter, setSupplierFilter] = useState<string>('ALL');
  const [seasonFilter, setSeasonFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPoNorm, setSelectedPoNorm] = useState<string | null>(null);

  const selectedChain: PoChain | null = useMemo(() => {
    if (!selectedPoNorm) return null;
    return audit.po_chains.find((c) => c.po_norm === selectedPoNorm) ?? null;
  }, [audit.po_chains, selectedPoNorm]);

  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of audit.po_chains) {
      if (c.primary_supplier_raw) set.add(c.primary_supplier_raw);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [audit.po_chains]);

  const seasonOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of audit.po_chains) {
      for (const s of c.seasons) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [audit.po_chains]);

  const counts = useMemo(() => {
    const chains = audit.po_chains;
    return {
      ALL: chains.length,
      OPEN_REAL_BALANCE: chains.filter((c) => c.status === 'OPEN_REAL_BALANCE').length,
      STAGNANT_60: chains.filter((c) => c.is_stagnant_60).length,
      DUST_BALANCE: chains.filter((c) => c.status === 'DUST_BALANCE').length,
      ROLLOVER_MISMATCH: chains.filter((c) => c.has_rollover_mismatch).length,
      OVER_INVOICED: chains.filter((c) => c.has_over_invoiced).length,
      CLOSED: chains.filter((c) => c.status === 'CLOSED').length,
    };
  }, [audit.po_chains]);

  const filteredChains = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audit.po_chains.filter((c) => {
      if (statusFilter === 'OPEN_REAL_BALANCE' && c.status !== 'OPEN_REAL_BALANCE') return false;
      if (statusFilter === 'STAGNANT_60' && !c.is_stagnant_60) return false;
      if (statusFilter === 'DUST_BALANCE' && c.status !== 'DUST_BALANCE') return false;
      if (statusFilter === 'ROLLOVER_MISMATCH' && !c.has_rollover_mismatch) return false;
      if (statusFilter === 'OVER_INVOICED' && !c.has_over_invoiced) return false;
      if (statusFilter === 'CLOSED' && c.status !== 'CLOSED') return false;

      if (supplierFilter !== 'ALL' && c.primary_supplier_raw !== supplierFilter) return false;
      if (seasonFilter !== 'ALL' && !c.seasons.includes(seasonFilter)) return false;

      if (q) {
        const matchPo = c.po_norm.toLowerCase().includes(q);
        const matchSupplier =
          c.primary_supplier_raw.toLowerCase().includes(q) ||
          c.primary_supplier_sap.toLowerCase().includes(q);
        const matchCont = c.shipments.some(
          (s) =>
            s.container_code.toLowerCase().includes(q) ||
            s.container_id_raw.toLowerCase().includes(q)
        );
        if (!matchPo && !matchSupplier && !matchCont) return false;
      }
      return true;
    });
  }, [audit.po_chains, statusFilter, supplierFilter, seasonFilter, searchQuery]);

  const filteredTotals = useMemo(() => {
    return {
      remaining: filteredChains.reduce((acc, c) => acc + c.remaining_balance_usd, 0),
      facturado: filteredChains.reduce((acc, c) => acc + c.total_monto_fact_usd, 0),
    };
  }, [filteredChains]);

  const filterButtons: { id: ChainFilter; label: string }[] = [
    { id: 'ALL', label: `Todos (${counts.ALL})` },
    { id: 'OPEN_REAL_BALANCE', label: `Saldo Real (${counts.OPEN_REAL_BALANCE})` },
    { id: 'STAGNANT_60', label: `Estancado >60d (${counts.STAGNANT_60})` },
    { id: 'DUST_BALANCE', label: `Polvo <$${config.dustThresholdUsd} (${counts.DUST_BALANCE})` },
    { id: 'ROLLOVER_MISMATCH', label: `Ruptura Arrastre (${counts.ROLLOVER_MISMATCH})` },
    { id: 'OVER_INVOICED', label: `Sobrefacturado (${counts.OVER_INVOICED})` },
    { id: 'CLOSED', label: `Cerrado (${counts.CLOSED})` },
  ];

  return (
    <div className="space-y-5">
      {/* Live threshold calibration bar */}
      <section
        aria-label="Parámetros de auditoría en vivo"
        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 flex-1">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor="dust-threshold-input"
                  className="font-medium text-slate-700 dark:text-slate-300 flex items-center"
                >
                  <span>Umbral Polvo (USD)</span>
                  <InfoTooltip content="Saldos pendientes estrictamente menores a este monto se clasifican como Polvo (candidatos a cierre administrativo) en vez de Saldo Real Abierto." />
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {formatUsd(config.dustThresholdUsd)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  id="dust-threshold-slider"
                  type="range"
                  min={0}
                  max={500}
                  step={5}
                  value={Math.min(500, config.dustThresholdUsd)}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      dustThresholdUsd: Math.max(0, Number(e.target.value)),
                    })
                  }
                  aria-label="Control deslizante de umbral polvo USD"
                  className="flex-1 accent-slate-900 dark:accent-sky-400"
                />
                <input
                  id="dust-threshold-input"
                  type="number"
                  min={0}
                  step={5}
                  value={config.dustThresholdUsd}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      dustThresholdUsd: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-24 px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor="rollover-tolerance-input"
                  className="font-medium text-slate-700 dark:text-slate-300 flex items-center"
                >
                  <span>Tolerancia Arrastre (USD)</span>
                  <InfoTooltip content="Diferencia máxima permitida entre el saldo remanente de un contenedor y el Pedido del contenedor siguiente para el mismo PO." />
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  ±{formatUsd(config.rolloverToleranceUsd)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  id="rollover-tolerance-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  value={Math.min(100, config.rolloverToleranceUsd)}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      rolloverToleranceUsd: Math.max(0, Number(e.target.value)),
                    })
                  }
                  aria-label="Control deslizante de tolerancia de arrastre USD"
                  className="flex-1 accent-slate-900 dark:accent-sky-400"
                />
                <input
                  id="rollover-tolerance-input"
                  type="number"
                  min={0}
                  step={0.5}
                  value={config.rolloverToleranceUsd}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      rolloverToleranceUsd: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-24 px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onChangeConfig({
                ...config,
                dustThresholdUsd: 50,
                rolloverToleranceUsd: 2.0,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer ($50 / $2.00)</span>
          </button>
        </div>
      </section>

      {/* Filter Bar & Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          {/* Segmented status filter */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-800 w-fit">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setStatusFilter(btn.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === btn.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* Search + Dropdowns */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por código PO, contenedor o proveedor..."
                aria-label="Buscar cadenas PO"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>

            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              aria-label="Filtrar por proveedor"
              className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 max-w-[240px]"
            >
              <option value="ALL">Todos los proveedores</option>
              {supplierOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={seasonFilter}
              onChange={(e) => setSeasonFilter(e.target.value)}
              aria-label="Filtrar por temporada"
              className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 max-w-[220px]"
            >
              <option value="ALL">Todas las temporadas</option>
              {seasonOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums ml-auto whitespace-nowrap">
              {filteredChains.length} POs · Saldo vista: {formatUsd(filteredTotals.remaining)}
            </div>
          </div>
        </div>

        {/* High-density PO Chains Grid */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-4 font-semibold">PO Normalizado</th>
                <th className="py-2.5 px-3 font-semibold">
                  <span className="inline-flex items-center">
                    Estado y Hallazgos
                    <InfoTooltip content="Clasificación financiera recalculada desde Pedido vs. Facturado, más hallazgos de arrastre, referencias rotas o mapeos manuales." />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-semibold">Proveedor / Temporada</th>
                <th className="py-2.5 px-3 font-semibold">
                  <span className="inline-flex items-center">
                    Cadena de Embarques
                    <InfoTooltip content="Secuencia cronológica de contenedores IMP donde aparece este PO, ordenada por año, número de contenedor y fila." />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">Unidades</th>
                <th className="py-2.5 px-3 font-semibold text-right">Facturado USD</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <span className="inline-flex items-center justify-end">
                    Saldo USD
                    <InfoTooltip content="Saldo pendiente del último embarque registrado en el RADAR para este código PO." />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <span className="inline-flex items-center justify-end">
                    Últ. ETD / Días
                    <InfoTooltip content="Fecha ETD del último embarque y antigüedad en días para detectar saldos estancados (>60d alerta, >90d crítico)." />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredChains.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No se encontraron cadenas PO con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                filteredChains.map((c) => {
                  const seqText = c.shipments
                    .map((s) => s.container_code)
                    .join(' → ');
                  const flags: string[] = [];
                  if (c.is_inter_year) flags.push('Inter-año');
                  if (c.has_rollover_mismatch) flags.push('Ruptura arrastre');
                  if (c.has_broken_ref) flags.push('Ref rota');
                  if (c.has_over_invoiced) flags.push('Sobrefact.');
                  if (c.balance_mappings.length > 0) {
                    flags.push(
                      c.balance_mappings.length === 1
                        ? '1 traspaso auto.'
                        : `${c.balance_mappings.length} traspasos auto.`
                    );
                  }

                  return (
                    <tr
                      key={c.po_norm}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedPoNorm(c.po_norm)}
                          className="hover:text-sky-700 dark:hover:text-sky-400 hover:underline text-left"
                        >
                          {c.po_norm}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            c.status === 'OPEN_REAL_BALANCE'
                              ? 'text-red-700 dark:text-red-400'
                              : c.status === 'DUST_BALANCE'
                                ? 'text-amber-700 dark:text-amber-400'
                                : c.status === 'OVER_INVOICED'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {chainStatusText(c.status)}
                        </span>
                        {flags.length > 0 && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                            {flags.join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[230px]">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate" title={c.primary_supplier_raw}>
                          {c.primary_supplier_raw}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {c.seasons.join(' / ')}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <Tooltip content={`Embarques registrados: ${seqText}`}>
                          <span>{seqText}</span>
                        </Tooltip>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatInt(c.total_unidades)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatUsd(c.total_monto_fact_usd)}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono tabular-nums text-right font-semibold whitespace-nowrap ${
                          c.status === 'OPEN_REAL_BALANCE'
                            ? 'text-red-700 dark:text-red-400'
                            : c.status === 'DUST_BALANCE'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <div>{formatUsd(c.remaining_balance_usd)}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        <span className="text-slate-700 dark:text-slate-300">
                          {c.last_etd ?? '—'}
                        </span>
                        {c.aging_days !== null && (
                          <span
                            className={`block text-[11px] font-semibold ${
                              c.is_stagnant_90
                                ? 'text-red-700 dark:text-red-400'
                                : c.is_stagnant_60
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {c.aging_days} d{c.is_stagnant_90 ? ' (>90d)' : c.is_stagnant_60 ? ' (>60d)' : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedPoNorm(c.po_norm)}
                          aria-label={`Ver línea de tiempo de ${c.po_norm}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 rounded"
                        >
                          <span>Cadena</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <PoChainDrawer chain={selectedChain} onClose={() => setSelectedPoNorm(null)} />
    </div>
  );
}
