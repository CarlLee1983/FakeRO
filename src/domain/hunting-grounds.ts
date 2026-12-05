import { type HuntGround, previewHuntGround } from "./hunting-ground";
import { ironGuardTrialGround } from "./iron-guard-trial";
import { type Id, meadow } from "./meadow";
import { abandonedMine } from "./mine";
import { sunkenTemple } from "./temple";

export const huntingGrounds: readonly HuntGround[] = [meadow, abandonedMine, sunkenTemple];
export const huntingGroundPreviews = huntingGrounds.map(previewHuntGround);

export function findHuntGround(id: Id<"hunting-ground">): HuntGround | undefined {
  if (id === ironGuardTrialGround.id) return ironGuardTrialGround;
  return huntingGrounds.find((ground) => ground.id === id);
}
