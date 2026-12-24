import { BufferGeometry, CanvasTexture, Mesh, MeshPhysicalMaterial } from 'three';
import {
  defaultStyles,
  glowStyle,
  sameStyle,
  type DiceStyles,
  type DieType,
} from '../types';
import { getDieDefinition, type DieDefinition } from './definitions';
import { buildDieGeometry, buildGlowGeometry, type AtlasLayout } from './geometry';
import { createDieTexture } from './textures';

type DieMesh = Mesh<BufferGeometry, MeshPhysicalMaterial>;

interface DieAssets {
  def: DieDefinition;
  atlas: AtlasLayout;
  geometry: BufferGeometry;
  texture: CanvasTexture;
  /** Glow overlay geometry by rolled face, created when first needed. */
  glowGeometries: Map<number, BufferGeometry>;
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
    }
    this.styles = styles;
  }

  private glowGeometry(type: DieType, face: number): BufferGeometry {
    const a = this.getAssets(type);
    let geometry = a.glowGeometries.get(face);
    if (!geometry) {
      geometry = buildGlowGeometry(a.def, this.styles[type].bevel, face);
      a.glowGeometries.set(face, geometry);
    }
    return geometry;
  }

  private disposeAssets(a: DieAssets): void {
    a.geometry.dispose();
    a.texture.dispose();
    for (const g of a.glowGeometries.values()) g.dispose();
  }

  getAssets(type: DieType): DieAssets {
    let a = this.assets.get(type);
    if (!a) {
      const def = getDieDefinition(type);
      const { geometry, hullPoints, atlas } = buildDieGeometry(def, this.styles[type].bevel);
      const texture = createDieTexture(def, atlas, this.styles[type]);
      texture.anisotropy = this.anisotropy;
      a = { def, atlas, geometry, texture, glowGeometries: new Map(), hullPoints };
      this.assets.set(type, a);
    }
    return a;
  }

  /** Creates a die mesh with a hidden child overlay that draws the glowing frame. */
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

  /** Frames the rolled `face` of a die in `color` (null hides the frame); fade it in with `setEdgeBlend`. */
  setGlow(mesh: DieMesh, type: DieType, color: string | null, face = 0): void {
    const overlay = mesh.children[0] as Mesh<BufferGeometry, MeshPhysicalMaterial>;
    overlay.visible = color !== null;
    overlay.material.opacity = 0;
    overlay.material.emissiveIntensity = 0;
    if (color === null) return;
    const style = glowStyle(color);
    overlay.geometry = this.glowGeometry(type, face);
    overlay.material.color.set(style.color);
    overlay.material.emissive.set(style.glow);
    this.glowIntensity.set(overlay, style.glowIntensity);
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
