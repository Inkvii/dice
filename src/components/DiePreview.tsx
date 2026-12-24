import { useEffect, useRef } from 'react';
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Euler,
  HemisphereLight,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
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
/** Radians of rotation per dragged pixel / per arrow key press. */
const DRAG_SPEED = 0.012;
const KEY_STEP = Math.PI / 12;
/** Momentum after a drag: how fast it dies away (seconds) and when it counts as stopped (radians/s). */
const SPIN_DECAY = 0.35;
const SPIN_STOP = 0.05;
const SPIN_MAX = 12;
/** A pointer resting this long (ms) before release doesn't fling the die. */
const FLING_WINDOW = 80;
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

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
  const orientation = new Quaternion().setFromEuler(new Euler(TILT_X, 0, TILT_Z));
  let raf = 0;
  // Nothing moves on its own, so a frame is drawn only when something changed.
  const render = () => {
    raf ||= requestAnimationFrame(() => {
      raf = 0;
      mesh?.quaternion.copy(orientation);
      renderer.render(scene, camera);
    });
  };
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
    render();
  };

  const resize = () => {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  build(initial);

  /** Turns the die around the screen's vertical (yaw) and horizontal (pitch) axes. */
  const rotate = (yaw: number, pitch: number) => {
    orientation.premultiply(new Quaternion().setFromAxisAngle(AXIS_Y, yaw));
    orientation.premultiply(new Quaternion().setFromAxisAngle(AXIS_X, pitch));
    render();
  };

  // Momentum left over from the last drag, in radians per second.
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const velocity = { yaw: 0, pitch: 0 };
  let spinRaf = 0;
  const stopSpin = () => {
    cancelAnimationFrame(spinRaf);
    spinRaf = 0;
  };
  const startSpin = () => {
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      rotate(velocity.yaw * dt, velocity.pitch * dt);
      const keep = Math.exp(-dt / SPIN_DECAY);
      velocity.yaw *= keep;
      velocity.pitch *= keep;
      spinRaf = Math.hypot(velocity.yaw, velocity.pitch) > SPIN_STOP ? requestAnimationFrame(step) : 0;
    };
    spinRaf = requestAnimationFrame(step);
  };

  let drag: { id: number; x: number; y: number; time: number } | null = null;
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || drag) return;
    // Capture keeps the drag alive (and the modal open) when the pointer leaves the canvas.
    canvas.setPointerCapture(e.pointerId);
    stopSpin();
    velocity.yaw = velocity.pitch = 0;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    const yaw = (e.clientX - drag.x) * DRAG_SPEED;
    const pitch = (e.clientY - drag.y) * DRAG_SPEED;
    rotate(yaw, pitch);
    // Smoothed, so a single jittery event doesn't decide the fling.
    const dt = Math.max(8, e.timeStamp - drag.time) / 1000;
    velocity.yaw = (velocity.yaw + yaw / dt) / 2;
    velocity.pitch = (velocity.pitch + pitch / dt) / 2;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
  };
  const onPointerEnd = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    const flung = e.type === 'pointerup' && e.timeStamp - drag.time < FLING_WINDOW;
    drag = null;
    if (!flung || reduceMotion) return;
    const speed = Math.hypot(velocity.yaw, velocity.pitch);
    if (speed > SPIN_MAX) {
      velocity.yaw *= SPIN_MAX / speed;
      velocity.pitch *= SPIN_MAX / speed;
    }
    startSpin();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (!step) return;
    e.preventDefault();
    stopSpin();
    rotate(...step);
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('keydown', onKeyDown);

  return {
    setStyle: build,
    dispose() {
      cancelAnimationFrame(raf);
      stopSpin();
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('keydown', onKeyDown);
      if (mesh) factory.disposeMesh(mesh as Parameters<DiceFactory['disposeMesh']>[0]);
      factory.dispose();
      envMap.dispose();
      renderer.dispose();
    },
  };
}

/** Small 3D preview of one die type with the given style; drag or use the arrow keys to rotate it. */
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

  return (
    <canvas
      ref={canvasRef}
      className="die-preview"
      aria-label={`${type} preview, drag or use arrow keys to rotate`}
      role="img"
      tabIndex={0}
    />
  );
}
