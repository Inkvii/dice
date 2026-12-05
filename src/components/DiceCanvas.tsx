import type { Ref } from 'react';

interface DiceCanvasProps {
  ref: Ref<HTMLCanvasElement>;
}

/**
 * Full-viewport canvas the engine renders into. The container is what the
 * engine observes for resizes; pointer input is read directly by the engine.
 */
export function DiceCanvas({ ref }: DiceCanvasProps) {
  return (
    <div className="dice-canvas">
      <canvas
        ref={ref}
        className="dice-canvas__canvas"
        aria-label="Dice tray. Press and hold to shake the dice, move to shake harder, release to throw."
      />
    </div>
  );
}
