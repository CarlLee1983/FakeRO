import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import type { TouchAction, TouchControlInput } from "../session/touch-controls";
import { handleTouchRelease } from "./touch-release";

const actions: { label: string; action: TouchAction }[] = [
  { label: "普攻", action: "basicAttack" },
  { label: "拾取", action: "pickup" },
];

export function TouchControls({
  input,
  sittingUnlocked,
  progressButtons,
}: {
  input: TouchControlInput;
  sittingUnlocked: boolean;
  progressButtons: ComponentChildren;
}) {
  const stickPointer = useRef<number | null>(null);
  const attackPointers = useRef(new Set<number>());
  const [thumb, setThumb] = useState({ x: 0, y: 0 });

  function steer(event: PointerEvent, stick: HTMLElement) {
    const rect = stick.getBoundingClientRect();
    const radius = rect.width / 3;
    const x = (event.clientX - rect.left - rect.width / 2) / radius;
    const y = (event.clientY - rect.top - rect.height / 2) / radius;
    const length = Math.hypot(x, y);
    const vector =
      length < 0.15 ? { x: 0, y: 0 } : { x: x / Math.max(length, 1), y: y / Math.max(length, 1) };
    input.movement = vector;
    setThumb(vector);
  }

  function releaseStick(event: PointerEvent) {
    if (stickPointer.current === event.pointerId) {
      stickPointer.current = null;
      input.movement = { x: 0, y: 0 };
      setThumb(input.movement);
    }
  }

  function releaseAttack(event: PointerEvent) {
    if (attackPointers.current.delete(event.pointerId)) {
      input.basicAttackHeld = attackPointers.current.size > 0;
    }
  }

  return (
    <div class="touch-controls">
      <button
        type="button"
        class="touch-stick"
        aria-label="移動搖桿"
        onPointerDown={(event) => {
          if (event.button !== 0 || stickPointer.current !== null) return;
          event.preventDefault();
          stickPointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          steer(event, event.currentTarget);
        }}
        onPointerMove={(event) => {
          if (stickPointer.current === event.pointerId) steer(event, event.currentTarget);
        }}
        onPointerUp={releaseStick}
        onPointerCancel={releaseStick}
        onLostPointerCapture={releaseStick}
      >
        <span aria-hidden="true" style={{ translate: `${thumb.x * 65}% ${thumb.y * 65}%` }} />
      </button>
      <div class="touch-progress-buttons">{progressButtons}</div>
      <div class="touch-actions">
        {actions.map(({ label, action }) => (
          <button
            key={action}
            type="button"
            title={action === "pickup" ? "拾取三格內最近的一件" : undefined}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              if (action === "basicAttack") {
                attackPointers.current.add(event.pointerId);
                input.basicAttackHeld = true;
              }
              input.press(action);
            }}
            onPointerUp={releaseAttack}
            onPointerCancel={releaseAttack}
            onLostPointerCapture={releaseAttack}
            onClick={(event) => {
              if (event.detail === 0) input.press(action);
            }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          disabled={!sittingUnlocked}
          onTouchEnd={handleTouchRelease(() => input.press("toggleSitting"))}
          onClick={() => input.press("toggleSitting")}
        >
          坐下
        </button>
      </div>
    </div>
  );
}
