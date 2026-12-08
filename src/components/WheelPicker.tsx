import React, { useCallback, useEffect, useRef, useState } from "react";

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
const VISIBLE_ROWS = 5;
const CENTER_OFFSET = Math.floor(VISIBLE_ROWS / 2) * ITEM_HEIGHT; // 88px

/**
 * Silky 60fps GPU-accelerated (`translate3d`) vertical drum wheel picker.
 * Supports:
 * - Mouse pointer click-and-drag with momentum inertia & snap
 * - Touch swipe/flick with momentum inertia & snap
 * - Smooth mouse wheel stepping
 * - Direct click on any visible item
 * - Keyboard ArrowUp / ArrowDown
 */
export const WheelPicker: React.FC<WheelPickerProps> = ({
  title,
  options,
  value,
  onChange,
}) => {
  const maxIndex = Math.max(0, options.length - 1);
  const clampIndex = useCallback(
    (idx: number) => Math.max(0, Math.min(maxIndex, idx)),
    [maxIndex]
  );

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  // Continuous scroll position in pixels (0 .. maxIndex * ITEM_HEIGHT)
  const [posPx, setPosPx] = useState<number>(selectedIndex * ITEM_HEIGHT);
  const posRef = useRef<number>(selectedIndex * ITEM_HEIGHT);
  const targetRef = useRef<number>(selectedIndex * ITEM_HEIGHT);
  const velocityRef = useRef<number>(0);
  const draggingRef = useRef<boolean>(false);
  const movedRef = useRef<boolean>(false);
  const pointerIdRef = useRef<number | null>(null);
  const lastYRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const onChangeRef = useRef(onChange);
  const optionsRef = useRef(options);
  const valueRef = useRef(value);

  onChangeRef.current = onChange;
  optionsRef.current = options;
  valueRef.current = value;

  const stopAnim = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const commitIndex = useCallback(
    (idx: number) => {
      const clamped = clampIndex(idx);
      const chosen = optionsRef.current[clamped];
      if (chosen && chosen.value !== valueRef.current) {
        onChangeRef.current(chosen.value);
      }
    },
    [clampIndex]
  );

  // Smooth spring-snap animation to target pixel offset
  const animateToTarget = useCallback(
    (destPx: number, shouldCommit: boolean) => {
      stopAnim();
      targetRef.current = Math.max(0, Math.min(maxIndex * ITEM_HEIGHT, destPx));
      const tick = () => {
        const diff = targetRef.current - posRef.current;
        if (Math.abs(diff) < 0.35) {
          posRef.current = targetRef.current;
          setPosPx(posRef.current);
          rafRef.current = 0;
          if (shouldCommit) {
            commitIndex(Math.round(posRef.current / ITEM_HEIGHT));
          }
          return;
        }
        posRef.current += diff * 0.24;
        setPosPx(posRef.current);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [maxIndex, stopAnim, commitIndex]
  );

  // Momentum coast after pointer release, then spring-snap cleanly to nearest row
  const startInertia = useCallback(
    (initialVelocityPxPerMs: number) => {
      stopAnim();
      let vel = initialVelocityPxPerMs * 16; // px per 16ms frame
      const maxPx = maxIndex * ITEM_HEIGHT;

      const tick = () => {
        posRef.current += vel;
        vel *= 0.91;

        // Soft bounce clamp at ends
        if (posRef.current < 0) {
          posRef.current = 0;
          vel = 0;
        } else if (posRef.current > maxPx) {
          posRef.current = maxPx;
          vel = 0;
        }

        setPosPx(posRef.current);

        if (Math.abs(vel) < 0.45) {
          const snappedIdx = clampIndex(Math.round(posRef.current / ITEM_HEIGHT));
          commitIndex(snappedIdx);
          animateToTarget(snappedIdx * ITEM_HEIGHT, false);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [maxIndex, clampIndex, stopAnim, commitIndex, animateToTarget]
  );

  // Sync smoothly when external `value` changes (e.g. switching active wordbook)
  useEffect(() => {
    if (draggingRef.current) return;
    const expected = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(posRef.current - expected) > 1) {
      animateToTarget(expected, false);
    }
  }, [selectedIndex, animateToTarget]);

  useEffect(() => stopAnim, [stopAnim]);

  const selectByIndex = useCallback(
    (idx: number) => {
      const clamped = clampIndex(idx);
      commitIndex(clamped);
      animateToTarget(clamped * ITEM_HEIGHT, false);
    },
    [clampIndex, commitIndex, animateToTarget]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    stopAnim();
    draggingRef.current = true;
    movedRef.current = false;
    pointerIdRef.current = e.pointerId;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
    const now = performance.now();
    const dy = e.clientY - lastYRef.current;
    if (Math.abs(dy) > 3) movedRef.current = true;

    const dt = Math.max(4, now - lastTimeRef.current);
    // Dragging down moves wheel toward lower index (negative posPx delta)
    const rawNext = posRef.current - dy;
    const maxPx = maxIndex * ITEM_HEIGHT;
    // Gentle rubber-band resistance beyond bounds
    if (rawNext < 0) {
      posRef.current = rawNext * 0.35;
    } else if (rawNext > maxPx) {
      posRef.current = maxPx + (rawNext - maxPx) * 0.35;
    } else {
      posRef.current = rawNext;
    }

    velocityRef.current = velocityRef.current * 0.4 + (-dy / dt) * 0.6;
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;
    setPosPx(posRef.current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
    draggingRef.current = false;
    pointerIdRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);

    if (!movedRef.current) {
      // Treat as a direct click on a visible row
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      const offsetFromCenter = relY - (CENTER_OFFSET + ITEM_HEIGHT / 2);
      const clickedIdx = Math.round((posRef.current + offsetFromCenter) / ITEM_HEIGHT);
      selectByIndex(clickedIdx);
      return;
    }

    if (Math.abs(velocityRef.current) > 0.12) {
      startInertia(velocityRef.current);
    } else {
      const snappedIdx = clampIndex(Math.round(posRef.current / ITEM_HEIGHT));
      commitIndex(snappedIdx);
      animateToTarget(snappedIdx * ITEM_HEIGHT, false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    wheelAccumRef.current += e.deltaY;
    const threshold = 28;
    if (Math.abs(wheelAccumRef.current) >= threshold) {
      const steps =
        wheelAccumRef.current > 0
          ? Math.floor(wheelAccumRef.current / threshold)
          : Math.ceil(wheelAccumRef.current / threshold);
      wheelAccumRef.current -= steps * threshold;
      const baseIdx = Math.round(posRef.current / ITEM_HEIGHT);
      selectByIndex(baseIdx + steps);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      selectByIndex(selectedIndex - 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      selectByIndex(selectedIndex + 1);
    }
  };

  const activeFloatIdx = posPx / ITEM_HEIGHT;
  const translateY = CENTER_OFFSET - posPx;

  return (
    <div className="wheel-picker-col">
      <div className="wheel-picker-title">{title}</div>
      <div
        className="wheel-picker-frame"
        tabIndex={0}
        role="listbox"
        aria-label={title}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
      >
        <div className="wheel-picker-highlight" aria-hidden="true" />
        <div
          className="wheel-picker-track"
          style={{ transform: `translate3d(0, ${translateY}px, 0)` }}
        >
          {options.map((opt, idx) => {
            const dist = Math.abs(idx - activeFloatIdx);
            const active = dist < 0.45;
            const opacity = Math.max(0.22, 1 - dist * 0.32);
            const scale = Math.max(0.86, 1 - dist * 0.06);
            return (
              <div
                key={opt.value}
                role="option"
                aria-selected={active}
                className={`wheel-picker-item ${active ? "active" : ""}`}
                style={{
                  height: ITEM_HEIGHT,
                  opacity,
                  transform: `scale(${scale})`,
                }}
              >
                <span className="wheel-picker-item-main">{opt.label}</span>
                {opt.subLabel && <span className="wheel-picker-item-sub">{opt.subLabel}</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
