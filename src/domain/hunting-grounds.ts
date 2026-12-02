import { type HuntGround, previewHuntGround } from "./hunting-ground";
import { type Id, meadow } from "./meadow";
import { abandonedMine } from "./mine";
import { sunkenTemple } from "./temple";

export const huntingGrounds: readonly HuntGround[] = [meadow, abandonedMine, sunkenTemple];
export const huntingGroundPreviews = huntingGrounds.map(previewHuntGround);

export function findHuntGround(id: Id<"hunting-ground">): HuntGround | undefined {
  return huntingGrounds.find((ground) => ground.id === id);
}
