import { useEffect, useRef } from 'react';
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Mesh,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DiceFactory } from '../engine/dice/factory';
import { defaultStyles, type DieStyle, type DieType } from '../engine/types';

interface DiePreviewProps {
  type: DieType;
  style: DieStyle;
}

interface PreviewApi {
  setStyle(style: DieStyle): void;
  dispose(): void;
}

const TILT_X = 0.45;
const TILT_Z = 0.12;

function createPreview(canvas: HTMLCanvasElement, type: DieType, initial: DieStyle): PreviewApi {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = 0.35;
  scene.add(new HemisphereLight('#e6eeff', '#3b2f26', 0.45));
  const sun = new DirectionalLight('#fff3e0', 2.2);
  sun.position.set(7, 18, 9);
  scene.add(sun);
  const fill = new DirectionalLight('#9fb8ff', 0.5);
  fill.position.set(-10, 8, -6);
  scene.add(fill);

  const factory = new DiceFactory(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const radius = factory.getAssets(type).geometry.boundingSphere?.radius ?? 1;
  camera.position.set(0, 0, (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.08);

  let mesh: Mesh | null = null;
  const build = (style: DieStyle) => {
    if (mesh) {
      scene.remove(mesh);
      factory.disposeMesh(mesh as Parameters<DiceFactory['disposeMesh']>[0]);
    }
    const styles = defaultStyles();
    styles[type] = style;
    factory.setStyles(styles);
    mesh = factory.createMesh(type);
    scene.add(mesh);
  };
  build(initial);

  const resize = () => {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  const t0 = performance.now();
  let next = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // 30 fps is plenty for a slow sway.
    if (now < next - 1) return;
    next = Math.max(next + 1000 / 30, now);
    if (mesh) {
      // Slight, slow sway around a fixed tilt instead of a full spin.
      const t = reduceMotion ? 0 : (now - t0) / 1000;
      mesh.rotation.set(TILT_X + Math.sin(t * 0.6) * 0.12, t * 0.5, TILT_Z);
    }
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return {
    setStyle: build,
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      if (mesh) factory.disposeMesh(mesh as Parameters<DiceFactory['disposeMesh']>[0]);
      factory.dispose();
      envMap.dispose();
      renderer.dispose();
    },
  };
}

/** Small 3D preview of one die type with the given style, gently rotating. */
export function DiePreview({ type, style }: DiePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<PreviewApi | null>(null);
  const styleRef = useRef(style);

  useEffect(() => {
    styleRef.current = style;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const api = createPreview(canvas, type, styleRef.current);
    apiRef.current = api;
    return () => {
      api.dispose();
      apiRef.current = null;
    };
  }, [type]);

  useEffect(() => {
    apiRef.current?.setStyle(style);
  }, [style]);

  return <canvas ref={canvasRef} className="die-preview" aria-label={`${type} preview`} role="img" />;
}
