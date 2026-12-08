import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Volume2, X } from "lucide-react";
import { StudyAudioController } from "../core/audio/studyAudioController";

export interface NebulaWordItem {
  topicId: number;
  word: string;
  meanCn: string;
  audioUri?: string;
  learned?: boolean;
}

interface WordCloudCanvasProps {
  words: NebulaWordItem[];
  emptyText: string;
}

interface SpherePoint {
  item: NebulaWordItem;
  x: number;
  y: number;
  z: number;
  baseWeight: number;
}

interface ProjectedNode {
  item: NebulaWordItem;
  sx: number;
  sy: number;
  z: number;
  depth: number;
  fontSize: number;
  opacity: number;
}

/**
 * Full-bleed Centered 3D Nebula Word Sphere (`NEBULA` style):
 * - Always centered exactly to its live container dimensions (`getBoundingClientRect` + `ResizeObserver`)
 * - Structured latitude rings + lightweight 2D screen-space de-overlap so words NEVER pile up or collide
 * - Smooth drag/touch inertia rotation + gentle ambient drift
 */
export const WordCloudCanvas: React.FC<WordCloudCanvasProps> = ({ words, emptyText }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<StudyAudioController | null>(null);

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [rot, setRot] = useState({ x: 0.14, y: 0.28 });
  const [selected, setSelected] = useState<NebulaWordItem | null>(null);

  const velRef = useRef({ vx: 0.0004, vy: 0.0022 });
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number; moved: boolean }>({
    active: false,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Distribute up to 26 words cleanly across 5 latitude bands so horizontal text has generous breathing room
  const points: SpherePoint[] = useMemo(() => {
    const list = words.slice(0, 26);
    if (list.length === 0) return [];

    const bands = [
      { lat: -0.68, capacity: 4, phase: 0.35 },
      { lat: -0.34, capacity: 6, phase: 0.9 },
      { lat: 0.0, capacity: 6, phase: 0.15 },
      { lat: 0.34, capacity: 6, phase: 0.65 },
      { lat: 0.68, capacity: 4, phase: 1.2 },
    ];

    const out: SpherePoint[] = [];
    let cursor = 0;
    for (const band of bands) {
      const count = Math.min(band.capacity, list.length - cursor);
      if (count <= 0) break;
      const ringRadius = Math.sqrt(Math.max(0.08, 1 - band.lat * band.lat));
      for (let j = 0; j < count; j++) {
        const item = list[cursor++];
        const theta = band.phase + (j / count) * Math.PI * 2;
        out.push({
          item,
          x: Math.cos(theta) * ringRadius,
          y: band.lat,
          z: Math.sin(theta) * ringRadius,
          baseWeight: 0.92 + ((item.topicId * 13 + cursor * 7) % 24) / 100,
        });
      }
    }
    return out;
  }, [words]);

  useEffect(() => {
    if (points.length === 0) return;
    let raf = 0;
    const tick = () => {
      if (!dragRef.current.active) {
        velRef.current.vx = velRef.current.vx * 0.95 + 0.00025 * 0.05;
        velRef.current.vy = velRef.current.vy * 0.95 + 0.002 * 0.05;
        setRot((prev) => ({
          x: prev.x + velRef.current.vx,
          y: prev.y + velRef.current.vy,
        }));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [points.length]);

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    const dRotY = dx * 0.0055;
    const dRotX = -dy * 0.0055;
    velRef.current = { vx: dRotX, vy: dRotY };
    setRot((prev) => ({ x: prev.x + dRotX, y: prev.y + dRotY }));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const playAudio = (item: NebulaWordItem) => {
    if (!item.audioUri) return;
    if (!audioRef.current) audioRef.current = new StudyAudioController();
    audioRef.current.playUrl(item.audioUri);
  };

  const handleSelectWord = (item: NebulaWordItem) => {
    if (dragRef.current.moved) return;
    setSelected(item);
    playAudio(item);
  };

  const projected: ProjectedNode[] = useMemo(() => {
    if (size.width <= 0 || size.height <= 0 || points.length === 0) return [];

    // Dead-center in the full viewport canvas (slight upward bias on mobile portrait so bottom dock doesn't cover center)
    const isNarrow = size.width <= 820;
    const cx = size.width / 2;
    const cy = isNarrow ? size.height * 0.36 : size.height * 0.48;
    const rx = Math.min(size.width * 0.42, 340);
    const ry = Math.min(size.height * (isNarrow ? 0.28 : 0.38), 255);

    const cosX = Math.cos(rot.x);
    const sinX = Math.sin(rot.x);
    const cosY = Math.cos(rot.y);
    const sinY = Math.sin(rot.y);

    const nodes: ProjectedNode[] = points.map((pt) => {
      const x1 = pt.x * cosY - pt.z * sinY;
      const z1 = pt.x * sinY + pt.z * cosY;
      const y2 = pt.y * cosX - z1 * sinX;
      const z2 = pt.y * sinX + z1 * cosX;

      const depth = (z2 + 1.25) / 2.25;
      const perspective = 1.48 / (2.48 - z2);
      const sx = cx + x1 * rx * perspective;
      const sy = cy + y2 * ry * perspective;
      const fontSize = Math.max(12, Math.round((13 + depth * 11) * pt.baseWeight));
      const opacity = Math.max(0.16, Math.min(1, 0.14 + depth * 0.9));

      return { item: pt.item, sx, sy, z: z2, depth, fontSize, opacity };
    });

    // Lightweight screen-space collision avoidance (front-most words have priority, push colliding neighbors apart smoothly)
    nodes.sort((a, b) => b.z - a.z);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const aw = Math.max(54, a.item.word.length * a.fontSize * 0.62) + 16;
      const ah = a.fontSize + 14;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const bw = Math.max(54, b.item.word.length * b.fontSize * 0.62) + 16;
        const bh = b.fontSize + 14;
        const dx = b.sx - a.sx;
        const dy = b.sy - a.sy;
        const minDx = (aw + bw) * 0.5;
        const minDy = (ah + bh) * 0.5;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pushY = (minDy - Math.abs(dy)) * (dy >= 0 ? 1 : -1);
          b.sy += pushY * 0.72;
          // Fade back-layer overlapped word slightly more for crystal clarity
          if (b.z < a.z - 0.15) {
            b.opacity = Math.min(b.opacity, 0.24);
          }
        }
      }
    }

    // Return sorted back-to-front for DOM stacking
    return nodes.sort((a, b) => a.z - b.z);
  }, [points, rot, size]);

  const orbitSize = size.width > 0 ? Math.min(size.width * 0.76, size.height * 0.76, 540) : 360;
  const centerTop = size.width <= 820 ? "36%" : "48%";

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        overflow: "hidden",
        touchAction: "none",
        cursor: dragRef.current.active ? "grabbing" : "grab",
        background: `radial-gradient(circle at 50% ${centerTop}, color-mix(in srgb, var(--md-primary) 16%, transparent) 0%, color-mix(in srgb, var(--md-tertiary) 7%, transparent) 38%, transparent 72%)`,
      }}
    >
      {/* Centered Ambient Orbital Rings */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "50%",
          top: centerTop,
          width: orbitSize,
          height: orbitSize,
          transform: "translate(-50%, -50%)",
          borderRadius: "50%",
          border: "1px solid color-mix(in srgb, var(--md-primary) 14%, transparent)",
          pointerEvents: "none",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "50%",
          top: centerTop,
          width: orbitSize * 0.64,
          height: orbitSize * 0.64,
          transform: "translate(-50%, -50%)",
          borderRadius: "50%",
          border: "1px dashed color-mix(in srgb, var(--md-outline) 18%, transparent)",
          pointerEvents: "none",
        }}
      />

      {words.length === 0 ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: centerTop,
            transform: "translate(-50%, -50%)",
            color: "var(--md-on-surface-variant)",
            fontSize: 14,
          }}
        >
          {emptyText}
        </div>
      ) : (
        projected.map((node) => {
          const isSelected = selected?.topicId === node.item.topicId;
          const isNear = node.depth > 0.72;
          return (
            <button
              key={node.item.topicId}
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                handleSelectWord(node.item);
              }}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transform: `translate3d(${node.sx}px, ${node.sy}px, 0) translate(-50%, -50%)`,
                border: "none",
                background: isSelected ? "var(--md-primary-container)" : "transparent",
                color: isSelected
                  ? "var(--md-on-primary-container)"
                  : isNear
                    ? "var(--md-primary)"
                    : "var(--md-on-surface)",
                fontSize: node.fontSize,
                fontWeight: isSelected || isNear ? 800 : 600,
                letterSpacing: "-0.01em",
                opacity: isSelected ? 1 : node.opacity,
                padding: isSelected ? "5px 14px" : "2px 6px",
                borderRadius: "var(--md-radius-pill)",
                whiteSpace: "nowrap",
                cursor: "pointer",
                textShadow: isNear
                  ? "0 0 18px color-mix(in srgb, var(--md-primary) 26%, transparent)"
                  : "none",
                zIndex: isSelected ? 100 : Math.round(node.depth * 40),
              }}
            >
              {node.item.word}
            </button>
          );
        })
      )}

      {/* Floating Word Meaning Pill at Top-Center when user taps any word in the Nebula */}
      {selected && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            left: "50%",
            top: 20,
            transform: "translateX(-50%)",
            zIndex: 130,
            maxWidth: "90%",
            background: "var(--md-surface-lowest)",
            border: "1px solid var(--md-outline-variant)",
            borderRadius: "var(--md-radius-lg)",
            padding: "10px 16px",
            boxShadow: "0 10px 28px rgba(0,0,0,0.16)",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{selected.word}</div>
            {selected.meanCn && (
              <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginTop: 2 }}>
                {selected.meanCn}
              </div>
            )}
          </div>
          {selected.audioUri && (
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              style={{ padding: "8px 12px" }}
              onClick={() => playAudio(selected)}
            >
              <Volume2 size={16} />
            </button>
          )}
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            style={{ padding: "8px 10px" }}
            onClick={() => setSelected(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
};
