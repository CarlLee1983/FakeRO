import { meadow } from "../domain/meadow";
import { abandonedMine } from "../domain/mine";
import { sunkenTemple } from "../domain/temple";
import type { HuntSceneryData } from "./scenery-layout";

const meadowScenery: HuntSceneryData = {
  obstacleMaterials: {
    "448x280": `${meadow.id}/prop-448x280`,
    "112x88": `${meadow.id}/prop-112x88`,
    "108x96": `${meadow.id}/prop-108x96`,
  },
  groundOverlays: [
    {
      materialKey: `${meadow.id}/overlay-meadow-patch`,
      x: 120,
      y: 520,
      width: 80,
      height: 56,
    },
  ],
  borderStrips: [
    {
      materialKey: `${meadow.id}/border-meadow-woods`,
      x: 0,
      y: 0,
      width: 320,
      height: 96,
    },
  ],
  decorations: [
    {
      materialKey: `${meadow.id}/decoration-meadow-clump`,
      x: 280,
      y: 570,
      width: 28,
      height: 22,
      layer: "flat",
    },
  ],
};

const mineScenery: HuntSceneryData = {
  obstacleMaterials: {
    "224x320": `${abandonedMine.id}/prop-224x320`,
    "112x112": `${abandonedMine.id}/prop-112x112`,
  },
  groundOverlays: [],
  borderStrips: [],
  decorations: [],
};

const templeScenery: HuntSceneryData = {
  obstacleMaterials: {
    "588x40": `${sunkenTemple.id}/prop-588x40`,
    "96x96": `${sunkenTemple.id}/prop-96x96`,
    "64x64": `${sunkenTemple.id}/prop-64x64`,
  },
  groundOverlays: [],
  borderStrips: [],
  decorations: [],
};

/** Scenery constants keyed by hunt-field ID.  Game layer only — not in domain (ADR 0005). */
export const sceneryByField: Readonly<Record<string, HuntSceneryData>> = {
  [meadow.id]: meadowScenery,
  [abandonedMine.id]: mineScenery,
  [sunkenTemple.id]: templeScenery,
};
