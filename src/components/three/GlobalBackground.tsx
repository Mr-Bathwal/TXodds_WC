// =====================================================================================
// FILE: src/components/three/GlobalBackground.tsx  -  THE FIXED 3D BACKGROUND BEHIND EVERY PAGE
// (drifting particles + receding pitch grid), mounted once in app/layout.tsx
// =====================================================================================
// KEYWORDS: React Three Fiber <Canvas>, <points> + BufferGeometry with a Float32Array of 500 random
// positions, additive blending, parallax toward the pointer (useFrame + lerp), fixed/-z-10
// container with pointer-events-none, eventSource on document.body (so pointer moves register even
// though the canvas is behind the page).
// CROSS-Q: WHY eventSource = document.body?  A: the canvas is behind the UI (pointer-events: none),
// so it would never receive mouse events itself. WHY antialias false and dpr max 1.25?  A: it's a
// background; save GPU. WHY random positions inside useMemo?  A: generated once, otherwise the
// particles would jump on every re-render.
// 'use client': WebGL needs the browser.
"use client";

// Suspense, useMemo (stable data), useRef (3D object refs).
import { Suspense, useMemo, useRef } from "react";
// R3F Canvas + per-frame hook.
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
// useTheme: gives theme.three colours so the background follows the selected theme.
import { useTheme } from "@/lib/theme";

/**
 * Ambient 3D layer behind every page: a drifting particle field plus a faint
 * receding pitch grid, both parallaxing toward the cursor. Deliberately cheap —
 * no postprocessing, capped DPR — so the app stays fast while feeling alive.
 */

// Particles: 500 points scattered in a box (24 wide, 14 tall, 10 deep, pushed back by 3).
function Particles({ color }: { color: string }) {
  // Ref to the Points object.
  const ref = useRef<THREE.Points>(null);
  // Positions array created once.
  const positions = useMemo(() => {
    // Number of particles.
    const n = 500;
    // Float32Array of n*3 numbers (x, y, z per point) - the format WebGL buffers expect.
    const arr = new Float32Array(n * 3);
    // Fill with random coordinates centred around 0.
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 24;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 14;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 10 - 3;
    }
    return arr;
  }, []);

  // Every frame: slowly spin the whole cloud (0.012 rad/s).
  useFrame((state, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.012;
    // Parallax: tilt the cloud slightly toward the pointer using lerp (small factors = lazy, smooth
    // follow).
    // Parallax toward pointer.
    ref.current.rotation.x = THREE.MathUtils.lerp(
      ref.current.rotation.x,
      -state.pointer.y * 0.12,
      0.03,
    );
    ref.current.rotation.z = THREE.MathUtils.lerp(
      ref.current.rotation.z,
      state.pointer.x * 0.06,
      0.03,
    );
  });

  // Render a three.js Points object.
  return (
    // <points> = the particle system.
    <points ref={ref}>
      {/* BufferGeometry holds the vertex data. */}
      <bufferGeometry>
        {/* attach='attributes-position' hands the Float32Array to the 'position' attribute; */}
        {/* args=[array, itemSize 3]. */}
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      {/* Tiny translucent dots; additive blending makes overlaps glow; depthWrite off avoids */}
      {/* sorting artefacts; sizeAttenuation makes far dots smaller. */}
      <pointsMaterial
        size={0.045}
        color={color}
        transparent
        opacity={0.5}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// PitchGrid: a faint grid on the floor receding into the distance.
/** Faint pitch-line grid receding into the distance. */
function PitchGrid({ color }: { color: string }) {
  const ref = useRef<THREE.Group>(null);
  // Every frame: slide the grid horizontally toward the pointer (x * 0.8).
  useFrame((state) => {
    if (!ref.current) return;
    ref.current.position.x = THREE.MathUtils.lerp(
      ref.current.position.x,
      state.pointer.x * 0.8,
      0.02,
    );
  });
  return (
    // Grid group: pushed down and back and tilted almost flat (-PI/2.15).
    <group ref={ref} position={[0, -3.4, -4]} rotation={[-Math.PI / 2.15, 0, 0]}>
      {/* gridHelper: size 40, 26 divisions, line colours from the theme. */}
      <gridHelper args={[40, 26, color, color]}>
        {/* Very faint, transparent line material. */}
        <meshBasicMaterial transparent opacity={0.07} depthWrite={false} />
      </gridHelper>
    </group>
  );
}

// GlobalBackground: the exported component.
export default function GlobalBackground() {
  // Current theme (for particle and grid colours).
  const { theme } = useTheme();
  return (
    // Fixed full-screen layer behind everything (-z-10), ignoring pointer events, hidden from
    // assistive tech.
    <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden>
      {/* Canvas: capped pixel ratio (1-1.25), camera 6 units back, antialias off + */}
      {/* transparent + low-power for cheapness. */}
      <Canvas
        dpr={[1, 1.25]}
        camera={{ position: [0, 0, 6], fov: 50 }}
        gl={{ antialias: false, alpha: true, powerPreference: "low-power" }}
        // Listen to pointer events on document.body (guarded for SSR) ...
        eventSource={typeof document !== "undefined" ? document.body : undefined}
        // ... using clientX/clientY style coordinates.
        eventPrefix="client"
      >
        {/* Suspense fallback null. */}
        <Suspense fallback={null}>
          {/* Particles in the theme's particle colour. */}
          <Particles color={theme.three.particles} />
          {/* Grid in the theme's glow colour. */}
          <PitchGrid color={theme.three.glow} />
        </Suspense>
      </Canvas>
    </div>
  );
}
