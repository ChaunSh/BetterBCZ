import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Volume2, X } from "lucide-react";
import { StudyAudioController } from "../core/audio/studyAudioController";
import { useAppStore } from "../stores/appStore";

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

interface ConstellationNode {
  item: NebulaWordItem;
  localPos: THREE.Vector3;
  dotSprite: THREE.Sprite;
  dotMat: THREE.SpriteMaterial;
  labelSprite: THREE.Sprite;
  labelMat: THREE.SpriteMaterial;
  labelTex: THREE.CanvasTexture;
  baseLabelW: number;
  baseLabelH: number;
}

function readThemePrimary(): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue("--md-primary").trim() || "#235796";
}

/** Crisp high-DPI word texture in pure monochrome primary hue (depth handled strictly by 3D camera + opacity). */
function createCleanWordTexture(text: string, color: string): {
  texture: THREE.CanvasTexture;
  aspect: number;
} {
  const fontSize = 84;
  const padX = 28;
  const padY = 20;

  const font = `500 ${fontSize}px "Segoe UI Variable Display", "HarmonyOS Sans SC", "MiSans", "PingFang SC", system-ui, sans-serif`;
  const mCanvas = document.createElement("canvas");
  const mCtx = mCanvas.getContext("2d");
  let textW = text.length * fontSize * 0.56;
  if (mCtx) {
    mCtx.font = font;
    textW = Math.ceil(mCtx.measureText(text).width);
  }

  const width = Math.max(128, textW + padX * 2);
  const height = fontSize + padY * 2;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, width / 2, height / 2 + 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return { texture, aspect: width / height };
}

/** Crisp glowing node dot texture (solid core + soft luminous halo) matching the reference screenshot. */
function createGlowDotTexture(color: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const c = size / 2;
    const base = new THREE.Color(color);
    const r = Math.round(base.r * 255);
    const g = Math.round(base.g * 255);
    const b = Math.round(base.b * 255);

    // Soft outer halo
    const halo = ctx.createRadialGradient(c, c, 8, c, c, c);
    halo.addColorStop(0, `rgba(${r},${g},${b},0.65)`);
    halo.addColorStop(0.32, `rgba(${r},${g},${b},0.28)`);
    halo.addColorStop(0.68, `rgba(${r},${g},${b},0.06)`);
    halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // Crisp solid center dot
    ctx.beginPath();
    ctx.arc(c, c, 15, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Minimalist Three.js WebGL 3D Constellation Word Cloud:
 * - Clean transparent background (no busy rings or dust clutter)
 * - 10 spacious 3D word nodes, each floating directly above a glowing dot node
 * - Delicate geometric constellation chords connecting 3D nodes
 * - True 3D PerspectiveCamera scaling + smooth depth opacity + 3D quaternion drag/inertia + Raycaster picking
 */
export const WordCloudCanvas: React.FC<WordCloudCanvasProps> = ({ words, emptyText }) => {
  const { settings } = useAppStore();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<StudyAudioController | null>(null);
  const [selected, setSelected] = useState<NebulaWordItem | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const [themeVersion, setThemeVersion] = useState(0);

  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => setThemeVersion((v) => v + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-accent"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    selectedIdRef.current = selected?.topicId ?? null;
  }, [selected]);

  const playAudio = (item: NebulaWordItem) => {
    if (!item.audioUri) return;
    if (!audioRef.current) audioRef.current = new StudyAudioController();
    audioRef.current.setVolume((settings?.voiceVolume ?? 100) / 100);
    audioRef.current.playUrl(item.audioUri);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || words.length === 0) return;

    const primaryHex = readThemePrimary();
    const scene = new THREE.Scene();

    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 100);
    camera.position.set(0, 0, initW <= 820 ? 13.0 : 11.4);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    // Rotating 3D skeleton holds constellation coordinates & connecting lines
    const skeletonGroup = new THREE.Group();
    scene.add(skeletonGroup);

    // Camera-aligned overlay group holds dots & labels at exact 3D world positions so words ALWAYS float above their dots
    const spritesGroup = new THREE.Group();
    scene.add(spritesGroup);

    const updateLayoutOffset = (w: number, h: number) => {
      const isMobile = w <= 820;
      skeletonGroup.position.set(isMobile ? 0 : -0.45, isMobile ? 0.95 : 0.2, 0);
      camera.position.z = isMobile ? 13.0 : 11.4;
      camera.aspect = Math.max(0.1, w / Math.max(1, h));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    updateLayoutOffset(initW, initH);

    // 10 spacious nodes on a compact, well-proportioned 3D ellipsoid
    const displayList = words.slice(0, 10);
    const n = displayList.length;
    const radiusX = 2.65;
    const radiusY = 2.05;
    const radiusZ = 2.2;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    const dotTexture = createGlowDotTexture(primaryHex);
    const nodes: ConstellationNode[] = [];

    displayList.forEach((item, idx) => {
      const yNorm = 1 - ((idx + 0.5) / n) * 2;
      const rAtY = Math.sqrt(Math.max(0.05, 1 - yNorm * yNorm));
      const theta = goldenAngle * idx + 0.4;

      const localPos = new THREE.Vector3(
        Math.cos(theta) * rAtY * radiusX,
        yNorm * radiusY,
        Math.sin(theta) * rAtY * radiusZ
      );

      const dotMat = new THREE.SpriteMaterial({
        map: dotTexture,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      });
      const dotSprite = new THREE.Sprite(dotMat);
      dotSprite.scale.set(0.24, 0.24, 1);
      spritesGroup.add(dotSprite);

      const { texture: labelTex, aspect } = createCleanWordTexture(item.word, primaryHex);
      const labelMat = new THREE.SpriteMaterial({
        map: labelTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.95,
      });
      const labelSprite = new THREE.Sprite(labelMat);
      const baseLabelH = 0.42;
      const baseLabelW = Math.min(2.7, baseLabelH * aspect);
      labelSprite.scale.set(baseLabelW, baseLabelH, 1);
      spritesGroup.add(labelSprite);

      nodes.push({
        item,
        localPos,
        dotSprite,
        dotMat,
        labelSprite,
        labelMat,
        labelTex,
        baseLabelW,
        baseLabelH,
      });
    });

    // Delicate constellation edges connecting each 3D node to 2–3 non-adjacent nodes across the star map
    const edgePairs: Array<[number, number]> = [];
    const seenEdge = new Set<string>();
    const addEdge = (a: number, b: number) => {
      if (a === b || n < 2) return;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!seenEdge.has(key)) {
        seenEdge.add(key);
        edgePairs.push([a, b]);
      }
    };
    for (let i = 0; i < n; i++) {
      addEdge(i, (i + 2) % n);
      addEdge(i, (i + 3) % n);
      if (i % 2 === 0 && n > 5) {
        addEdge(i, (i + 5) % n);
      }
    }

    const linePositions = new Float32Array(edgePairs.length * 2 * 3);
    edgePairs.forEach(([a, b], idx) => {
      const pa = nodes[a].localPos;
      const pb = nodes[b].localPos;
      const off = idx * 6;
      linePositions[off] = pa.x;
      linePositions[off + 1] = pa.y;
      linePositions[off + 2] = pa.z;
      linePositions[off + 3] = pb.x;
      linePositions[off + 4] = pb.y;
      linePositions[off + 5] = pb.z;
    });

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(primaryHex),
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const lineSegments = new THREE.LineSegments(lineGeo, lineMat);
    skeletonGroup.add(lineSegments);

    // Smooth 3D quaternion trackball interaction + Raycaster picking
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const axisY = new THREE.Vector3(0, 1, 0);
    const axisX = new THREE.Vector3(1, 0, 0);
    const tmpWorld = new THREE.Vector3();

    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    let velX = 0.00035;
    let velY = 0.0018;
    let hoveredTopicId: number | null = null;

    const pickables = nodes.flatMap((nd) => [nd.labelSprite, nd.dotSprite]);

    const pickNode = (clientX: number, clientY: number): ConstellationNode | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length === 0) return null;
      const obj = hits[0].object;
      return nodes.find((nd) => nd.labelSprite === obj || nd.dotSprite === obj) ?? null;
    };

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.style.cursor = "grabbing";
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        lastX = e.clientX;
        lastY = e.clientY;

        velY = dx * 0.005;
        velX = dy * 0.005;
        skeletonGroup.rotateOnWorldAxis(axisY, velY);
        skeletonGroup.rotateOnWorldAxis(axisX, velX);
      } else {
        const hit = pickNode(e.clientX, e.clientY);
        hoveredTopicId = hit ? hit.item.topicId : null;
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasMoved = moved;
      dragging = false;
      renderer.domElement.style.cursor = "grab";
      if (!wasMoved) {
        const hit = pickNode(e.clientX, e.clientY);
        if (hit) {
          setSelected(hit.item);
          playAudio(hit.item);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.position.z = Math.max(7.5, Math.min(16.5, camera.position.z + e.deltaY * 0.0035));
    };

    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      updateLayoutOffset(w, h);
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    ro?.observe(container);
    window.addEventListener("resize", onResize);

    // Smooth 3D constellation render loop
    let rafId = 0;
    const animate = () => {
      if (!dragging) {
        velX = velX * 0.95 + 0.00025 * 0.05;
        velY = velY * 0.95 + 0.0016 * 0.05;
        skeletonGroup.rotateOnWorldAxis(axisY, velY);
        skeletonGroup.rotateOnWorldAxis(axisX, velX);
      }

      skeletonGroup.updateMatrixWorld();
      const activeSel = selectedIdRef.current;

      for (const nd of nodes) {
        tmpWorld.copy(nd.localPos).applyMatrix4(skeletonGroup.matrixWorld);
        nd.dotSprite.position.copy(tmpWorld);
        // Word label always floats cleanly right above its 3D dot at exact 3D depth
        nd.labelSprite.position.set(tmpWorld.x, tmpWorld.y + 0.24, tmpWorld.z);

        const depthNorm = THREE.MathUtils.clamp((tmpWorld.z + radiusZ) / (radiusZ * 2), 0, 1);
        const isSel = activeSel === nd.item.topicId;
        const isHover = hoveredTopicId === nd.item.topicId;

        const baseOpacity = 0.22 + depthNorm * 0.78;
        nd.labelMat.opacity = isSel ? 1 : isHover ? Math.max(0.9, baseOpacity) : baseOpacity;
        nd.dotMat.opacity = isSel ? 1 : 0.28 + depthNorm * 0.72;

        const boost = isSel ? 1.18 : isHover ? 1.08 : 1.0;
        nd.labelSprite.scale.set(nd.baseLabelW * boost, nd.baseLabelH * boost, 1);
        const dotScale = (isSel ? 0.34 : 0.23) * (0.78 + depthNorm * 0.35);
        nd.dotSprite.scale.set(dotScale, dotScale, 1);
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerUp);
      dom.removeEventListener("wheel", onWheel);

      for (const nd of nodes) {
        nd.dotMat.dispose();
        nd.labelMat.dispose();
        nd.labelTex.dispose();
      }
      dotTexture.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, [words, themeVersion]);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        overflow: "hidden",
        touchAction: "none",
      }}
    >
      <div
        ref={mountRef}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
      />

      {words.length === 0 && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "46%",
            transform: "translate(-50%, -50%)",
            color: "var(--md-on-surface-variant)",
            fontSize: 14,
            pointerEvents: "none",
          }}
        >
          {emptyText}
        </div>
      )}

      {selected && (
        <div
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
            boxShadow: "0 10px 28px rgba(0,0,0,0.14)",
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
