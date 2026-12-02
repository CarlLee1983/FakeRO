import { type HuntGround, previewHuntGround } from "./hunting-ground";
import { type Id, meadow } from "./meadow";

export const huntingGrounds: readonly HuntGround[] = [meadow];
export const huntingGroundPreviews = huntingGrounds.map(previewHuntGround);

export function findHuntGround(id: Id<"hunting-ground">): HuntGround | undefined {
  return huntingGrounds.find((ground) => ground.id === id);
}
