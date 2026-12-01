import React, { useEffect } from 'react';
import { AlertTriangle, ArrowDown, ArrowRight, CheckCircle2, X } from 'lucide-react';
import { PoChain } from '../types/radar';
import { chainStatusText, formatCbm, formatInt, formatUsd } from '../utils/formatters';
import { InfoTooltip } from './Tooltip';

interface PoChainDrawerProps {
  chain: PoChain | null;
  onClose: () => void;
}

export function PoChainDrawer({ chain, onClose }: PoChainDrawerProps) {
  useEffect(() => {
    if (!chain) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chain, onClose]);

  if (!chain) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de cadena PO ${chain.po_norm}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Línea de tiempo PO · {chain.years.join(' → ')} · {chain.seasons.join(' / ') || 'Sin temporada'}
            </p>
            <h2 className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {chain.po_norm}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {chain.primary_supplier_raw}
              {chain.primary_supplier_sap !== chain.primary_supplier_raw && (
                <span className="text-slate-500 dark:text-slate-400">
                  {' '}
                  · SAP: {chain.primary_supplier_sap}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de detalle"
            className="p-2 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Summary metrics strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Estado</p>
              <p
                className={`mt-1 text-sm font-semibold ${
                  chain.status === 'OPEN_REAL_BALANCE'
                    ? 'text-red-700 dark:text-red-400'
                    : chain.status === 'DUST_BALANCE'
                      ? 'text-amber-700 dark:text-amber-400'
                      : chain.status === 'OVER_INVOICED'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {chainStatusText(chain.status)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Pedido Inicial</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatUsd(chain.initial_pedido_usd)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Facturado Acum.</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatUsd(chain.total_monto_fact_usd)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center">
                <span>Saldo Actual</span>
                <InfoTooltip content="Saldo remanente según el último embarque registrado en el RADAR para este código PO." />
              </p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  chain.remaining_balance_usd > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatUsd(chain.remaining_balance_usd)}
              </p>
            </div>
          </div>

          {/* Alerts for logistic backing / anomalies */}
          {chain.status === 'OPEN_REAL_BALANCE' && (
            <div className="p-3.5 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Saldo sin contenedor posterior en RADAR ({formatUsd(chain.remaining_balance_usd)})
                </span>
              </div>
              <p className="text-amber-800 dark:text-amber-300">
                Último embarque registrado con ETD{' '}
                <span className="font-mono">{chain.last_etd ?? 'N/D'}</span>
                {chain.aging_days !== null ? ` (${chain.aging_days} días de antigüedad)` : ''}.
                {chain.is_stagnant_90
                  ? ' Crítico: supera 90 días sin nuevo embarque.'
                  : chain.is_stagnant_60
                    ? ' Alerta: supera 60 días sin nuevo embarque.'
                    : ' En seguimiento operativo.'}
              </p>
            </div>
          )}

          {/* Automatic cross-container balance transfers detected from RADAR */}
          {chain.balance_mappings.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center">
                <span>Traspasos automáticos entre contenedores ({chain.balance_mappings.length})</span>
                <InfoTooltip content="Detectados automáticamente al leer el RADAR cuando el saldo de este PO reingresa en otro contenedor." />
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-md border border-sky-200 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20">
                {chain.balance_mappings.map((m) => (
                  <div
                    key={m.id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {m.source_container_code}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-semibold text-sky-700 dark:text-sky-400">
                          {m.target_container_code}
                        </span>
                        <span className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                          ·{' '}
                          {m.match_type === 'PO_AND_REF_CONT'
                            ? `Ref. Col I (${m.ref_container_raw})`
                            : 'PO repetido'}
                        </span>
                      </div>
                      <p className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                        Saldo origen {formatUsd(m.source_pending_usd)} → Ingreso{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {formatUsd(m.mapped_usd)}
                        </strong>{' '}
                        ({formatInt(m.mapped_units)} und)
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        m.target_status === 'CERRADO'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {m.target_status === 'CERRADO'
                        ? 'Cerrado en destino'
                        : `Resta ${formatUsd(m.residual_after_target_usd)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {chain.broken_refs.length > 0 && (
            <div className="p-3.5 rounded-md border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-300 space-y-1">
              <p className="font-semibold">Referencias de contenedor inconsistentes (Col I)</p>
              {chain.broken_refs.map((b, i) => (
                <p key={i}>{b.reason}</p>
              ))}
            </div>
          )}

          {/* Chronological Timeline */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Secuencia cronológica de embarques ({chain.shipment_count})
            </h3>

            {chain.shipments.map((s, idx) => {
              const hop =
                idx < chain.shipments.length - 1
                  ? chain.rollover_checks.find(
                      (r) =>
                        r.from_line_key === s.line_key &&
                        r.to_line_key === chain.shipments[idx + 1].line_key
                    )
                  : undefined;

              return (
                <div key={s.line_key} className="space-y-2">
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                          #{idx + 1}
                        </span>
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                          {s.container_code}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          · ETD {s.etd ?? 'N/D'} · Fila {s.row_index}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          s.estado_computed === 'SALDO'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {s.estado_computed}
                        {s.estado_raw && s.estado_raw.trim().toUpperCase() !== s.estado_computed && (
                          <span className="text-amber-700 dark:text-amber-400 font-normal">
                            {' '}
                            (Excel: {s.estado_raw})
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Unidades / Bultos</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatInt(s.unidades)} und · {formatInt(s.bultos)} blt
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Pedido (Col J)</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatUsd(s.pedido_usd)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Facturado (Col K)</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatUsd(s.monto_fact_usd)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Dif / Saldo Post</span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            s.dif_usd_computed < -0.01
                              ? 'text-red-700 dark:text-red-400'
                              : s.dif_usd_computed > 1.0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {formatUsd(s.dif_usd_computed)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      <span>
                        Factura/Línea: <strong className="font-mono text-slate-700 dark:text-slate-300">{s.invoice_or_line || '—'}</strong>
                      </span>
                      <span>
                        Categoría: <strong className="text-slate-700 dark:text-slate-300">{s.category || '—'}</strong>
                      </span>
                      <span>
                        CBM: <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatCbm(s.cbm)}</strong>
                      </span>
                      {s.ref_container_raw && (
                        <span>
                          Ref Col I: <strong className="font-mono text-slate-700 dark:text-slate-300">{s.ref_container_raw}</strong>
                        </span>
                      )}
                      {s.notes && <span>Nota: {s.notes}</span>}
                    </div>
                  </div>

                  {/* Rollover continuity indicator between hops */}
                  {hop && (
                    <div className="pl-4 flex items-center gap-2 text-xs">
                      <ArrowDown className="w-3.5 h-3.5 text-slate-400" />
                      {hop.is_mismatch ? (
                        <span className="text-red-700 dark:text-red-400 font-medium flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>
                            Ruptura de arrastre: Saldo previo{' '}
                            <strong className="font-mono">{formatUsd(hop.prev_saldo_usd)}</strong> ≠
                            Pedido siguiente{' '}
                            <strong className="font-mono">{formatUsd(hop.next_pedido_usd)}</strong>{' '}
                            (Δ <strong className="font-mono">{formatUsd(hop.delta_usd)}</strong>)
                          </span>
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            Continuidad de arrastre verificada (Saldo{' '}
                            <span className="font-mono">{formatUsd(hop.prev_saldo_usd)}</span> → Pedido{' '}
                            <span className="font-mono">{formatUsd(hop.next_pedido_usd)}</span>)
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
