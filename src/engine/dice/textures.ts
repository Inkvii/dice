import { CanvasTexture, Color, SRGBColorSpace } from 'three';
import { faceText, type DieStyle } from '../types';
import type { DieDefinition } from './definitions';
import type { AtlasLayout, FaceLayout } from './geometry';

const FONT_STACK = '"Arial Rounded MT Bold", "Varela Round", "Nunito", ui-rounded, "Segoe UI", system-ui, sans-serif';
const NUMERAL_COLOR = '#ffffff';
/** Width of the recoloured border inside each face, as a fraction of the face inradius. */
const EDGE_BORDER = 0.08;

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

/** Draws the numeral(s) of one face; `fill` / `shadow` default to the classic white look. */
function drawFaceNumerals(
  ctx: CanvasRenderingContext2D,
  def: DieDefinition,
  face: DieDefinition['faces'][number],
  f: FaceLayout,
  { labelSize, labels }: DieStyle,
  fill?: string,
  shadow?: boolean,
) {
  // `labelSize` is relative to the face: to the diameter of its inscribed circle.
  const size = f.inradiusPx * 2 * labelSize;
  if (def.readMode === 'vertex') {
    // d4: one label near each corner, pointing towards that corner.
    face.vertexIndices.forEach((vi, k) => {
      const c = f.corners[k];
      const pos = { x: c.x * 0.5, y: c.y * 0.5 };
      const angle = Math.atan2(c.x, c.y);
      drawNumeral(ctx, faceText(labels, vi), f.cx + pos.x * f.scale, f.cy - pos.y * f.scale, size, angle, Math.max(size, f.inradiusPx * 0.8), fill, shadow);
    });
  } else {
    // Shift triangle labels slightly towards the "up" vertex for optical centring.
    const offsetY = face.vertexIndices.length === 3 ? f.inradiusPx * 0.08 : 0;
    // Wide labels are shrunk to stay on the face.
    drawNumeral(ctx, faceText(labels, face.index), f.cx, f.cy - offsetY, size, 0, f.inradiusPx * 1.7, fill, shadow);
  }
}

/** Procedurally draws the number atlas for one die type. */
export function createDieTexture(def: DieDefinition, atlas: AtlasLayout, style: DieStyle): CanvasTexture {
  const color = style.face;
  const canvas = document.createElement('canvas');
  canvas.width = atlas.width;
  canvas.height = atlas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');

  // Edge colour everywhere (bevels and gaps sample this); faces are painted over it.
  ctx.fillStyle = style.edge;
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

    if (style.edge !== style.face) {
      // Thin rim inside the face, in the edge colour.
      ctx.save();
      tracePolygon(ctx, f);
      ctx.clip();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = style.edge;
      ctx.lineWidth = f.inradiusPx * EDGE_BORDER * 2;
      tracePolygon(ctx, f);
      ctx.stroke();
      ctx.restore();
    }

    drawFaceNumerals(ctx, def, face, f, style, style.number);
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Transparent overlay holding the edges (bevels, gaps and a thin rim inside
 * each face) and the numerals, all in `edgeColor`. The rest stays transparent.
 */
export function createEdgeTexture(def: DieDefinition, atlas: AtlasLayout, edgeColor: string, style: DieStyle): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = atlas.width;
  canvas.height = atlas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');

  ctx.fillStyle = edgeColor;
  ctx.fillRect(0, 0, atlas.width, atlas.height);

  def.faces.forEach((face, fi) => {
    const f = atlas.faces[fi];
    ctx.save();
    tracePolygon(ctx, f);
    ctx.clip();
    ctx.clearRect(0, 0, atlas.width, atlas.height);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = edgeColor;
    ctx.lineWidth = f.inradiusPx * EDGE_BORDER * 2;
    tracePolygon(ctx, f);
    ctx.stroke();
    ctx.restore();
    // Numerals take the edge colour too.
    drawFaceNumerals(ctx, def, face, f, style, edgeColor, false);
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
