// =====================================================================================
// FILE: src/components/three/ballTexture.ts  -  PROCEDURAL FOOTBALL TEXTURE (drawn with the 2D
// canvas API, no image file)
// =====================================================================================
// KEYWORDS: HTML <canvas> 2D context, THREE.CanvasTexture, equirectangular (2:1) map wrapped around
// a sphere, hexagon web + black pentagons, sRGB colour space, anisotropy.
// USED BY: MiniBall.tsx (the ball on /matches). NOTE: FootballScene.tsx contains its own identical
// copy of this function (duplicate code - FootballScene itself is currently not imported by any
// page).
// CROSS-Q: WHY draw a texture in code?  A: no external asset to download, always sharp enough, and
// fully themeable. WHY a canvas size of 1024x512?  A: a sphere's UV map is 2:1 (360 deg x 180 deg).
// three.js namespace (needs a browser: it creates a <canvas>).
import * as THREE from "three";

// makeBallTexture(): returns a texture to use as `map` (and bumpMap) on a sphere.
/** Draws the classic black-pentagon football pattern onto an equirect canvas. */
export function makeBallTexture(): THREE.CanvasTexture {
  // Canvas size: 1024 x 512 pixels (2:1 = a full sphere unwrapped).
  const w = 1024;
  const h = 512;
  // Create an off-screen canvas element and size it.
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  // 2D drawing context (non-null assertion `!`: it exists in any real browser).
  const ctx = c.getContext("2d")!;

  // Base leather colour: a vertical white-to-light-grey gradient for subtle shading.
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, "#f4f6f8");
  base.addColorStop(0.5, "#ffffff");
  base.addColorStop(1, "#e9edf1");
  // Fill the whole canvas with the gradient.
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // pentagon(cx, cy, r, rot): trace a regular five-sided path (angles 72 degrees apart, rotated by
  // `rot`).
  const pentagon = (cx: number, cy: number, r: number, rot = 0) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = rot + (i * 2 * Math.PI) / 5 - Math.PI / 2;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // Panel seams: faint dark thin lines.
  ctx.strokeStyle = "rgba(30,38,46,0.18)";
  ctx.lineWidth = 3;
  // hexR = radius of each hexagon cell.
  const hexR = 74;
  // Loop over a grid of rows and columns (starting at -1 so the edges are covered).
  for (let row = -1; row < 6; row++) {
    for (let col = -1; col < 9; col++) {
      // Hex-grid centre: odd rows are shifted by half a cell (the honeycomb offset).
      const cx = col * hexR * 1.78 + (row % 2 ? hexR * 0.89 : 0);
      const cy = row * hexR * 1.54 + 40;
      ctx.beginPath();
      // Trace the six corners of a hexagon.
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const x = cx + hexR * Math.cos(a);
        const y = cy + hexR * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      // Stroke (draw the outline of) the hexagon.
      ctx.stroke();
    }
  }

  // Black pentagon colour.
  ctx.fillStyle = "#12181f";
  // Three rows of five pentagons at different heights; the middle row is shifted by half a step
  // (phase 0.5) so they wrap nicely.
  const rows = [
    { y: 90, n: 5, r: 46, phase: 0 },
    { y: 256, n: 5, r: 52, phase: 0.5 },
    { y: 422, n: 5, r: 46, phase: 0 },
  ];
  // For each row and each pentagon...
  for (const { y, n, r, phase } of rows) {
    for (let i = 0; i < n; i++) {
      // ...x position spread evenly across the texture width.
      const x = ((i + phase) / n) * w;
      // Draw and fill the pentagon (each rotated slightly differently).
      pentagon(x, y, r, i * 0.6);
      ctx.fill();
    }
  }

  // Wrap the canvas in a THREE texture.
  const tex = new THREE.CanvasTexture(c);
  // sRGB colour space so colours look right on screen.
  tex.colorSpace = THREE.SRGBColorSpace;
  // Anisotropic filtering = sharper texture at glancing angles.
  tex.anisotropy = 8;
  // Repeat horizontally so the seam at 0/360 degrees wraps.
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
