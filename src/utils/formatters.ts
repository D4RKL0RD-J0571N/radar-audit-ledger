export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return Math.round(value).toLocaleString('en-US');
}

export function formatCbm(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function chainStatusText(status: string): string {
  switch (status) {
    case 'OPEN_REAL_BALANCE':
      return 'Saldo Real';
    case 'DUST_BALANCE':
      return 'Polvo';
    case 'OVER_INVOICED':
      return 'Sobrefacturado';
    case 'CLOSED':
      return 'Cerrado';
    default:
      return status;
  }
}

export function warningCodeLabel(code: string): string {
  switch (code) {
    case 'CBM_DATE_SERIAL_RECOVERED':
      return 'CBM Fecha 1900';
    case 'GHOST_ROW_SKIPPED':
      return 'Fila Fantasma';
    case 'COLUMN_SHIFT_REPAIRED':
      return 'Corrimiento Columna';
    case 'STATUS_MISMATCH':
      return 'Estado Corregido';
    case 'MISSING_PO':
      return 'PO Faltante';
    case 'BLOCK_FOOTER_MISSING':
      return 'Pie ETD Faltante';
    case 'CONTAINER_TOTAL_MISMATCH':
      return 'Descuadre Totales';
    case 'SEQUENCE_GAP':
      return 'Salto Secuencia';
    case 'SEQUENCE_DUPLICATE':
      return 'Cont. Duplicado';
    case 'MULTI_CONTAINER_BLOCK':
      return 'Multi-Contenedor';
    default:
      return code;
  }
}
