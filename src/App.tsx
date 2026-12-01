import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileCode2, Menu } from 'lucide-react';
import { ActiveSection, Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { PoChainsView } from './components/PoChainsView';
import { ContainersView } from './components/ContainersView';
import { SuppliersView } from './components/SuppliersView';
import { ExportCacheView } from './components/ExportCacheView';
import { BalanceMappingsView } from './components/BalanceMappingsView';
import { ReceptionAuditView } from './components/ReceptionAuditView';
import { Tooltip } from './components/Tooltip';
import { DEFAULT_AUDIT_CONFIG, runAuditEngine } from './engine/auditEngine';
import { buildDemoRadarArrayBuffer } from './engine/demoWorkbook';
import { parseRadarArrayBuffer } from './engine/radarParser';
import { buildAllReceptionReconciliations } from './engine/receptionReconciler';
import {
  clearCachedWorkbook,
  computeSha256,
  loadCachedWorkbook,
  loadReceptionAudits,
  loadSupplierAliases,
  loadThemePreference,
  saveCachedWorkbook,
  saveReceptionAudits,
  saveSupplierAliases,
  saveThemePreference,
} from './engine/storage';
import { triggerFileDownload } from './engine/excelExporter';
import { downloadPortableHtml, isRunningPortableHtml } from './engine/portableExporter';
import {
  AuditConfig,
  ImportMetadata,
  ParsedRadarDataset,
  ReceptionAuditInput,
  SupplierAlias,
} from './types/radar';

interface LoadedSource {
  buffer: ArrayBuffer;
  fileName: string;
  fileSize: number;
  sha256: string;
  importedAt: string;
  isDemo: boolean;
}

const SECTION_TITLES: Record<ActiveSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Carga y Salud de Importación',
    subtitle: 'Ingesta Excel RADAR, clasificación de hojas, cuadre de totales y bitácora de saneamiento',
  },
  po_chains: {
    title: 'Cadenas de Saldos PO',
    subtitle: 'Reconciliación cronológica multi-año, detección de saldos estancados, polvo y rupturas de arrastre',
  },
  containers: {
    title: 'Explorador de Contenedores',
    subtitle: 'Bloques parseados (Formatos A, B y C), fechas logísticas, líneas de PO y costos prorrateados',
  },
  balance_mappings: {
    title: 'Mapeo Automático de Saldos entre Contenedores',
    subtitle: 'Traspasos de costo (USD) y unidades inferidos automáticamente al cruzar códigos PO y referencias CONT del RADAR',
  },
  reception_audit: {
    title: 'Conciliación de Recepción Física y Nota de Crédito',
    subtitle: 'Cierre OC vs Factura (rastreo en otro IMP o cancelación sin rastro) y faltante físico en bodega (bultos / Nota de Crédito)',
  },
  suppliers: {
    title: 'Proveedores y Alias (RADAR ↔ SAP)',
    subtitle: 'Resumen financiero por proveedor, detección difusa de typos y catálogo editable de equivalencias',
  },
  export_cache: {
    title: 'Exportación Agnóstica y Caché Local',
    subtitle: 'Libro Excel ejecutivo formateado, JSON canónico estructurado y almacenamiento IndexedDB',
  },
};

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [activeSection, setActiveSection] = useState<ActiveSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [source, setSource] = useState<LoadedSource | null>(null);
  const [parsed, setParsed] = useState<ParsedRadarDataset | null>(null);
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [auditConfig, setAuditConfig] = useState<AuditConfig>(DEFAULT_AUDIT_CONFIG);
  const [aliases, setAliases] = useState<SupplierAlias[]>(() => loadSupplierAliases());
  const [receptionAudits, setReceptionAudits] = useState<
    Record<string, ReceptionAuditInput>
  >(() => loadReceptionAudits());
  const [receptionTargetKey, setReceptionTargetKey] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isDownloadingPortable, setIsDownloadingPortable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const runningPortable = useMemo(() => isRunningPortableHtml(), []);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  const processBuffer = useCallback(
    async (
      buffer: ArrayBuffer,
      fileName: string,
      isDemo: boolean,
      explicitYears?: number[],
      existingHash?: string,
      existingImportedAt?: string,
      skipCacheSave = false
    ) => {
      setIsLoading(true);
      setError(null);
      setStatusNotice(null);

      try {
        const sha256 = existingHash ?? (await computeSha256(buffer));

        // Avoid redundant reprocessing if exact same file hash and no year override
        if (source && source.sha256 === sha256 && !explicitYears && !skipCacheSave) {
          setStatusNotice(
            `Archivo idéntico ya cargado (SHA-256 ${sha256.slice(0, 10)}). Se reutilizó el análisis actual.`
          );
          setIsLoading(false);
          return;
        }

        const knownSupplierNames = aliases.map((a) => a.radar_name);
        const dataset = parseRadarArrayBuffer(buffer, {
          selectedYears: explicitYears,
          knownSupplierNames,
        });

        if (dataset.available_years.length === 0) {
          setError(
            'El archivo no contiene hojas visibles con el formato "RADAR CONT YYYY" (ej. RADAR CONT 2026).'
          );
          setIsLoading(false);
          return;
        }

        const importedAt = existingImportedAt ?? new Date().toISOString();
        const nextSource: LoadedSource = {
          buffer,
          fileName,
          fileSize: buffer.byteLength,
          sha256,
          importedAt,
          isDemo,
        };

        setSource(nextSource);
        setParsed(dataset);
        setSelectedYears(dataset.selected_years);

        if (!skipCacheSave) {
          await saveCachedWorkbook({
            fileName,
            fileSize: buffer.byteLength,
            sha256,
            importedAt,
            isDemo,
            selectedYears: dataset.selected_years,
            buffer,
          });
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? `Error al procesar el archivo Excel: ${err.message}`
            : 'Error inesperado al leer el libro Excel.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [aliases, source]
  );

  // Auto-restore cached workbook from IndexedDB on initial mount
  useEffect(() => {
    let active = true;
    (async () => {
      const cached = await loadCachedWorkbook();
      if (!active || !cached || !cached.buffer) return;
      await processBuffer(
        cached.buffer,
        cached.fileName,
        cached.isDemo,
        cached.selectedYears,
        cached.sha256,
        cached.importedAt,
        true
      );
    })();
    return () => {
      active = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileSelected = async (file: File) => {
    const buffer = await file.arrayBuffer();
    await processBuffer(buffer, file.name, false);
  };

  const handleLoadDemo = async () => {
    const buffer = buildDemoRadarArrayBuffer();
    await processBuffer(buffer, 'RADAR 13 NOV 2026 (DEMO).xlsx', true);
  };

  const handleDownloadDemoXlsx = () => {
    const buffer = buildDemoRadarArrayBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    triggerFileDownload(blob, 'RADAR-13-NOV-2026-DEMO.xlsx');
  };

  const handleToggleYear = async (year: number) => {
    if (!source || !parsed) return;
    const isCurrentlySelected = selectedYears.includes(year);
    if (isCurrentlySelected && selectedYears.length === 1) return;

    const nextYears = isCurrentlySelected
      ? selectedYears.filter((y) => y !== year)
      : [...selectedYears, year].sort((a, b) => b - a);

    await processBuffer(
      source.buffer,
      source.fileName,
      source.isDemo,
      nextYears,
      source.sha256,
      source.importedAt,
      false
    );
  };

  const handleSaveAliases = (next: SupplierAlias[]) => {
    setAliases(next);
    saveSupplierAliases(next);
  };

  const handleSaveReceptionAudit = (input: ReceptionAuditInput) => {
    setReceptionAudits((prev) => {
      const next = { ...prev, [input.container_key]: input };
      saveReceptionAudits(next);
      return next;
    });
  };

  const handleDeleteReceptionAudit = (containerKey: string) => {
    setReceptionAudits((prev) => {
      const next = { ...prev };
      delete next[containerKey];
      saveReceptionAudits(next);
      return next;
    });
  };

  const handleOpenReceptionForContainer = (containerKey: string) => {
    setReceptionTargetKey(containerKey);
    setActiveSection('reception_audit');
  };

  const handleClearCache = async () => {
    await clearCachedWorkbook();
  };

  const handleDownloadPortableHeader = async () => {
    setIsDownloadingPortable(true);
    setStatusNotice(null);
    try {
      const res = await downloadPortableHtml();
      if (res.ok) {
        setStatusNotice(
          'HTML portable descargado (RADAR-Audit-Ledger-Portable.html). Ábrelo con doble clic en cualquier navegador Windows sin conexión.'
        );
      } else if (res.error) {
        setError(res.error);
      }
    } finally {
      setIsDownloadingPortable(false);
    }
  };

  const auditResult = useMemo(() => {
    if (!parsed || !source) return null;
    const metadata: ImportMetadata = {
      file_name: source.fileName,
      file_size: source.fileSize,
      sha256: source.sha256,
      imported_at: source.importedAt,
      is_demo: source.isDemo,
      sheets_discovered: parsed.sheets_discovered,
      available_years: parsed.available_years,
      selected_years: parsed.selected_years,
    };
    return runAuditEngine(parsed, metadata, auditConfig, aliases);
  }, [parsed, source, auditConfig, aliases]);

  const receptionReconciliations = useMemo(() => {
    if (!auditResult) return [];
    return buildAllReceptionReconciliations(auditResult, receptionAudits);
  }, [auditResult, receptionAudits]);

  const reconciledKeySet = useMemo(
    () => new Set(Object.keys(receptionAudits)),
    [receptionAudits]
  );

  const currentHeading = SECTION_TITLES[activeSection];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        audit={auditResult}
        receptionCount={receptionReconciliations.length}
        availableYears={parsed?.available_years ?? []}
        selectedYears={selectedYears}
        onToggleYear={handleToggleYear}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual top header bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú lateral"
              className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {currentHeading.title}
              </h1>
              <p className="hidden md:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {currentHeading.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {auditResult && (
              <span className="hidden md:inline font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {auditResult.metadata.selected_years.join(' + ')} · {auditResult.kpis.po_lines_count} líneas
              </span>
            )}
            <Tooltip
              content={
                runningPortable
                  ? 'Ya estás en el archivo HTML portable offline. Clic para guardar una copia limpia en blanco.'
                  : 'Descarga la aplicación completa empaquetada en un único archivo .html (100 % offline para Windows, sin Node.js ni Python).'
              }
            >
              <button
                type="button"
                disabled={isDownloadingPortable}
                onClick={handleDownloadPortableHeader}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <FileCode2 className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                <span>
                  {isDownloadingPortable
                    ? 'Empaquetando...'
                    : runningPortable
                      ? 'Copia HTML'
                      : 'HTML Portable'}
                </span>
              </button>
            </Tooltip>
            {!auditResult && (
              <button
                type="button"
                onClick={handleLoadDemo}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 whitespace-nowrap"
              >
                Cargar demo
              </button>
            )}
          </div>
        </header>

        {/* Main workspace viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {statusNotice && (
            <div className="mb-4 px-4 py-2.5 rounded-md border border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/40 text-xs text-sky-800 dark:text-sky-200">
              {statusNotice}
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              audit={auditResult}
              isLoading={isLoading}
              error={error}
              onFileSelected={handleFileSelected}
              onLoadDemo={handleLoadDemo}
              onDownloadDemoXlsx={handleDownloadDemoXlsx}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection !== 'dashboard' && activeSection !== 'export_cache' && !auditResult && (
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Aún no hay un libro RADAR cargado.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Sube tu archivo Excel desde la vista de Carga y Salud o inicia con el dataset de demostración para explorar esta sección.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveSection('dashboard')}
                  className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Ir a Carga y Salud
                </button>
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  Cargar dataset de demostración
                </button>
              </div>
            </section>
          )}

          {activeSection === 'po_chains' && auditResult && (
            <PoChainsView
              audit={auditResult}
              config={auditConfig}
              onChangeConfig={setAuditConfig}
            />
          )}

          {activeSection === 'containers' && auditResult && (
            <ContainersView
              audit={auditResult}
              reconciledKeys={reconciledKeySet}
              onOpenReceptionAudit={handleOpenReceptionForContainer}
            />
          )}

          {activeSection === 'balance_mappings' && auditResult && (
            <BalanceMappingsView audit={auditResult} />
          )}

          {activeSection === 'reception_audit' && auditResult && (
            <ReceptionAuditView
              audit={auditResult}
              savedAudits={receptionAudits}
              onSaveAudit={handleSaveReceptionAudit}
              onDeleteAudit={handleDeleteReceptionAudit}
              initialContainerKey={receptionTargetKey}
              onClearInitialContainer={() => setReceptionTargetKey(null)}
            />
          )}

          {activeSection === 'suppliers' && auditResult && (
            <SuppliersView
              audit={auditResult}
              aliases={aliases}
              onSaveAliases={handleSaveAliases}
            />
          )}

          {activeSection === 'export_cache' && (
            <ExportCacheView
              audit={auditResult}
              aliases={aliases}
              receptionReconciliations={receptionReconciliations}
              onClearCache={handleClearCache}
              onNavigateToDashboard={() => setActiveSection('dashboard')}
              onLoadDemo={handleLoadDemo}
            />
          )}
        </main>
      </div>
    </div>
  );
}
