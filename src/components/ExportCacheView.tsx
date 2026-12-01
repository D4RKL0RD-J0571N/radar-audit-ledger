import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  Trash2,
} from 'lucide-react';
import {
  AuditedRadarResult,
  ReceptionReconciliation,
  SupplierAlias,
} from '../types/radar';
import {
  buildCanonicalJsonPayload,
  buildContainerSummaryJson,
  downloadExecutiveExcel,
  downloadJsonFile,
} from '../engine/excelExporter';
import {
  downloadPortableHtml,
  isRunningPortableHtml,
  PORTABLE_HTML_FILENAME,
} from '../engine/portableExporter';
import { formatBytes, formatShortDateTime } from '../utils/formatters';
import { InfoTooltip } from './Tooltip';

interface ExportCacheViewProps {
  audit: AuditedRadarResult | null;
  aliases: SupplierAlias[];
  receptionReconciliations: ReceptionReconciliation[];
  onClearCache: () => Promise<void>;
  onNavigateToDashboard: () => void;
  onLoadDemo: () => void;
}

export function ExportCacheView({
  audit,
  aliases,
  receptionReconciliations,
  onClearCache,
  onNavigateToDashboard,
  onLoadDemo,
}: ExportCacheViewProps) {
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingHtml, setExportingHtml] = useState(false);
  const [portableNotice, setPortableNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [cacheClearedMsg, setCacheClearedMsg] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'canonical' | 'containers'>('canonical');

  const runningPortable = useMemo(() => isRunningPortableHtml(), []);

  const canonicalPayload = useMemo(
    () =>
      audit
        ? buildCanonicalJsonPayload(audit, aliases, receptionReconciliations)
        : null,
    [audit, aliases, receptionReconciliations]
  );

  const containerSummaryPayload = useMemo(
    () => (audit ? buildContainerSummaryJson(audit) : null),
    [audit]
  );

  const previewJson = useMemo(() => {
    const target = previewMode === 'canonical' ? canonicalPayload : containerSummaryPayload;
    if (!target) return '';
    const text = JSON.stringify(target, null, 2);
    return text.length > 6500
      ? `${text.slice(0, 6500)}\n  ... [truncado en vista previa, descarga el JSON completo]`
      : text;
  }, [previewMode, canonicalPayload, containerSummaryPayload]);

  const dateSlug = new Date().toISOString().slice(0, 10);

  const handleDownloadCanonical = () => {
    if (!canonicalPayload) return;
    downloadJsonFile(canonicalPayload, `radar-canonico-${dateSlug}.json`);
  };

  const handleDownloadContainers = () => {
    if (!containerSummaryPayload) return;
    downloadJsonFile(containerSummaryPayload, `radar-contenedores-${dateSlug}.json`);
  };

  const handleDownloadExcel = async () => {
    if (!audit) return;
    setExportingExcel(true);
    try {
      await downloadExecutiveExcel(
        audit,
        `RADAR-Auditoria-Ejecutiva-${dateSlug}.xlsx`,
        receptionReconciliations
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadPortableHtml = async () => {
    setExportingHtml(true);
    setPortableNotice(null);
    try {
      const res = await downloadPortableHtml();
      if (res.ok) {
        setPortableNotice({
          kind: 'ok',
          text: `Descargado ${PORTABLE_HTML_FILENAME} (${formatBytes(res.bytes)}). Ábrelo con doble clic en Chrome o Edge en Windows sin conexión ni instalaciones.`,
        });
      } else {
        setPortableNotice({
          kind: 'err',
          text: res.error ?? 'No se pudo generar la descarga del HTML portable.',
        });
      }
    } finally {
      setExportingHtml(false);
    }
  };

  const handleCopyJson = async (key: 'canonical' | 'containers') => {
    const target = key === 'canonical' ? canonicalPayload : containerSummaryPayload;
    if (!target) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(target, null, 2));
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard may be restricted in some offline contexts
    }
  };

  const handleClear = async () => {
    await onClearCache();
    setCacheClearedMsg(
      'Caché local IndexedDB limpiada. Al recargar no se restaurará automáticamente este archivo.'
    );
  };

  return (
    <div className="space-y-6">
      {/* Standalone Portable HTML Packaging Card */}
      <section className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <FileCode2 className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
              <h3 className="font-display text-sm font-semibold inline-flex items-center gap-1.5">
                <span>Aplicación HTML Portable (1 archivo, 100 % offline)</span>
                <InfoTooltip
                  label="Cómo funciona el empaquetado HTML portable"
                  content="Empaqueta toda la aplicación (React, estilos, lector SheetJS, exportador ExcelJS y motor de auditoría RADAR) en un único archivo .html sin dependencias externas. Funciona directo con doble clic (file://) en Windows, macOS o Linux."
                />
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
              {runningPortable
                ? 'Estás ejecutando la versión HTML portable autónoma (100 % offline). Puedes guardar una copia limpia en blanco para compartirla por correo, USB o red interna.'
                : 'Descarga la aplicación completa compilada en un único archivo .html autónomo sin peticiones externas. Funciona en Windows con doble clic en Edge o Chrome sin instalar Node.js ni Python.'}
            </p>
          </div>
          <button
            type="button"
            disabled={exportingHtml}
            onClick={handleDownloadPortableHtml}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {exportingHtml
                ? 'Preparando HTML...'
                : runningPortable
                  ? 'Guardar copia HTML limpia'
                  : 'Descargar HTML Portable (.html)'}
            </span>
          </button>
        </div>
        {portableNotice && (
          <p
            className={`text-xs ${
              portableNotice.kind === 'ok'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {portableNotice.text}
          </p>
        )}
      </section>

      {!audit ? (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Aún no hay un libro RADAR cargado para exportar reportes Excel o JSON.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sube tu archivo Excel desde Carga y Salud o inicia con el dataset de demostración para generar el libro ejecutivo y las salidas JSON canónicas.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onNavigateToDashboard}
              className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Ir a Carga y Salud
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              Cargar dataset de demostración
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Export Actions Grid */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <h3 className="font-display text-sm font-semibold">Libro Excel Ejecutivo (.xlsx)</h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Generado con ExcelJS en 7 pestañas corporativas:{' '}
                  <span className="font-mono">Resumen Auditoria</span>,{' '}
                  <span className="font-mono">Saldos Abiertos PO</span>,{' '}
                  <span className="font-mono">Cadenas PO</span>,{' '}
                  <span className="font-mono">Contenedores</span>,{' '}
                  <span className="font-mono">Alertas Parsing</span>,{' '}
                  <span className="font-mono">Mapeo Saldos</span> y{' '}
                  <span className="font-mono">Conciliacion Recepcion</span> con autofiltro, paneles inmovilizados y formato USD.
                </p>
              </div>
              <button
                type="button"
                disabled={exportingExcel}
                onClick={handleDownloadExcel}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingExcel ? 'Generando .xlsx...' : 'Descargar Excel Ejecutivo'}</span>
              </button>
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <FileJson className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <h3 className="font-display text-sm font-semibold">JSON Canónico Completo</h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Esquema agnóstico con <span className="font-mono">import_metadata</span>,{' '}
                  <span className="font-mono">containers</span>,{' '}
                  <span className="font-mono">po_lines</span>,{' '}
                  <span className="font-mono">po_chains</span>,{' '}
                  <span className="font-mono">balance_mappings</span>,{' '}
                  <span className="font-mono">reception_reconciliations</span>,{' '}
                  <span className="font-mono">parse_warnings</span> y{' '}
                  <span className="font-mono">supplier_aliases</span>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCanonical}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyJson('canonical')}
                  aria-label="Copiar JSON canónico al portapapeles"
                  className="inline-flex items-center justify-center p-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'canonical' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <FileJson className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                  <h3 className="font-display text-sm font-semibold">JSON Resumen por Contenedor</h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Salida ligera orientada a seguimiento operativo externo (control de contenedores, Packing Lists o CIERRE RECEP) con fechas ETD/ETA, fletes, CBM, totales saneados y{' '}
                  <span className="font-mono">balance_flow</span> por contenedor.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadContainers}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar Resumen</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyJson('containers')}
                  aria-label="Copiar JSON de contenedores al portapapeles"
                  className="inline-flex items-center justify-center p-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'containers' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* IndexedDB Cache Status */}
          <section className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Database className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <span>Caché local IndexedDB y huella SHA-256</span>
                    <InfoTooltip
                      label="Cómo funciona la caché local"
                      content="El archivo Excel nunca sale de tu equipo. Se guarda localmente en IndexedDB junto a su hash criptográfico SHA-256 para restaurarlo al recargar y evitar reprocesamientos duplicados."
                    />
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    El último RADAR procesado se almacena localmente para restauración inmediata y deduplicación por hash.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar caché local</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Archivo activo</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {audit.metadata.file_name}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Tamaño · Origen</p>
                <p className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatBytes(audit.metadata.file_size)} ·{' '}
                  {audit.metadata.is_demo ? 'Demostración' : 'Archivo local'}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Última ingesta</p>
                <p className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatShortDateTime(audit.metadata.imported_at)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Hash SHA-256</p>
                <p
                  className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate mt-0.5"
                  title={audit.metadata.sha256}
                >
                  {audit.metadata.sha256}
                </p>
              </div>
            </div>
            {cacheClearedMsg && (
              <p className="text-xs text-amber-700 dark:text-amber-400">{cacheClearedMsg}</p>
            )}
          </section>

          {/* JSON Schema Preview */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Vista previa de salida JSON agnóstica
              </h3>
              <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode('canonical')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    previewMode === 'canonical'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Canónico Completo
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('containers')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    previewMode === 'containers'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Resumen Contenedores
                </button>
              </div>
            </div>
            <pre className="p-4 text-[11px] font-mono leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 overflow-x-auto max-h-96">
              {previewJson}
            </pre>
          </section>
        </>
      )}
    </div>
  );
}

