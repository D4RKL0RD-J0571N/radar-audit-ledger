import { triggerFileDownload } from './excelExporter';

export const PORTABLE_HTML_FILENAME = 'RADAR-Audit-Ledger-Portable.html';
export const PORTABLE_BUNDLE_ASSET = 'radar-portable.bin';

export function isRunningPortableHtml(): boolean {
  if (typeof __RADAR_PORTABLE__ !== 'undefined' && __RADAR_PORTABLE__) {
    return true;
  }
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return true;
  }
  return false;
}

/**
 * Validates that fetched HTML text is a true, uncorrupted self-contained
 * singlefile build (no proxy-injected scripts, no dev /src/main.tsx reference,
 * and exact single document closing tags).
 */
export function isValidPortableHtmlBundle(html: string): boolean {
  const headSlice = html.slice(0, 1024).toLowerCase();
  if (!headSlice.includes('<!doctype html>')) return false;
  if (html.length < 50_000) return false;
  if (!/<style[\s>]/i.test(html)) return false;

  // Match an inline <script type="module"> opening tag (without a src attribute)
  const moduleTags = html.match(/<script\b[^>]*\btype=["']module["'][^>]*>/gi);
  if (!moduleTags || moduleTags.length === 0) return false;
  if (!moduleTags.some((tag) => !/\bsrc\s*=/i.test(tag))) return false;

  // Guard against HTML-injecting proxies or unescaped closing tags inside JS
  const closingScripts = html.match(/<\/script\s*>/gi)?.length ?? 0;
  const closingHeads = html.match(/<\/head\s*>/gi)?.length ?? 0;
  const closingBodies = html.match(/<\/body\s*>/gi)?.length ?? 0;
  const closingHtmls = html.match(/<\/html\s*>/gi)?.length ?? 0;

  return closingScripts === 1 && closingHeads === 1 && closingBodies === 1 && closingHtmls === 1;
}

/**
 * Produces a clean standalone HTML snapshot when the user is already running
 * inside the portable single-file HTML (emptying React's mounted #root).
 */
export function buildCleanPortableSnapshotFromDocument(doc: Document): string {
  const clone = doc.documentElement.cloneNode(true) as HTMLElement;
  clone.classList.remove('dark');
  const root = clone.querySelector('#root');
  if (root) {
    root.innerHTML = '';
  }
  // Remove any dynamically appended portal tooltip nodes outside #root
  clone.querySelectorAll('[role="tooltip"]').forEach((el) => el.remove());
  return `<!doctype html>\n${clone.outerHTML}`;
}

export interface PortableDownloadResult {
  ok: boolean;
  bytes: number;
  mode: 'bundle' | 'snapshot';
  error?: string;
}

/**
 * Downloads the self-contained single-file HTML version of RADAR Audit & Ledger
 * so it can be opened offline on Windows/macOS/Linux without Node.js or Python.
 */
export async function downloadPortableHtml(): Promise<PortableDownloadResult> {
  if (isRunningPortableHtml()) {
    const html = buildCleanPortableSnapshotFromDocument(document);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerFileDownload(blob, PORTABLE_HTML_FILENAME);
    return { ok: true, bytes: blob.size, mode: 'snapshot' };
  }

  try {
    // Served as opaque binary (.bin) so HTTP proxies never rewrite or inject into text/html
    const response = await fetch(`./${PORTABLE_BUNDLE_ASSET}`, { cache: 'no-store' });
    if (!response.ok) {
      return {
        ok: false,
        bytes: 0,
        mode: 'bundle',
        error: `No se encontró el paquete HTML portable (HTTP ${response.status}). Ejecuta "npm run build:singlefile".`,
      };
    }
    const buffer = await response.arrayBuffer();
    const html = new TextDecoder('utf-8').decode(buffer);
    if (!isValidPortableHtmlBundle(html)) {
      return {
        ok: false,
        bytes: 0,
        mode: 'bundle',
        error: 'El paquete HTML portable no superó la verificación de integridad. Recompila con "npm run build:singlefile".',
      };
    }
    const blob = new Blob([buffer], { type: 'text/html;charset=utf-8' });
    triggerFileDownload(blob, PORTABLE_HTML_FILENAME);
    return { ok: true, bytes: blob.size, mode: 'bundle' };
  } catch (err) {
    return {
      ok: false,
      bytes: 0,
      mode: 'bundle',
      error:
        err instanceof Error
          ? `No se pudo descargar el HTML portable: ${err.message}`
          : 'Error inesperado al descargar el HTML portable.',
    };
  }
}
