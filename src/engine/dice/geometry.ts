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

/** Width of the glowing rim inside a framed face, as a fraction of the way to its centre. */
const GLOW_RIM = 0.08;

/** Inset (bevelled) position of every (face, corner) pair. */
function insetCorners(def: DieDefinition, bevel: number): Vector3[][] {
  return def.faces.map((face) => {
    const corners = face.vertexIndices.map((i) => def.vertices[i]);
    // Inradius: distance from centroid to first edge midpoint (regular polygons).
    const mid = corners[0].clone().add(corners[1]).multiplyScalar(0.5);
    const t = bevel / mid.distanceTo(face.centroid);
    return corners.map((v) => v.clone().lerp(face.centroid, t));
  });
}

/** Collects the triangles of the chamfers; all of them sample the same `uv`. */
function chamferBuilder(def: DieDefinition, inset: Vector3[][], uv: [number, number]) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  /** Pushes a triangle with per-vertex normals, fixing winding to face outward. */
  const tri = (a: Vector3, b: Vector3, c: Vector3, na: Vector3, nb: Vector3, nc: Vector3) => {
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
      uvs.push(uv[0], uv[1]);
    }
  };

  /** Chamfer quad of the edge starting at corner `k` of face `fi`. */
  const edge = (fi: number, k: number) => {
    const face = def.faces[fi];
    const vi = face.vertexIndices;
    const a = vi[k];
    const b = vi[(k + 1) % vi.length];
    const gi = def.faces.findIndex((g, j) => j !== fi && g.vertexIndices.includes(a) && g.vertexIndices.includes(b));
    if (gi < 0) return;
    const fa = inset[fi][k];
    const fb = inset[fi][(k + 1) % vi.length];
    const ga = inset[gi][def.faces[gi].vertexIndices.indexOf(a)];
    const gb = inset[gi][def.faces[gi].vertexIndices.indexOf(b)];
    const nf = face.normal;
    const ng = def.faces[gi].normal;
    tri(fa, fb, gb, nf, nf, ng);
    tri(fa, gb, ga, nf, ng, ng);
  };

  /** Small polygon rounding off an original vertex. */
  const corner = (vIndex: number) => {
    const around = def.faces
      .map((f, fi) => ({ fi, k: f.vertexIndices.indexOf(vIndex) }))
      .filter((o) => o.k >= 0);
    if (around.length < 3) return;
    const dir = def.vertices[vIndex].clone().normalize();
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
      tri(pts[0].p, pts[i].p, pts[i + 1].p, pts[0].n, pts[i].n, pts[i + 1].n);
    }
  };

  /** Thin strip inside face `fi` along the edge starting at corner `k`. */
  const rim = (fi: number, k: number) => {
    const face = def.faces[fi];
    const a = inset[fi][k];
    const b = inset[fi][(k + 1) % face.vertexIndices.length];
    const ia = a.clone().lerp(face.centroid, GLOW_RIM);
    const ib = b.clone().lerp(face.centroid, GLOW_RIM);
    const n = face.normal;
    tri(a, b, ib, n, n, n);
    tri(a, ib, ia, n, n, n);
  };

  const build = () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.computeBoundingSphere();
    return geometry;
  };

  return { positions, normals, uvs, edge, corner, rim, build };
}

/**
 * The edges framing one face, drawn over the die when it glows. `key` is the
 * face index that was rolled; on a d4 it is a vertex, so the edges meeting
 * there are framed instead.
 */
export function buildGlowGeometry(def: DieDefinition, bevelScale: number, key: number): BufferGeometry {
  const chamfers = chamferBuilder(def, insetCorners(def, def.bevel * bevelScale), [0, 0]);
  if (def.readMode === 'vertex') {
    const seen = new Set<number>();
    def.faces.forEach((face, fi) => {
      const vi = face.vertexIndices;
      vi.forEach((a, k) => {
        const b = vi[(k + 1) % vi.length];
        if (a !== key && b !== key) return;
        // Both faces of an edge get a rim; the chamfer between them only once.
        chamfers.rim(fi, k);
        const other = a === key ? b : a;
        if (!seen.has(other)) chamfers.edge(fi, k);
        seen.add(other);
      });
    });
    chamfers.corner(key);
  } else {
    const fi = def.faces.findIndex((f) => f.index === key);
    def.faces[fi].vertexIndices.forEach((vertex, k) => {
      chamfers.rim(fi, k);
      chamfers.edge(fi, k);
      chamfers.corner(vertex);
    });
  }
  return chamfers.build();
}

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

  const cellUV = (px: number, py: number): [number, number] => [px / width, 1 - py / height];
  const blankIndex = faceCount;
  const blankUV = cellUV((blankIndex % cols) * CELL + CELL / 2, Math.floor(blankIndex / cols) * CELL + CELL / 2);
  const inset = insetCorners(def, bevel);
  const chamfers = chamferBuilder(def, inset, blankUV);
  const { positions, normals, uvs } = chamfers;
  const hull: number[] = [];
  const layouts: FaceLayout[] = [];

  def.faces.forEach((face, fi) => {
    const corners = face.vertexIndices.map((i) => def.vertices[i]);
    // Inradius: distance from centroid to first edge midpoint (regular polygons).
    const mid = corners[0].clone().add(corners[1]).multiplyScalar(0.5);
    const inradius = mid.distanceTo(face.centroid);
    const pts = inset[fi];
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
        const uv = cellUV(cx + polygon[k].x * scale, cy - polygon[k].y * scale);
        uvs.push(uv[0], uv[1]);
      }
    }
  });

  // Edge chamfers: one quad per edge shared by two faces.
  const seen = new Set<string>();
  def.faces.forEach((face, fi) => {
    const vi = face.vertexIndices;
    vi.forEach((a, k) => {
      const b = vi[(k + 1) % vi.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      chamfers.edge(fi, k);
    });
  });
  def.vertices.forEach((_, vIndex) => chamfers.corner(vIndex));

  const geometry = chamfers.build();

  return {
    geometry,
    hullPoints: new Float32Array(hull),
    atlas: { width, height, cellSize: CELL, faces: layouts, blankUV },
  };
}
