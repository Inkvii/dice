/**
 * Tunable parameters for the tray, the hand and the physics simulation.
 * World units are roughly "die-sized" (a d6 edge is ~1.1 units).
 */

export type TrayLayout = 'landscape' | 'portrait';

/**
 * Selectable scenes. Each has floor sizes for wide (desktop / landscape) and tall (phone portrait)
 * screens. "Medium" is the full tray with the bounce wall; "Small" is a compact tray without it,
 * so a few dice fill more of the screen.
 */
export const SCENES = {
  medium: {
    label: 'Medium',
    trampoline: true,
    layouts: {
      landscape: { width: 26, depth: 17.5, stemWidth: 12 },
      portrait: { width: 14, depth: 22, stemWidth: 8 },
    },
  },
  small: {
    label: 'Small',
    trampoline: false,
    layouts: {
      landscape: { width: 14.95, depth: 10.35, stemWidth: 0 },
      portrait: { width: 9.8, depth: 13.8, stemWidth: 0 },
    },
  },
} as const;

export type SceneId = keyof typeof SCENES;
export const SCENE_IDS = Object.keys(SCENES) as SceneId[];
export const DEFAULT_SCENE: SceneId = 'small';

/** Aspect ratio (width / height) below which the portrait tray is used. */
export const PORTRAIT_ASPECT = 0.85;

/**
 * Tray dimensions. Mutable: `applyTrayLayout` switches them, after which the
 * stage and the physics world must be rebuilt.
 */
export const TRAY = {
  /** Inner size of the tray floor (x, z). */
  width: SCENES.medium.layouts.landscape.width as number,
  depth: SCENES.medium.layouts.landscape.depth as number,
  /** Height of the visible wooden rim. */
  rimHeight: 0.75,
  rimThickness: 0.55,
  /** Height of the invisible wall colliders (plus a ceiling) that keep dice in. */
  colliderHeight: 14,
};

/**
 * Square trampoline in its own square "stem" attached to the middle of the far (-z) wall,
 * which makes the tray T-shaped. The pad is tilted 45° (rising towards the back of the stem)
 * and shoots dice towards the centre of the tray.
 */
export const TRAMPOLINE = {
  /** False in scenes without the bounce wall (width and depth are then 0). */
  enabled: true as boolean,
  /** Inner width of the stem = width of the pad. */
  width: SCENES.medium.layouts.landscape.stemWidth as number,
  /** Depth of the stem = footprint of the pad (6 units long) tilted by 45°. */
  depth: 6 * Math.SQRT1_2 as number,
  /** Upward speed given to a die touching the pad; the horizontal part is aimed at the tray centre. */
  launchSpeed: 28,
  /** Random offset (± units) of the aim point around the tray centre. */
  aimSpread: 3,
  /** Seconds before the same die can be launched again. */
  cooldown: 0.5,
};

const TRAMPOLINE_DEPTH = 6 * Math.SQRT1_2;

/** Switches the tray dimensions to the given scene and layout. */
export function applyTrayLayout(scene: SceneId, layout: TrayLayout): void {
  const cfg = SCENES[scene];
  const l = cfg.layouts[layout];
  TRAY.width = l.width;
  TRAY.depth = l.depth;
  TRAMPOLINE.enabled = cfg.trampoline;
  TRAMPOLINE.width = l.stemWidth;
  TRAMPOLINE.depth = cfg.trampoline ? TRAMPOLINE_DEPTH : 0;
}

/** Height of the 45° pad above the floor at depth z (only meaningful inside the stem). */
export function trampolineSurface(z: number): number {
  return Math.max(0, -TRAY.depth / 2 - z);
}

/** True when plan position (x, z) is inside the stem, shrunk by `margin`. */
export function overTrampoline(x: number, z: number, margin = 0): boolean {
  return (
    TRAMPOLINE.enabled &&
    Math.abs(x) <= TRAMPOLINE.width / 2 - margin &&
    z <= -TRAY.depth / 2 - margin &&
    z >= -TRAY.depth / 2 - TRAMPOLINE.depth
  );
}

export const CAMERA = {
  fov: 38,
  /** Elevation of the camera above the horizon, in degrees (looks down at ~60°). */
  elevationDeg: 60,
  /** Extra space around the tray when fitting the camera. */
  margin: 0.93,
} as const;

export const HAND = {
  /** Height of the horizontal plane the dice follow while held. */
  height: 4.8,
  /** Exponential smoothing rate (1/s) of the hand following the pointer. */
  followRate: 16,
  /** Smoothing rate for each die moving to its slot in the hand. */
  slotRate: 12,
  /** Spacing between dice in the hand cluster. */
  spacing: 2.25,
  /** Preferred resting spot of the hand (z > 0 is towards the camera). */
  restZ: 2.2,
  /** Positional / rotational jitter per unit of hand speed. */
  jitterPos: 0.018,
  /** Max shake strength (hand speed is clamped to this for jitter). */
  maxShakeSpeed: 30,
  /** Seconds of hand movement examined for circular motion. */
  circleWindow: 0.7,
  /** Minimum mean radius (world units) of the path to count as a circle. */
  circleMinRadius: 0.5,
  /** Minimum total angle (rad) swept around the path's centre within the window. */
  circleMinAngle: 1.8,
  /** Die spin = hand angular speed × this gain, clamped to circleMaxSpin (rad/s). */
  circleSpinGain: 1.5,
  circleMaxSpin: 16,
  /** Extra forward tumble (about the x axis) while spinning, as a fraction of the spin rate. */
  circleForwardRoll: 0.75,
} as const;

export const PHYSICS = {
  /** Stronger than 9.81 because dice are ~1 unit big: makes rolls feel weighty. */
  gravity: -40,
  timestep: 1 / 60,
  maxSubSteps: 5,
  die: {
    density: 1.4,
    friction: 0.55,
    restitution: 0.32,
    linearDamping: 0.12,
    angularDamping: 0.3,
  },
  floor: { friction: 0.7, restitution: 0.35 },
  wall: { friction: 0.1, restitution: 0.4 },
} as const;

export const THROW = {
  /** Window of pointer history used to compute the throw velocity. */
  velocityWindowMs: 100,
  /** Multiplier applied to the hand velocity at release. */
  velocityScale: 1.0,
  maxHorizontalSpeed: 26,
  /** Extra downward speed at release. */
  downwardSpeed: 6,
  /** If the hand barely moved, toss with at least this horizontal speed (random direction). */
  minHorizontalSpeed: 3,
  /** Random per-die horizontal velocity spread so a handful fans out instead of piling up. */
  spread: 3,
  /** Random angular velocity range (rad/s). */
  minSpin: 10,
  maxSpin: 22,
  /** Random spin added on top of the direction-driven roll, as a fraction of the roll speed. */
  spinRandomness: 0.25,
  /** After the first tray impact a die keeps at least this fraction of its pre-impact spin. */
  firstBounceSpinKeep: 0.6,
} as const;

export const REST = {
  /** A die is at rest when |v| and |ω| stay below these for `time` seconds. */
  linearThreshold: 0.07,
  angularThreshold: 0.1,
  time: 0.5,
  /** A die that has been still this long is checked for being cocked (and nudged early). */
  cockedCheckTime: 0.3,
  /** A die whose best face dot with up is below this is "cocked" and gets nudged. */
  flatDot: 0.9,
  /** Impulse (per unit mass) used to nudge a cocked die. */
  nudgeSpeed: 5,
  /** After this many seconds the rest thresholds are loosened (x3) so jittery dice count as resting. */
  maxRollTime: 10,
  /** After this many failed nudges a die hops out of the pile towards free floor space. */
  hopAfterNudges: 2,
  /** A die is nudged at most this many times; then its best-facing value is accepted. */
  maxNudges: 8,
  /** Absolute limit for a roll: results are read as they are. */
  hardTimeout: 25,
  /** Duration of the highlight before rollComplete is emitted. */
  highlightTime: 0.9,
} as const;
