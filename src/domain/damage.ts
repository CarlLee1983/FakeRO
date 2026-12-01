export function damageFor(attack: number, multiplier: number, defense: number): number {
  return Math.max(1, Math.floor(attack * multiplier) - defense);
}
