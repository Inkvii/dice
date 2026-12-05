import { BufferGeometry, CanvasTexture, Mesh, MeshPhysicalMaterial } from 'three';
import { EDGE_STYLES, SURFACE_COLORS, type DieType, type DieVariant } from '../types';
import { getDieDefinition, type DieDefinition } from './definitions';
import { buildDieGeometry } from './geometry';
import { createDieTexture, createEdgeTexture } from './textures';

type EdgeVariant = Exclude<DieVariant, 'classic'>;
type DieMesh = Mesh<BufferGeometry, MeshPhysicalMaterial>;

interface DieAssets {
  def: DieDefinition;
  geometry: BufferGeometry;
  texture: CanvasTexture;
  edgeTextures: Record<EdgeVariant, CanvasTexture>;
  hullPoints: Float32Array;
}

/**
 * Creates die meshes and caches the shared per-type resources (geometry,
 * number atlas). Materials are per die so each one can glow independently.
 */
export class DiceFactory {
  private assets = new Map<DieType, DieAssets>();
  private anisotropy: number;
  private glowIntensity = new WeakMap<object, number>();

  constructor(anisotropy: number) {
    this.anisotropy = anisotropy;
  }

  getAssets(type: DieType): DieAssets {
    let a = this.assets.get(type);
    if (!a) {
      const def = getDieDefinition(type);
      const { geometry, hullPoints, atlas } = buildDieGeometry(def);
      const texture = createDieTexture(def, atlas, SURFACE_COLORS[type]);
      const edgeTextures: Record<EdgeVariant, CanvasTexture> = {
        min: createEdgeTexture(def, atlas, EDGE_STYLES.min.color),
        max: createEdgeTexture(def, atlas, EDGE_STYLES.max.color),
      };
      texture.anisotropy = this.anisotropy;
      for (const t of Object.values(edgeTextures)) t.anisotropy = this.anisotropy;
      a = { def, geometry, texture, edgeTextures, hullPoints };
      this.assets.set(type, a);
    }
    return a;
  }

  /** Creates a die mesh with a hidden child overlay that paints the min / max edges. */
  createMesh(type: DieType): DieMesh {
    const { geometry, texture } = this.getAssets(type);
    const surface = {
      roughness: 0.32,
      metalness: 0,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
    };
    const mesh = new Mesh(geometry, new MeshPhysicalMaterial({ ...surface, map: texture }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const overlay = new Mesh(
      geometry,
      new MeshPhysicalMaterial({
        ...surface,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    overlay.visible = false;
    mesh.add(overlay);
    return mesh;
  }

  /** Shows the min / max edge overlay on a die (or hides it for 'classic'); fade it in with `setEdgeBlend`. */
  setVariant(mesh: DieMesh, type: DieType, variant: DieVariant): void {
    const overlay = mesh.children[0] as Mesh<BufferGeometry, MeshPhysicalMaterial>;
    overlay.visible = variant !== 'classic';
    overlay.material.opacity = 0;
    overlay.material.emissiveIntensity = 0;
    if (variant === 'classic') return;
    overlay.material.map = this.getAssets(type).edgeTextures[variant];
    overlay.material.emissive.set(EDGE_STYLES[variant].glow);
    overlay.material.needsUpdate = true;
    this.glowIntensity.set(overlay, EDGE_STYLES[variant].glowIntensity);
  }

  /** Blends the edge overlay in: t = 0 (hidden) .. 1 (full colour and glow). */
  setEdgeBlend(mesh: DieMesh, t: number): void {
    const overlay = mesh.children[0] as Mesh<BufferGeometry, MeshPhysicalMaterial>;
    if (!overlay.visible) return;
    overlay.material.opacity = t;
    overlay.material.emissiveIntensity = (this.glowIntensity.get(overlay) ?? 0) * t;
  }

  disposeMesh(mesh: DieMesh): void {
    mesh.material.dispose();
    for (const c of mesh.children) (c as Mesh<BufferGeometry, MeshPhysicalMaterial>).material.dispose();
  }

  dispose(): void {
    for (const a of this.assets.values()) {
      a.geometry.dispose();
      a.texture.dispose();
      for (const t of Object.values(a.edgeTextures)) t.dispose();
    }
    this.assets.clear();
  }
}
