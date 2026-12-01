export type TouchAction = "basicAttack" | "spinAttack" | "potion" | "toggleSitting";

export interface TouchControlInput {
  movement: { readonly x: number; readonly y: number };
  basicAttackHeld: boolean;
  press(action: TouchAction): void;
}
