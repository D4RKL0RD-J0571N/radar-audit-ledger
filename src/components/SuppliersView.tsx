import React, { useRef, useState } from 'react';
import { Download, GitMerge, Plus, Trash2, Upload } from 'lucide-react';
import { AuditedRadarResult, SupplierAlias } from '../types/radar';
import { cleanText } from '../engine/textUtils';
import { downloadJsonFile } from '../engine/excelExporter';
import { formatUsd } from '../utils/formatters';
import { InfoTooltip } from './Tooltip';

interface SuppliersViewProps {
  audit: AuditedRadarResult;
  aliases: SupplierAlias[];
  onSaveAliases: (next: SupplierAlias[]) => void;
}

export function SuppliersView({ audit, aliases, onSaveAliases }: SuppliersViewProps) {
  const [radarName, setRadarName] = useState('');
  const [sapName, setSapName] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const upsertAlias = (radar: string, sap: string, noteText?: string) => {
    const cleanRadar = cleanText(radar);
    const existingIdx = aliases.findIndex((a) => cleanText(a.radar_name) === cleanRadar);
    if (existingIdx >= 0) {
      const updated = [...aliases];
      updated[existingIdx] = {
        ...updated[existingIdx],
        radar_name: radar.trim(),
        sap_legal_name: sap.trim(),
        notes: noteText?.trim() ?? updated[existingIdx].notes,
      };
      onSaveAliases(updated);
    } else {
      onSaveAliases([
        ...aliases,
        {
          id: `alias-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          radar_name: radar.trim(),
          sap_legal_name: sap.trim(),
          notes: noteText?.trim() || undefined,
        },
      ]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!radarName.trim() || !sapName.trim()) {
      setFormError('Ingresa tanto el nombre en RADAR como la razón social SAP.');
      return;
    }
    setFormError(null);
    upsertAlias(radarName, sapName, notes);
    setRadarName('');
    setSapName('');
    setNotes('');
  };

  const handleDelete = (id: string) => {
    onSaveAliases(aliases.filter((a) => a.id !== id));
  };

  const handleMergeDuplicate = (variantName: string, canonicalName: string) => {
    // Check if canonicalName already maps to a SAP legal name
    const existing = aliases.find((a) => cleanText(a.radar_name) === cleanText(canonicalName));
    const targetSap = existing ? existing.sap_legal_name : canonicalName;
    upsertAlias(
      variantName,
      targetSap,
      `Unificado por similitud difusa con "${canonicalName}"`
    );
  };

  const handleExportAliases = () => {
    downloadJsonFile(aliases, 'radar-supplier-aliases.json');
  };

  const handleImportAliases = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        setImportFeedback('Formato inválido: se esperaba un arreglo JSON de alias.');
        return;
      }
      const valid: SupplierAlias[] = parsed
        .filter((item) => item && typeof item.radar_name === 'string' && typeof item.sap_legal_name === 'string')
        .map((item, idx) => ({
          id: typeof item.id === 'string' ? item.id : `imported-${Date.now()}-${idx}`,
          radar_name: item.radar_name.trim(),
          sap_legal_name: item.sap_legal_name.trim(),
          notes: typeof item.notes === 'string' ? item.notes : undefined,
        }));
      if (valid.length === 0) {
        setImportFeedback('No se encontraron equivalencias válidas en el archivo.');
        return;
      }
      onSaveAliases(valid);
      setImportFeedback(`Se importaron ${valid.length} equivalencias RADAR ↔ SAP.`);
    } catch {
      setImportFeedback('No se pudo leer el archivo JSON de alias.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Fuzzy duplicate / typo detector */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <span>Detector de posibles duplicados y errores tipográficos (Similitud &ge; 85 %)</span>
            <InfoTooltip
              label="Cómo funciona el detector difuso"
              content="Evalúa pares de proveedores del RADAR combinando distancia de edición Levenshtein y similitud Jaro-Winkler. Detecta variaciones de puntuación, espacios o typos (ej. L.T.D. vs LTD) con similitud igual o superior al 85 %."
            />
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Compara nombres de proveedor del RADAR mediante distancia Levenshtein y Jaro-Winkler para unificar variantes en el catálogo de alias.
          </p>
        </div>

        {audit.duplicate_suppliers.length === 0 ? (
          <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
            No se detectaron variantes tipográficas con similitud mayor o igual a 85 %.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {audit.duplicate_suppliers.map((dup) => {
              const alreadyMapped = aliases.some(
                (a) => cleanText(a.radar_name) === cleanText(dup.name_b)
              );
              return (
                <div
                  key={dup.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {dup.name_a}
                      </span>
                      <span className="text-slate-400">({dup.count_a} lín.)</span>
                      <span className="text-slate-400">↔</span>
                      <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                        {dup.name_b}
                      </span>
                      <span className="text-slate-400">({dup.count_b} lín.)</span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Similitud: {(dup.similarity * 100).toFixed(1)} %
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleMergeDuplicate(dup.name_b, dup.name_a)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    <span>{alreadyMapped ? 'Actualizar fusión alias' : `Fusionar "${dup.name_b}" → "${dup.name_a}"`}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Supplier Financial Summary */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Resumen financiero por proveedor ({audit.supplier_summaries.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Consolidado de facturación, saldos reales abiertos y equivalencia fiscal SAP.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2.5 px-4 font-semibold">Proveedor RADAR</th>
                <th className="py-2.5 px-3 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <span>Razón Social SAP</span>
                    <InfoTooltip
                      label="Equivalencia fiscal SAP"
                      content="Nombre legal del proveedor usado en SAP y facturas comerciales. Permite conciliar nombres comerciales abreviados del RADAR contra el ERP."
                    />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">Líneas</th>
                <th className="py-2.5 px-3 font-semibold text-right">POs Abiertos</th>
                <th className="py-2.5 px-3 font-semibold text-right">Facturado USD</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <span>Saldo Abierto Real</span>
                    <InfoTooltip
                      label="Saldo Abierto Real por proveedor"
                      content="Suma del saldo pendiente real de las cadenas PO abiertas de este proveedor que superan el umbral de polvo financiero."
                    />
                  </span>
                </th>
                <th className="py-2.5 px-4 font-semibold text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {audit.supplier_summaries.map((sup) => (
                <tr key={sup.supplier_raw} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {sup.supplier_raw}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    {sup.has_alias ? (
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {sup.sap_legal_name}
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">Sin mapeo SAP</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                    {sup.line_count}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                    {sup.open_po_count}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                    {formatUsd(sup.total_monto_fact_usd)}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono tabular-nums text-right font-semibold ${
                      sup.open_real_balance_usd > 0
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {formatUsd(sup.open_real_balance_usd)}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setRadarName(sup.supplier_raw);
                        setSapName(sup.has_alias ? sup.sap_legal_name : '');
                      }}
                      className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline"
                    >
                      {sup.has_alias ? 'Editar alias' : 'Asignar SAP'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Editable RADAR <-> SAP Alias Catalog */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Catálogo editable de alias RADAR ↔ SAP ({aliases.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Persistido localmente en el navegador. Se incluye automáticamente en las exportaciones JSON y Excel.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".json"
              onChange={handleImportAliases}
              className="sr-only"
              aria-label="Importar catálogo de alias JSON"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importar JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportAliases}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
          </div>
        </div>

        {/* Add / Update Alias Form */}
        <form onSubmit={handleSubmit} className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="alias-radar-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nombre comercial en RADAR
              </label>
              <input
                id="alias-radar-name"
                type="text"
                value={radarName}
                onChange={(e) => setRadarName(e.target.value)}
                placeholder="Ej. MINAYA UNITRADE L.T.D."
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="alias-sap-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Razón Social SAP / Facturas
              </label>
              <input
                id="alias-sap-name"
                type="text"
                value={sapName}
                onChange={(e) => setSapName(e.target.value)}
                placeholder="Ej. NINGBO LATAM INTERNATIONAL TRADE CO.,LTD"
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="alias-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nota opcional
              </label>
              <div className="flex gap-2">
                <input
                  id="alias-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Broker / filial..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Guardar alias</span>
                </button>
              </div>
            </div>
          </div>
          {formError && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {formError}
            </p>
          )}
          {importFeedback && (
            <p className="text-xs text-sky-700 dark:text-sky-400">{importFeedback}</p>
          )}
        </form>

        {/* Aliases Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                <th className="py-2 px-4 font-semibold">Nombre RADAR</th>
                <th className="py-2 px-3 font-semibold">Razón Social SAP</th>
                <th className="py-2 px-3 font-semibold">Notas</th>
                <th className="py-2 px-4 font-semibold text-right">Eliminar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {aliases.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100">
                    {a.radar_name}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-medium text-emerald-700 dark:text-emerald-400">
                    {a.sap_legal_name}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                    {a.notes ?? '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(a.id)}
                      aria-label={`Eliminar alias ${a.radar_name}`}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
