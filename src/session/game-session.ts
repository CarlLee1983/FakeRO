import { type Character, createCharacter } from "../domain/character";

export interface SessionSnapshot {
  readonly map: "town" | "meadow";
  readonly character: Character;
}

export type SessionCommand = { type: "depart" } | { type: "return-to-town" };

export class GameSession {
  private state: SessionSnapshot = { map: "town", character: createCharacter() };
  private readonly listeners = new Set<() => void>();

  readonly getSnapshot = (): SessionSnapshot => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  dispatch(command: SessionCommand): void {
    const map = command.type === "depart" ? "meadow" : "town";
    if (this.state.map !== map) {
      this.state = { ...this.state, map };
      for (const listener of this.listeners) {
        listener();
      }
    }
  }
}
