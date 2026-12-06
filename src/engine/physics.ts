import RAPIER from '@dimforge/rapier3d-compat';
import type { Quaternion, Vector3 } from 'three';
import { PHYSICS, TRAMPOLINE, TRAY } from './config';

export type RigidBody = RAPIER.RigidBody;

let rapierReady: Promise<void> | null = null;

/** Initialises the Rapier WASM module once per page (safe to call repeatedly). */
export function initRapier(): Promise<void> {
  rapierReady ??= RAPIER.init();
  return rapierReady;
}

/**
 * Thin wrapper around the Rapier world: static tray colliders, die bodies and a
 * fixed-timestep stepper with an accumulator.
 */
export class Physics {
  readonly world: RAPIER.World;
  private accumulator = 0;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    this.world.timestep = PHYSICS.timestep;
    this.createTray();
    if (TRAMPOLINE.enabled) this.createTrampoline();
  }

  private createTray() {
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const H = TRAY.colliderHeight;
    const hw = TRAY.width / 2;
    const hd = TRAY.depth / 2;
    const t = 1; // half thickness of the static boxes

    // Floor: top surface at y = 0.
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hw + 2 * t, t, hd + 2 * t)
        .setTranslation(0, -t, 0)
        .setFriction(PHYSICS.floor.friction)
        .setRestitution(PHYSICS.floor.restitution),
      ground,
    );

    // Walls (tall and invisible above the low visible rim) and a ceiling.
    const wall = (x: number, z: number, hx: number, hz: number) =>
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, H / 2, hz)
          .setTranslation(x, H / 2, z)
          .setFriction(PHYSICS.wall.friction)
          // Min: dice slide down the walls instead of staying propped against them.
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(PHYSICS.wall.restitution),
        ground,
      );
    wall(0, hd + t, hw + 2 * t, t);
    if (!TRAMPOLINE.enabled) {
      wall(0, -hd - t, hw + 2 * t, t);
      wall(hw + t, 0, t, hd + 2 * t);
      wall(-hw - t, 0, t, hd + 2 * t);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hw + 2 * t, t, hd + 2 * t).setTranslation(0, H + t, 0),
        ground,
      );
      return;
    }
    // Far wall with a gap for the trampoline stem.
    const gap = TRAMPOLINE.width / 2;
    const segHalf = (hw + 2 * t - gap) / 2;
    wall(gap + segHalf, -hd - t, segHalf, t);
    wall(-gap - segHalf, -hd - t, segHalf, t);
    // Stem: floor, side walls, back wall and ceiling.
    const sd = TRAMPOLINE.depth;
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(gap + 2 * t, t, sd / 2 + t)
        .setTranslation(0, -t, -hd - sd / 2 - t)
        .setFriction(PHYSICS.floor.friction)
        .setRestitution(PHYSICS.floor.restitution),
      ground,
    );
    wall(gap + t, -hd - sd / 2 - t, t, sd / 2 + t);
    wall(-gap - t, -hd - sd / 2 - t, t, sd / 2 + t);
    wall(0, -hd - sd - t, gap + 2 * t, t);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(gap + 2 * t, t, sd / 2 + t).setTranslation(0, H + t, -hd - sd / 2 - t),
      ground,
    );
    wall(hw + t, 0, t, hd + 2 * t);
    wall(-hw - t, 0, t, hd + 2 * t);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hw + 2 * t, t, hd + 2 * t).setTranslation(0, H + t, 0),
      ground,
    );
  }

  /** Bouncy 45° wedge filling the stem (the actual launch is applied by the engine). */
  private createTrampoline() {
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const hd = TRAY.depth / 2;
    const w = TRAMPOLINE.width / 2;
    const d = TRAMPOLINE.depth;
    const pts: number[] = [];
    for (const x of [-w, w]) pts.push(x, 0, -hd, x, 0, -hd - d, x, d, -hd - d);
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
    if (!desc) return;
    this.world.createCollider(
      desc.setFriction(0.3).setRestitution(1.1).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
      ground,
    );
  }

  /** Creates a kinematic die body with a convex-hull collider. */
  createDieBody(hullPoints: Float32Array, position: Vector3, rotation: Quaternion): RigidBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(position.x, position.y, position.z)
        .setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w })
        .setLinearDamping(PHYSICS.die.linearDamping)
        .setAngularDamping(PHYSICS.die.angularDamping)
        .setCcdEnabled(true)
        .setCanSleep(true),
    );
    const desc = RAPIER.ColliderDesc.convexHull(hullPoints);
    if (!desc) throw new Error('Failed to build convex hull collider');
    desc
      .setDensity(PHYSICS.die.density)
      .setFriction(PHYSICS.die.friction)
      .setRestitution(PHYSICS.die.restitution);
    this.world.createCollider(desc, body);
    return body;
  }

  setDynamic(body: RigidBody): void {
    body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  }

  setKinematic(body: RigidBody): void {
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  }

  removeBody(body: RigidBody): void {
    this.world.removeRigidBody(body);
  }

  /**
   * Advances the simulation by `dt` seconds using fixed steps. `beforeStep` runs
   * before each fixed step. Returns the interpolation factor for rendering.
   */
  update(dt: number, beforeStep: (h: number) => void, afterStep: (h: number) => void): number {
    const h = PHYSICS.timestep;
    this.accumulator = Math.min(this.accumulator + dt, h * PHYSICS.maxSubSteps);
    while (this.accumulator >= h) {
      beforeStep(h);
      this.world.step();
      afterStep(h);
      this.accumulator -= h;
    }
    return this.accumulator / h;
  }

  dispose(): void {
    this.world.free();
  }
}
