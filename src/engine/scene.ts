import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CAMERA, TRAY } from './config';

export interface Stage {
  scene: Scene;
  camera: PerspectiveCamera;
  /** Refits the camera so the whole tray is visible for the given aspect ratio. */
  resize(aspect: number): void;
  dispose(): void;
}

/** Procedural felt texture: fine noise with a slight fibre pattern. */
function createFeltTexture(base: string): CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(5, 4);
  return tex;
}

export function createStage(renderer: WebGLRenderer): Stage {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const scene = new Scene();
  const bg = new Color('#161a22');
  scene.background = bg;
  scene.fog = new Fog(bg, 40, 80);

  // Soft image-based lighting for glossy reflections on the dice.
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap: Texture = track(pmrem.fromScene(room, 0.04).texture);
  room.dispose();
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = 0.35;

  // --- Lights -------------------------------------------------------------
  scene.add(new HemisphereLight('#e6eeff', '#3b2f26', 0.45));

  const sun = new DirectionalLight('#fff3e0', 2.2);
  sun.position.set(7, 18, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  const sc = sun.shadow.camera;
  sc.left = -17;
  sc.right = 17;
  sc.top = 14;
  sc.bottom = -14;
  sc.near = 1;
  sc.far = 50;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new DirectionalLight('#9fb8ff', 0.5);
  fill.position.set(-10, 8, -6);
  scene.add(fill);

  // --- Table and tray -----------------------------------------------------
  const table = new Mesh(
    track(new PlaneGeometry(120, 120)),
    track(new MeshStandardMaterial({ color: '#2a2320', roughness: 0.85 })),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.31;
  table.receiveShadow = true;
  scene.add(table);

  const feltTex = track(createFeltTexture('#1f4a3f'));
  const floor = new Mesh(
    track(new BoxGeometry(TRAY.width, 0.3, TRAY.depth)),
    track(new MeshStandardMaterial({ map: feltTex, roughness: 0.95, metalness: 0 })),
  );
  floor.position.y = -0.15;
  floor.receiveShadow = true;
  scene.add(floor);

  const woodMat = track(new MeshStandardMaterial({ color: '#7a5233', roughness: 0.55, metalness: 0.05 }));
  const t = TRAY.rimThickness;
  const h = TRAY.rimHeight + 0.3;
  const rimY = h / 2 - 0.3;
  const longGeo = track(new BoxGeometry(TRAY.width + 2 * t, h, t));
  const shortGeo = track(new BoxGeometry(t, h, TRAY.depth));
  const rims: [BoxGeometry, number, number][] = [
    [longGeo, 0, TRAY.depth / 2 + t / 2],
    [longGeo, 0, -TRAY.depth / 2 - t / 2],
    [shortGeo, TRAY.width / 2 + t / 2, 0],
    [shortGeo, -TRAY.width / 2 - t / 2, 0],
  ];
  for (const [geo, x, z] of rims) {
    const rim = new Mesh(geo, woodMat);
    rim.position.set(x, rimY, z);
    rim.castShadow = true;
    rim.receiveShadow = true;
    scene.add(rim);
  }

  // --- Camera -------------------------------------------------------------
  const camera = new PerspectiveCamera(CAMERA.fov, 1, 0.1, 200);
  const elev = (CAMERA.elevationDeg * Math.PI) / 180;

  const resize = (aspect: number) => {
    camera.aspect = aspect;
    const vHalf = ((CAMERA.fov / 2) * Math.PI) / 180;
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const halfW = (TRAY.width / 2 + TRAY.rimThickness) * CAMERA.margin;
    // Apparent half-height of the tray seen from the elevation angle, plus room for the hand above it.
    const halfD = ((TRAY.depth / 2 + TRAY.rimThickness) * Math.sin(elev) + 1.2 * Math.cos(elev)) * CAMERA.margin;
    const dist = Math.max(halfW / Math.tan(hHalf), halfD / Math.tan(vHalf)) + (TRAY.depth / 2) * Math.cos(elev);
    camera.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist);
    camera.lookAt(0, 0, 0.3);
    camera.updateProjectionMatrix();
  };
  resize(1);

  return {
    scene,
    camera,
    resize,
    dispose() {
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      scene.environment = null;
      scene.clear();
    },
  };
}
