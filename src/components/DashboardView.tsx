import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Search,
  Upload,
} from 'lucide-react';
import { AuditedRadarResult, WarningSeverity } from '../types/radar';
import { formatInt, formatUsd, warningCodeLabel } from '../utils/formatters';
import { ActiveSection } from './Sidebar';
import { InfoTooltip } from './Tooltip';

interface DashboardViewProps {
  audit: AuditedRadarResult | null;
  isLoading: boolean;
  error: string | null;
  onFileSelected: (file: File) => void;
  onLoadDemo: () => void;
  onDownloadDemoXlsx: () => void;
  onNavigate: (section: ActiveSection) => void;
}

export function DashboardView({
  audit,
  isLoading,
  error,
  onFileSelected,
  onLoadDemo,
  onDownloadDemoXlsx,
  onNavigate,
}: DashboardViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'ALL' | WarningSeverity>('ALL');
  const [warningQuery, setWarningQuery] = useState('');
  const [showAllSheets, setShowAllSheets] = useState(false);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
      e.target.value = '';
    }
  };

  const filteredWarnings = useMemo(() => {
    if (!audit) return [];
    const q = warningQuery.trim().toLowerCase();
    return audit.parse_warnings.filter((w) => {
      if (severityFilter !== 'ALL' && w.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        w.code.toLowerCase().includes(q) ||
        w.message.toLowerCase().includes(q) ||
        (w.container_code ?? '').toLowerCase().includes(q) ||
        (w.po_norm ?? '').toLowerCase().includes(q)
      );
    });
  }, [audit, severityFilter, warningQuery]);

  const warningCounts = useMemo(() => {
    if (!audit) return { ERROR: 0, WARNING: 0, INFO: 0 };
    return {
      ERROR: audit.parse_warnings.filter((w) => w.severity === 'ERROR').length,
      WARNING: audit.parse_warnings.filter((w) => w.severity === 'WARNING').length,
      INFO: audit.parse_warnings.filter((w) => w.severity === 'INFO').length,
    };
  }, [audit]);

  return (
    <div className="space-y-6">
      {/* Dropzone & Primary Actions */}
      <section
        aria-label="Ingesta de libro Excel RADAR"
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        className={`rounded-lg border border-dashed p-6 transition-colors ${
          dragActive
            ? 'border-sky-600 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/30'
            : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.xlsm"
          onChange={handleFileChange}
          className="sr-only"
          id="radar-file-input"
          aria-label="Seleccionar archivo Excel RADAR"
        />
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-2.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Ingesta de libro Excel RADAR (.xlsx)
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 max-w-2xl">
                Arrastra tu archivo <span className="font-mono text-xs">RADAR *.xlsx</span> aquí o selecciónalo desde tu equipo. El procesamiento corre 100 % local en el navegador con segmentación automática de bloques (Formatos A, B y C) y reconciliación multi-año.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{isLoading ? 'Procesando...' : 'Seleccionar .xlsx'}</span>
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              <span>Cargar dataset de demostración</span>
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Empty state guidance */}
      {!audit && !isLoading && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
          <div className="max-w-3xl space-y-4">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Auditoría financiera y logística independiente para libros RADAR
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Carga un archivo Excel RADAR real o utiliza el dataset de demostración para evaluar la máquina de estados: filtrado de hojas ocultas y plantillas, recuperación de CBM almacenado como fecha 1900, bloques multi-contenedor, cadenas de saldos inter-anuales, detección de saldos estancados y exportación a JSON canónico y Excel ejecutivo.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-200">1. Parser multi-formato</p>
                <p className="mt-1">Reconoce bloques A, B y C, herencia de temporada/proveedor y repara filas fantasma o corrimientos.</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-200">2. Cadenas de saldos PO</p>
                <p className="mt-1">Agrupa embarques 2025 + 2026 por PO normalizado, detectando rupturas de arrastre y saldos polvo.</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-200">3. Salida agnóstica</p>
                <p className="mt-1">Genera JSON estructurado para SAP/herramientas externas y libro Excel ejecutivo con 6 pestañas.</p>
              </div>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={onDownloadDemoXlsx}
                className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline"
              >
                Descargar archivo .xlsx de demostración para probar arrastre manual
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Populated Dashboard */}
      {audit && (
        <>
          {/* KPI Grid — 8 primary executive indicators */}
          <section aria-label="Indicadores clave de auditoría">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Hojas · Bloques · Líneas PO</span>
                  <InfoTooltip
                    label="Información de hojas, bloques y líneas"
                    content="Total de hojas RADAR CONT YYYY activas, bloques de contenedor segmentados (Formatos A/B/C) y líneas de orden de compra válidas."
                  />
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {audit.kpis.sheets_processed} · {formatInt(audit.kpis.containers_count)} · {formatInt(audit.kpis.po_lines_count)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Facturado: {formatUsd(audit.kpis.total_monto_fact_usd)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('po_chains')}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Saldos Reales Abiertos</span>
                  <InfoTooltip
                    label="Información de Saldos Reales Abiertos"
                    content="POs cuyo último embarque permanece en estado SALDO con remanente mayor o igual al umbral polvo configurado y sin un contenedor posterior que los cierre."
                  />
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-red-700 dark:text-red-400">
                  {formatUsd(audit.kpis.open_real_balances_usd)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {audit.kpis.open_real_balances_count} POs (≥ {formatUsd(audit.config.dustThresholdUsd)})
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('po_chains')}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Saldos Estancados (&gt;60d)</span>
                  <InfoTooltip content="Saldos reales abiertos cuya fecha ETD del último embarque supera 60 días (alerta) o 90 días (crítico) sin nuevo despacho." />
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {audit.kpis.stagnant_60_count} POs
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {formatUsd(audit.kpis.stagnant_60_usd)} · &gt;90d: {audit.kpis.stagnant_90_count}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('balance_mappings')}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Saldos Mapeados · Polvo</span>
                  <InfoTooltip content="Traspasos de saldo detectados automáticamente entre contenedores del RADAR (por PO repetido y/o Columna I CONT X), junto a los saldos polvo menores al umbral." />
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {audit.kpis.mapped_balances_count} map. · {audit.kpis.dust_balances_count} polvo
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {formatUsd(audit.kpis.mapped_balances_usd)} · Polvo {formatUsd(audit.kpis.dust_balances_usd)}
                </p>
              </button>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Rupturas de Arrastre</span>
                  <InfoTooltip content="Saltos entre contenedores de un mismo PO donde |Pedido siguiente - Saldo previo| supera la tolerancia configurada." />
                </p>
                <p className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
                  audit.kpis.rollover_mismatches_count > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}>
                  {audit.kpis.rollover_mismatches_count}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Tolerancia ±{formatUsd(audit.config.rolloverToleranceUsd)}
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Referencias Rotas · Sobrefact.</span>
                  <InfoTooltip content="Col I que cita un contenedor previo donde el PO no aparece, y líneas donde Monto Facturado excede Pedido en más de +$1.00 USD." />
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {audit.kpis.broken_refs_count} · {audit.kpis.over_invoiced_count}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Col I huérfanas · Dif &gt; +$1.00
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('containers')}
                className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Descuadres de Contenedor</span>
                  <InfoTooltip content="Bloques donde la suma real de las líneas de PO difiere en más de 0.01 respecto a unidades de encabezado, subtotal de bultos o monto facturado del pie ETD." />
                </p>
                <p className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
                  audit.kpis.container_discrepancies_count > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}>
                  {audit.kpis.container_discrepancies_count} / {audit.kpis.containers_count}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Declarado vs. calculado (&gt;0.01)
                </p>
              </button>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center">
                  <span>Alertas de Integridad / Parsing</span>
                  <InfoTooltip content="Bitácora de saneamientos automáticos (CBM fecha 1900, filas fantasma, corrimientos, corrección de estado) y alertas de secuencia o POs faltantes." />
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {audit.kpis.parse_warnings_count}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {warningCounts.ERROR} err · {warningCounts.WARNING} adv · {warningCounts.INFO} info
                </p>
              </div>
            </div>
          </section>

          {/* Sheet discovery inventory */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Clasificación de hojas del libro ({audit.metadata.sheets_discovered.length} detectadas)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Activas: {audit.metadata.selected_years.map((y) => `RADAR CONT ${y}`).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllSheets((v) => !v)}
                className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
              >
                {showAllSheets ? 'Ocultar inventario' : 'Ver todas las hojas'}
              </button>
            </div>
            {showAllSheets && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                      <th className="py-2 px-4 font-semibold">Nombre de hoja</th>
                      <th className="py-2 px-4 font-semibold">Visibilidad</th>
                      <th className="py-2 px-4 font-semibold">Estado</th>
                      <th className="py-2 px-4 font-semibold">Criterio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {audit.metadata.sheets_discovered.map((s) => (
                      <tr key={s.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-4 font-mono text-slate-900 dark:text-slate-100">{s.name}</td>
                        <td className="py-2 px-4 text-slate-600 dark:text-slate-400">
                          {s.hidden ? 'Oculta' : 'Visible'}
                        </td>
                        <td className="py-2 px-4 font-medium">
                          {s.selected ? (
                            <span className="text-emerald-700 dark:text-emerald-400">Procesada</span>
                          ) : s.eligible ? (
                            <span className="text-slate-500 dark:text-slate-400">Disponible</span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">Ignorada</span>
                          )}
                        </td>
                        <td className="py-2 px-4 text-slate-500 dark:text-slate-400">
                          {s.reason ?? (s.selected ? 'Incluida en rango multi-año activo' : 'Activable en menú lateral')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Container totals reconciliation */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Cuadre de totales por contenedor (Declarado vs. Calculado)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verificación automática de unidades de encabezado, subtotal de bultos y monto facturado de pie ETD.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('containers')}
                className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
              >
                Abrir explorador completo
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                    <th className="py-2.5 px-4 font-semibold">Contenedor</th>
                    <th className="py-2.5 px-3 font-semibold">Formato · Tipo</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Bultos (Calc / Decl)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Unidades (Calc / Decl)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Facturado (Calc / Pie)</th>
                    <th className="py-2.5 px-4 font-semibold">Estado Cuadre</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {audit.containers.map((c) => (
                    <tr key={c.container_key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {c.container_code}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        Fmt {c.block_format} · {c.container_type}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatInt(c.integrity.computed_bultos)} / {c.declared_bultos !== null ? formatInt(c.declared_bultos) : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatInt(c.integrity.computed_unidades)} / {c.declared_unidades !== null ? formatInt(c.declared_unidades) : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatUsd(c.integrity.computed_monto_fact_usd)} / {c.declared_monto_fact_usd !== null ? formatUsd(c.declared_monto_fact_usd) : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        {c.integrity.has_discrepancy ? (
                          <span className="font-medium text-red-700 dark:text-red-400">
                            Descuadre · {c.integrity.discrepancy_reasons[0]}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Cuadrado</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Interactive Parse Warnings Log */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Bitácora de saneamiento y advertencias ({filteredWarnings.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Reparaciones automáticas aplicadas durante la lectura y hallazgos de secuencia/integridad.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs">
                  {(['ALL', 'ERROR', 'WARNING', 'INFO'] as const).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                        severityFilter === sev
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {sev === 'ALL'
                        ? 'Todas'
                        : sev === 'ERROR'
                          ? `Error (${warningCounts.ERROR})`
                          : sev === 'WARNING'
                            ? `Advert. (${warningCounts.WARNING})`
                            : `Info (${warningCounts.INFO})`}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={warningQuery}
                    onChange={(e) => setWarningQuery(e.target.value)}
                    placeholder="Filtrar alerta, PO o cont..."
                    aria-label="Filtrar bitácora de advertencias"
                    className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 w-52"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                    <th className="py-2 px-4 font-semibold">Severidad</th>
                    <th className="py-2 px-3 font-semibold">Tipo</th>
                    <th className="py-2 px-3 font-semibold">Ubicación</th>
                    <th className="py-2 px-3 font-semibold">Contenedor / PO</th>
                    <th className="py-2 px-4 font-semibold">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredWarnings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                        Sin alertas que coincidan con el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    filteredWarnings.map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-4 font-mono font-semibold whitespace-nowrap">
                          <span
                            className={
                              w.severity === 'ERROR'
                                ? 'text-red-700 dark:text-red-400'
                                : w.severity === 'WARNING'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-sky-700 dark:text-sky-400'
                            }
                          >
                            {w.severity}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {warningCodeLabel(w.code)}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {w.sheet_name}{w.row_index ? ` · F${w.row_index}` : ''}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {[w.container_code, w.po_norm].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-2 px-4 text-slate-600 dark:text-slate-300">
                          {w.message}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
