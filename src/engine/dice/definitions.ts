import { Quaternion, Vector3 } from 'three';
import type { DieType } from '../types';

/**
 * A die face: a convex planar polygon with its outward normal and the value it
 * shows. Vertex indices are ordered counter-clockwise seen from outside.
 */
export interface FaceDef {
  vertexIndices: number[];
  normal: Vector3;
  centroid: Vector3;
  /** Value printed on the face (unused for the d4, which prints corner values). */
  value: number;
  /** In-plane unit vector the numeral's "up" points to. */
  up: Vector3;
}

export interface DieDefinition {
  type: DieType;
  sides: number;
  /** Polyhedron vertices in local space (already scaled to world size). */
  vertices: Vector3[];
  faces: FaceDef[];
  /**
   * How the result is read:
   *  - 'face':   the face whose normal points up
   *  - 'vertex': the vertex that points up (d4)
   */
  readMode: 'face' | 'vertex';
  /** d4 only: value of each vertex (same indexing as `vertices`). */
  vertexValues: number[];
  /** Unit directions from the centre to each vertex (for 'vertex' read mode). */
  vertexDirs: Vector3[];
  /** Absolute width of the chamfer on the edges, in world units. */
  bevel: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;

/** Circumradius of each die, in world units. Tuned so dice look similarly sized. */
const RADIUS: Record<DieType, number> = {
  d4: 1.15,
  d6: 0.95,
  d8: 1.0,
  d12: 1.03,
  d20: 1.06,
};

const BEVEL: Record<DieType, number> = {
  d4: 0.06,
  d6: 0.075,
  d8: 0.055,
  d12: 0.05,
  d20: 0.045,
};

interface RawPolyhedron {
  vertices: Vector3[];
  /** Vertex index sets per face (any order). */
  faces: number[][];
}

function tetrahedron(): RawPolyhedron {
  const vertices = [
    new Vector3(1, 1, 1),
    new Vector3(1, -1, -1),
    new Vector3(-1, 1, -1),
    new Vector3(-1, -1, 1),
  ];
  // Face i is the one opposite vertex i.
  const faces = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].filter((j) => j !== i));
  return { vertices, faces };
}

function cube(): RawPolyhedron {
  const vertices: Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) vertices.push(new Vector3(x, y, z));
  const faces: number[][] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [1, -1]) {
      faces.push(vertices.map((_, i) => i).filter((i) => vertices[i].getComponent(axis) === sign));
    }
  }
  return { vertices, faces };
}

function octahedron(): RawPolyhedron {
  const vertices = [
    new Vector3(1, 0, 0),
    new Vector3(-1, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(0, -1, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 0, -1),
  ];
  const faces: number[][] = [];
  for (const x of [0, 1]) for (const y of [2, 3]) for (const z of [4, 5]) faces.push([x, y, z]);
  return { vertices, faces };
}

function icosahedron(): RawPolyhedron {
  const vertices: Vector3[] = [];
  for (const a of [-1, 1]) {
    for (const b of [-PHI, PHI]) {
      vertices.push(new Vector3(0, a, b), new Vector3(a, b, 0), new Vector3(b, 0, a));
    }
  }
  const edge = 2;
  const isEdge = (i: number, j: number) => Math.abs(vertices[i].distanceTo(vertices[j]) - edge) < 1e-6;
  const faces: number[][] = [];
  const n = vertices.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) if (isEdge(i, j) && isEdge(j, k) && isEdge(i, k)) faces.push([i, j, k]);
  return { vertices, faces };
}

/** Dodecahedron as the dual of the icosahedron: one face per icosahedron vertex. */
function dodecahedron(): RawPolyhedron {
  const ico = icosahedron();
  const vertices = ico.faces.map((f) =>
    f.reduce((acc, i) => acc.add(ico.vertices[i]), new Vector3()).divideScalar(3),
  );
  const faces = ico.vertices.map((_, vi) =>
    ico.faces.map((f, fi) => (f.includes(vi) ? fi : -1)).filter((fi) => fi >= 0),
  );
  return { vertices, faces };
}

function centroidOf(vertices: Vector3[], idx: number[]): Vector3 {
  return idx.reduce((acc, i) => acc.add(vertices[i]), new Vector3()).divideScalar(idx.length);
}

/** Orders a face's vertices counter-clockwise around its outward normal. */
function orderFace(vertices: Vector3[], idx: number[]): { ordered: number[]; normal: Vector3; centroid: Vector3 } {
  const centroid = centroidOf(vertices, idx);
  const normal = centroid.clone().normalize();
  const u = vertices[idx[0]].clone().sub(centroid).normalize();
  const w = new Vector3().crossVectors(normal, u);
  const angle = (i: number) => {
    const d = vertices[i].clone().sub(centroid);
    return Math.atan2(d.dot(w), d.dot(u));
  };
  const ordered = [...idx].sort((a, b) => angle(a) - angle(b));
  return { ordered, normal, centroid };
}

/** Assigns values so opposite faces sum to N + 1 (faces are paired by normal). */
function assignOppositeValues(normals: Vector3[], seedOrder: number[]): number[] {
  const n = normals.length;
  const values = new Array<number>(n).fill(0);
  let next = 1;
  for (const i of seedOrder) {
    if (values[i]) continue;
    const opposite = normals.findIndex((m, j) => j !== i && m.dot(normals[i]) < -0.999);
    if (opposite < 0) throw new Error('Face without an opposite face');
    values[i] = next;
    values[opposite] = n + 1 - next;
    next++;
  }
  return values;
}

function build(type: DieType): DieDefinition {
  const raw: RawPolyhedron = {
    d4: tetrahedron,
    d6: cube,
    d8: octahedron,
    d12: dodecahedron,
    d20: icosahedron,
  }[type]();

  const radius = RADIUS[type];
  const scale = radius / raw.vertices[0].length();
  const vertices = raw.vertices.map((v) => v.clone().multiplyScalar(scale));

  const ordered = raw.faces.map((f) => orderFace(vertices, f));
  const normals = ordered.map((o) => o.normal);
  const sides = ordered.length;

  let values: number[];
  let vertexValues: number[] = [];
  if (type === 'd4') {
    // Corner numbering: every vertex carries one value; each face shows the
    // values of its three corners. Face i is opposite vertex i, so it is the
    // face lying on the table when vertex i points up.
    vertexValues = [1, 2, 3, 4];
    values = vertexValues.slice();
  } else if (type === 'd6') {
    // Right-handed standard layout: 1 top, 2 front, 3 right (1-2-3 counter-clockwise).
    const pick = (axis: Vector3) => normals.findIndex((m) => m.dot(axis) > 0.999);
    values = new Array<number>(6).fill(0);
    values[pick(new Vector3(0, 1, 0))] = 1;
    values[pick(new Vector3(0, -1, 0))] = 6;
    values[pick(new Vector3(0, 0, 1))] = 2;
    values[pick(new Vector3(0, 0, -1))] = 5;
    values[pick(new Vector3(1, 0, 0))] = 3;
    values[pick(new Vector3(-1, 0, 0))] = 4;
  } else {
    // Seed in a spiral-ish order (by height, then azimuth) so low and high
    // numbers are spread around the die; opposite faces get N + 1 - v.
    const order = normals
      .map((m, i) => ({ i, key: Math.round(m.y * 4) * 10 + Math.atan2(m.z, m.x) }))
      .sort((a, b) => b.key - a.key)
      .map((o) => o.i);
    values = assignOppositeValues(normals, order);
  }

  const faces: FaceDef[] = ordered.map((o, i) => {
    const vi = o.ordered;
    const toVertex = vertices[vi[0]].clone().sub(o.centroid).normalize();
    let up: Vector3;
    if (vi.length === 4) {
      // Squares: numeral upright towards an edge.
      up = vertices[vi[0]].clone().add(vertices[vi[1]]).multiplyScalar(0.5).sub(o.centroid).normalize();
    } else {
      // Triangles and pentagons: numeral points to a vertex.
      up = toVertex;
    }
    return { vertexIndices: vi, normal: o.normal, centroid: o.centroid, value: values[i], up };
  });

  return {
    type,
    sides,
    vertices,
    faces,
    readMode: type === 'd4' ? 'vertex' : 'face',
    vertexValues,
    vertexDirs: vertices.map((v) => v.clone().normalize()),
    bevel: BEVEL[type],
  };
}

const cache = new Map<DieType, DieDefinition>();

export function getDieDefinition(type: DieType): DieDefinition {
  let def = cache.get(type);
  if (!def) {
    def = build(type);
    cache.set(type, def);
  }
  return def;
}

const _up = new Vector3();
const _inv = new Quaternion();

export interface UpReading {
  value: number;
  /** Dot product of the best face normal / vertex direction with world up (1 = perfectly flat). */
  dot: number;
}

/**
 * Reads the value facing up for a die with the given world rotation.
 * Faces: the face whose world-space normal has the highest dot with (0, 1, 0).
 * d4: the vertex whose world-space direction has the highest dot with (0, 1, 0).
 */
export function readUpValue(def: DieDefinition, rotation: Quaternion): UpReading {
  // Transform world up into the die's local frame instead of rotating every normal.
  _inv.copy(rotation).invert();
  _up.set(0, 1, 0).applyQuaternion(_inv);
  let best = -Infinity;
  let value = 0;
  if (def.readMode === 'vertex') {
    def.vertexDirs.forEach((d, i) => {
      const dot = d.dot(_up);
      if (dot > best) {
        best = dot;
        value = def.vertexValues[i];
      }
    });
  } else {
    for (const f of def.faces) {
      const dot = f.normal.dot(_up);
      if (dot > best) {
        best = dot;
        value = f.value;
      }
    }
  }
  return { value, dot: best };
}
