import type { TouchAction, TouchControlInput } from "../session/touch-controls";

export class TouchInput implements TouchControlInput {
  movement = { x: 0, y: 0 };
  basicAttackHeld = false;
  private readonly pressed = new Set<TouchAction>();

  press(action: TouchAction): void {
    this.pressed.add(action);
  }

  consume(action: TouchAction): boolean {
    return this.pressed.delete(action);
  }

  reset(): void {
    this.movement = { x: 0, y: 0 };
    this.basicAttackHeld = false;
    this.pressed.clear();
  }
}
