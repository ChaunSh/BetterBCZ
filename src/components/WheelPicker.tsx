import React, { useEffect, useRef } from "react";

export interface WheelOption {
  value: number;
  label: string;
  subLabel?: string;
}

interface WheelPickerProps {
  title: string;
  options: WheelOption[];
  value: number;
  onChange: (value: number) => void;
}

const ITEM_HEIGHT = 44;

/**
 * Tactile M3E vertical drum wheel picker with native CSS scroll-snap.
 * Supports touch drag/flick, mouse wheel, click-to-select, and keyboard Up/Down.
 */
export const WheelPicker: React.FC<WheelPickerProps> = ({
  title,
  options,
  value,
  onChange,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const scrollEndTimerRef = useRef<number | null>(null);
  const suppressScrollRef = useRef(false);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  // Sync scroll position when external `value` changes (e.g. switching books)
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      suppressScrollRef.current = true;
      el.scrollTo({ top: targetTop, behavior: "smooth" });
      window.setTimeout(() => {
        suppressScrollRef.current = false;
      }, 260);
    }
  }, [selectedIndex]);

  useEffect(() => {
    return () => {
      if (scrollEndTimerRef.current) window.clearTimeout(scrollEndTimerRef.current);
    };
  }, []);

  const commitScrollIndex = () => {
    const el = listRef.current;
    if (!el || suppressScrollRef.current) return;
    const idx = Math.max(
      0,
      Math.min(options.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT))
    );
    const chosen = options[idx];
    if (chosen && chosen.value !== value) {
      onChange(chosen.value);
    }
  };

  const handleScroll = () => {
    if (suppressScrollRef.current) return;
    if (scrollEndTimerRef.current) window.clearTimeout(scrollEndTimerRef.current);
    scrollEndTimerRef.current = window.setTimeout(commitScrollIndex, 80);
  };

  const scrollToIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(options.length - 1, idx));
    const el = listRef.current;
    if (el) {
      el.scrollTo({ top: clamped * ITEM_HEIGHT, behavior: "smooth" });
    }
    const chosen = options[clamped];
    if (chosen && chosen.value !== value) {
      onChange(chosen.value);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      scrollToIndex(selectedIndex - 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      scrollToIndex(selectedIndex + 1);
    }
  };

  return (
    <div className="wheel-picker-col">
      <div className="wheel-picker-title">{title}</div>
      <div
        className="wheel-picker-frame"
        tabIndex={0}
        role="listbox"
        aria-label={title}
        onKeyDown={handleKeyDown}
      >
        <div className="wheel-picker-highlight" aria-hidden="true" />
        <div
          ref={listRef}
          className="wheel-picker-scroller"
          onScroll={handleScroll}
        >
          {/* Top spacer so item 0 centers inside the highlight band */}
          <div style={{ height: ITEM_HEIGHT * 2, flexShrink: 0 }} />
          {options.map((opt, idx) => {
            const dist = Math.abs(idx - selectedIndex);
            const active = dist === 0;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={`wheel-picker-item ${active ? "active" : dist === 1 ? "near" : ""}`}
                style={{ height: ITEM_HEIGHT }}
                onClick={() => scrollToIndex(idx)}
              >
                <span className="wheel-picker-item-main">{opt.label}</span>
                {opt.subLabel && <span className="wheel-picker-item-sub">{opt.subLabel}</span>}
              </button>
            );
          })}
          {/* Bottom spacer so last item centers inside the highlight band */}
          <div style={{ height: ITEM_HEIGHT * 2, flexShrink: 0 }} />
        </div>
      </div>
    </div>
  );
};
