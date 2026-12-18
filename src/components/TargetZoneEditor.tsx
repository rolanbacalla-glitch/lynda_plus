import React, { useRef, useState } from 'react';
import { Crosshair, RotateCcw, Check } from 'lucide-react';
import type { ClickTargetZone } from '../data/mockData';

interface TargetZoneEditorProps {
  imageUrl: string;
  value?: ClickTargetZone | null;
  onChange: (zone: ClickTargetZone | null) => void;
  compact?: boolean;
}

interface DragDraft {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

const clampPct = (n: number): number => Math.min(100, Math.max(0, Number(n.toFixed(1))));

export const TargetZoneEditor: React.FC<TargetZoneEditorProps> = ({
  imageUrl,
  value,
  onChange,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragDraft | null>(null);

  const getRelativePct = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clampPct(((clientX - rect.left) / rect.width) * 100),
      y: clampPct(((clientY - rect.top) / rect.height) * 100),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ startX: pt.x, startY: pt.y, currentX: pt.x, currentY: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    setDrag((prev) => (prev ? { ...prev, currentX: pt.x, currentY: pt.y } : null));
  };

  const finalizeDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const rawW = Math.abs(drag.currentX - drag.startX);
    const rawH = Math.abs(drag.currentY - drag.startY);

    let x: number;
    let y: number;
    let width: number;
    let height: number;

    if (rawW < 3 && rawH < 3) {
      // Single click creates a sensible centered 18% x 12% target box
      width = 18;
      height = 12;
      x = clampPct(Math.min(100 - width, Math.max(0, drag.startX - width / 2)));
      y = clampPct(Math.min(100 - height, Math.max(0, drag.startY - height / 2)));
    } else {
      x = clampPct(Math.min(drag.startX, drag.currentX));
      y = clampPct(Math.min(drag.startY, drag.currentY));
      width = clampPct(Math.max(4, Math.min(100 - x, rawW)));
      height = clampPct(Math.max(4, Math.min(100 - y, rawH)));
    }

    onChange({
      x,
      y,
      width,
      height,
      label: value?.label?.trim() || 'Target Zone',
    });
    setDrag(null);
  };

  const previewZone: ClickTargetZone | null = drag
    ? {
        x: clampPct(Math.min(drag.startX, drag.currentX)),
        y: clampPct(Math.min(drag.startY, drag.currentY)),
        width: clampPct(Math.max(1, Math.abs(drag.currentX - drag.startX))),
        height: clampPct(Math.max(1, Math.abs(drag.currentY - drag.startY))),
        label: value?.label || 'Target Zone',
      }
    : value ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-on-surface)]">
          <Crosshair className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
          <span>Draw target hit zone</span>
          <span className="text-[var(--sys-on-surface-tertiary)] font-normal">
            · Click and drag on the screen to define the expected target area
          </span>
        </div>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sys-danger-fg)] hover:underline"
          >
            <RotateCcw className="w-3 h-3" />
            Clear zone
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finalizeDrag}
        onPointerCancel={() => setDrag(null)}
        className={`relative w-full overflow-hidden rounded-[var(--sys-radius-md)] border border-[var(--sys-outline)] bg-[var(--sys-surface-low)] select-none touch-none cursor-crosshair ${
          compact ? 'max-h-[280px]' : 'max-h-[380px]'
        }`}
      >
        <img
          src={imageUrl}
          alt="First-click target canvas"
          draggable={false}
          className="w-full h-full object-contain block pointer-events-none"
        />

        {previewZone && (
          <div
            style={{
              left: `${previewZone.x}%`,
              top: `${previewZone.y}%`,
              width: `${previewZone.width}%`,
              height: `${previewZone.height}%`,
            }}
            className="absolute border-2 border-dashed border-[var(--sys-success-fg)] bg-[var(--sys-success-bg)]/45 pointer-events-none transition-[border-color]"
          >
            <div className="absolute -top-6 left-0 px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-success-fg)] text-white text-[10px] font-semibold whitespace-nowrap shadow-sm flex items-center gap-1">
              <Check className="w-2.5 h-2.5" />
              {previewZone.label || 'Target Zone'}
            </div>
          </div>
        )}
      </div>

      {value ? (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-medium text-[var(--sys-on-surface-secondary)] mb-1">
              Target label
            </label>
            <input
              type="text"
              value={value.label || ''}
              maxLength={80}
              onChange={(e) =>
                onChange({
                  ...value,
                  label: e.target.value,
                })
              }
              placeholder="e.g. Upgrade CTA button"
              className="w-full px-3 py-1.5 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline)] bg-[var(--sys-surface-lowest)] text-xs text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]/30"
            />
          </div>
          <div className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)] pt-4">
            X {value.x}% · Y {value.y}% · {value.width}% × {value.height}%
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
          Optional: without a target zone, clicks are still plotted on the heatmap without automatic hit/miss scoring.
        </p>
      )}
    </div>
  );
};
