import React, { useEffect, useMemo, useRef, useState } from "react";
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
  height?: number;
}

interface SpherePoint {
  item: NebulaWordItem;
  x: number;
  y: number;
  z: number;
  baseWeight: number;
}

/**
 * Interactive 3D Nebula Word Sphere inspired by Baicizhan's official `NEBULA` Home Display Mode:
 * - Golden-angle Fibonacci sphere distribution
 * - Perspective depth scaling, alpha fading, glowing front-plane English typography (no clunky pills)
 * - Smooth drag/touch rotation with momentum inertia + gentle idle spin
 * - Tap any word to hear pronunciation and view a floating meaning bubble
 */
export const WordCloudCanvas: React.FC<WordCloudCanvasProps> = ({
  words,
  emptyText,
  height = 420,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<StudyAudioController | null>(null);

  const [size, setSize] = useState({ width: 640, height });
  const [rot, setRot] = useState({ x: 0.18, y: 0.35 });
  const [selected, setSelected] = useState<NebulaWordItem | null>(null);

  const velRef = useRef({ vx: 0.0007, vy: 0.0028 });
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number; moved: boolean }>({
    active: false,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const points: SpherePoint[] = useMemo(() => {
    const list = words.slice(0, 42);
    const n = list.length;
    if (n === 0) return [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    return list.map((item, i) => {
      const y = 1 - ((i + 0.5) / n) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      return {
        item,
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        baseWeight: 0.88 + ((item.topicId * 17 + i * 13) % 35) / 100,
      };
    });
  }, [words]);

  // Smooth 60fps animation loop with gentle inertia damping back to calm nebula drift
  useEffect(() => {
    if (points.length === 0) return;
    let raf = 0;
    const tick = () => {
      if (!dragRef.current.active) {
        velRef.current.vx = velRef.current.vx * 0.96 + 0.00035 * 0.04;
        velRef.current.vy = velRef.current.vy * 0.96 + 0.0024 * 0.04;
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
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragRef.current.moved = true;
    }
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    const dRotY = dx * 0.0065;
    const dRotX = -dy * 0.0065;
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

  const projected = useMemo(() => {
    const cx = size.width / 2;
    const cy = size.height / 2;
    const radius = Math.min(size.width * 0.42, size.height * 0.42, 230);
    const cosX = Math.cos(rot.x);
    const sinX = Math.sin(rot.x);
    const cosY = Math.cos(rot.y);
    const sinY = Math.sin(rot.y);

    return points
      .map((pt) => {
        // Rotate around Y then X
        const x1 = pt.x * cosY - pt.z * sinY;
        const z1 = pt.x * sinY + pt.z * cosY;
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;

        const depth = (z2 + 1.35) / 2.35; // ~0.15 (far) to 1.0 (near)
        const perspective = 1.55 / (2.55 - z2);
        const sx = cx + x1 * radius * perspective;
        const sy = cy + y2 * radius * perspective;
        const fontSize = Math.max(11, Math.round((13 + depth * 12) * pt.baseWeight));
        const opacity = Math.max(0.18, Math.min(1, 0.16 + depth * 0.92));

        return {
          item: pt.item,
          sx,
          sy,
          z: z2,
          depth,
          fontSize,
          opacity,
        };
      })
      .sort((a, b) => a.z - b.z);
  }, [points, rot, size]);

  if (words.length === 0) {
    return (
      <div
        style={{
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--md-on-surface-variant)",
          fontSize: 14,
        }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: height,
        overflow: "hidden",
        touchAction: "none",
        cursor: dragRef.current.active ? "grabbing" : "grab",
        borderRadius: "var(--md-radius-xl)",
        background:
          "radial-gradient(circle at 50% 48%, color-mix(in srgb, var(--md-primary) 16%, transparent) 0%, color-mix(in srgb, var(--md-tertiary) 8%, transparent) 44%, transparent 74%)",
      }}
    >
      {/* Subtle Nebula Orbital Rings */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: Math.min(size.width, size.height) * 0.78,
          height: Math.min(size.width, size.height) * 0.78,
          transform: "translate(-50%, -50%)",
          borderRadius: "50%",
          border: "1px solid color-mix(in srgb, var(--md-primary) 16%, transparent)",
          pointerEvents: "none",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: Math.min(size.width, size.height) * 0.52,
          height: Math.min(size.width, size.height) * 0.52,
          transform: "translate(-50%, -50%)",
          borderRadius: "50%",
          border: "1px dashed color-mix(in srgb, var(--md-outline) 22%, transparent)",
          pointerEvents: "none",
        }}
      />

      {/* 3D Floating Nebula Words */}
      {projected.map((node) => {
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
                  : node.item.learned
                    ? "var(--md-on-surface)"
                    : "var(--md-on-surface-variant)",
              fontSize: node.fontSize,
              fontWeight: isSelected || isNear ? 800 : 600,
              letterSpacing: "-0.01em",
              opacity: isSelected ? 1 : node.opacity,
              padding: isSelected ? "4px 12px" : "2px 6px",
              borderRadius: "var(--md-radius-pill)",
              whiteSpace: "nowrap",
              cursor: "pointer",
              textShadow: isNear
                ? "0 0 18px color-mix(in srgb, var(--md-primary) 26%, transparent)"
                : "none",
              transition: "color 120ms ease, background 120ms ease",
              zIndex: isSelected ? 100 : Math.round(node.depth * 50),
            }}
          >
            {node.item.word}
          </button>
        );
      })}

      {/* Floating Selected Word Meaning Card */}
      {selected && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            left: "50%",
            bottom: 14,
            transform: "translateX(-50%)",
            zIndex: 120,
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
              style={{ padding: "6px 10px" }}
              onClick={() => playAudio(selected)}
            >
              <Volume2 size={15} />
            </button>
          )}
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            style={{ padding: "6px 8px" }}
            onClick={() => setSelected(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};
