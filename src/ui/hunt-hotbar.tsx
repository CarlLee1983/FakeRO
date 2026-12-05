import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import type { HotbarEntry } from "../domain/character-progression";
import { firstAid } from "../domain/first-aid";
import type { HotbarChange, HotbarSlot } from "../domain/hotbar";
import { countPotion } from "../domain/inventory";
import { ironGuardSkillData } from "../domain/iron-guard-skills";
import { redPotion } from "../domain/items";
import { handleTouchRelease } from "./touch-release";

type Entry = NonNullable<HotbarEntry>;
type Source = { entry: Entry } | { from: HotbarSlot };
type Selection = Source | "move" | "clear";
const transferType = "application/x-fakero-hotbar";

export type HotbarSources = (entry: Entry) => JSX.HTMLAttributes<HTMLButtonElement>;

export function useHotbarConfiguration(enabled: boolean) {
  const dragSource = useRef<Source>();
  const [selection, select] = useState<Selection>();
  const cancel = () => {
    dragSource.current = undefined;
    select(undefined);
  };

  useEffect(() => {
    if (!enabled) cancel();
  }, [enabled]);

  const beginDrag = (event: DragEvent, source: Source) => {
    if (!event.dataTransfer) return;
    dragSource.current = source;
    event.dataTransfer.effectAllowed = "copyMove";
    event.dataTransfer.setData(transferType, "");
  };
  const acceptsDrag = (event: DragEvent) =>
    Boolean(dragSource.current && event.dataTransfer?.types.includes(transferType));

  const sourceProps: HotbarSources = (entry) => {
    const activate = () => select({ entry });
    return {
      draggable: true,
      onDragStart: (event) => beginDrag(event, { entry }),
      onDragEnd: cancel,
      onTouchEnd: handleTouchRelease(activate),
      onClick: activate,
    };
  };
  return { selection, select, cancel, beginDrag, acceptsDrag, dragSource, sourceProps };
}

export function hotbarEntryName(entry: Entry): string {
  if (entry.type === "consumable") return redPotion.name;
  return entry.id === "first-aid" ? firstAid.name : ironGuardSkillData[entry.id].name;
}

export function HuntHotbar({
  character,
  touchMode,
  configuration,
  change,
  activate,
}: {
  character: Character;
  touchMode: boolean;
  configuration: ReturnType<typeof useHotbarConfiguration>;
  change: (change: HotbarChange) => void;
  activate: (slot: number) => void;
}) {
  const { page, pages } = character.hotbar;
  const { selection, select, cancel, beginDrag, acceptsDrag, dragSource } = configuration;
  const slots = pages[page]?.slice(0, touchMode ? 6 : 9) ?? [];
  const potions = countPotion(character.inventory);
  function setSlot(source: Source, at: HotbarSlot) {
    if ("from" in source) change({ type: "move", from: source.from, at });
    else change({ type: "put", entry: source.entry, at });
    cancel();
  }
  const flip = () => change({ type: "flip" });
  const choose = (mode: "move" | "clear") => () => {
    select(selection === mode ? undefined : mode);
  };
  return (
    <fieldset class="hunt-hotbar" aria-label="快捷列" data-touch={touchMode || undefined}>
      <div class="hotbar-slots">
        {slots.map((entry, index) => {
          const at = { page, index };
          const key = `F${index + 1}`;
          const label = entry ? hotbarEntryName(entry) : "空格";
          const unavailable = entry?.type === "consumable" && potions === 0;
          const onActivate = () => {
            if (selection === "clear") {
              change({ type: "put", at, entry: null });
              cancel();
            } else if (selection === "move") {
              if (entry) select({ from: at });
            } else if (selection) {
              setSlot(selection, at);
            } else if (entry && !unavailable) {
              activate(index);
            }
          };
          return (
            <button
              key={key}
              type="button"
              aria-label={`${key} ${label}`}
              aria-keyshortcuts={!touchMode ? key : undefined}
              aria-disabled={!selection && unavailable ? true : undefined}
              data-filled={entry ? "" : undefined}
              draggable={Boolean(entry && !touchMode)}
              onDragStart={(event) => {
                if (entry) beginDrag(event, { from: at });
              }}
              onDragEnd={cancel}
              onDragOver={(event) => {
                if (acceptsDrag(event)) event.preventDefault();
              }}
              onDrop={(event) => {
                if (!acceptsDrag(event) || !dragSource.current) return;
                event.preventDefault();
                setSlot(dragSource.current, at);
              }}
              onClick={onActivate}
              onTouchEnd={handleTouchRelease(onActivate)}
            >
              <small aria-hidden="true">{key}</small>
              {entry && <span>{label}</span>}
              {entry?.type === "consumable" && <small>{potions || "無"}</small>}
            </button>
          );
        })}
      </div>
      <div class="hotbar-tools">
        <button
          type="button"
          aria-label="切換快捷列頁面"
          aria-keyshortcuts={!touchMode ? "F12" : undefined}
          onClick={flip}
          onTouchEnd={handleTouchRelease(flip)}
        >
          {page + 1}/{pages.length}
        </button>
        <button
          type="button"
          aria-label="移動快捷格"
          aria-pressed={
            selection === "move" ||
            (!!selection && typeof selection !== "string" && "from" in selection)
          }
          onClick={choose("move")}
          onTouchEnd={handleTouchRelease(choose("move"))}
        >
          移動
        </button>
        <button
          type="button"
          aria-label="清除快捷格"
          aria-pressed={selection === "clear"}
          onClick={choose("clear")}
          onTouchEnd={handleTouchRelease(choose("clear"))}
        >
          清除
        </button>
      </div>
      {selection && (
        <div class="hotbar-config-notice" role="status">
          {selection === "move"
            ? "選擇要移動的快捷格"
            : selection === "clear"
              ? "選擇要清除的快捷格"
              : "選擇放入的快捷格"}
          <button type="button" onClick={cancel} onTouchEnd={handleTouchRelease(cancel)}>
            取消配置
          </button>
        </div>
      )}
    </fieldset>
  );
}
