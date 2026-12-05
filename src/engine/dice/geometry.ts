import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { DieDefinition } from './definitions';

export interface Point2 {
  x: number;
  y: number;
}

/** Where a face lives in the number-texture atlas. */
export interface FaceLayout {
  /** Centre of the face's cell, in canvas pixels. */
  cx: number;
  cy: number;
  /** Pixels per world unit. */
  scale: number;
  /** Face polygon (inset by the bevel) in face-plane coordinates (x right, y up, world units). */
  polygon: Point2[];
  /** Original (non-inset) corners in face-plane coordinates. */
  corners: Point2[];
  /** Distance from the centroid to the polygon edges, in pixels. */
  inradiusPx: number;
}

export interface AtlasLayout {
  width: number;
  height: number;
  cellSize: number;
  faces: FaceLayout[];
  /** UV of a blank (number-free) spot, used for the bevels. */
  blankUV: [number, number];
}

export interface DieGeometryData {
  geometry: BufferGeometry;
  /** Points for the convex-hull collider (the bevelled polyhedron). */
  hullPoints: Float32Array;
  atlas: AtlasLayout;
}

const CELL = 256;

/**
 * Builds a non-indexed, chamfered die mesh. Each face samples its own cell of a
 * number atlas via UVs (one material + one draw call per die). Edge and corner
 * chamfers use interpolated normals of the adjacent faces so they read as
 * slightly rounded edges.
 */
/** `bevelScale` multiplies the die's default chamfer width. */
export function buildDieGeometry(def: DieDefinition, bevelScale = 1): DieGeometryData {
  const bevel = def.bevel * bevelScale;
  const faceCount = def.faces.length;
  const cells = faceCount + 1; // + one blank cell for bevels
  const cols = Math.ceil(Math.sqrt(cells));
  const rows = Math.ceil(cells / cols);
  const width = cols * CELL;
  const height = rows * CELL;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const hull: number[] = [];

  // Inset (bevelled) vertex for each (face, corner) pair.
  const inset: Vector3[][] = [];
  const layouts: FaceLayout[] = [];

  const toUV = (px: number, py: number): [number, number] => [px / width, 1 - py / height];

  def.faces.forEach((face, fi) => {
    const corners = face.vertexIndices.map((i) => def.vertices[i]);
    // Inradius: distance from centroid to first edge midpoint (regular polygons).
    const mid = corners[0].clone().add(corners[1]).multiplyScalar(0.5);
    const inradius = mid.distanceTo(face.centroid);
    const t = bevel / inradius;
    const pts = corners.map((v) => v.clone().lerp(face.centroid, t));
    inset.push(pts);
    for (const p of pts) hull.push(p.x, p.y, p.z);

    const up = face.up;
    const right = new Vector3().crossVectors(up, face.normal).normalize();
    const project = (v: Vector3): Point2 => {
      const d = v.clone().sub(face.centroid);
      return { x: d.dot(right), y: d.dot(up) };
    };
    const polygon = pts.map(project);
    const corners2 = corners.map(project);
    const maxR = Math.max(...polygon.map((p) => Math.hypot(p.x, p.y)));
    const scale = (CELL * 0.5 * 0.94) / maxR;
    const col = fi % cols;
    const row = Math.floor(fi / cols);
    const cx = col * CELL + CELL / 2;
    const cy = row * CELL + CELL / 2;
    layouts.push({ cx, cy, scale, polygon, corners: corners2, inradiusPx: (inradius - bevel) * scale });

    // Main face: triangle fan, flat normal.
    for (let i = 1; i < pts.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const p = pts[k];
        positions.push(p.x, p.y, p.z);
        normals.push(face.normal.x, face.normal.y, face.normal.z);
        const uv = toUV(cx + polygon[k].x * scale, cy - polygon[k].y * scale);
        uvs.push(uv[0], uv[1]);
      }
    }
  });

  const blankIndex = faceCount;
  const blankPx = [(blankIndex % cols) * CELL + CELL / 2, Math.floor(blankIndex / cols) * CELL + CELL / 2] as const;
  const blankUV = toUV(blankPx[0], blankPx[1]);

  /** Pushes a triangle with per-vertex normals, fixing winding to face outward. */
  const pushTri = (a: Vector3, b: Vector3, c: Vector3, na: Vector3, nb: Vector3, nc: Vector3) => {
    const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    const centre = a.clone().add(b).add(c);
    if (n.lengthSq() < 1e-14) return;
    const verts: [Vector3, Vector3][] =
      n.dot(centre) >= 0
        ? [
            [a, na],
            [b, nb],
            [c, nc],
          ]
        : [
            [a, na],
            [c, nc],
            [b, nb],
          ];
    for (const [p, nn] of verts) {
      positions.push(p.x, p.y, p.z);
      normals.push(nn.x, nn.y, nn.z);
      uvs.push(blankUV[0], blankUV[1]);
    }
  };

  // Edge chamfers: one quad per edge shared by two faces.
  const faceCornerOf = (fi: number, vertex: number) => def.faces[fi].vertexIndices.indexOf(vertex);
  const seen = new Set<string>();
  def.faces.forEach((face, fi) => {
    const vi = face.vertexIndices;
    for (let k = 0; k < vi.length; k++) {
      const a = vi[k];
      const b = vi[(k + 1) % vi.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const gi = def.faces.findIndex((g, j) => j !== fi && g.vertexIndices.includes(a) && g.vertexIndices.includes(b));
      if (gi < 0) continue;
      const fa = inset[fi][k];
      const fb = inset[fi][(k + 1) % vi.length];
      const ga = inset[gi][faceCornerOf(gi, a)];
      const gb = inset[gi][faceCornerOf(gi, b)];
      const nf = face.normal;
      const ng = def.faces[gi].normal;
      pushTri(fa, fb, gb, nf, nf, ng);
      pushTri(fa, gb, ga, nf, ng, ng);
    }
  });

  // Corner chamfers: small polygon around each original vertex.
  def.vertices.forEach((v, vIndex) => {
    const around = def.faces
      .map((f, fi) => ({ fi, k: f.vertexIndices.indexOf(vIndex) }))
      .filter((o) => o.k >= 0);
    if (around.length < 3) return;
    const dir = v.clone().normalize();
    const pts = around.map((o) => ({ p: inset[o.fi][o.k], n: def.faces[o.fi].normal }));
    const c = pts.reduce((acc, o) => acc.add(o.p), new Vector3()).divideScalar(pts.length);
    const u = pts[0].p.clone().sub(c).normalize();
    const w = new Vector3().crossVectors(dir, u);
    pts.sort((p, q) => {
      const dp = p.p.clone().sub(c);
      const dq = q.p.clone().sub(c);
      return Math.atan2(dp.dot(w), dp.dot(u)) - Math.atan2(dq.dot(w), dq.dot(u));
    });
    for (let i = 1; i < pts.length - 1; i++) {
      pushTri(pts[0].p, pts[i].p, pts[i + 1].p, pts[0].n, pts[i].n, pts[i + 1].n);
    }
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();

  return {
    geometry,
    hullPoints: new Float32Array(hull),
    atlas: { width, height, cellSize: CELL, faces: layouts, blankUV },
  };
}
