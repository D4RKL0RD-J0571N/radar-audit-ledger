import * as XLSX from 'xlsx';
import {
  BlockFormat,
  ComputedStatus,
  ContainerBlock,
  LogisticsCosts,
  ParsedRadarDataset,
  ParseWarning,
  PoLine,
  SheetInfo,
  WarningCode,
  WarningSeverity,
} from '../types/radar';
import {
  cleanText,
  formatImportCode,
  normalizePo,
  parseContainerIds,
  parseExcelDate,
  parseNumber,
  parseRefContainer,
  recoverCbmFromCell,
  round2,
  trimCell,
} from './textUtils';

const RADAR_SHEET_REGEX = /^RADAR\s+CONT\s+(\d{4})$/i;

const IGNORED_SHEET_PATTERNS = [
  /^formato$/i,
  /^radar\s+muestras$/i,
  /^contrato\s+juguetes\s+market$/i,
  /^hoja\d*(\s*\(\d+\))?$/i,
  /^sheet\d*$/i,
];

const KNOWN_CATEGORIES = new Set([
  'jugueteria',
  'juguetes',
  'escolar',
  'papeleria',
  'libreria',
  'hogar',
  'navidad',
  'verano',
  'halloween',
  'decoracion',
  'ferreteria',
  'electronica',
  'tecnologia',
  'textil',
  'calzado',
  'deportes',
  'belleza',
  'cocina',
  'bazar',
  'fiesta',
  'piñateria',
  'pinateria',
  'regalos',
  'mascotas',
  'oficina',
  'limpieza',
  'bebe',
  'accesorios',
  'jardin',
  'iluminacion',
  'camping',
  'playa',
  'organizacion',
  'plasticos',
  'vidrieria',
  'ceramica',
]);

const SUPPLIER_LEGAL_HINT =
  /\b(co\.?,?\s*l\.?t\.?e?d\.?|ltd\.?|inc\.?|corp\.?|s\.?a\.?|trading|trdg|unitrade|imp\.?|exp\.?|international|intl|industrial|ind\.?|group|enterprise|enterprises|manufactur|factory|hk|ningbo|yiwu|shenzhen|shanghai|guangzhou|xiamen)\b/i;

function looksLikeSupplier(text: string, knownSuppliers: Set<string>): boolean {
  const cleaned = cleanText(text);
  if (!cleaned) return false;
  if (knownSuppliers.has(cleaned)) return true;
  return SUPPLIER_LEGAL_HINT.test(text);
}

function looksLikeCategory(text: string, knownCategories: Set<string>): boolean {
  const cleaned = cleanText(text);
  if (!cleaned) return false;
  if (KNOWN_CATEGORIES.has(cleaned) || knownCategories.has(cleaned)) return true;
  return false;
}

function emptyCosts(): LogisticsCosts {
  return {
    inland_freight: 0,
    gtos_orig: 0,
    freight: 0,
    bodegaje: 0,
    cedi: 0,
    ag: 0,
  };
}

function extractCosts(row: unknown[]): LogisticsCosts {
  return {
    inland_freight: round2(parseNumber(row[14]) ?? 0),
    gtos_orig: round2(parseNumber(row[15]) ?? 0),
    freight: round2(parseNumber(row[16]) ?? 0),
    bodegaje: round2(parseNumber(row[17]) ?? 0),
    cedi: round2(parseNumber(row[18]) ?? 0),
    ag: round2(parseNumber(row[19]) ?? 0),
  };
}

function isRowEmpty(row: unknown[] | undefined): boolean {
  if (!row || row.length === 0) return true;
  return row.every((cell) => cell === null || cell === undefined || trimCell(cell) === '');
}

export interface ParseRadarOptions {
  selectedYears?: number[];
  knownSupplierNames?: string[];
}

export function inspectWorkbookSheets(
  workbook: XLSX.WorkBook,
  explicitSelectedYears?: number[]
): {
  sheets: SheetInfo[];
  availableYears: number[];
  selectedYears: number[];
} {
  const wbSheetsMeta = workbook.Workbook?.Sheets ?? [];
  const rawInfos: SheetInfo[] = workbook.SheetNames.map((name, idx) => {
    const meta = wbSheetsMeta[idx];
    // Hidden === 0 or undefined means visible; 1 = hidden, 2 = very hidden
    const hidden = Boolean(meta && typeof meta.Hidden === 'number' && meta.Hidden !== 0);
    const trimmedName = name.trim();
    const isIgnoredAux = IGNORED_SHEET_PATTERNS.some((re) => re.test(trimmedName));
    const match = trimmedName.match(RADAR_SHEET_REGEX);
    const year = match ? parseInt(match[1], 10) : null;

    if (hidden) {
      return {
        name,
        year,
        hidden: true,
        eligible: false,
        selected: false,
        reason: 'Hoja oculta en el libro Excel',
      };
    }
    if (isIgnoredAux) {
      return {
        name,
        year: null,
        hidden: false,
        eligible: false,
        selected: false,
        reason: 'Hoja auxiliar o plantilla ignorada',
      };
    }
    if (year === null) {
      return {
        name,
        year: null,
        hidden: false,
        eligible: false,
        selected: false,
        reason: 'No coincide con patrón RADAR CONT YYYY',
      };
    }

    return {
      name,
      year,
      hidden: false,
      eligible: true,
      selected: false,
    };
  });

  const availableYears = Array.from(
    new Set(rawInfos.filter((s) => s.eligible && s.year !== null).map((s) => s.year as number))
  ).sort((a, b) => b - a);

  let selectedYears: number[];
  if (explicitSelectedYears && explicitSelectedYears.length > 0) {
    selectedYears = explicitSelectedYears
      .filter((y) => availableYears.includes(y))
      .sort((a, b) => b - a);
  } else if (availableYears.length > 0) {
    const maxYear = availableYears[0];
    selectedYears = availableYears.filter((y) => y === maxYear || y === maxYear - 1);
  } else {
    selectedYears = [];
  }

  const sheets = rawInfos.map((info) => ({
    ...info,
    selected: info.eligible && info.year !== null && selectedYears.includes(info.year),
  }));

  return { sheets, availableYears, selectedYears };
}

export function parseRadarWorkbook(
  workbook: XLSX.WorkBook,
  options: ParseRadarOptions = {}
): ParsedRadarDataset {
  const { sheets, availableYears, selectedYears } = inspectWorkbookSheets(
    workbook,
    options.selectedYears
  );

  const containers: ContainerBlock[] = [];
  const po_lines: PoLine[] = [];
  const parse_warnings: ParseWarning[] = [];
  let warningCounter = 0;

  const pushWarning = (
    code: WarningCode,
    severity: WarningSeverity,
    year: number,
    sheet_name: string,
    row_index: number,
    message: string,
    extra?: {
      container_key?: string;
      container_code?: string;
      po_norm?: string;
      raw_value?: string;
      repaired_value?: string;
    }
  ) => {
    warningCounter += 1;
    parse_warnings.push({
      id: `W-${String(warningCounter).padStart(4, '0')}`,
      code,
      severity,
      year,
      sheet_name,
      row_index,
      message,
      ...extra,
    });
  };

  const knownSuppliers = new Set<string>(
    (options.knownSupplierNames ?? []).map((s) => cleanText(s)).filter(Boolean)
  );
  const knownCategories = new Set<string>(KNOWN_CATEGORIES);

  // Process sheets chronologically ascending (e.g. 2025 then 2026) so knownSuppliers builds up naturally
  const sheetsToProcess = sheets
    .filter((s) => s.selected && s.year !== null)
    .sort((a, b) => (a.year as number) - (b.year as number));

  // Pre-scan obvious supplier separator rows across selected sheets to help detect column shift
  const sheetRowsMap = new Map<string, unknown[][]>();
  for (const sheetInfo of sheetsToProcess) {
    const ws = workbook.Sheets[sheetInfo.name];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    });
    sheetRowsMap.set(sheetInfo.name, rows);

    for (const row of rows) {
      if (!row) continue;
      const colB = trimCell(row[1]);
      const colE = parseNumber(row[4]);
      const colF = trimCell(row[5]);
      const colJ = parseNumber(row[9]);
      const colK = parseNumber(row[10]);
      if (colB && colE === null && !colF && colJ === null && colK === null) {
        const cl = cleanText(colB);
        if (cl && cl !== 'cbm' && !cl.startsWith('eta') && cl.length > 3) {
          knownSuppliers.add(cl);
        }
      }
    }
  }

  for (const sheetInfo of sheetsToProcess) {
    const year = sheetInfo.year as number;
    const sheetName = sheetInfo.name;
    const rows = sheetRowsMap.get(sheetName) ?? [];

    // Locate all sub-header rows: clean(Col_D) === "bultos" && clean(Col_F) === "po"
    const subHeaderIndices: number[] = [];
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      if (cleanText(row[3]) === 'bultos' && cleanText(row[5]) === 'po') {
        subHeaderIndices.push(r);
      }
    }

    for (let bIdx = 0; bIdx < subHeaderIndices.length; bIdx++) {
      const sh_i = subHeaderIndices[bIdx];
      const next_sh_i = bIdx + 1 < subHeaderIndices.length ? subHeaderIndices[bIdx + 1] : rows.length;
      const subRow = rows[sh_i] ?? [];
      const topRow = sh_i > 0 ? rows[sh_i - 1] ?? [] : [];

      const has_top = sh_i > 0 && cleanText(topRow[9]) === 'pedido';

      let block_format: BlockFormat;
      let containerType = '';
      let cbmCell: unknown = null;
      let fechaAperturaCell: unknown = null;
      let contIdCell: unknown = null;
      let headerUnidadesCell: unknown = null;

      if (!has_top) {
        // Format C (single row header, e.g. Cont. 38)
        block_format = 'C';
        containerType = trimCell(subRow[0]).toUpperCase();
        cbmCell = subRow[1];
        fechaAperturaCell = subRow[7];
        contIdCell = subRow[8];
        headerUnidadesCell = subRow[4];
      } else {
        const topColIClean = cleanText(topRow[8]);
        const topColHClean = cleanText(topRow[7]);
        const isFormatA =
          topColIClean.includes('cont') || topColHClean.includes('fecha apertura');

        if (isFormatA) {
          block_format = 'A';
          containerType = trimCell(subRow[0] ?? topRow[0]).toUpperCase();
          cbmCell = subRow[1] !== null && subRow[1] !== undefined && trimCell(subRow[1]) !== ''
            ? subRow[1]
            : topRow[1];
          fechaAperturaCell = subRow[7];
          contIdCell = subRow[8];
          headerUnidadesCell = parseNumber(topRow[4]) ?? parseNumber(subRow[4]);
        } else {
          block_format = 'B';
          containerType = trimCell(topRow[0] ?? subRow[0]).toUpperCase();
          cbmCell = topRow[1] !== null && topRow[1] !== undefined && trimCell(topRow[1]) !== ''
            ? topRow[1]
            : subRow[1];
          fechaAperturaCell = topRow[7];
          contIdCell = topRow[8];
          headerUnidadesCell = parseNumber(topRow[4]);
        }
      }

      const { containerIdRaw, containerNumbers } = parseContainerIds(contIdCell);
      const effectiveIdRaw = containerIdRaw || `ROW-${sh_i + 1}`;
      const containerKey = `${year}:${effectiveIdRaw}`;
      const containerCode = formatImportCode(effectiveIdRaw);
      const isMultiContainer = containerNumbers.length > 1;

      const cbmParsed = recoverCbmFromCell(cbmCell);
      if (cbmParsed.recoveredFromDate) {
        pushWarning(
          'CBM_DATE_SERIAL_RECOVERED',
          'WARNING',
          year,
          sheetName,
          (block_format === 'B' ? sh_i : sh_i + 1),
          `CBM almacenado como fecha de Excel año 1900 (${cbmParsed.rawDateStr}) recuperado automáticamente a ${cbmParsed.cbm} CBM.`,
          {
            container_key: containerKey,
            container_code: containerCode,
            raw_value: cbmParsed.rawDateStr,
            repaired_value: String(cbmParsed.cbm),
          }
        );
      }

      if (isMultiContainer) {
        pushWarning(
          'MULTI_CONTAINER_BLOCK',
          'INFO',
          year,
          sheetName,
          sh_i + 1,
          `Bloque multi-contenedor detectado (${containerCode}, ${containerNumbers.length} contenedores, tipo ${containerType || 'N/D'}).`,
          { container_key: containerKey, container_code: containerCode, raw_value: effectiveIdRaw }
        );
      }

      const fechaApertura = parseExcelDate(fechaAperturaCell);
      const declaredUnidades =
        headerUnidadesCell !== null && typeof headerUnidadesCell === 'number'
          ? round2(headerUnidadesCell)
          : parseNumber(headerUnidadesCell);

      // Locate footer: first row after sh_i (before next block's top row) where clean(Col_A) === "etd"
      let etd_i = -1;
      const searchEnd = Math.min(next_sh_i, rows.length);
      for (let r = sh_i + 1; r < searchEnd; r++) {
        const row = rows[r];
        if (row && cleanText(row[0]) === 'etd') {
          etd_i = r;
          break;
        }
      }

      let etd: string | null = null;
      let etaNaviera: string | null = null;
      let ttNav: number | null = null;
      let etaPromedio: string | null = null;
      let ttProm: number | null = null;
      let fechaProyeccionPagos: string | null = null;
      let freightFooterUsd: number | null = null;
      let declaredMontoFactUsd: number | null = null;
      let declaredDifUsd: number | null = null;
      let declaredCbmFooter: number | null = null;
      let footerCosts: LogisticsCosts = emptyCosts();

      if (etd_i !== -1 && etd_i + 1 < rows.length) {
        const fRow = rows[etd_i + 1] ?? [];
        etd = parseExcelDate(fRow[0]);
        etaNaviera = parseExcelDate(fRow[1]);
        ttNav = parseNumber(fRow[2]);
        etaPromedio = parseExcelDate(fRow[3]);
        ttProm = parseNumber(fRow[4]);
        fechaProyeccionPagos = parseExcelDate(fRow[5]);
        freightFooterUsd = parseNumber(fRow[7]);
        declaredMontoFactUsd = parseNumber(fRow[10]);
        declaredDifUsd = parseNumber(fRow[11]);
        declaredCbmFooter = parseNumber(fRow[13]);
        footerCosts = extractCosts(fRow);
      } else {
        pushWarning(
          'BLOCK_FOOTER_MISSING',
          'ERROR',
          year,
          sheetName,
          sh_i + 1,
          `No se encontró fila de pie 'ETD' para el bloque ${containerCode}.`,
          { container_key: containerKey, container_code: containerCode }
        );
      }

      // Parse body rows from sh_i + 1 up to (etd_i !== -1 ? etd_i : next_sh_i - 1)
      const bodyEnd = etd_i !== -1 ? etd_i : Math.max(sh_i + 1, next_sh_i - 1);
      let currentSeason = '';
      let currentSupplier = '';
      let declaredBultos: number | null = null;
      const blockLines: PoLine[] = [];

      for (let r = sh_i + 1; r < bodyEnd; r++) {
        const row = rows[r];
        if (isRowEmpty(row)) continue;

        const excelRowNum = r + 1;
        const colA = trimCell(row[0]);
        const colB = trimCell(row[1]);
        const colC = trimCell(row[2]);
        const colDNum = parseNumber(row[3]);
        const colENum = parseNumber(row[4]);
        const colFStr = trimCell(row[5]);
        const colGStr = trimCell(row[6]);
        const colHNum = parseNumber(row[7]);
        const colIStr = trimCell(row[8]);
        const colJNum = parseNumber(row[9]);
        const colKNum = parseNumber(row[10]);
        const colLNum = parseNumber(row[11]);
        const colNNum = parseNumber(row[13]);

        // 1. Subtotal de bultos: only Col D contains a number, other meaningful columns empty
        const otherColsEmpty =
          !colA &&
          !colB &&
          !colC &&
          colENum === null &&
          !colFStr &&
          !colGStr &&
          colJNum === null &&
          colKNum === null;

        if (otherColsEmpty && colDNum !== null) {
          declaredBultos = round2(colDNum);
          continue;
        }

        // 2. Separador de grupo (Temporada / Proveedor):
        // PO, und, Pedido (Col J), Fact (Col K) empty while Col A and/or Col B have text.
        // May come merged with a number in Col D (e.g. Cont. 140), so do NOT require Col D empty!
        const isGroupSeparator =
          !colFStr &&
          colENum === null &&
          colJNum === null &&
          colKNum === null &&
          (Boolean(colA) || Boolean(colB)) &&
          !colC;

        if (isGroupSeparator) {
          if (colA) currentSeason = colA;
          if (colB) {
            currentSupplier = colB;
            knownSuppliers.add(cleanText(colB));
          }
          if (colDNum !== null && declaredBultos === null) {
            declaredBultos = round2(colDNum);
          }
          continue;
        }

        // 3. Ghost template row:
        // Discard rows where PO, und, bultos, pedido_usd, monto_fact_usd are all null or 0
        const hasPo = Boolean(colFStr);
        const hasUnits = colENum !== null && Math.abs(colENum) > 0;
        const hasBultos = colDNum !== null && Math.abs(colDNum) > 0;
        const hasPedido = colJNum !== null && Math.abs(colJNum) > 0;
        const hasFact = colKNum !== null && Math.abs(colKNum) > 0;

        if (!hasPo && !hasUnits && !hasBultos && !hasPedido && !hasFact) {
          // Only emit warning if row had orphan status/balance/text (classic ghost template row)
          if (colGStr || colHNum !== null || colIStr || colLNum !== null || colC) {
            pushWarning(
              'GHOST_ROW_SKIPPED',
              'INFO',
              year,
              sheetName,
              excelRowNum,
              `Fila fantasma de plantilla descartada (PO, unidades, bultos, pedido y facturado vacíos o cero; Col G="${colGStr}", Col H=${colHNum ?? 'vacío'}).`,
              { container_key: containerKey, container_code: containerCode, raw_value: colGStr || String(colHNum ?? '') }
            );
          }
          continue;
        }

        // 4. Horizontal column shift repair:
        // If current_supplier is empty and Col C is a known category while Col B looks like a known supplier
        let effectiveSupplier = currentSupplier;
        let effectiveCategory = colB;
        let effectiveInvoiceOrLine = colC;

        if (
          !effectiveSupplier &&
          colB &&
          colC &&
          looksLikeCategory(colC, knownCategories) &&
          looksLikeSupplier(colB, knownSuppliers)
        ) {
          effectiveSupplier = colB;
          effectiveCategory = colC;
          effectiveInvoiceOrLine = '';
          currentSupplier = colB;
          knownSuppliers.add(cleanText(colB));
          pushWarning(
            'COLUMN_SHIFT_REPAIRED',
            'WARNING',
            year,
            sheetName,
            excelRowNum,
            `Corrimiento horizontal reparado: Proveedor="${colB}" (Col B) y Categoría="${colC}" (Col C).`,
            {
              container_key: containerKey,
              container_code: containerCode,
              raw_value: `B=${colB} | C=${colC}`,
              repaired_value: `supplier=${colB}, category=${colC}`,
            }
          );
        } else if (effectiveCategory) {
          knownCategories.add(cleanText(effectiveCategory));
        }

        // 5. PO Hygiene
        const poNorm = normalizePo(colFStr);
        if (!poNorm && (hasPedido || hasFact || hasUnits)) {
          pushWarning(
            'MISSING_PO',
            'ERROR',
            year,
            sheetName,
            excelRowNum,
            `Línea con monto/unidades (${colENum ?? 0} und, Fact $${round2(colKNum ?? 0)}) sin código PO.`,
            { container_key: containerKey, container_code: containerCode }
          );
        }

        // 6. Status & Dif recomputation
        const pedidoUsd = round2(colJNum ?? 0);
        const montoFactUsd = round2(colKNum ?? 0);
        const difUsdComputed = round2(montoFactUsd - pedidoUsd);
        const estadoComputed: ComputedStatus = difUsdComputed < -0.01 ? 'SALDO' : 'CERRADO';
        const remainingBalanceUsd = difUsdComputed < -0.01 ? round2(Math.abs(difUsdComputed)) : 0;

        const rawStatusClean = cleanText(colGStr).toUpperCase();
        const isRawNumeric = typeof row[6] === 'number' || /^\d+([.,]\d+)?$/.test(colGStr);
        const rawNormalizedStatus =
          rawStatusClean === 'SALDO' || rawStatusClean === 'CERRADO' ? rawStatusClean : '';

        if (!rawNormalizedStatus || isRawNumeric || rawNormalizedStatus !== estadoComputed) {
          pushWarning(
            'STATUS_MISMATCH',
            'WARNING',
            year,
            sheetName,
            excelRowNum,
            `Estado en Col G ("${colGStr || 'vacío'}") difiere del cálculo financiero (Dif=${difUsdComputed.toFixed(2)} USD -> ${estadoComputed}).`,
            {
              container_key: containerKey,
              container_code: containerCode,
              po_norm: poNorm || undefined,
              raw_value: colGStr || '(vacío)',
              repaired_value: estadoComputed,
            }
          );
        }

        const line: PoLine = {
          line_key: `${year}:${excelRowNum}`,
          year,
          sheet_name: sheetName,
          row_index: excelRowNum,
          container_key: containerKey,
          container_code: containerCode,
          container_id_raw: effectiveIdRaw,
          container_numbers: containerNumbers,
          etd,
          fecha_apertura: fechaApertura,
          season: currentSeason || 'SIN TEMPORADA',
          supplier_raw: effectiveSupplier || 'SIN PROVEEDOR',
          notes: colA,
          category: effectiveCategory,
          invoice_or_line: effectiveInvoiceOrLine,
          bultos: round2(colDNum ?? 0),
          unidades: round2(colENum ?? 0),
          po_raw: colFStr,
          po_norm: poNorm || `SIN-PO-${year}-${excelRowNum}`,
          estado_raw: colGStr,
          saldo_raw_usd: colHNum !== null ? round2(colHNum) : null,
          ref_container_raw: colIStr,
          ref_container_numbers: parseRefContainer(colIStr),
          pedido_usd: pedidoUsd,
          monto_fact_usd: montoFactUsd,
          dif_raw_usd: colLNum !== null ? round2(colLNum) : null,
          dif_usd_computed: difUsdComputed,
          estado_computed: estadoComputed,
          remaining_balance_usd: remainingBalanceUsd,
          cbm: round2(colNNum ?? 0),
          costs: extractCosts(row),
        };

        blockLines.push(line);
        po_lines.push(line);
      }

      // Compute container totals vs declared header/footer totals
      const computedUnidades = round2(blockLines.reduce((acc, l) => acc + l.unidades, 0));
      const computedBultos = round2(blockLines.reduce((acc, l) => acc + l.bultos, 0));
      const computedPedidoUsd = round2(blockLines.reduce((acc, l) => acc + l.pedido_usd, 0));
      const computedMontoFactUsd = round2(blockLines.reduce((acc, l) => acc + l.monto_fact_usd, 0));
      const computedDifUsd = round2(blockLines.reduce((acc, l) => acc + l.dif_usd_computed, 0));
      const computedCbm = round2(blockLines.reduce((acc, l) => acc + l.cbm, 0));

      const unidadesDiff =
        declaredUnidades !== null ? round2(computedUnidades - declaredUnidades) : null;
      const bultosDiff =
        declaredBultos !== null ? round2(computedBultos - declaredBultos) : null;
      const montoFactDiff =
        declaredMontoFactUsd !== null
          ? round2(computedMontoFactUsd - declaredMontoFactUsd)
          : null;

      const discrepancyReasons: string[] = [];
      if (unidadesDiff !== null && Math.abs(unidadesDiff) > 0.01) {
        discrepancyReasons.push(
          `Unidades: suma ${computedUnidades} vs encabezado ${declaredUnidades} (Δ ${unidadesDiff > 0 ? '+' : ''}${unidadesDiff})`
        );
      }
      if (bultosDiff !== null && Math.abs(bultosDiff) > 0.01) {
        discrepancyReasons.push(
          `Bultos: suma ${computedBultos} vs subtotal ${declaredBultos} (Δ ${bultosDiff > 0 ? '+' : ''}${bultosDiff})`
        );
      }
      if (montoFactDiff !== null && Math.abs(montoFactDiff) > 0.01) {
        const fmtUsd = (n: number) =>
          `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        discrepancyReasons.push(
          `Monto Fact: suma ${fmtUsd(computedMontoFactUsd)} vs pie ${fmtUsd(declaredMontoFactUsd ?? 0)} (Δ ${montoFactDiff > 0 ? '+' : '-'}${fmtUsd(Math.abs(montoFactDiff))})`
        );
      }

      if (discrepancyReasons.length > 0) {
        pushWarning(
          'CONTAINER_TOTAL_MISMATCH',
          'ERROR',
          year,
          sheetName,
          sh_i + 1,
          `Descuadre de totales en contenedor ${containerCode}: ${discrepancyReasons.join('; ')}.`,
          { container_key: containerKey, container_code: containerCode }
        );
      }

      containers.push({
        container_key: containerKey,
        container_code: containerCode,
        year,
        sheet_name: sheetName,
        block_format,
        header_row_index: sh_i + 1,
        footer_row_index: etd_i !== -1 ? etd_i + 2 : null,
        container_id_raw: effectiveIdRaw,
        container_numbers: containerNumbers,
        is_multi_container: isMultiContainer,
        container_type: containerType || 'N/D',
        cbm_header: cbmParsed.cbm,
        fecha_apertura: fechaApertura,
        declared_unidades: declaredUnidades,
        declared_bultos: declaredBultos,
        etd,
        eta_naviera: etaNaviera,
        tt_nav: ttNav,
        eta_promedio: etaPromedio,
        tt_prom: ttProm,
        fecha_proyeccion_pagos: fechaProyeccionPagos,
        freight_footer_usd: freightFooterUsd !== null ? round2(freightFooterUsd) : null,
        declared_monto_fact_usd:
          declaredMontoFactUsd !== null ? round2(declaredMontoFactUsd) : null,
        declared_dif_usd: declaredDifUsd !== null ? round2(declaredDifUsd) : null,
        declared_cbm_footer: declaredCbmFooter !== null ? round2(declaredCbmFooter) : null,
        footer_costs: footerCosts,
        line_count: blockLines.length,
        integrity: {
          computed_unidades: computedUnidades,
          computed_bultos: computedBultos,
          computed_pedido_usd: computedPedidoUsd,
          computed_monto_fact_usd: computedMontoFactUsd,
          computed_dif_usd: computedDifUsd,
          computed_cbm: computedCbm,
          unidades_diff: unidadesDiff,
          bultos_diff: bultosDiff,
          monto_fact_diff: montoFactDiff,
          has_discrepancy: discrepancyReasons.length > 0,
          discrepancy_reasons: discrepancyReasons,
        },
      });
    }
  }

  return {
    sheets_discovered: sheets,
    available_years: availableYears,
    selected_years: selectedYears,
    containers,
    po_lines,
    parse_warnings,
  };
}

export function parseRadarArrayBuffer(
  buffer: ArrayBuffer,
  options: ParseRadarOptions = {}
): ParsedRadarDataset {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    cellNF: false,
    cellText: false,
  });
  return parseRadarWorkbook(workbook, options);
}
