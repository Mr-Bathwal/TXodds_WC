// =====================================================================================
// FILE: src/components/three/TrophyScene.tsx  -  GOLDEN TROPHY 3D SCENE   [NOT CURRENTLY IMPORTED
// BY ANY PAGE - unused/experimental]
// =====================================================================================
// KEYWORDS: THREE.LatheGeometry (a 2D profile curve revolved around the Y axis = a vase/cup shape),
// THREE.SplineCurve, MeshPhysicalMaterial (metalness 1 + clearcoat = polished gold), hover -> spin
// impulse that decays + eases back to front-facing pose, responsive placement from state.viewport,
// Bloom.
// CROSS-Q: WHY a lathe?  A: a trophy is rotationally symmetric, so one profile curve spun 360
// degrees is a few lines of code instead of a 3D model file. WHY impulse + decay?  A: spin velocity
// is the state; each frame it decays toward 0 (lerp) so the motion feels physical.
// 'use client': WebGL.
"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, Sparkles } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";

/**
 * Golden championship trophy — landing hero. Sits perfectly upright and calm;
 * hovering it makes it swell slightly and take one smooth celebratory spin,
 * then it eases back to rest in its place. Realistic gold via a clearcoated
 * physical material.
 */

// SceneColors: theme colours passed in as props (WebGL materials can't read CSS variables).
interface SceneColors {
  glow: string;
  cool: string;
  warm: string;
  particles: string;
}

// useCup: build the cup geometry once.
function useCup(): THREE.LatheGeometry {
  return useMemo(() => {
    // Profile curve: a smooth spline through points (x = radius, y = height) from the foot to the
    // rim of the cup.
    const spline = new THREE.SplineCurve([
      new THREE.Vector2(0.46, 0.0),
      new THREE.Vector2(0.44, 0.05),
      new THREE.Vector2(0.3, 0.09),
      new THREE.Vector2(0.14, 0.17),
      new THREE.Vector2(0.09, 0.32),
      new THREE.Vector2(0.11, 0.46),
      new THREE.Vector2(0.07, 0.6),
      new THREE.Vector2(0.08, 0.76),
      new THREE.Vector2(0.17, 0.9),
      new THREE.Vector2(0.29, 1.04),
      new THREE.Vector2(0.34, 1.2),
      new THREE.Vector2(0.32, 1.34),
      new THREE.Vector2(0.3, 1.4),
    ]);
    // Revolve 72 sampled points around the vertical axis in 72 segments -> a solid of revolution.
    return new THREE.LatheGeometry(spline.getPoints(72), 72);
  }, []);
}

// Trophy component with hover/click spin.
function Trophy({ colors }: { colors: SceneColors }) {
  const group = useRef<THREE.Group>(null);
  // vel = spin velocity (only changed by hover/click impulses).
  const vel = useRef(0); // spin velocity — only from hover/click impulses
  // hovered -> slightly enlarges.
  const [hovered, setHovered] = useState(false);
  const cup = useCup();

  // Gold material: metal, fairly smooth, with a clearcoat for extra shine.
  const gold = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#f2c14e",
        metalness: 1,
        roughness: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.15,
        envMapIntensity: 1.15,
      }),
    [],
  );
  // Dark plinth (base) material.
  const plinth = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#10151c",
        metalness: 0.5,
        roughness: 0.4,
        envMapIntensity: 0.6,
      }),
    [],
  );

  // Every frame...
  useFrame((state, delta) => {
    if (!group.current) return;
    // Spin impulse decays to stillness — the trophy rests facing forward.
    // Spin velocity decays toward 0 (frame-rate independent via delta).
    vel.current = THREE.MathUtils.lerp(vel.current, 0, delta * 1.6);
    // Apply the spin.
    group.current.rotation.y += vel.current * delta;
    // Once the spin has died down, ease back to the front-facing pose.
    // Once nearly still, ease back to the nearest front-facing angle (a multiple of 2*PI).
    if (Math.abs(vel.current) < 0.25) {
      const settled = Math.round(group.current.rotation.y / (Math.PI * 2)) * Math.PI * 2;
      group.current.rotation.y = THREE.MathUtils.lerp(group.current.rotation.y, settled, delta * 2.5);
    }

    // wide = is the viewport wide? Decides placement/scale.
    const wide = state.viewport.width > 5.2;
    // Move the trophy right of centre on wide screens (so the headline stays clear), centred on
    // narrow ones.
    group.current.position.x = THREE.MathUtils.lerp(
      group.current.position.x,
      wide ? state.viewport.width / 3.6 : 0,
      0.06,
    );
    group.current.position.y = THREE.MathUtils.lerp(
      group.current.position.y,
      wide ? -0.9 : -1.9,
      0.06,
    );
    // Scale: smaller on phones, +14% on hover.
    const s = (wide ? 0.85 : 0.62) * (hovered ? 1.14 : 1);
    group.current.scale.setScalar(THREE.MathUtils.lerp(group.current.scale.x, s, 0.09));
  });

  // Return the 3D objects.
  return (
    // Float: very subtle bobbing (no rotation).
    <Float speed={1.1} rotationIntensity={0} floatIntensity={0.25}>
      {/* Group handling pointer events: hover starts one celebratory spin (velocity 7), */}
      {/* click gives a bigger kick (10). */}
      <group
        ref={group}
        onPointerOver={() => {
          setHovered(true);
          vel.current = 7; // one smooth celebratory spin
        }}
        onPointerOut={() => setHovered(false)}
        onClick={() => (vel.current = 10)}
      >
        {/* Plinth: a short cylinder. */}
        <mesh material={plinth} position={[0, -0.12, 0]}>
          <cylinderGeometry args={[0.56, 0.62, 0.24, 64]} />
        </mesh>
        {/* The cup itself (lathe geometry + gold material). */}
        <mesh geometry={cup} material={gold} />
        {/* A faint glow ring on the floor in the theme colour. */}
        <mesh position={[0, -0.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.72, 0.92, 64]} />
          <meshBasicMaterial color={colors.glow} transparent opacity={0.08} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </Float>
  );
}

// TrophyScene: the exported scene.
export default function TrophyScene({ colors }: { colors: SceneColors }) {
  return (
    // Canvas settings (pixel ratio, camera, renderer).
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [0, 0.4, 5.2], fov: 42 }}
      gl={{ antialias: true, alpha: true }}
    >
      {/* Lights: ambient, two directionals, a warm point light from below. */}
      <Suspense fallback={null}>
        <ambientLight intensity={0.35} />
        <directionalLight position={[6, 8, 4]} intensity={2.2} color="#ffffff" />
        <directionalLight position={[-5, 3, -2]} intensity={0.8} color="#ffe9c4" />
        <pointLight position={[0, -2, 3]} intensity={6} color="#ffd98a" />

        {/* The trophy. */}
        <Trophy colors={colors} />

        {/* Floating sparkle particles in the theme colour. */}
        <Sparkles count={70} scale={9} size={1.8} speed={0.22} color={colors.particles} opacity={0.4} />

        {/* Inline lighting environment (Lightformers) for gold reflections. */}
        <Environment resolution={256}>
          <Lightformer intensity={2} position={[0, 5, -6]} scale={[12, 4, 1]} color="#fff6e0" />
          <Lightformer intensity={0.9} position={[-6, 0, 2]} scale={[3, 8, 1]} color="#ffffff" />
          <Lightformer intensity={0.9} position={[6, 0, 2]} scale={[3, 8, 1]} color="#ffe9c4" />
        </Environment>

        {/* Bloom for a soft glow on highlights. */}
        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={0.7} luminanceSmoothing={0.3} intensity={0.3} />
        </EffectComposer>
      </Suspense>
    </Canvas>
  );
}
