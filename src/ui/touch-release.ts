import type { JSX } from "preact";

/**
 * Chromium can deliver a completed touch after joystick use without synthesizing a click.
 * Accept a cancelable single touch released over an enabled button and cancel the event
 * so the browser does not also fire a follow-up click. Keep native click for mouse and keyboard.
 */
export function handleTouchRelease(action: () => void) {
  return (event: JSX.TargetedTouchEvent<HTMLButtonElement>) => {
    if (event.currentTarget.disabled) return;
    const released = event.changedTouches.item(0);
    if (
      !released ||
      !event.cancelable ||
      event.touches.length !== 0 ||
      event.changedTouches.length !== 1
    ) {
      return;
    }
    const { clientX, clientY } = released;
    if (!event.currentTarget.contains(document.elementFromPoint(clientX, clientY))) return;
    event.preventDefault();
    action();
  };
}
