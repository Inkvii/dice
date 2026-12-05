# Dice Roller

A 3D physics dice roller: Three.js for rendering, Rapier (WASM) for physics and React for the UI.

Pick up the dice, shake them and throw them into the tray. The physics decides the result.

## Running it

```bash
pnpm run dev       # dev server on http://localhost:5173
pnpm run build     # type-check + production build into dist/
pnpm run preview   # serve the production build
pnpm run lint      # oxlint
```

Dependencies are already in `node_modules` (`pnpm-lock.yaml`). No extra packages are needed.

## How to play

- **Press and hold** the left mouse button (or touch and hold) on the tray to pick up the dice. While you hold, they follow the pointer. Move faster to shake harder.
- **Release** to throw. The throw velocity comes from the last ~100 ms of pointer movement.
- When every die is at rest, the dice glow (gold for a natural max, red for a 1) and the result card shows the total and each die's value.
- Press **Roll again**, the close button or **Escape** to bring the dice back to your hand.
- The **gear** button (top right) opens the dice settings: 0–10 dice of each type, at most 20 in total, and always at least one. Escape or a click outside closes the panel. You can only change settings while the dice are in your hand.

## Architecture

The 3D simulation runs outside React's render cycle. React owns the UI. A plain TypeScript engine owns the canvas, the physics and the game loop. Per-frame data never goes into React state. React re-renders only when the phase changes or a result arrives.

```
src/
  main.tsx, App.tsx          React entry and root (dice config state lives in App)
  hooks/
    useDiceEngine.ts         creates/disposes the engine, exposes { phase, result, ready, error, resetToHand }
    useOnClickOutside.ts     reusable outside-pointerdown hook
    useEscapeKey.ts          reusable Escape hook
    useCountUp.ts            rAF count-up for the result total
  components/
    DiceCanvas.tsx           the <canvas> + container (observed for resizes)
    SettingsButton.tsx       gear button (aria-expanded / aria-controls)
    SettingsPanel.tsx        per-type steppers with limits
    ResultPopup.tsx          glass result dialog (role="dialog", aria-modal, focus trap)
    DieChip.tsx              small coloured die icon
  engine/                    plain TypeScript, no React imports
    DiceEngine.ts            renderer, scene, Rapier world, loop, state machine, events
    scene.ts                 lights, environment, tray visuals, camera fitting
    physics.ts               Rapier world, tray colliders, die bodies, fixed-step accumulator
    input.ts                 pointer events (mouse/touch/pen) + velocity tracker
    config.ts                all tuning constants (see below)
    types.ts                 DieType, DiceConfig, DieResult, RollResult, GamePhase, colours, limits
    dice/
      definitions.ts         polyhedra, face numbering, up-face reading
      geometry.ts            chamfered, non-indexed geometry + number-atlas UVs
      textures.ts            procedural CanvasTexture number atlases
      factory.ts             caches per-type geometry/texture, creates meshes
```

**Engine API**: `new DiceEngine(canvas)`, `init(): Promise<void>`, `setDiceConfig(config)`, `resetToHand()`, `dispose()`, and `on('phaseChange' | 'rollComplete', cb)`, which returns an unsubscribe function.

**State machine**: `idle` (dice held above the tray) → `shaking` (pointer down) → `rolling` (released; dynamic bodies) → `settled` (all at rest; highlight, then `rollComplete`) → `resetToHand()` → `idle`.

**Input**: the engine listens to pointer events on the canvas directly, with pointer capture and coalesced events. React synthetic events are not involved. The canvas uses `touch-action: none`. The UI overlay uses `pointer-events: none`, and only its controls opt back in, so a closed panel never blocks the canvas.

**StrictMode / HMR safety**: the constructor does no GPU or DOM work. `init()` first awaits Rapier's WASM. If `dispose()` ran in the meantime (React StrictMode mounts, unmounts and mounts again in development), it returns without touching the canvas. `init()` and `dispose()` are both idempotent. The result is exactly one renderer, one rAF loop and one set of listeners. `dispose()` deliberately does not force-lose the WebGL context, so a re-mount on the same canvas reuses the context instead of leaking a second one.

**Rendering**: each die is a single mesh with a single material and one draw call. The faces sample cells of a per-type number atlas through their UVs. Edges and corners are slightly chamfered, and their normals are interpolated from the neighbouring faces, so the edges read as rounded. 6 and 9 are underlined.

## Reading results

A die is at rest when its linear and angular velocity stay below a small threshold for 0.5 s, or when Rapier puts the body to sleep. The engine then turns world up `(0, 1, 0)` into the die's local frame and takes the dot product with every face normal. The face with the highest dot is the result. If the best dot is below 0.9, the die is **cocked** (leaning on a wall or another die). It gets a small impulse: a hop, a push away from nearby dice and walls, and some torque. Then it is checked again. After 2 failed nudges the die hops towards the freest spot on the floor. After 8 attempts, or 25 s, the best-facing value is accepted, so a roll always ends.

### d4

A tetrahedron has no top face. It rests on a face with one vertex pointing straight up. The d4 uses the standard corner numbering: each vertex carries one value (1–4), and every face prints the values of its three corners near those corners, each numeral pointing at its corner. A vertex's value therefore appears on the three faces that meet at it. **The result is the value of the vertex that points up.** It is found the same way as for faces: the highest dot between a centre-to-vertex direction and world up. When a d4 lies flat that dot is exactly 1, so the same 0.9 "cocked" threshold applies.

Opposite faces of the d6, d8, d12 and d20 sum to N + 1. The d6 uses the right-handed layout (1, 2 and 3 run counter-clockwise around a corner).

## Physics tuning

All parameters live in [`src/engine/config.ts`](src/engine/config.ts):

| Group     | Parameter                                      | Effect                                                                 |
| --------- | ---------------------------------------------- | ---------------------------------------------------------------------- |
| `PHYSICS` | `gravity` (−40)                                | Stronger than 9.81 because dice are ~1 unit: rolls feel weighty, not floaty |
|           | `timestep` (1/60), `maxSubSteps`               | Fixed step with accumulator; rendering interpolates between steps      |
|           | `die.density / friction / restitution`         | 1.4 / 0.55 / 0.32                                                      |
|           | `die.linearDamping / angularDamping`           | 0.12 / 0.3: how quickly rolling dies down                              |
|           | `floor`, `wall`                                | Felt floor grips (0.7). Walls are slippery (0.1, `Min` combine) so dice slide down instead of staying propped up |
| `THROW`   | `velocityWindowMs`, `velocityScale`, `maxHorizontalSpeed` | How pointer motion becomes throw velocity                   |
|           | `downwardSpeed`, `minHorizontalSpeed`, `spread`, `minSpin`/`maxSpin` | Extra velocity at release                          |
| `REST`    | `linearThreshold`, `angularThreshold`, `time`  | Rest detection (0.07 / 0.1 for 0.5 s)                                  |
|           | `flatDot`, `nudgeSpeed`, `hopAfterNudges`, `maxNudges`, `hardTimeout` | Cocked-die handling                                  |
|           | `highlightTime`                                | Glow duration before `rollComplete`                                    |
| `HAND`    | `height`, `followRate`, `spacing`, `jitterPos`, `jitterRot`, `maxShakeSpeed` | Hand plane, smoothing and shake strength            |
| `TRAY`    | `width`, `depth`, `rimHeight`, `colliderHeight` | Tray size. The walls are invisible colliders much taller than the rim, plus a ceiling |

Every die has a convex-hull collider built from its chamfered vertices (`ColliderDesc.convexHull`) with CCD enabled. Die sizes and bevel widths are in `RADIUS` / `BEVEL` in [`src/engine/dice/definitions.ts`](src/engine/dice/definitions.ts).

## Development helpers

In dev builds the engine is exposed as `window.__diceEngine`. Every roll is logged with `console.info` (`[dice] rolled d20=17 → total 17`). In the console, `__diceEngine.debugReadings()` lists each die's current up value and its flatness, and `__diceEngine.debugThrow(vx, vz)` throws without the mouse.
