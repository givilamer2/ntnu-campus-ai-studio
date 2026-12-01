import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { buildNpcRig, type NpcRig } from '../three/architectureModels';
import type { NpcAppearance } from '../sim/types';

interface LiveAvatarPreview3DProps {
  appearance: NpcAppearance;
  isHumanControlled?: boolean;
  heightClass?: string;
  label?: string;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const LiveAvatarPreview3D: React.FC<LiveAvatarPreview3DProps> = ({
  appearance,
  isHumanControlled = true,
  heightClass = 'h-56 sm:h-64',
  label = 'Drag to spin 360°',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<NpcRig | null>(null);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const appearanceRef = useRef(appearance);
  const isHumanRef = useRef(isHumanControlled);
  const yawRef = useRef(0.35);

  appearanceRef.current = appearance;
  isHumanRef.current = isHumanControlled;

  const disposeObject = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material?.dispose();
        }
      }
    });
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = Math.max(180, container.clientWidth || 260);
    const h = Math.max(180, container.clientHeight || 240);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, w / h, 0.1, 40);
    camera.position.set(0, 1.58, 4.15);
    camera.lookAt(0, 1.05, 0);

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xfef3c7, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
    keyLight.position.set(2.8, 4.4, 3.6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.72);
    rimLight.position.set(-3.2, 2.6, -2.5);
    scene.add(rimLight);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);
    stageGroupRef.current = stageGroup;

    // Chamfered display pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.08, 0.18, 28),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.12 }),
    );
    pedestal.position.y = -0.09;
    stageGroup.add(pedestal);

    const pedestalRing = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 0.96, 32),
      new THREE.MeshBasicMaterial({ color: 0x06b6d4, side: THREE.DoubleSide }),
    );
    pedestalRing.rotation.x = -Math.PI / 2;
    pedestalRing.position.y = 0.006;
    stageGroup.add(pedestalRing);

    const shadowTex = createSoftShadowTexture();
    shadowTexRef.current = shadowTex;

    const mountRig = () => {
      if (rigRef.current) {
        stageGroup.remove(rigRef.current.root);
        disposeObject(rigRef.current.root);
      }
      const rig = buildNpcRig(appearanceRef.current, shadowTex);
      rig.moodGroup.visible = false;
      rig.playerCrownGroup.visible = Boolean(isHumanRef.current);
      stageGroup.add(rig.root);
      rigRef.current = rig;
    };
    mountRig();

    // Drag-to-spin 360°
    let dragging = false;
    let lastX = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yawRef.current += dx * 0.015;
    };
    const onUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    renderNowRef.current = () => {
      if (!disposed) renderer.render(scene, camera);
    };

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(120, entry.contentRect.width);
        const nh = Math.max(120, entry.contentRect.height);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        renderer.render(scene, camera);
      }
    });
    ro.observe(container);

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      if (!dragging) {
        yawRef.current += dt * 0.55;
      }

      if (rigRef.current) {
        rigRef.current.root.rotation.y = yawRef.current;
        rigRef.current.bodyGroup.position.y = Math.sin(elapsed * 2.4) * 0.02;
        rigRef.current.leftArm.rotation.x = Math.sin(elapsed * 1.8) * 0.08;
        rigRef.current.rightArm.rotation.x = -Math.sin(elapsed * 1.8) * 0.08;
        if (rigRef.current.playerCrownGroup.visible) {
          rigRef.current.playerCrownGroup.children[2].rotation.y = elapsed * 2.2;
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        frameId = window.setTimeout(animate, 70);
      } else {
        frameId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      disposeObject(scene);
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rigRef.current = null;
      stageGroupRef.current = null;
      shadowTexRef.current = null;
      renderNowRef.current = null;
    };
  }, []);

  // Live hot-swap 3D outfit/hair/accessories immediately without tearing down WebGL
  useEffect(() => {
    const stageGroup = stageGroupRef.current;
    const shadowTex = shadowTexRef.current;
    if (!stageGroup || !shadowTex) return;

    if (rigRef.current) {
      stageGroup.remove(rigRef.current.root);
      disposeObject(rigRef.current.root);
    }
    const nextRig = buildNpcRig(appearance, shadowTex);
    nextRig.moodGroup.visible = false;
    nextRig.playerCrownGroup.visible = Boolean(isHumanControlled);
    nextRig.root.rotation.y = yawRef.current;
    stageGroup.add(nextRig.root);
    rigRef.current = nextRig;
    renderNowRef.current?.();
  }, [appearance, isHumanControlled]);

  return (
    <div
      className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border-2 border-[#06B6D4]/30 bg-gradient-to-b from-[#E0F2FE] via-[#F0FDFA] to-[#CCFBF1] select-none`}
    >
      <div
        ref={containerRef}
        data-testid="live-avatar-preview-3d"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />
      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-white/85 border border-[#06B6D4]/25 text-[10px] font-extrabold text-[#0F766E] whitespace-nowrap shadow-sm">
        {label}
      </div>
    </div>
  );
};
