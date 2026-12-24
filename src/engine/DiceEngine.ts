import {
  ACESFilmicToneMapping,
  BufferGeometry,
  Euler,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  PCFShadowMap,
  Plane,
  Quaternion,
  Raycaster,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  applyTrayLayout,
  DEFAULT_SCENE,
  HAND,
  overTrampoline,
  PHYSICS,
  PORTRAIT_ASPECT,
  REST,
  type SceneId,
  THROW,
  TRAMPOLINE,
  trampolineSurface,
  TRAY,
  type TrayLayout,
} from './config';
import { DiceFactory } from './dice/factory';
import { readUpValue, type DieDefinition } from './dice/definitions';
import { PointerInput, VelocityTracker } from './input';
import { initRapier, Physics, type RigidBody } from './physics';
import { createStage, type Stage } from './scene';
import {
  DEFAULT_DICE_CONFIG,
  defaultStyles,
  DIE_TYPES,
  sameStyle,
  type DiceConfig,
  type DiceStyles,
  type DieResult,
  dieGlow,
  dieText,
  dieValue,
  faceText,
  type DieType,
  type GamePhase,
  type RollResult,
} from './types';

export interface DiceEngineEvents {
  phaseChange: (phase: GamePhase) => void;
  rollComplete: (result: RollResult) => void;
}

type Listeners = { [K in keyof DiceEngineEvents]: Set<DiceEngineEvents[K]> };

interface DieInstance {
  id: number;
  type: DieType;
  def: DieDefinition;
  mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  body: RigidBody;
  /** Offset of this die inside the hand cluster. */
  slot: Vector3;
  /** Transform while held (idle / shaking). */
  pos: Vector3;
  rot: Quaternion;
  /** Slow tumble in the hand. */
  phase: number;
  /** Previous physics pose, for render interpolation. */
  prevPos: Vector3;
  prevRot: Quaternion;
  restTime: number;
  nudges: number;
  face: number;
  /** Custom labels the die was built with (later style edits apply to the next throw). */
  labels: string[];
  glows: string[];
  /** 0..1 spawn animation. */
  appear: number;
  /** Seconds until the die may be launched by the trampoline again. */
  launchCd: number;
  /** Whether the first tray impact of the current roll has happened. */
  bounced: boolean;
  /** Velocities sampled just before the latest physics step (for impact detection). */
  preVy: number;
  preW: Vector3;
}

/** Seconds the min / max edge colour takes to fade in. */
const EDGE_FADE = 0.4;
/** Seconds before the result opens when a die glows. */
const GLOW_HOLD = 1.7;

/** Render rate cap: physics runs at 60 Hz, so drawing faster (120 Hz displays) only burns GPU. */
const MAX_FPS = 60;
const FRAME_INTERVAL = 1000 / MAX_FPS;
/** Seconds in the idle phase before the dice settle and the loop sleeps. */
const IDLE_SLEEP_AFTER = 1;
/** Device pixel ratio cap and total drawing-buffer pixel budget (MSAA is on, so this stays sharp). */
const MAX_PIXEL_RATIO = 1.5;
const MAX_PIXELS = 6_000_000;

/** Margin keeping a held die's centre far enough from the walls to be released inside them. */
const DIE_WALL_MARGIN = 1.15;

// Scratch objects (avoid per-frame allocations).
const _v = new Vector3();
const _v2 = new Vector3();
const _q = new Quaternion();
const _up = new Vector3(0, 1, 0);
const _right = new Vector3(1, 0, 0);
const _q2 = new Quaternion();
const _e = new Euler();
const _ndc = new Vector2();

function randomUnitVector(target: Vector3): Vector3 {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return target.set(s * Math.cos(a), u, s * Math.sin(a));
}

function randomQuaternion(target: Quaternion): Quaternion {
  _e.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2);
  return target.setFromEuler(_e);
}

/**
 * Compact cluster of `n` offsets on an FCC lattice (nearest neighbours `spacing`
 * apart), flattened vertically so the dice look like a handful.
 */
function clusterOffsets(n: number, spacing: number): Vector3[] {
  const s = spacing / Math.SQRT2;
  const pts: Vector3[] = [];
  const R = 4;
  for (let a = -R; a <= R; a++)
    for (let b = -R; b <= R; b++)
      for (let c = -R; c <= R; c++) if ((a + b + c) % 2 === 0) pts.push(new Vector3(a * s, b * s, c * s));
  const key = (p: Vector3) => p.x * p.x + 3 * p.y * p.y + p.z * p.z;
  pts.sort((p, q) => key(p) - key(q) || p.y - q.y || p.x - q.x || p.z - q.z);
  const chosen = pts.slice(0, n);
  const mean = chosen.reduce((acc, p) => acc.add(p), new Vector3()).divideScalar(Math.max(1, n));
  return chosen.map((p) => p.sub(mean));
}

/**
 * Owns the renderer, scene, camera, physics world, game loop and the game
 * state machine. Lives entirely outside React; the UI talks to it through
 * the public methods and the small event interface.
 */
export class DiceEngine {
  private readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer | null = null;
  private stage: Stage | null = null;
  private physics: Physics | null = null;
  private factory: DiceFactory | null = null;
  private input: PointerInput | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private initPromise: Promise<void> | null = null;
  private disposed = false;
  private rafId = 0;
  private lastTime = 0;
  private nextFrameTime = 0;
  private time = 0;
  /** Paused by the UI (e.g. a modal covers the scene): no simulation, no rendering. */
  private paused = false;
  /** Forces one render even when the scene is otherwise static (resize, unpause). */
  private dirty = true;
  /** Seconds spent in the idle phase; once the dice have settled into the hand the loop goes to sleep. */
  private idleTime = 0;

  private listeners: Listeners = { phaseChange: new Set(), rollComplete: new Set() };
  private _phase: GamePhase = 'idle';

  private config: DiceConfig = { ...DEFAULT_DICE_CONFIG };
  private styles: DiceStyles = defaultStyles();
  private configDirty = true;
  /** Tray layout the stage / physics were built for, and the one the screen wants. */
  private layout: TrayLayout = 'landscape';
  private wantedLayout: TrayLayout = 'landscape';
  /** Scene the stage / physics were built for, and the one the user picked. */
  private scene: SceneId = DEFAULT_SCENE;
  private wantedScene: SceneId = DEFAULT_SCENE;
  private dice: DieInstance[] = [];
  private nextId = 1;
  private clusterRadius = 0;

  // Hand state.
  private readonly handPos = new Vector3(0, HAND.height, 0);
  private readonly handPrev = new Vector3(0, HAND.height, 0);
  private readonly handTarget = new Vector3(0, HAND.height, 0);
  private readonly handRest = new Vector3(0, HAND.height, 0);
  private handSpeed = 0;
  /** Recent hand positions (plan view) used to detect circular motion. */
  private readonly handTrail: { t: number; x: number; z: number }[] = [];
  /** Smoothed spin (rad/s about the vertical axis) applied to held dice while the hand circles. */
  private circleSpin = 0;
  private readonly velocity = new VelocityTracker(THROW.velocityWindowMs);
  private readonly raycaster = new Raycaster();
  private readonly handPlane = new Plane(new Vector3(0, 1, 0), -HAND.height);

  // Roll state.
  private rollTime = 0;
  private highlightTime = -1;
  /** Seconds the highlight plays before rollComplete (longer when a die glows). */
  private highlightDuration: number = REST.highlightTime;
  private lastResult: RollResult | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  get phase(): GamePhase {
    return this._phase;
  }

  /** Subscribes to an engine event. Returns an unsubscribe function. */
  on<K extends keyof DiceEngineEvents>(event: K, cb: DiceEngineEvents[K]): () => void {
    const set = this.listeners[event] as Set<DiceEngineEvents[K]>;
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  private emit<K extends keyof DiceEngineEvents>(event: K, ...args: Parameters<DiceEngineEvents[K]>): void {
    for (const cb of this.listeners[event] as Set<(...a: Parameters<DiceEngineEvents[K]>) => void>) cb(...args);
  }

  private setPhase(phase: GamePhase): void {
    if (this._phase === phase) return;
    this._phase = phase;
    this.idleTime = 0;
    this.wake();
    this.emit('phaseChange', phase);
  }

  /**
   * Initialises Rapier, the renderer and the scene, then starts the loop.
   * Idempotent: repeated calls return the same promise. If the engine is
   * disposed while Rapier is loading, nothing touches the canvas.
   */
  init(): Promise<void> {
    this.initPromise ??= (async () => {
      await initRapier();
      if (this.disposed) return;
      this.wantedLayout = this.screenLayout();
      this.layout = this.wantedLayout;
      this.scene = this.wantedScene;
      applyTrayLayout(this.scene, this.layout);

      const renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      this.renderer = renderer;

      this.stage = createStage(renderer);
      this.physics = new Physics();
      this.factory = new DiceFactory(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

      this.input = new PointerInput(this.canvas, {
        onDown: (x, y, t) => this.handlePointerDown(x, y, t),
        onMove: (x, y, t) => this.handlePointerMove(x, y, t),
        onUp: (_x, _y, t) => this.handlePointerUp(t),
        onCancel: () => this.handlePointerUp(performance.now()),
      });

      const container = this.canvas.parentElement ?? this.canvas;
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
      this.resize();

      this.rebuildDice();
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);

      if (import.meta.env.DEV) window.__diceEngine = this;
    })();
    return this.initPromise;
  }

  /** Sets the dice to use. Applied immediately while idle, otherwise on the next resetToHand(). */
  setDiceConfig(config: DiceConfig): void {
    const same = DIE_TYPES.every((t) => this.config[t] === config[t]);
    if (same && !this.configDirty) return;
    this.config = { ...config };
    this.configDirty = true;
    if (this._phase === 'idle' && this.physics) this.rebuildDice();
  }

  /** Sets the look of each die type. Applied like `setDiceConfig`. */
  setDiceStyles(styles: DiceStyles): void {
    const same = DIE_TYPES.every((t) => sameStyle(this.styles[t], styles[t]));
    if (same) return;
    this.styles = styles;
    this.configDirty = true;
    if (this._phase === 'idle' && this.physics) this.rebuildDice();
  }

  /** Selects the scene (tray size, camera, bounce wall). Applied immediately while idle, otherwise on the next resetToHand(). */
  setScene(scene: SceneId): void {
    if (this.wantedScene === scene) return;
    this.wantedScene = scene;
    if (this._phase === 'idle' && this.physics) this.rebuildWorld();
  }

  /** True when the stage / physics do not match the wanted scene and layout. */
  private needsRebuild(): boolean {
    return this.wantedLayout !== this.layout || this.wantedScene !== this.scene;
  }

  /** Brings the dice back into the hand (after a roll). */
  resetToHand(): void {
    if (!this.physics) return;
    if (this._phase === 'shaking') return;
    this.highlightTime = -1;
    this.lastResult = null;
    this.handTarget.copy(this.handRest);
    if (this.needsRebuild()) {
      this.rebuildWorld();
    } else if (this.configDirty) {
      this.rebuildDice();
    } else {
      for (const d of this.dice) {
        // Start the return animation from where the die currently lies.
        const t = d.body.translation();
        const r = d.body.rotation();
        d.pos.set(t.x, t.y, t.z);
        d.rot.set(r.x, r.y, r.z, r.w);
        this.physics.setKinematic(d.body);
        d.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        d.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        this.factory?.setGlow(d.mesh, d.type, null);
        d.mesh.scale.setScalar(1);
        d.restTime = 0;
        d.nudges = 0;
      }
    }
    this.setPhase('idle');
  }

  // ---------------------------------------------------------------------------
  // Dice management

  private screenLayout(): TrayLayout {
    const container = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    return w / h < PORTRAIT_ASPECT ? 'portrait' : 'landscape';
  }

  /** Rebuilds the stage, the physics world and the dice for `wantedLayout`. */
  private rebuildWorld(): void {
    const renderer = this.renderer;
    if (!renderer || !this.stage || !this.physics) return;
    this.disposeDice();
    this.stage.dispose();
    this.physics.dispose();
    this.layout = this.wantedLayout;
    this.scene = this.wantedScene;
    applyTrayLayout(this.scene, this.layout);
    this.stage = createStage(renderer);
    this.physics = new Physics();
    this.handPos.set(0, HAND.height, 0);
    this.rebuildDice();
    this.handPos.copy(this.handRest);
    this.resize();
  }

  private disposeDice(): void {
    for (const d of this.dice) {
      this.stage?.scene.remove(d.mesh);
      this.factory?.disposeMesh(d.mesh);
      this.physics?.removeBody(d.body);
    }
    this.dice = [];
  }

  private rebuildDice(): void {
    const { physics, factory, stage } = this;
    if (!physics || !factory || !stage) return;
    this.idleTime = 0;
    this.wake();
    this.disposeDice();
    factory.setStyles(this.styles);
    this.configDirty = false;

    const types: DieType[] = [];
    for (const t of DIE_TYPES) for (let i = 0; i < this.config[t]; i++) types.push(t);
    const slots = clusterOffsets(types.length, HAND.spacing);
    this.clusterRadius = slots.reduce((m, s) => Math.max(m, Math.hypot(s.x, s.z)), 0) + 1.1;
    // Resting spot: as close to the camera as the whole cluster allows.
    const restZ = Math.min(HAND.restZ, Math.max(0, TRAY.depth / 2 - this.clusterRadius - 0.3));
    this.handRest.set(0, HAND.height, restZ);
    this.handTarget.copy(this.handRest);
    // Interleave types inside the cluster so a handful looks mixed.
    const order = types.map((_, i) => i).sort((a, b) => ((a * 7) % types.length) - ((b * 7) % types.length));

    types.forEach((type, i) => {
      const { def, hullPoints } = factory.getAssets(type);
      const mesh = factory.createMesh(type);
      const slot = slots[order[i]] ?? new Vector3();
      const pos = slot.clone().add(this.handPos);
      const rot = randomQuaternion(new Quaternion());
      const body = physics.createDieBody(hullPoints, pos, rot);
      mesh.position.copy(pos);
      mesh.quaternion.copy(rot);
      mesh.scale.setScalar(0.001);
      stage.scene.add(mesh);
      this.dice.push({
        id: this.nextId++,
        type,
        def,
        mesh,
        body,
        labels: this.styles[type].labels,
        glows: this.styles[type].glows,
        slot,
        pos,
        rot,
        phase: Math.random() * 100,
        prevPos: pos.clone(),
        prevRot: rot.clone(),
        restTime: 0,
        nudges: 0,
        face: 0,
        appear: 0,
        launchCd: 0,
        bounced: false,
        preVy: 0,
        preW: new Vector3(),
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Input

  private pointerToHandPlane(x: number, y: number, target: Vector3): boolean {
    if (!this.stage) return false;
    _ndc.set(x, y);
    this.raycaster.setFromCamera(_ndc, this.stage.camera);
    return this.raycaster.ray.intersectPlane(this.handPlane, target) !== null;
  }

  /** Keeps the hand centre over the tray (individual dice are clamped separately). */
  private clampHandTarget(): void {
    const mx = TRAY.width / 2 - 1.2;
    const mz = TRAY.depth / 2 - 1.2;
    this.handTarget.x = MathUtils.clamp(this.handTarget.x, -mx, mx);
    this.handTarget.z = MathUtils.clamp(this.handTarget.z, -mz, mz);
    this.handTarget.y = HAND.height;
  }

  private handlePointerDown(x: number, y: number, t: number): void {
    if (this._phase !== 'idle' || this.dice.length === 0) return;
    this.velocity.reset();
    if (this.pointerToHandPlane(x, y, _v)) {
      this.velocity.push(t, _v.x, _v.z);
      this.handTarget.copy(_v);
      this.clampHandTarget();
    }
    this.setPhase('shaking');
  }

  private handlePointerMove(x: number, y: number, t: number): void {
    if (this._phase !== 'shaking') return;
    if (this.pointerToHandPlane(x, y, _v)) {
      this.velocity.push(t, _v.x, _v.z);
      this.handTarget.copy(_v);
      this.clampHandTarget();
    }
  }

  private handlePointerUp(t: number): void {
    if (this._phase !== 'shaking') return;
    this.throwDice(this.velocity.velocity(t));
  }

  private throwDice(v: { x: number; z: number }): void {
    const physics = this.physics;
    if (!physics) return;
    let vx = v.x * THROW.velocityScale;
    let vz = v.z * THROW.velocityScale;
    const speed = Math.hypot(vx, vz);
    if (speed > THROW.maxHorizontalSpeed) {
      vx *= THROW.maxHorizontalSpeed / speed;
      vz *= THROW.maxHorizontalSpeed / speed;
    } else if (speed < THROW.minHorizontalSpeed) {
      // Barely moved: give a gentle toss towards the centre (or a random direction).
      const dx = -this.handPos.x + (Math.random() - 0.5) * 4;
      const dz = -this.handPos.z + (Math.random() - 0.5) * 4;
      const len = Math.hypot(dx, dz) || 1;
      vx = (dx / len) * THROW.minHorizontalSpeed;
      vz = (dz / len) * THROW.minHorizontalSpeed;
    }

    // Final horizontal speed / direction (after clamping or the gentle toss).
    const finalSpeed = Math.hypot(vx, vz) || 1;
    const rollX = vz / finalSpeed;
    const rollZ = -vx / finalSpeed;

    for (const d of this.dice) {
      d.appear = 1;
      d.mesh.scale.setScalar(1);
      d.body.setTranslation(d.pos, true);
      d.body.setRotation(d.rot, true);
      physics.setDynamic(d.body);
      d.body.setLinvel(
        {
          x: vx + (Math.random() - 0.5) * THROW.spread,
          y: -THROW.downwardSpeed - Math.random() * 2,
          z: vz + (Math.random() - 0.5) * THROW.spread,
        },
        true,
      );
      // Roll along the throw direction (ω = up × v̂), with a bit of random wobble per die.
      const spin = MathUtils.lerp(THROW.minSpin, THROW.maxSpin, Math.min(1, finalSpeed / THROW.maxHorizontalSpeed));
      _v.set(rollX, 0, rollZ).multiplyScalar(spin * MathUtils.randFloat(0.85, 1.15));
      _v2.copy(randomUnitVector(_v2)).multiplyScalar(spin * THROW.spinRandomness);
      d.body.setAngvel(_v.add(_v2), true);
      d.prevPos.copy(d.pos);
      d.prevRot.copy(d.rot);
      d.restTime = 0;
      d.nudges = 0;
      d.face = 0;
      d.bounced = false;
    }
    this.rollTime = 0;
    this.highlightTime = -1;
    this.setPhase('rolling');
  }

  // ---------------------------------------------------------------------------
  // Loop

  /** Pauses / resumes the simulation and rendering (time does not advance while paused). */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.markDirty();
  }

  /** Requests one more render and restarts the loop if it is asleep. */
  private markDirty(): void {
    this.dirty = true;
    this.wake();
  }

  /** Restarts the frame loop if it went to sleep. Safe to call at any time. */
  private wake(): void {
    if (this.rafId || this.disposed || !this.renderer) return;
    this.lastTime = this.nextFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  /** True once the idle dice have finished settling into the hand: nothing needs computing until the user interacts. */
  private isIdleFrozen(): boolean {
    return this._phase === 'idle' && this.idleTime > IDLE_SLEEP_AFTER;
  }

  /** True when nothing on screen can change until the user acts: the settled highlight has finished. */
  private isStatic(): boolean {
    if (this._phase !== 'settled' || this.highlightTime < 0) return false;
    if (this.highlightTime < Math.max(this.highlightDuration, REST.highlightTime, EDGE_FADE)) return false;
    return this.dice.every((d) => d.body.isSleeping());
  }

  private tick = (now: number): void => {
    this.rafId = 0;
    if (this.disposed) return;
    // Cap the frame rate; small tolerance so a 60 Hz display never skips a frame.
    if (now < this.nextFrameTime - 1) {
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }
    this.nextFrameTime = Math.max(this.nextFrameTime + FRAME_INTERVAL, now);
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    // Nothing can change until the user acts: render once if requested, then let the loop sleep
    // (wake() restarts it on input, phase changes, resizes and config changes).
    const resting = this.paused || this.isStatic() || this.isIdleFrozen();
    if (resting) {
      if (!this.dirty) return;
    } else {
      this.time += dt;
      if (this._phase === 'idle') this.idleTime += dt;
      this.update(dt);
      this.rafId = requestAnimationFrame(this.tick);
    }
    this.dirty = false;
    if (this.renderer && this.stage) this.renderer.render(this.stage.scene, this.stage.camera);
  };

  private update(dt: number): void {
    const physics = this.physics;
    if (!physics) return;

    if (this._phase === 'idle' || this._phase === 'shaking') this.updateHand(dt);

    const alpha = physics.update(
      dt,
      () => {
        if (this._phase !== 'rolling' && this._phase !== 'settled') return;
        for (const d of this.dice) {
          const t = d.body.translation();
          const r = d.body.rotation();
          d.prevPos.set(t.x, t.y, t.z);
          d.prevRot.set(r.x, r.y, r.z, r.w);
          if (this._phase === 'rolling' && !d.bounced) {
            const w = d.body.angvel();
            d.preW.set(w.x, w.y, w.z);
            d.preVy = d.body.linvel().y;
          }
        }
      },
      (h) => {
        if (this._phase === 'rolling') this.updateRolling(h);
      },
    );

    if (this._phase === 'rolling' || this._phase === 'settled') {
      for (const d of this.dice) {
        const t = d.body.translation();
        const r = d.body.rotation();
        d.mesh.position.lerpVectors(d.prevPos, _v.set(t.x, t.y, t.z), alpha);
        d.mesh.quaternion.slerpQuaternions(d.prevRot, _q.set(r.x, r.y, r.z, r.w), alpha);
      }
    }

    if (this.highlightTime >= 0) this.updateHighlight(dt);
  }

  /**
   * Detects circular hand motion over the last moments and returns the (smoothed) spin rate for the held dice:
   * positive = counter-clockwise seen from above. Zero while idle or when the path is not circular.
   */
  private updateCircling(dt: number, shaking: boolean): number {
    const trail = this.handTrail;
    let target = 0;
    if (shaking) {
      const now = this.time;
      trail.push({ t: now, x: this.handPos.x, z: this.handPos.z });
      while (trail.length > 2 && now - trail[0].t > HAND.circleWindow) trail.shift();
      if (trail.length >= 8 && now - trail[0].t > HAND.circleWindow * 0.6) {
        let cx = 0;
        let cz = 0;
        for (const p of trail) {
          cx += p.x;
          cz += p.z;
        }
        cx /= trail.length;
        cz /= trail.length;
        // Signed angle swept around the centroid, and the spread of the radius.
        let swept = 0;
        let rSum = 0;
        let r2Sum = 0;
        for (let i = 0; i < trail.length; i++) {
          const ax = trail[i].x - cx;
          const az = trail[i].z - cz;
          const r = Math.hypot(ax, az);
          rSum += r;
          r2Sum += r * r;
          if (i + 1 < trail.length) {
            const bx = trail[i + 1].x - cx;
            const bz = trail[i + 1].z - cz;
            swept += Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
          }
        }
        const meanR = rSum / trail.length;
        const stdR = Math.sqrt(Math.max(0, r2Sum / trail.length - meanR * meanR));
        const span = trail[trail.length - 1].t - trail[0].t;
        // Angle is measured in the x/z plane, where +angle is clockwise seen from above; flip for CCW-positive.
        if (meanR > HAND.circleMinRadius && stdR < meanR * 0.6 && Math.abs(swept) > HAND.circleMinAngle && span > 0) {
          target = MathUtils.clamp((-swept / span) * HAND.circleSpinGain, -HAND.circleMaxSpin, HAND.circleMaxSpin);
        }
      }
    } else if (trail.length > 0) {
      trail.length = 0;
    }
    this.circleSpin += (target - this.circleSpin) * (1 - Math.exp(-8 * dt));
    if (!shaking && Math.abs(this.circleSpin) < 0.01) this.circleSpin = 0;
    return this.circleSpin;
  }

  /** Idle / shaking: the dice are kinematic and follow the (smoothed) hand. */
  private updateHand(dt: number): void {
    const shaking = this._phase === 'shaking';
    if (!shaking) this.handTarget.copy(this.handRest);

    this.handPrev.copy(this.handPos);
    this.handPos.lerp(this.handTarget, 1 - Math.exp(-HAND.followRate * dt));
    const instSpeed = dt > 0 ? this.handPos.distanceTo(this.handPrev) / dt : 0;
    // Smooth the speed so the jitter strength does not flicker.
    this.handSpeed += (instSpeed - this.handSpeed) * (1 - Math.exp(-10 * dt));

    const spin = this.updateCircling(dt, shaking);
    if (Math.abs(spin) > 0.01) {
      _q.setFromAxisAngle(_up, spin * dt);
      // Add a little forward tumble (top edge rolling away from the camera) while spinning.
      _q2.setFromAxisAngle(_right, -Math.abs(spin) * HAND.circleForwardRoll * dt);
      _q.premultiply(_q2);
    }

    const t = this.time;
    const slotK = 1 - Math.exp(-HAND.slotRate * dt);
    const limitX = TRAY.width / 2 - DIE_WALL_MARGIN;
    const limitZ = TRAY.depth / 2 - DIE_WALL_MARGIN;

    for (const d of this.dice) {
      const p = d.phase;
      // Target position: slot in the hand + bobbing (idle) or jitter (shaking).
      _v.copy(this.handPos).add(d.slot);
      if (shaking) {
        const amp = 0.03 + HAND.jitterPos * Math.min(this.handSpeed, HAND.maxShakeSpeed);
        _v.x += amp * (Math.sin(t * 23 + p) * 0.6 + Math.sin(t * 37 + p * 1.7) * 0.4);
        _v.y += amp * 0.8 * (Math.sin(t * 29 + p * 2.3) * 0.6 + Math.sin(t * 41 + p * 0.7) * 0.4);
        _v.z += amp * (Math.sin(t * 19 + p * 3.1) * 0.6 + Math.sin(t * 43 + p * 1.3) * 0.4);
      } else {
        _v.y += Math.sin(t * 1.6 + p) * 0.12;
      }
      // Squeeze dice against the walls instead of letting them leave the tray.
      _v.x = MathUtils.clamp(_v.x, -limitX, limitX);
      _v.z = MathUtils.clamp(_v.z, -limitZ, limitZ);
      d.pos.lerp(_v, shaking ? Math.min(1, slotK * 2) : slotK);

      // Dice only rotate while the hand moves in circles; otherwise they keep their orientation.
      if (Math.abs(spin) > 0.01) d.rot.premultiply(_q).normalize();

      d.appear = Math.min(1, d.appear + dt * 4);
      const s = d.appear < 1 ? MathUtils.smootherstep(d.appear, 0, 1) : 1;

      d.mesh.position.copy(d.pos);
      d.mesh.quaternion.copy(d.rot);
      d.mesh.scale.setScalar(Math.max(0.001, s));
      d.body.setNextKinematicTranslation(d.pos);
      d.body.setNextKinematicRotation(d.rot);
    }
  }

  /** Called after every fixed physics step while rolling. */
  private updateRolling(h: number): void {
    this.rollTime += h;
    let allAtRest = true;
    // After a long roll, accept slightly jittery dice as resting so a roll always ends.
    const loosen = this.rollTime > REST.maxRollTime ? 3 : 1;
    const lin = REST.linearThreshold * loosen;
    const ang = REST.angularThreshold * loosen;

    for (const d of this.dice) {
      const b = d.body;
      const t = b.translation();
      // Safety net: a die that somehow left the tray is dropped back in.
      const inStemZone = t.z < -TRAY.depth / 2 - 1 && Math.abs(t.x) < TRAMPOLINE.width / 2 + 1;
      const outOfFar = t.z < -TRAY.depth / 2 - 1 && !(inStemZone && t.z > -TRAY.depth / 2 - TRAMPOLINE.depth - 1);
      if (t.y < -2 || Math.abs(t.x) > TRAY.width / 2 + 1 || t.z > TRAY.depth / 2 + 1 || outOfFar) {
        b.setTranslation({ x: (Math.random() - 0.5) * 4, y: 4, z: (Math.random() - 0.5) * 3 }, true);
        b.setLinvel({ x: 0, y: -2, z: 0 }, true);
        d.restTime = 0;
        allAtRest = false;
        continue;
      }
      d.launchCd -= h;
      if (d.launchCd <= 0 && overTrampoline(t.x, t.z, 0.2) && t.y < trampolineSurface(t.z) + 1.3) {
        this.launchFromTrampoline(d);
        allAtRest = false;
        continue;
      }
      const v = b.linvel();
      const w = b.angvel();
      // First tray impact: friction can swallow the throw's spin, so restore part of it.
      if (!d.bounced && d.preVy < -2 && v.y > d.preVy + 2) {
        d.bounced = true;
        const keep = THROW.firstBounceSpinKeep;
        const pre = d.preW.length();
        if (Math.hypot(w.x, w.y, w.z) < pre * keep) {
          const k = 0.75;
          b.setAngvel(
            {
              x: w.x + (d.preW.x * keep - w.x) * k,
              y: w.y + (d.preW.y * keep - w.y) * k,
              z: w.z + (d.preW.z * keep - w.z) * k,
            },
            true,
          );
        }
      }
      const still =
        b.isSleeping() ||
        (v.x * v.x + v.y * v.y + v.z * v.z < lin * lin && w.x * w.x + w.y * w.y + w.z * w.z < ang * ang);
      d.restTime = still ? d.restTime + h : 0;

      if (d.restTime < REST.cockedCheckTime) {
        allAtRest = false;
        continue;
      }
      const r = b.rotation();
      const reading = readUpValue(d.def, _q.set(r.x, r.y, r.z, r.w));
      d.face = reading.face;
      // Cocked (leaning on a wall or another die): nudge it and check again.
      // After too many attempts the best-facing value is accepted.
      if (reading.dot < REST.flatDot && d.nudges < REST.maxNudges) {
        this.nudge(d);
        allAtRest = false;
      } else if (d.restTime < REST.time) {
        allAtRest = false;
      }
    }

    if (this.dice.length > 0 && (allAtRest || this.rollTime > REST.hardTimeout)) {
      if (!allAtRest) {
        for (const d of this.dice) {
          const r = d.body.rotation();
          d.face = readUpValue(d.def, _q.set(r.x, r.y, r.z, r.w)).face;
        }
      }
      this.finishRoll();
    }
  }

  /**
   * Small hop + torque to free a cocked die. The horizontal push points away
   * from nearby dice and walls, towards free space.
   */
  private nudge(d: DieInstance): void {
    if (d.nudges >= REST.hopAfterNudges) {
      this.hopToFreeSpot(d);
      return;
    }
    const b = d.body;
    const m = b.mass();
    const k = REST.nudgeSpeed * (1 + d.nudges * 0.3); // escalate on repeats
    const p = b.translation();
    const away = _v2.set(0, 0, 0);
    for (const o of this.dice) {
      if (o === d) continue;
      const q = o.body.translation();
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-3 && dist < 2.6) away.add(_v.set(dx / dist, 0, dz / dist).multiplyScalar(2.6 - dist));
    }
    const hw = TRAY.width / 2;
    const hd = TRAY.depth / 2;
    if (p.x > hw - 1.4) away.x -= 2.5;
    if (p.x < -hw + 1.4) away.x += 2.5;
    if (p.z > hd - 1.4) away.z -= 2.5;
    if (p.z < -hd + 1.4) away.z += 2.5;
    if (away.lengthSq() < 1e-6) {
      const a = Math.random() * Math.PI * 2;
      away.set(Math.cos(a), 0, Math.sin(a));
    }
    away.normalize().multiplyScalar(m * k * 0.8);
    b.applyImpulse({ x: away.x, y: m * k, z: away.z }, true);
    randomUnitVector(_v).multiplyScalar(m * 0.3 * k);
    b.applyTorqueImpulse(_v, true);
    d.restTime = 0;
    d.nudges++;
  }

  /** Shoots a die off the trampoline: high up, aimed (with some spread) at the centre of the tray. */
  private launchFromTrampoline(d: DieInstance): void {
    const b = d.body;
    const p = b.translation();
    const vy = TRAMPOLINE.launchSpeed * (0.92 + Math.random() * 0.16);
    // Ballistic flight time until the die is back at about floor height.
    const g = -PHYSICS.gravity;
    const flight = (vy + Math.sqrt(vy * vy - 2 * g * (0.6 - p.y))) / g;
    const tx = (Math.random() - 0.5) * 2 * TRAMPOLINE.aimSpread;
    const tz = (Math.random() - 0.5) * 2 * TRAMPOLINE.aimSpread;
    b.setLinvel({ x: (tx - p.x) / flight, y: vy, z: (tz - p.z) / flight }, true);
    randomUnitVector(_v).multiplyScalar(MathUtils.randFloat(THROW.minSpin, THROW.maxSpin));
    b.setAngvel(_v, true);
    d.launchCd = TRAMPOLINE.cooldown;
    d.restTime = 0;
    d.nudges = 0;
  }

  /**
   * Stubborn case (wedged in a pile): launch the die on a short ballistic hop
   * towards the freest nearby spot on the floor, with a fresh random spin.
   */
  private hopToFreeSpot(d: DieInstance): void {
    const b = d.body;
    const p = b.translation();
    const hw = TRAY.width / 2 - 1.2;
    const hd = TRAY.depth / 2 - 1.2;
    let bestX = 0;
    let bestZ = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < 48; i++) {
      const x = MathUtils.randFloat(-hw, hw);
      const z = MathUtils.randFloat(-hd, hd);
      let clearance = Infinity;
      for (const o of this.dice) {
        if (o === d) continue;
        const q = o.body.translation();
        clearance = Math.min(clearance, Math.hypot(x - q.x, z - q.z));
      }
      const score = Math.min(clearance, 3.5) - 0.12 * Math.hypot(x - p.x, z - p.z);
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestZ = z;
      }
    }
    const vy = 8;
    const flight = (2 * vy) / -PHYSICS.gravity + 0.1;
    b.setLinvel({ x: (bestX - p.x) / flight, y: vy, z: (bestZ - p.z) / flight }, true);
    randomUnitVector(_v).multiplyScalar(MathUtils.randFloat(8, 14));
    b.setAngvel(_v, true);
    d.restTime = 0;
    d.nudges++;
  }

  private finishRoll(): void {
    const dice = this.dice.map(({ id, type, face, labels, glows }) => {
      const die: DieResult = { id, type, face };
      if (labels.length > 0) die.label = faceText(labels, face);
      if (glows.length > 0) die.glow = glows[face];
      return die;
    });
    const total = dice.reduce((s, d) => s + dieValue(d), 0);
    this.lastResult = { dice, total };
    if (import.meta.env.DEV) {
      console.info(
        `[dice] rolled ${dice.map((d) => `${d.type}=${dieText(d)}`).join(', ')} → total ${total}`,
      );
    }
    // `dice` is in the same order as `this.dice`.
    this.dice.forEach((d, i) => this.factory?.setGlow(d.mesh, d.type, dieGlow(dice[i]), d.face));
    this.highlightDuration = dice.some((d) => dieGlow(d) !== null)
      ? GLOW_HOLD
      : REST.highlightTime;
    // Dice are at rest: play the highlight, rollComplete is emitted when it ends.
    this.highlightTime = 0;
    this.setPhase('settled');
  }

  private updateHighlight(dt: number): void {
    const prev = this.highlightTime;
    this.highlightTime += dt;
    const x = Math.min(1, this.highlightTime / REST.highlightTime);
    // Quick pulse up, then settle on a subtle steady glow.
    const pulse = Math.sin(Math.PI * Math.min(1, x * 1.6));
    // Min / max edges fade in over EDGE_FADE seconds.
    const fade = Math.min(1, this.highlightTime / EDGE_FADE);
    for (const d of this.dice) {
      d.mesh.scale.setScalar(1 + pulse * 0.06);
      this.factory?.setEdgeBlend(d.mesh, fade);
    }
    if (prev < this.highlightDuration && this.highlightTime >= this.highlightDuration && this.lastResult) {
      this.emit('rollComplete', this.lastResult);
    }
  }

  // ---------------------------------------------------------------------------

  private resize(): void {
    const renderer = this.renderer;
    const stage = this.stage;
    if (!renderer || !stage) return;
    const container = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.wantedLayout = w / h < PORTRAIT_ASPECT ? 'portrait' : 'landscape';
    // Switch the tray right away while idle; mid-roll it waits for resetToHand().
    if (this.needsRebuild() && this._phase === 'idle') {
      this.rebuildWorld();
      return;
    }
    const budget = Math.sqrt(MAX_PIXELS / (w * h));
    renderer.setPixelRatio(Math.max(1, Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO, budget)));
    renderer.setSize(w, h, false);
    stage.resize(w / h);
    this.markDirty();
  }

  /** Stops the loop and releases every GPU / physics / DOM resource. Idempotent. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.input?.dispose();
    this.input = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.disposeDice();
    this.factory?.dispose();
    this.factory = null;
    this.stage?.dispose();
    this.stage = null;
    this.physics?.dispose();
    this.physics = null;
    // The canvas may be reused by a new engine (StrictMode / HMR), so the
    // context is not force-lost: a new WebGLRenderer on the same canvas
    // reuses the same context instead of leaking a second one.
    this.renderer?.renderLists.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.listeners.phaseChange.clear();
    this.listeners.rollComplete.clear();
    if (import.meta.env.DEV && window.__diceEngine === this) window.__diceEngine = undefined;
  }

  // ---------------------------------------------------------------------------
  // Debug helpers (used for manual verification in development).

  /** Current up-reading of every die (face index + flatness). */
  debugReadings(): { id: number; type: DieType; face: number; dot: number }[] {
    return this.dice.map((d) => {
      const r = d.body.rotation();
      const reading = readUpValue(d.def, _q.set(r.x, r.y, r.z, r.w));
      return { id: d.id, type: d.type, face: reading.face, dot: Number(reading.dot.toFixed(3)) };
    });
  }

  /** Throws the dice with the given horizontal velocity, as if released by the pointer. */
  debugThrow(vx = 8, vz = -4): void {
    if (this._phase !== 'idle') return;
    this.setPhase('shaking');
    this.throwDice({ x: vx, z: vz });
  }
}

declare global {
  interface Window {
    __diceEngine?: DiceEngine;
  }
}
