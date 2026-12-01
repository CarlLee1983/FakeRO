import { type Character, createCharacter, gainHuntReward, gainMaterial } from "../domain/character";
import type { HuntEvent } from "../domain/hunt";

export interface SessionSnapshot {
  readonly map: "town" | "meadow";
  readonly character: Character;
}

export type SessionCommand =
  | { type: "depart" }
  | { type: "return-to-town" }
  | { type: "hunt-events"; events: readonly HuntEvent[] };

export class GameSession {
  private state: SessionSnapshot = { map: "town", character: createCharacter() };
  private readonly listeners = new Set<() => void>();

  readonly getSnapshot = (): SessionSnapshot => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  dispatch(command: SessionCommand): void {
    let { map, character } = this.state;
    switch (command.type) {
      case "depart":
        map = "meadow";
        break;
      case "return-to-town":
        map = "town";
        break;
      case "hunt-events":
        if (map === "meadow") {
          for (const event of command.events) {
            if (event.type === "kill") {
              character = gainHuntReward(character, event.reward);
            } else if (event.type === "pickup") {
              character = gainMaterial(character, event.material);
            } else if (event.type === "potion-used" && character.potions > 0) {
              character = { ...character, potions: character.potions - 1 };
            } else if (event.type === "player-death") {
              map = "town";
            }
          }
        }
        break;
    }

    if (map !== this.state.map || character !== this.state.character) {
      this.state = { map, character };
      for (const listener of this.listeners) {
        listener();
      }
    }
  }
}
