import { CanvasTexture, Color, SRGBColorSpace } from 'three';
import type { DieDefinition } from './definitions';
import type { AtlasLayout, FaceLayout } from './geometry';

const FONT_STACK = '"Arial Rounded MT Bold", "Varela Round", "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
const NUMERAL_COLOR = '#fbf6ea';

function shade(hex: string, amount: number): string {
  const c = new Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

/**
 * Draws a numeral centred at (x, y) with its "up" rotated by `angle`
 * (radians, clockwise on the canvas). 6 and 9 get an underline.
 */
function drawNumeral(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  angle: number,
  maxWidth: number,
  fill: string = NUMERAL_COLOR,
  shadow = true,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.font = `700 ${size}px ${FONT_STACK}`;
  let m = ctx.measureText(text);
  if (m.width > maxWidth) {
    const s = maxWidth / m.width;
    ctx.scale(s, s);
    m = ctx.measureText(text);
  }
  const ascent = m.actualBoundingBoxAscent;
  const descent = m.actualBoundingBoxDescent;
  const underline = text === '6' || text === '9';
  const lineGap = size * 0.08;
  const lineH = size * 0.085;
  const blockH = ascent + descent + (underline ? lineGap + lineH : 0);
  const baseline = -blockH / 2 + ascent;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = size * 0.06;
    ctx.shadowOffsetY = size * 0.025;
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, baseline);
  if (underline) {
    const w = m.width * 0.78;
    const top = baseline + descent + lineGap;
    ctx.beginPath();
    ctx.roundRect(-w / 2, top, w, lineH, lineH / 2);
    ctx.fill();
  }
  ctx.restore();
}

function tracePolygon(ctx: CanvasRenderingContext2D, f: FaceLayout) {
  ctx.beginPath();
  f.polygon.forEach((p, i) => {
    const px = f.cx + p.x * f.scale;
    const py = f.cy - p.y * f.scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

/** Procedurally draws the number atlas for one die type. */
export function createDieTexture(def: DieDefinition, atlas: AtlasLayout, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = atlas.width;
  canvas.height = atlas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');

  // Base colour everywhere (bevels and gaps sample this).
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, atlas.width, atlas.height);

  const light = shade(color, 0.06);
  const dark = shade(color, -0.05);

  def.faces.forEach((face, fi) => {
    const f = atlas.faces[fi];
    // Subtle radial gradient across the face for depth.
    const grad = ctx.createRadialGradient(f.cx, f.cy - f.inradiusPx * 0.3, 0, f.cx, f.cy, f.inradiusPx * 1.6);
    grad.addColorStop(0, light);
    grad.addColorStop(1, dark);
    tracePolygon(ctx, f);
    ctx.fillStyle = grad;
    ctx.fill();

    if (def.readMode === 'vertex') {
      // d4: one number near each corner, pointing towards that corner.
      const size = f.inradiusPx * 0.62;
      face.vertexIndices.forEach((vi, k) => {
        const c = f.corners[k];
        const pos = { x: c.x * 0.5, y: c.y * 0.5 };
        const angle = Math.atan2(c.x, c.y);
        drawNumeral(ctx, String(def.vertexValues[vi]), f.cx + pos.x * f.scale, f.cy - pos.y * f.scale, size, angle, size);
      });
    } else {
      const sides = face.vertexIndices.length;
      const factor = sides === 3 ? 1.05 : sides === 4 ? 1.05 : 0.95;
      const size = f.inradiusPx * factor;
      // Shift triangle numerals slightly towards the "up" vertex for optical centring.
      const offsetY = sides === 3 ? f.inradiusPx * 0.08 : 0;
      drawNumeral(ctx, String(face.value), f.cx, f.cy - offsetY, size, 0, f.inradiusPx * 1.45);
    }
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Emissive mask for the glowing state: bright face centres that fall off
 * towards the edges (bevels / gaps stay a dim shade of the glow colour) and dark numerals, so the
 * numbers stay readable while the die glows.
 */
export function createGlowMask(def: DieDefinition, atlas: AtlasLayout): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = atlas.width;
  canvas.height = atlas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');

  ctx.fillStyle = '#5a5a5a';
  ctx.fillRect(0, 0, atlas.width, atlas.height);

  def.faces.forEach((face, fi) => {
    const f = atlas.faces[fi];
    const grad = ctx.createRadialGradient(f.cx, f.cy, 0, f.cx, f.cy, f.inradiusPx * 1.35);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.55, '#d0d0d0');
    grad.addColorStop(1, '#6a6a6a');
    tracePolygon(ctx, f);
    ctx.fillStyle = grad;
    ctx.fill();

    if (def.readMode === 'vertex') {
      const size = f.inradiusPx * 0.62;
      face.vertexIndices.forEach((vi, k) => {
        const c = f.corners[k];
        const angle = Math.atan2(c.x, c.y);
        drawNumeral(ctx, String(def.vertexValues[vi]), f.cx + c.x * 0.5 * f.scale, f.cy - c.y * 0.5 * f.scale, size, angle, size, '#000', false);
      });
    } else {
      const sides = face.vertexIndices.length;
      const factor = sides === 3 ? 1.05 : sides === 4 ? 1.05 : 0.95;
      const size = f.inradiusPx * factor;
      const offsetY = sides === 3 ? f.inradiusPx * 0.08 : 0;
      drawNumeral(ctx, String(face.value), f.cx, f.cy - offsetY, size, 0, f.inradiusPx * 1.45, '#000', false);
    }
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
