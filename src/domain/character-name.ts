export const unnamedCharacterName = "冒險者";

export function normalizeCharacterName(input: string): string | null {
  const name = input.trim();
  return /^[\p{Script=Han}A-Za-z0-9]{1,12}$/u.test(name) ? name : null;
}

export function characterNameKey(name: string): string {
  return (name.trim() || unnamedCharacterName).toLowerCase();
}
