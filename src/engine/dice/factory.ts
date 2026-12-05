import { BufferGeometry, CanvasTexture, Mesh, MeshPhysicalMaterial } from 'three';
import {
  defaultStyles,
  EDGE_STYLES,
  sameStyle,
  type DiceStyles,
  type DieFinish,
  type DieType,
  type DieVariant,
} from '../types';
import { getDieDefinition, type DieDefinition } from './definitions';
import { buildDieGeometry, type AtlasLayout } from './geometry';
import { createDieTexture, createEdgeTexture } from './textures';

type EdgeVariant = Exclude<DieVariant, 'classic'>;
type DieMesh = Mesh<BufferGeometry, MeshPhysicalMaterial>;

/** Physical material parameters per finish. */
export const FINISH_SURFACE: Record<DieFinish, { roughness: number; metalness: number; clearcoat: number; clearcoatRoughness: number }> = {
  matte: { roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.5 },
  glossy: { roughness: 0.32, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18 },
  metallic: { roughness: 0.3, metalness: 0.65, clearcoat: 0.3, clearcoatRoughness: 0.25 },
};

interface DieAssets {
  def: DieDefinition;
  atlas: AtlasLayout;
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
  private styles: DiceStyles = defaultStyles();
  private glowIntensity = new WeakMap<object, number>();

  constructor(anisotropy: number) {
    this.anisotropy = anisotropy;
  }

  /**
   * Switches to new styles. Cached textures of changed types are rebuilt;
   * meshes created earlier keep their old look, so recreate them afterwards.
   */
  setStyles(styles: DiceStyles): void {
    for (const [type, a] of this.assets) {
      if (sameStyle(this.styles[type], styles[type])) continue;
      a.texture.dispose();
      a.texture = createDieTexture(a.def, a.atlas, styles[type]);
      a.texture.anisotropy = this.anisotropy;
    }
    this.styles = styles;
  }

  getAssets(type: DieType): DieAssets {
    let a = this.assets.get(type);
    if (!a) {
      const def = getDieDefinition(type);
      const { geometry, hullPoints, atlas } = buildDieGeometry(def);
      const texture = createDieTexture(def, atlas, this.styles[type]);
      const edgeTextures: Record<EdgeVariant, CanvasTexture> = {
        min: createEdgeTexture(def, atlas, EDGE_STYLES.min.color),
        max: createEdgeTexture(def, atlas, EDGE_STYLES.max.color),
      };
      texture.anisotropy = this.anisotropy;
      for (const t of Object.values(edgeTextures)) t.anisotropy = this.anisotropy;
      a = { def, atlas, geometry, texture, edgeTextures, hullPoints };
      this.assets.set(type, a);
    }
    return a;
  }

  /** Creates a die mesh with a hidden child overlay that paints the min / max edges. */
  createMesh(type: DieType): DieMesh {
    const { geometry, texture } = this.getAssets(type);
    const surface = FINISH_SURFACE[this.styles[type].finish];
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
