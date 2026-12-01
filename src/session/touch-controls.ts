export type TouchAction = "basicAttack" | "spinAttack" | "potion";

export interface TouchControlInput {
  movement: { readonly x: number; readonly y: number };
  basicAttackHeld: boolean;
  press(action: TouchAction): void;
}
