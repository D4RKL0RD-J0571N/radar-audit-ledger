export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function trimCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  // Ignore common non-numeric placeholders
  if (/^[-–—]+$/.test(raw)) return null;
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizePo(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value).replace(/\s+/g, ' ').trim().toUpperCase();
  if (!str) return '';
  // Remove trailing .0 from numeric POs (e.g., "45001234.0" -> "45001234")
  if (/^\d+\.0+$/.test(str)) {
    str = str.replace(/\.0+$/, '');
  }
  return str;
}

/**
 * Converts an Excel serial number (1900 date system) to ISO YYYY-MM-DD.
 * Uses 1899-12-30 epoch which accounts for Excel's Lotus 1-2-3 1900 leap-year bug.
 */
export function excelSerialToIso(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  const baseMs = Date.UTC(1899, 11, 30);
  const wholeDays = Math.floor(serial);
  const d = new Date(baseMs + wholeDays * 86400000);
  if (Number.isNaN(d.getTime())) return null;
  return formatUtcIsoDate(d);
}

export function formatUtcIsoDate(d: Date): string {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseExcelDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    // Normalize using UTC or local noon to avoid timezone drift
    const y = value.getUTCFullYear();
    if (y < 1900 || y > 2100) return null;
    return formatUtcIsoDate(value);
  }
  if (typeof value === 'number') {
    // Typical modern dates in Excel serial are > 20000 (~1954)
    if (value >= 20000 && value <= 73050) {
      return excelSerialToIso(value);
    }
    return null;
  }
  const str = String(value).trim();
  if (!str) return null;

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Spanish month abbreviations e.g., 13-nov-2026 or 13 nov 2026
  const months: Record<string, number> = {
    ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5,
    jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10,
    nov: 11, dic: 12, dec: 12,
  };
  const textMatch = cleanText(str).match(/^(\d{1,2})[-\s/]+([a-z]{3})[a-z]*[-\s/]+(\d{2,4})$/);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const m = months[textMatch[2]];
    let y = Number(textMatch[3]);
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

/**
 * Recovers CBM accidentally formatted as an Excel date in year 1900.
 * Example: 1900-03-08 -> 68 days since 1899-12-30.
 */
export function recoverCbmFromCell(value: unknown): {
  cbm: number | null;
  recoveredFromDate: boolean;
  rawDateStr?: string;
} {
  if (value === null || value === undefined || value === '') {
    return { cbm: null, recoveredFromDate: false };
  }

  const baseEpochMs = Date.UTC(1899, 11, 30);

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    if (y === 1900 || y === 1899) {
      const utcMidnight = Date.UTC(y, value.getUTCMonth(), value.getUTCDate());
      const days = Math.round((utcMidnight - baseEpochMs) / 86400000);
      if (days > 0 && days < 500) {
        return {
          cbm: days,
          recoveredFromDate: true,
          rawDateStr: formatUtcIsoDate(value),
        };
      }
    }
    return { cbm: null, recoveredFromDate: false };
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const iso1900 = trimmed.match(/^(1900)[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso1900) {
      const m = Number(iso1900[2]);
      const d = Number(iso1900[3]);
      const utcMidnight = Date.UTC(1900, m - 1, d);
      const days = Math.round((utcMidnight - baseEpochMs) / 86400000);
      if (days > 0 && days < 500) {
        return {
          cbm: days,
          recoveredFromDate: true,
          rawDateStr: `1900-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        };
      }
    }
    const dmy1900 = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](1900)$/);
    if (dmy1900) {
      const d = Number(dmy1900[1]);
      const m = Number(dmy1900[2]);
      const utcMidnight = Date.UTC(1900, m - 1, d);
      const days = Math.round((utcMidnight - baseEpochMs) / 86400000);
      if (days > 0 && days < 500) {
        return {
          cbm: days,
          recoveredFromDate: true,
          rawDateStr: `1900-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        };
      }
    }
  }

  const num = parseNumber(value);
  return { cbm: num !== null ? round2(num) : null, recoveredFromDate: false };
}

/**
 * Parses container IDs including multi-container strings like "188/189", "252/253/254/255", "CONT 272/273".
 */
export function parseContainerIds(raw: unknown): {
  containerIdRaw: string;
  containerNumbers: number[];
} {
  const rawStr = trimCell(raw).replace(/\.0+$/, '');
  if (!rawStr) return { containerIdRaw: '', containerNumbers: [] };

  // Strip leading "CONT" or "#" if present
  const cleaned = rawStr.replace(/^(?:cont\.?|#)\s*/i, '').trim();
  const matches = cleaned.match(/\d+/g);
  const nums = matches
    ? Array.from(new Set(matches.map((m) => parseInt(m, 10)).filter((n) => Number.isFinite(n))))
    : [];

  return {
    containerIdRaw: cleaned || rawStr,
    containerNumbers: nums,
  };
}

/**
 * Formats a container identifier with the operational "IMP-" prefix (e.g., "177" -> "IMP-177",
 * "188/189" -> "IMP-188/189"), avoiding duplicate prefixes if already present.
 */
export function formatImportCode(containerIdRaw: string): string {
  const trimmed = trimCell(containerIdRaw);
  if (!trimmed) return 'IMP-S/N';
  if (/^imp[-\s]/i.test(trimmed)) {
    return trimmed.replace(/^imp[-\s]+/i, 'IMP-').toUpperCase();
  }
  return `IMP-${trimmed}`;
}

/**
 * Parses reference container string in Col I using regex `(?i)cont\.?\s*(\d+(?:\s*[/\-]\s*\d+)*)`.
 */
export function parseRefContainer(raw: unknown): number[] {
  const str = trimCell(raw);
  if (!str) return [];
  const match = str.match(/cont\.?\s*(\d+(?:\s*[/\-]\s*\d+)*)/i);
  if (!match) return [];
  const nums = match[1].match(/\d+/g);
  if (!nums) return [];
  return Array.from(new Set(nums.map((n) => parseInt(n, 10)).filter(Number.isFinite)));
}

export function diffDays(fromIso: string, toIso: string): number | null {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.floor((b - a) / 86400000);
}

/**
 * Levenshtein similarity normalized to [0, 1].
 */
export function levenshteinSimilarity(a: string, b: string): number {
  const s1 = cleanText(a);
  const s2 = cleanText(b);
  if (!s1 && !s2) return 1;
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;

  const m = s1.length;
  const n = s2.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }

  const maxLen = Math.max(m, n);
  return 1 - dp[n] / maxLen;
}

/**
 * Jaro-Winkler similarity normalized to [0, 1].
 */
export function jaroWinklerSimilarity(a: string, b: string): number {
  const s1 = cleanText(a);
  const s2 = cleanText(b);
  if (!s1 && !s2) return 1;
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;

  const matchDistance = Math.floor(Math.max(s1.length, s2.length) / 2) - 1;
  const s1Matches = new Array<boolean>(s1.length).fill(false);
  const s2Matches = new Array<boolean>(s2.length).fill(false);

  let matches = 0;
  for (let i = 0; i < s1.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, s2.length);
    for (let j = start; j < end; j++) {
      if (s2Matches[j]) continue;
      if (s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let t = 0;
  let k = 0;
  for (let i = 0; i < s1.length; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) t++;
    k++;
  }

  const jaro =
    (matches / s1.length + matches / s2.length + (matches - t / 2) / matches) / 3;

  let prefix = 0;
  const maxPrefix = Math.min(4, s1.length, s2.length);
  for (let i = 0; i < maxPrefix; i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

export function supplierSimilarity(a: string, b: string): number {
  return Math.max(levenshteinSimilarity(a, b), jaroWinklerSimilarity(a, b));
}
