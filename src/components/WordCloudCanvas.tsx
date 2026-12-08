import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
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

interface WordSpriteMeta {
  item: NebulaWordItem;
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  baseScaleX: number;
  baseScaleY: number;
}

function readThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    primary: styles.getPropertyValue("--md-primary").trim() || "#1D5FA7",
    onSurface: styles.getPropertyValue("--md-on-surface").trim() || "#191C22",
    tertiary: styles.getPropertyValue("--md-tertiary").trim() || "#6D5677",
    outline: styles.getPropertyValue("--md-outline").trim() || "#747781",
  };
}

/**
 * Renders a word once onto a high-DPI offscreen canvas texture for true WebGL 3D Sprite rendering.
 * Perspective scaling and depth happen purely in the Three.js 3D camera/projection pipeline.
 */
function createWordTexture(
  text: string,
  color: string,
  glowColor: string,
  highlighted: boolean
): { texture: THREE.CanvasTexture; aspect: number } {
  const fontSize = 68;
  const padX = 44;
  const padY = 26;

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d");
  const font = `${highlighted ? 800 : 700} ${fontSize}px "Segoe UI Variable Display", "HarmonyOS Sans SC", "Microsoft YaHei UI", system-ui, sans-serif`;
  let textWidth = text.length * fontSize * 0.58;
  if (mctx) {
    mctx.font = font;
    textWidth = Math.ceil(mctx.measureText(text).width);
  }

  const width = Math.max(128, textWidth + padX * 2);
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

    if (highlighted) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 22;
    } else {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 8;
    }
    ctx.fillStyle = color;
    ctx.fillText(text, width / 2, height / 2 + 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return { texture, aspect: width / height };
}

function createStarCircleTexture(color: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, color);
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildOrbitRing(radius: number, color: string, opacity: number): THREE.LineLoop {
  const segments = 96;
  const positions = new Float32Array(segments * 3);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * radius;
    positions[i * 3 + 1] = Math.sin(a) * radius;
    positions[i * 3 + 2] = 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
  });
  return new THREE.LineLoop(geo, mat);
}

/**
 * True Three.js WebGL 3D Nebula Word Cloud:
 * - Real 3D PerspectiveCamera & WebGLRenderer (no CSS font-size emulation)
 * - Fibonacci-sphere 3D word sprites + tilted 3D orbital rings + 3D starfield dust
 * - Smooth 3D quaternion trackball drag with inertia & wheel zoom
 * - True 3D Raycaster picking for word focus & pronunciation playback
 */
export const WordCloudCanvas: React.FC<WordCloudCanvasProps> = ({ words, emptyText }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<StudyAudioController | null>(null);
  const [selected, setSelected] = useState<NebulaWordItem | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const [themeVersion, setThemeVersion] = useState(0);

  // Observe Material 3 theme attribute changes (`data-theme` / `data-accent`) so WebGL colors stay in sync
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
    audioRef.current.playUrl(item.audioUri);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || words.length === 0) return;

    const colors = readThemeColors();
    const scene = new THREE.Scene();

    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.1, 100);
    camera.position.set(0, 0, initW <= 820 ? 10.6 : 9.2);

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

    const nebulaGroup = new THREE.Group();
    scene.add(nebulaGroup);

    const updateLayoutOffset = (w: number, h: number) => {
      const isMobile = w <= 820;
      nebulaGroup.position.set(0, isMobile ? 0.72 : 0.08, 0);
      camera.aspect = Math.max(0.1, w / Math.max(1, h));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    updateLayoutOffset(initW, initH);

    // 1. Subtle 3D orbital rings
    const ringOuter = buildOrbitRing(3.65, colors.primary, 0.18);
    ringOuter.rotation.set(Math.PI * 0.36, Math.PI * 0.12, 0);
    nebulaGroup.add(ringOuter);

    const ringInner = buildOrbitRing(2.55, colors.tertiary, 0.15);
    ringInner.rotation.set(-Math.PI * 0.28, Math.PI * 0.42, 0);
    nebulaGroup.add(ringInner);

    // 2. Subtle 3D starfield dust inside & around the sphere
    const starCount = 150;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 1.6 + Math.random() * 2.8;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starTexture = createStarCircleTexture(colors.primary);
    const starMat = new THREE.PointsMaterial({
      size: 0.11,
      map: starTexture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const starPoints = new THREE.Points(starGeo, starMat);
    nebulaGroup.add(starPoints);

    // 3. True 3D Fibonacci-sphere Word Sprites
    const displayList = words.slice(0, 34);
    const sphereRadius = 3.15;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const spriteMetas: WordSpriteMeta[] = [];

    displayList.forEach((item, idx) => {
      const yNorm = 1 - ((idx + 0.5) / displayList.length) * 2;
      const rAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * idx;

      const isAccentWord = idx % 3 === 0;
      const textColor = isAccentWord ? colors.primary : colors.onSurface;
      const { texture, aspect } = createWordTexture(item.word, textColor, colors.primary, isAccentWord);

      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 1,
      });

      const sprite = new THREE.Sprite(material);
      sprite.position.set(
        Math.cos(theta) * rAtY * sphereRadius,
        yNorm * sphereRadius,
        Math.sin(theta) * rAtY * sphereRadius
      );

      // Fixed 3D world-space size — perspective camera handles near/far scaling naturally!
      const baseScaleY = 0.52;
      const baseScaleX = Math.min(2.4, baseScaleY * aspect);
      sprite.scale.set(baseScaleX, baseScaleY, 1);
      sprite.userData = { topicId: item.topicId };

      nebulaGroup.add(sprite);
      spriteMetas.push({ item, sprite, material, texture, baseScaleX, baseScaleY });
    });

    // Interaction state: 3D quaternion trackball drag + inertia + Raycaster picking
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const axisY = new THREE.Vector3(0, 1, 0);
    const axisX = new THREE.Vector3(1, 0, 0);
    const worldPos = new THREE.Vector3();

    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    let velX = 0.0005;
    let velY = 0.0024;
    let hoveredTopicId: number | null = null;

    const pickSprite = (clientX: number, clientY: number): WordSpriteMeta | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        spriteMetas.map((m) => m.sprite),
        false
      );
      if (hits.length === 0) return null;
      const hitSprite = hits[0].object as THREE.Sprite;
      return spriteMetas.find((m) => m.sprite === hitSprite) ?? null;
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

        velY = dx * 0.0055;
        velX = dy * 0.0055;
        nebulaGroup.rotateOnWorldAxis(axisY, velY);
        nebulaGroup.rotateOnWorldAxis(axisX, velX);
      } else {
        const hit = pickSprite(e.clientX, e.clientY);
        hoveredTopicId = hit ? hit.item.topicId : null;
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasMoved = moved;
      dragging = false;
      renderer.domElement.style.cursor = "grab";
      if (!wasMoved) {
        const hit = pickSprite(e.clientX, e.clientY);
        if (hit) {
          setSelected(hit.item);
          playAudio(hit.item);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.position.z = Math.max(6.8, Math.min(12.2, camera.position.z + e.deltaY * 0.0035));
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

    // 60/120fps WebGL render loop with smooth inertia & real 3D camera-space depth opacity
    let rafId = 0;
    const animate = () => {
      if (!dragging) {
        velX = velX * 0.95 + 0.00035 * 0.05;
        velY = velY * 0.95 + 0.0022 * 0.05;
        nebulaGroup.rotateOnWorldAxis(axisY, velY);
        nebulaGroup.rotateOnWorldAxis(axisX, velX);
      }

      ringOuter.rotation.z += 0.0008;
      ringInner.rotation.z -= 0.0011;

      // Smoothly attenuate back-hemisphere sprites in real 3D world space for clear depth reading
      const activeSel = selectedIdRef.current;
      for (const meta of spriteMetas) {
        meta.sprite.getWorldPosition(worldPos);
        // z ranges roughly from -sphereRadius (back) to +sphereRadius (front)
        const depthNorm = THREE.MathUtils.clamp(
          (worldPos.z + sphereRadius) / (sphereRadius * 2),
          0,
          1
        );
        const isSel = activeSel === meta.item.topicId;
        const isHover = hoveredTopicId === meta.item.topicId;

        meta.material.opacity = isSel ? 1 : isHover ? Math.max(0.85, depthNorm) : 0.18 + depthNorm * 0.82;
        const boost = isSel ? 1.24 : isHover ? 1.12 : 1.0;
        meta.sprite.scale.set(meta.baseScaleX * boost, meta.baseScaleY * boost, 1);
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

      for (const meta of spriteMetas) {
        meta.material.dispose();
        meta.texture.dispose();
      }
      starGeo.dispose();
      starMat.dispose();
      starTexture.dispose();
      ringOuter.geometry.dispose();
      (ringOuter.material as THREE.Material).dispose();
      ringInner.geometry.dispose();
      (ringInner.material as THREE.Material).dispose();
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
        background:
          "radial-gradient(circle at 50% 48%, color-mix(in srgb, var(--md-primary) 13%, transparent) 0%, color-mix(in srgb, var(--md-tertiary) 6%, transparent) 38%, transparent 72%)",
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
