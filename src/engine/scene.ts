import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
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
  Shape,
  SRGBColorSpace,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CAMERA, TRAMPOLINE, TRAY } from './config';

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

/** Procedural wood texture: dark brown base with long, slightly wavy grain streaks (grain runs along u). */
function createWoodTexture(): CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#3a2416');
  grad.addColorStop(0.5, '#46301f');
  grad.addColorStop(1, '#331f13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    const y = Math.random() * h;
    const amp = 1 + Math.random() * 3;
    const freq = 0.004 + Math.random() * 0.01;
    const phase = Math.random() * Math.PI * 2;
    ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(15,8,3,0.22)' : 'rgba(160,115,80,0.12)';
    ctx.lineWidth = 0.5 + Math.random() * 1.6;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const yy = y + Math.sin(x * freq * Math.PI * 2 + phase) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  return tex;
}

/** World-space size of one repeat of the pad pattern. */
const PAD_TILE = { w: 4.6, h: 2.3 } as const;

/**
 * Seamless red rubber tile with the label repeated in two staggered, slightly rotated rows.
 * `padW` / `padL` are the pad's world dimensions and set how often the tile repeats.
 */
function createPadTexture(label: string, padW: number, padL: number): CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  ctx.fillStyle = '#033a6e';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(h * 0.102)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.shadowColor = 'rgba(2,12,40,0.5)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#fff4e0';
  // Two rows per tile, the second shifted by half a tile; copies at ±w / ±h keep the edges seamless.
  for (const [cx, cy] of [
    [w / 2, h * 0.25],
    [0, h * 0.75],
    [w, h * 0.75],
  ]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((12 * Math.PI) / 180);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(padW / PAD_TILE.w, padL / PAD_TILE.h);
  tex.anisotropy = 8;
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
  // Distances are set relative to the camera in resize() so the tray is never fogged out.
  const fog = new Fog(bg, 40, 80);
  scene.fog = fog;

  // Soft image-based lighting for glossy reflections on the dice.
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap: Texture = track(pmrem.fromScene(room, 0.04).texture);
  room.dispose();
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = 0.4235;

  // --- Lights -------------------------------------------------------------
  scene.add(new HemisphereLight('#e6eeff', '#3b2f26', 0.5445));

  const sun = new DirectionalLight('#fff3e0', 2.662);
  sun.position.set(7, 18, 9);
  sun.castShadow = true;
  // Phones / tablets: a smaller shadow map is much cheaper and hardly visible at that size.
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  track(sun.shadow);
  sun.shadow.radius = 5;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  const sc = sun.shadow.camera;
  // Fit the shadow camera to the current tray layout.
  const shadowX = TRAY.width / 2 + 4;
  const shadowZ = TRAY.depth / 2 + TRAMPOLINE.depth / 2 + 3;
  sc.left = -shadowX;
  sc.right = shadowX;
  sc.top = shadowZ;
  sc.bottom = -shadowZ;
  sc.near = 1;
  sc.far = 50;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new DirectionalLight('#9fb8ff', 0.605);
  fill.position.set(-10, 8, -6);
  scene.add(fill);

  // --- Table and tray -----------------------------------------------------
  const table = new Mesh(
    track(new PlaneGeometry(120, 120)),
    track(new MeshStandardMaterial({ color: '#1d1a1c', roughness: 0.9 })),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.31;
  table.receiveShadow = true;
  scene.add(table);

  const feltTex = track(createFeltTexture('#153821'));
  const floor = new Mesh(
    track(new BoxGeometry(TRAY.width, 0.3, TRAY.depth)),
    track(new MeshStandardMaterial({ map: feltTex, roughness: 0.95, metalness: 0 })),
  );
  floor.position.y = -0.15;
  floor.receiveShadow = true;
  scene.add(floor);

  const hasStem = TRAMPOLINE.enabled;
  const sw = TRAMPOLINE.width;
  const sd = TRAMPOLINE.depth;
  if (hasStem) {
    const stemFloor = new Mesh(floor.geometry.clone().scale(sw / TRAY.width, 1, sd / TRAY.depth), floor.material);
    track(stemFloor.geometry);
    stemFloor.position.set(0, -0.15, -TRAY.depth / 2 - sd / 2);
    stemFloor.receiveShadow = true;
    scene.add(stemFloor);
  }

  const woodTex = track(createWoodTexture());
  const woodMat = track(
    new MeshStandardMaterial({ map: woodTex, color: '#ffffff', roughness: 0.38, metalness: 0.05 }),
  );
  const t = TRAY.rimThickness;
  const h = TRAY.rimHeight + 0.3;
  const rimY = h / 2 - 0.3;
  const bevel = 0.16;
  const longGeo = track(new RoundedBoxGeometry(TRAY.width + 2 * t, h, t, 4, bevel));
  const shortGeo = track(new RoundedBoxGeometry(t, h, TRAY.depth, 4, bevel));
  const hw = TRAY.width / 2;
  const hd = TRAY.depth / 2;
  const segW = (hw - sw / 2) + t; // far-wall segment either side of the stem opening
  const segGeo = track(new RoundedBoxGeometry(segW, h, t, 4, bevel));
  const stemSideGeo = track(new RoundedBoxGeometry(t, h, sd + t, 4, bevel));
  const stemBackGeo = track(new RoundedBoxGeometry(sw + 2 * t, h, t, 4, bevel));
  const segX = sw / 2 + segW / 2 - t / 2 + t / 2; // inner end at the stem opening, outer end at the corner
  const rims: [RoundedBoxGeometry, number, number][] = [
    [longGeo, 0, hd + t / 2],
    [shortGeo, hw + t / 2, 0],
    [shortGeo, -hw - t / 2, 0],
  ];
  if (hasStem) {
    rims.push(
      [segGeo, segX, -hd - t / 2],
      [segGeo, -segX, -hd - t / 2],
      [stemSideGeo, sw / 2 + t / 2, -hd - (sd - t) / 2 - t / 2 + t / 2 - t / 2],
      [stemSideGeo, -sw / 2 - t / 2, -hd - (sd - t) / 2 - t / 2 + t / 2 - t / 2],
      [stemBackGeo, 0, -hd - sd - t / 2],
    );
  } else {
    rims.push([longGeo, 0, -hd - t / 2]);
  }
  for (const [geo, x, z] of rims) {
    const rim = new Mesh(geo, woodMat);
    rim.position.set(x, rimY, z);
    rim.castShadow = true;
    rim.receiveShadow = true;
    scene.add(rim);
  }

  // Thin brass inlay running around the felt, just inside the rim (visual only, flush with the felt).
  const brassMat = track(new MeshStandardMaterial({ color: '#c9a45c', roughness: 0.3, metalness: 0.85 }));
  const inset = 0.22;
  const line = 0.07;
  const iw = TRAY.width - 2 * inset;
  const zFar = -TRAY.depth / 2 + inset;
  const zNear = TRAY.depth / 2 - inset;
  const id = zNear - zFar;
  const zc = (zNear + zFar) / 2;
  const hLine = track(new PlaneGeometry(iw, line));
  const vLine = track(new PlaneGeometry(line, id));
  const inlays: [PlaneGeometry, number, number][] = [
    [hLine, 0, zNear],
    [hLine, 0, zFar],
    [vLine, iw / 2, zc],
    [vLine, -iw / 2, zc],
  ];
  for (const [geo, x, z] of inlays) {
    const m = new Mesh(geo, brassMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.004, z);
    m.receiveShadow = true;
    scene.add(m);
  }

  if (hasStem) {
    // Trampoline: a wooden 45° wedge filling the stem, topped by a dark-framed blue square pad.
    const wedgeShape = new Shape();
    wedgeShape.moveTo(0, 0);
    wedgeShape.lineTo(sd, 0);
    wedgeShape.lineTo(sd, sd);
    wedgeShape.closePath();
    // Shape x -> world -z (depth into the stem), shape y -> world y, extrusion -> world x.
    const wedgeGeo = track(new ExtrudeGeometry(wedgeShape, { depth: sw, bevelEnabled: false }));
    wedgeGeo.rotateY(Math.PI / 2);
    wedgeGeo.translate(-sw / 2, 0, -hd);
    const wedge = new Mesh(wedgeGeo, woodMat);
    wedge.castShadow = true;
    wedge.receiveShadow = true;
    scene.add(wedge);

    const slope = Math.hypot(sd, sd);
    const padTex = track(createPadTexture('BOUNCE WALL', sw - 0.5, slope - 0.5));
    const padMat = track(new MeshStandardMaterial({ map: padTex, roughness: 0.35, metalness: 0.05, emissive: '#031c2e' }));
    const frameMat = track(new MeshStandardMaterial({ color: '#14171d', roughness: 0.45, metalness: 0.4 }));
    const frameGeo = track(new BoxGeometry(sw + 0.1, 0.1, slope + 0.05));
    const padGeo = track(new BoxGeometry(sw - 0.5, 0.1, slope - 0.5));
    const nrm = Math.SQRT1_2; // surface normal (0, n, n)
    for (const [geo, mat, off] of [
      [frameGeo, frameMat, 0.05],
      [padGeo, padMat, 0.1],
    ] as const) {
      const m = new Mesh(geo, mat);
      m.rotation.x = Math.PI / 4;
      m.position.set(0, sd / 2 + off * nrm, -hd - sd / 2 + off * nrm);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    }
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
    const stemD = TRAMPOLINE.depth;
    const halfD =
      ((TRAY.depth / 2 + stemD / 2 + TRAY.rimThickness) * Math.sin(elev) + (1.2 + stemD / 2) * Math.cos(elev)) *
      CAMERA.margin;
    const dist = Math.max(halfW / Math.tan(hHalf), halfD / Math.tan(vHalf)) + (TRAY.depth / 2) * Math.cos(elev);
    camera.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist - stemD / 2);
    camera.lookAt(0, 0, 0.3 - stemD / 2);
    camera.updateProjectionMatrix();
    fog.near = dist + 5;
    fog.far = dist + 45;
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
