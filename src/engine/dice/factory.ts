import { BufferGeometry, CanvasTexture, Color, Mesh, MeshPhysicalMaterial } from 'three';
import { DIE_COLORS, type DieType } from '../types';
import { getDieDefinition, type DieDefinition } from './definitions';
import { buildDieGeometry } from './geometry';
import { createDieTexture } from './textures';

interface DieAssets {
  def: DieDefinition;
  geometry: BufferGeometry;
  texture: CanvasTexture;
  hullPoints: Float32Array;
}

/**
 * Creates die meshes and caches the shared per-type resources (geometry,
 * number atlas). Materials are per die so each one can glow independently.
 */
export class DiceFactory {
  private assets = new Map<DieType, DieAssets>();
  private anisotropy: number;

  constructor(anisotropy: number) {
    this.anisotropy = anisotropy;
  }

  getAssets(type: DieType): DieAssets {
    let a = this.assets.get(type);
    if (!a) {
      const def = getDieDefinition(type);
      const { geometry, hullPoints, atlas } = buildDieGeometry(def);
      const texture = createDieTexture(def, atlas, DIE_COLORS[type]);
      texture.anisotropy = this.anisotropy;
      a = { def, geometry, texture, hullPoints };
      this.assets.set(type, a);
    }
    return a;
  }

  createMesh(type: DieType): Mesh<BufferGeometry, MeshPhysicalMaterial> {
    const { geometry, texture } = this.getAssets(type);
    const material = new MeshPhysicalMaterial({
      map: texture,
      roughness: 0.32,
      metalness: 0,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      emissive: new Color(0x000000),
      emissiveIntensity: 0,
    });
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  dispose(): void {
    for (const a of this.assets.values()) {
      a.geometry.dispose();
      a.texture.dispose();
    }
    this.assets.clear();
  }
}
