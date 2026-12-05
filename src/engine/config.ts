/**
 * Tunable parameters for the tray, the hand and the physics simulation.
 * World units are roughly "die-sized" (a d6 edge is ~1.1 units).
 */

export const TRAY = {
  /** Inner size of the tray floor (x, z). */
  width: 26,
  depth: 17.5,
  /** Height of the visible wooden rim. */
  rimHeight: 0.75,
  rimThickness: 0.55,
  /** Height of the invisible wall colliders (plus a ceiling) that keep dice in. */
  colliderHeight: 14,
} as const;

/** Triangular trampoline in the far right corner (x > 0, z < 0) that launches dice into the air. */
export const TRAMPOLINE = {
  /** Length of both legs of the right-angled triangle (the legs run along the walls). */
  size: 6,
  /** Thickness of the pad. */
  height: 0.12,
  /** The pad is tilted: the corner touches the top of the tray rim, the far edge lies on the floor. */
  rise: TRAY.rimHeight,
  /** Upward speed given to a die touching the pad. */
  launchSpeed: 32,
  /** Horizontal speed towards the tray centre, so dice don't keep landing on the pad. */
  kickSpeed: 5,
  /** Seconds before the same die can be launched again. */
  cooldown: 0.5,
} as const;

/** Height of the top surface of the (tilted) trampoline above the floor at plan position (x, z). */
export function trampolineSurface(x: number, z: number): number {
  const u = TRAY.width / 2 - x;
  const v = z + TRAY.depth / 2;
  return TRAMPOLINE.height + TRAMPOLINE.rise * Math.max(0, 1 - (u + v) / TRAMPOLINE.size);
}

/** True when plan position (x, z) is over the trampoline, shrunk by `margin`. */
export function overTrampoline(x: number, z: number, margin = 0): boolean {
  const u = TRAY.width / 2 - x; // distance from the right wall
  const v = z + TRAY.depth / 2; // distance from the far wall
  return u >= margin && v >= margin && u + v <= TRAMPOLINE.size - margin * 1.4;
}

export const CAMERA = {
  fov: 38,
  /** Elevation of the camera above the horizon, in degrees (looks down at ~60°). */
  elevationDeg: 60,
  /** Extra space around the tray when fitting the camera. */
  margin: 1.12,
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
  jitterPos: 0.035,
  jitterRot: 0.9,
  /** Max shake strength (hand speed is clamped to this for jitter). */
  maxShakeSpeed: 30,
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
