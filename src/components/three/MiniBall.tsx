// =====================================================================================
// FILE: src/components/three/MiniBall.tsx  -  SMALL INTERACTIVE 3D FOOTBALL for page headers (used
// on /matches via next/dynamic ssr:false)
// =====================================================================================
// KEYWORDS: React Three Fiber (<Canvas>, useFrame), THREE.MathUtils.lerp (smoothing), refs to 3D
// objects (mesh/group), pointer-based tilt (state.pointer), click handler on a 3D object (onClick
// on <group>), capped DPR + low-power GPU hint, procedural texture (ballTexture.ts).
// CROSS-Q: WHY R3F?  A: write three.js scenes declaratively as React components; the render loop is
// handled by Canvas. WHY dpr={[1, 1.5]}?  A: cap the pixel ratio to protect performance. WHY
// powerPreference 'low-power'?  A: this is only decoration, avoid waking the discrete GPU. WHY
// mutate refs in useFrame instead of state?  A: per-frame state updates would re-render React 60
// times a second.
// 'use client': needs the browser (WebGL).
"use client";

// Suspense: wraps the scene (fallback null). useMemo caches the texture; useRef holds 3D object
// references.
import { Suspense, useMemo, useRef } from "react";
// Canvas = the WebGL surface/renderer; useFrame = callback on every rendered frame.
import { Canvas, useFrame } from "@react-three/fiber";
// THREE = three.js (math + material + geometry classes).
import * as THREE from "three";
// Procedural football texture.
import { makeBallTexture } from "./ballTexture";

/**
 * Lightweight interactive football — no postprocessing, capped DPR — for page
 * headers. Rolls lazily, leans toward the cursor, and a click kicks it into a
 * fast spin.
 */
// Ball: the sphere + a ground ring.
function Ball({ glow }: { glow: string }) {
  // Ref to the sphere mesh.
  const mesh = useRef<THREE.Mesh>(null);
  // Ref to the group (the whole ball + ring) used for the cursor lean.
  const group = useRef<THREE.Group>(null);
  // spin = current rotation speed (rad/s); starts at a lazy 0.4.
  const spin = useRef(0.4);
  // Texture is created once (useMemo with [] deps).
  const texture = useMemo(() => makeBallTexture(), []);

  // Runs every frame: `state` has the scene/pointer, `delta` = seconds since the previous frame
  // (makes animation frame-rate independent).
  useFrame((state, delta) => {
    // Ease the spin back toward 0.4 (a click kick decays).
    spin.current = THREE.MathUtils.lerp(spin.current, 0.4, delta * 0.9);
    // Rotate the sphere around Y (fast) and a little around X.
    if (mesh.current) {
      mesh.current.rotation.y += delta * spin.current;
      mesh.current.rotation.x += delta * spin.current * 0.3;
    }
    // Lean the group toward the cursor: z rotation and y position follow state.pointer (normalised
    // -1..1) with lerp smoothing (factor 0.08 per frame).
    if (group.current) {
      group.current.rotation.z = THREE.MathUtils.lerp(
        group.current.rotation.z,
        -state.pointer.x * 0.5,
        0.08,
      );
      group.current.position.y = THREE.MathUtils.lerp(
        group.current.position.y,
        state.pointer.y * 0.15,
        0.08,
      );
    }
  });

  // The group; clicking anywhere on it sets spin to 6 (a fast spin = the 'kick').
  return (
    <group ref={group} onClick={() => (spin.current = 6)}>
      {/* The ball mesh: sphere geometry (radius 1.15, 48x48 segments) + a standard PBR */}
      {/* material. */}
      <mesh ref={mesh}>
        {/* args = constructor arguments of the three.js SphereGeometry. */}
        <sphereGeometry args={[1.15, 48, 48]} />
        {/* map = colour texture; bumpMap = the same texture reused as relief; */}
        {/* roughness/metalness set the shininess. */}
        <meshStandardMaterial
          map={texture}
          bumpMap={texture}
          bumpScale={0.5}
          roughness={0.35}
          metalness={0.05}
        />
      </mesh>
      {/* Ring under the ball (a flat green halo): rotated -90 degrees to lie on the ground. */}
      <mesh position={[0, -1.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        {/* Ring geometry: inner/outer radius, 48 segments. */}
        <ringGeometry args={[0.85, 1.1, 48]} />
        {/* Transparent glowing material in the theme colour; DoubleSide so it is visible */}
        {/* from both sides. */}
        <meshBasicMaterial color={glow} transparent opacity={0.22} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

// MiniBall: the exported scene; `glow` = theme highlight colour (default green).
export default function MiniBall({ glow = "#1ad17a" }: { glow?: string }) {
  return (
    // Canvas props below: dpr range, camera, and renderer options.
    <Canvas
      // Pixel ratio between 1 and 1.5 (performance cap).
      dpr={[1, 1.5]}
      // Perspective camera slightly in front, 45 degree field of view.
      camera={{ position: [0, 0, 3.4], fov: 45 }}
      // Antialiased, transparent background (alpha) and low-power GPU preference.
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
    >
      {/* Suspense fallback null: render nothing while assets resolve. */}
      <Suspense fallback={null}>
        {/* Soft ambient light so shadows aren't black. */}
        <ambientLight intensity={0.55} />
        {/* Main directional light (key light) from the upper right. */}
        <directionalLight position={[4, 5, 3]} intensity={2} />
        {/* Coloured point light from the lower left (theme glow) for rim colour. */}
        <pointLight position={[-4, -2, 2]} intensity={12} color={glow} />
        {/* The ball itself. */}
        <Ball glow={glow} />
      </Suspense>
    </Canvas>
  );
}
