import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: number;
}

export function Tooltip({ content, children, maxWidth = 280 }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    placement: 'top',
  });
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceAbove = rect.top;
    const placement: 'top' | 'bottom' = spaceAbove > 90 ? 'top' : 'bottom';
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      maxWidth / 2 + 12,
      Math.min(window.innerWidth - maxWidth / 2 - 12, centerX)
    );
    const top = placement === 'top' ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left: clampedLeft, placement });
  }, [maxWidth]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  return (
    <span
      ref={triggerRef}
      className="inline-flex items-center"
      onMouseEnter={() => {
        updatePosition();
        setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => {
        updatePosition();
        setOpen(true);
      }}
      onBlur={() => setOpen(false)}
      aria-describedby={open ? tooltipId : undefined}
    >
      {children}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              maxWidth,
              transform:
                coords.placement === 'top'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
            }}
            className="z-[100] pointer-events-none px-2.5 py-1.5 rounded-md text-[11px] leading-snug font-normal shadow-lg bg-slate-900 text-slate-100 border border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600"
          >
            {content}
          </span>,
          document.body
        )}
    </span>
  );
}

interface InfoTooltipProps {
  content: React.ReactNode;
  label?: string;
}

export function InfoTooltip({ content, label = 'Más información' }: InfoTooltipProps) {
  return (
    <Tooltip content={content}>
      <span
        tabIndex={0}
        role="button"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        className="inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 ml-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-500 rounded-sm cursor-help"
      >
        <Info className="w-3.5 h-3.5" />
      </span>
    </Tooltip>
  );
}
