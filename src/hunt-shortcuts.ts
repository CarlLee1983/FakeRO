export function isSittingKey({ key, code }: Pick<KeyboardEvent, "key" | "code">): boolean {
  // macOS Chromium can report the physical Insert key as Help.
  return key === "Insert" || (key === "Help" && code === "Insert");
}
