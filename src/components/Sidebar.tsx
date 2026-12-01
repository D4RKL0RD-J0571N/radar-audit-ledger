import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Box,
  ClipboardCheck,
  Download,
  GitBranch,
  Moon,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AuditedRadarResult } from '../types/radar';

export type ActiveSection =
  | 'dashboard'
  | 'po_chains'
  | 'balance_mappings'
  | 'reception_audit'
  | 'containers'
  | 'suppliers'
  | 'export_cache';

interface SidebarProps {
  activeSection: ActiveSection;
  onSelectSection: (section: ActiveSection) => void;
  audit: AuditedRadarResult | null;
  receptionCount?: number;
  availableYears: number[];
  selectedYears: number[];
  onToggleYear: (year: number) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: ActiveSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Carga y Salud', icon: Activity },
  { id: 'po_chains', label: 'Cadenas PO', icon: GitBranch },
  { id: 'balance_mappings', label: 'Mapeo de Saldos', icon: ArrowLeftRight },
  { id: 'reception_audit', label: 'Recepción y NC', icon: ClipboardCheck },
  { id: 'containers', label: 'Contenedores', icon: Box },
  { id: 'suppliers', label: 'Proveedores y Alias', icon: Users },
  { id: 'export_cache', label: 'Exportación y Caché', icon: Download },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  audit,
  receptionCount = 0,
  availableYears,
  selectedYears,
  onToggleYear,
  theme,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const getCountForSection = (id: ActiveSection): string | null => {
    if (!audit) return null;
    switch (id) {
      case 'dashboard':
        return audit.kpis.parse_warnings_count > 0
          ? String(audit.kpis.parse_warnings_count)
          : null;
      case 'po_chains':
        return String(audit.kpis.open_real_balances_count);
      case 'balance_mappings':
        return String(audit.kpis.mapped_balances_count);
      case 'reception_audit':
        return receptionCount > 0 ? String(receptionCount) : null;
      case 'containers':
        return String(audit.kpis.containers_count);
      case 'suppliers':
        return String(audit.supplier_summaries.length);
      default:
        return null;
    }
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          RADAR Audit &amp; Ledger
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Cerrar menú lateral"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Secciones principales" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count = getCountForSection(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-sky-500/15 dark:text-sky-300 dark:ring-1 dark:ring-sky-500/30'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count !== null && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive
                      ? 'text-slate-300 dark:text-sky-300'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}

        {/* Multi-year selector when a workbook is loaded */}
        {availableYears.length > 0 && (
          <div className="pt-6 mt-6 border-t border-slate-200 dark:border-slate-800 px-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
              Hojas RADAR por año
            </p>
            <div className="space-y-1.5">
              {availableYears.map((year) => {
                const checked = selectedYears.includes(year);
                const disableUncheck = checked && selectedYears.length === 1;
                return (
                  <label
                    key={year}
                    className={`flex items-center justify-between py-1 px-1.5 rounded text-xs cursor-pointer select-none ${
                      disableUncheck
                        ? 'opacity-70 cursor-not-allowed'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disableUncheck}
                        onChange={() => onToggleYear(year)}
                        className="rounded border-slate-300 dark:border-slate-700 text-slate-900 dark:text-sky-400 focus:ring-sky-500"
                      />
                      <span>RADAR CONT {year}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {checked ? 'Activo' : 'Inactivo'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Footer controls: active file summary + theme switch */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        {audit && (
          <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
            <p className="font-medium text-slate-700 dark:text-slate-300 truncate" title={audit.metadata.file_name}>
              {audit.metadata.file_name}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              SHA {audit.metadata.sha256.slice(0, 10)} · {audit.metadata.selected_years.join('+')}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5" />
              <span>Cambiar a modo claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" />
              <span>Cambiar a modo oscuro</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
