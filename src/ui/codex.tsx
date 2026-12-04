import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { CodexItemKey } from "../session/codex";
import type { TownDetails } from "../session/town-details";

type CodexDetails = TownDetails["codex"];
type Monster = CodexDetails["monsters"][number];
type Item = CodexDetails["items"][number];
type Entry = { kind: "monster"; id?: Monster["id"] } | { kind: "item"; id?: CodexItemKey };

const itemCategories = {
  material: "素材",
  card: "卡片",
  equipment: "裝備",
  consumable: "消耗品",
} as const;

const elementNames = {
  neutral: "無",
  water: "水",
  earth: "地",
  fire: "火",
  wind: "風",
  poison: "毒",
  holy: "聖",
  dark: "暗",
  ghost: "念",
  undead: "不死",
} satisfies Record<Monster["element"], string>;
const sizeNames = { small: "小型", medium: "中型", large: "大型" } as const;
const attackNames = { melee: "近戰", "non-melee": "非近戰" } as const;
const dropRate = new Intl.NumberFormat("zh-TW", { style: "percent", maximumFractionDigits: 4 });

export type ShowItemSource = (itemKey: CodexItemKey, trigger: HTMLButtonElement) => void;

export function ItemSource({
  itemKey,
  name,
  onLookup,
}: {
  itemKey: CodexItemKey;
  name: string;
  onLookup: ShowItemSource;
}) {
  return (
    <button
      class="item-source"
      type="button"
      aria-label={`查來源 ${name}`}
      onClick={({ currentTarget }) => onLookup(itemKey, currentTarget)}
    >
      查來源
    </button>
  );
}

function MonsterDetails({ monster, select }: { monster: Monster; select: (entry: Entry) => void }) {
  return (
    <>
      <p>
        等級 {monster.level} · 屬性 {elementNames[monster.element]} {monster.elementLevel} 級 · 體型{" "}
        {sizeNames[monster.size]}
      </p>
      <ul class="codex-list">
        {monster.grounds.map(({ id, name, recommendedLevel }) => (
          <li key={id}>
            {name}
            {recommendedLevel !== undefined && ` · 建議 Base Lv.${recommendedLevel}`}
          </li>
        ))}
      </ul>
      <p>
        {{ passive: "被動", aggressive: "主動", boss: "首領" }[monster.temperament]} ·{" "}
        {monster.attackTypes.map((type) => attackNames[type]).join("／")}
      </p>
      <h3>掉落物</h3>
      <ul class="codex-list">
        {monster.drops.map(({ key, name, chance }) => (
          <li key={key}>
            <button type="button" onClick={() => select({ kind: "item", id: key })}>
              {name} {dropRate.format(chance)}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function ItemDetails({ item, select }: { item: Item; select: (entry: Entry) => void }) {
  return (
    <>
      <p>
        {itemCategories[item.category]} · {item.owned ? "已擁有" : "尚未擁有"}
      </p>
      {item.card && (
        <>
          <p>{item.card.effectLabel}</p>
          <p>{item.card.scenario}</p>
        </>
      )}
      <h3>取得來源</h3>
      <ul class="codex-list">
        {item.drops.map(({ monsterId, monsterName, groundName, chance }, index) => (
          <li key={`${monsterId}-${groundName}-${chance}-${index}`}>
            <button type="button" onClick={() => select({ kind: "monster", id: monsterId })}>
              {monsterName} + {groundName} + {dropRate.format(chance)}
            </button>
          </li>
        ))}
        {item.soldInShop && <li>商店販售</li>}
        {item.starting && <li>{item.category === "consumable" ? "開局補給" : "開局裝備"}</li>}
      </ul>
    </>
  );
}

export function Codex({
  details,
  itemKey,
  trigger,
  onClose,
}: {
  details: CodexDetails;
  itemKey?: CodexItemKey;
  trigger: HTMLButtonElement;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const entryId = useId();
  const [entry, select] = useState<Entry | undefined>(
    () => itemKey && { kind: "item", id: itemKey },
  );
  const defaultMonster = details.monsters[0];
  const defaultItem = details.items[0];
  const kind = entry?.kind ?? "monster";
  const monster =
    kind === "monster"
      ? (details.monsters.find(({ id }) => id === entry?.id) ?? defaultMonster)
      : undefined;
  const item =
    kind === "item"
      ? (details.items.find(({ key }) => key === entry?.id) ?? defaultItem)
      : undefined;

  useLayoutEffect(() => {
    // Tapping a button need not focus it. Give the native dialog the return target.
    trigger.focus();
    dialog.current?.showModal();
  }, [trigger]);

  useLayoutEffect(() => {
    if (entry) detailHeading.current?.focus();
  }, [entry]);

  return (
    <dialog ref={dialog} class="codex" aria-labelledby={titleId} onClose={onClose}>
      <header class="codex-toolbar">
        <h1 id={titleId}>圖鑑</h1>
        <form method="dialog">
          <button type="submit">關閉圖鑑</button>
        </form>
      </header>
      <div class="codex-toolbar">
        <button
          type="button"
          aria-pressed={kind === "monster"}
          onClick={() => select({ kind: "monster" })}
        >
          怪物
        </button>
        <button
          type="button"
          aria-pressed={kind === "item"}
          onClick={() => select({ kind: "item" })}
        >
          物品
        </button>
      </div>
      <div class="codex-grid">
        <section class="codex-detail town-panel" aria-labelledby={entryId}>
          <h2 id={entryId} ref={detailHeading} tabIndex={-1}>
            {monster?.name ?? item?.name}
          </h2>
          {monster && <MonsterDetails monster={monster} select={select} />}
          {item && <ItemDetails item={item} select={select} />}
        </section>
        <nav
          class="codex-index town-panel"
          aria-label={kind === "monster" ? "怪物清單" : "物品清單"}
        >
          {kind === "monster" ? (
            <ul class="codex-list">
              {details.monsters.map(({ id, name }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={monster?.id === id ? "true" : undefined}
                    onClick={() => select({ kind: "monster", id })}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            Object.entries(itemCategories).map(([category, name]) => (
              <section key={category}>
                <h2>{name}</h2>
                <ul class="codex-list">
                  {details.items
                    .filter((item) => item.category === category)
                    .map(({ key, name }) => (
                      <li key={key}>
                        <button
                          type="button"
                          aria-current={item?.key === key ? "true" : undefined}
                          onClick={() => select({ kind: "item", id: key })}
                        >
                          {name}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
        </nav>
      </div>
    </dialog>
  );
}
