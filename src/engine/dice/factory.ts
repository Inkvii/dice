import { BufferGeometry, CanvasTexture, Mesh, MeshPhysicalMaterial } from 'three';
import {
  defaultStyles,
  EDGE_STYLES,
  sameLabels,
  sameStyle,
  type DiceStyles,
  type DieStyle,
  type DieType,
  type DieVariant,
} from '../types';
import { getDieDefinition, type DieDefinition } from './definitions';
import { buildDieGeometry, type AtlasLayout } from './geometry';
import { createDieTexture, createEdgeTexture } from './textures';

type EdgeVariant = Exclude<DieVariant, 'classic'>;
type DieMesh = Mesh<BufferGeometry, MeshPhysicalMaterial>;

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
    for (const [type, a] of [...this.assets]) {
      if (sameStyle(this.styles[type], styles[type])) continue;
      if (this.styles[type].bevel !== styles[type].bevel) {
        // The bevel changes the mesh, collider and texture layout: rebuild on next use.
        this.disposeAssets(a);
        this.assets.delete(type);
        continue;
      }
      a.texture.dispose();
      a.texture = createDieTexture(a.def, a.atlas, styles[type]);
      a.texture.anisotropy = this.anisotropy;
      const old = this.styles[type];
      if (old.labelSize !== styles[type].labelSize || !sameLabels(old.labels, styles[type].labels)) {
        for (const t of Object.values(a.edgeTextures)) t.dispose();
        a.edgeTextures = this.createEdgeTextures(a.def, a.atlas, styles[type]);
      }
    }
    this.styles = styles;
  }

  private createEdgeTextures(def: DieDefinition, atlas: AtlasLayout, style: DieStyle): Record<EdgeVariant, CanvasTexture> {
    const create = (variant: EdgeVariant) => {
      const texture = createEdgeTexture(def, atlas, EDGE_STYLES[variant].color, style);
      texture.anisotropy = this.anisotropy;
      return texture;
    };
    return { min: create('min'), max: create('max') };
  }

  private disposeAssets(a: DieAssets): void {
    a.geometry.dispose();
    a.texture.dispose();
    for (const t of Object.values(a.edgeTextures)) t.dispose();
  }

  getAssets(type: DieType): DieAssets {
    let a = this.assets.get(type);
    if (!a) {
      const def = getDieDefinition(type);
      const { geometry, hullPoints, atlas } = buildDieGeometry(def, this.styles[type].bevel);
      const texture = createDieTexture(def, atlas, this.styles[type]);
      const edgeTextures = this.createEdgeTextures(def, atlas, this.styles[type]);
      texture.anisotropy = this.anisotropy;
      a = { def, atlas, geometry, texture, edgeTextures, hullPoints };
      this.assets.set(type, a);
    }
    return a;
  }

  /** Creates a die mesh with a hidden child overlay that paints the min / max edges. */
  createMesh(type: DieType): DieMesh {
    const { geometry, texture } = this.getAssets(type);
    const { roughness, metalness, clearcoat, clearcoatRoughness } = this.styles[type];
    const surface = { roughness, metalness, clearcoat, clearcoatRoughness };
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
    for (const a of this.assets.values()) this.disposeAssets(a);
    this.assets.clear();
  }
}
