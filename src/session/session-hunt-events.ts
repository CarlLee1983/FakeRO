import { gainHuntReward, gainLoot, useRedPotion } from "../domain/character";
import { deathExperienceLoss } from "../domain/death";
import type { GroundDrop, HuntEvent } from "../domain/hunt";
import { isRareDrop } from "../domain/items";
import { type PlaytestExport, recordPlaytestKill, recordPlaytestPickup } from "../domain/playtest";
import { advanceFirstAid, firstAidKillNotice } from "../domain/quests";
import type { PickupNotice, SessionSnapshot } from "./session-snapshot";

export function applyHuntEvents(
  snapshot: SessionSnapshot,
  events: readonly HuntEvent[],
  remainingSp: number,
  pickedUpDrops: WeakSet<GroundDrop>,
  previousPlaytestRecord: PlaytestExport | null,
) {
  let { character, downed, reviveVitals, questProgressNotices } = snapshot;
  let forceSave = false;
  let playtestRecord = previousPlaytestRecord;
  const pending: PickupNotice[] = [];
  for (const event of events) {
    if (event.type === "kill") {
      const next = gainHuntReward(character, event.reward);
      if (playtestRecord) {
        playtestRecord = recordPlaytestKill(playtestRecord, event.kind, character, next);
      }
      character = next;
      if (!downed) {
        const quest = advanceFirstAid(character, { type: "defeat", monsterId: event.kind });
        character = quest.character;
        if (quest.outcome === "progressed") {
          const notice = firstAidKillNotice(character.quests.firstAid);
          if (notice) questProgressNotices = [...questProgressNotices, notice];
          forceSave = true;
        }
      }
    } else if (event.type === "pickup" && !pickedUpDrops.has(event.drop)) {
      const { item } = event.drop;
      const next = gainLoot(character, item);
      if (next !== character) {
        pickedUpDrops.add(event.drop);
        if (isRareDrop(item)) pending.push({ type: "rare", name: item.name });
        if (playtestRecord) {
          playtestRecord = recordPlaytestPickup(playtestRecord, item);
        }
        character = next;
      }
    } else if (event.type === "pickup-blocked") {
      pending.push({ type: "blocked", name: event.drop.item.name, reason: event.reason });
    } else if (event.type === "potion-used") {
      character = useRedPotion(character);
    } else if (event.type === "player-death" && !downed) {
      const experienceLoss = deathExperienceLoss(character);
      if (experienceLoss.base || experienceLoss.job) {
        character = {
          ...character,
          baseExperience: character.baseExperience - experienceLoss.base,
          jobExperience: character.jobExperience - experienceLoss.job,
        };
      }
      downed = { remainingSp, experienceLoss };
      reviveVitals = null;
      forceSave = true;
    }
  }
  return {
    character,
    downed,
    reviveVitals,
    questProgressNotices,
    pending,
    forceSave,
    playtestRecord,
  };
}
