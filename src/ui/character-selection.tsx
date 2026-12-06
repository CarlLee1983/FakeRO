import type { VNode } from "preact";
import { useSyncExternalStore } from "preact/compat";
import { useCallback, useRef, useState } from "preact/hooks";
import { type CharacterAppearance, createCharacter } from "../domain/character";
import { unnamedCharacterName } from "../domain/character-name";
import type {
  CharacterIdentity,
  CharacterRoster,
  CharacterSlotNumber,
  LegacyCharacter,
  LegacyReplacement,
  RosterCharacter,
} from "../session/character-roster";
import { jobNames } from "../session/town-details";
import { CharacterManagement } from "./character-management";
import { PaperDollPreview } from "./paper-doll-preview";
import "./character-selection.css";

type Enter = (identity: CharacterIdentity) => Promise<string | undefined>;
type Creation = {
  slot: CharacterSlotNumber;
  replacement?: LegacyReplacement;
};
type LegacyChange = Awaited<
  ReturnType<CharacterRoster["migrateLegacyCharacter" | "discardLegacySave"]>
>;

const appearances = { male: "男型", female: "女型" } as const;
const directions = [
  ["south", "正面"],
  ["east", "側面"],
  ["north", "背面"],
] as const;
const nameHint = "1–12 個字元，可用中文、英文字母及數字。";
const invalidName = "請輸入 1–12 個中文、英文字母或數字。";
const duplicateName = "此名字已被使用。";
const legacyTabHint = "繼續前，請在舊版遊戲分頁完成存檔並關閉分頁。";

function focus<T extends HTMLElement>(node: T | null) {
  node?.focus();
}

function NameField({
  value,
  onInput,
  error,
}: {
  value: string;
  onInput: (value: string) => void;
  error: string;
}) {
  return (
    <div class="character-name-field">
      <label for="character-name">角色名字</label>
      <input
        id="character-name"
        ref={focus}
        value={value}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? "character-name-hint character-name-error" : "character-name-hint"
        }
        autocapitalize="off"
        autocomplete="off"
        spellcheck={false}
        onInput={(event) => onInput(event.currentTarget.value)}
      />
      <p id="character-name-hint">{nameHint}</p>
      {error && (
        <p id="character-name-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function CharacterCreation({
  target,
  roster,
  onCancel,
  onEnter,
}: {
  target: Creation;
  roster: CharacterRoster;
  onCancel: () => void;
  onEnter: Enter;
}) {
  const [step, setStep] = useState<"name" | "appearance" | "confirm">("name");
  const [name, setName] = useState("");
  const [appearance, setAppearance] = useState<CharacterAppearance>("male");
  const [direction, setDirection] = useState<(typeof directions)[number][0]>("south");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const character = createCharacter(appearance);

  async function create() {
    if (pending) return;
    setError("");
    setPending(true);
    const result = await roster.create(target.slot, name, appearance, target.replacement);
    if (result.status === "created") {
      await onEnter(result.character);
      return;
    }

    setPending(false);
    if (result.status === "legacy-pending" || result.status === "cleanup-pending") {
      onCancel();
      return;
    }
    if (result.status === "duplicate-name" || result.status === "invalid-name") {
      setError(result.status === "duplicate-name" ? duplicateName : invalidName);
      setStep("name");
    } else {
      setError(
        {
          occupied: "此欄已有角色，請返回選角。",
          busy: "此欄正在另一個分頁使用。",
          "write-failed": "無法儲存角色，請再試一次。",
        }[result.status],
      );
    }
  }

  return (
    <section class="character-selection" aria-labelledby="character-creation-title">
      {step === "name" ? (
        <form
          class="character-selection-panel"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const result = roster.checkName(name);
            if (result.status !== "valid") {
              setError(result.status === "invalid-name" ? invalidName : duplicateName);
              event.currentTarget.querySelector("input")?.focus();
              return;
            }
            setName(result.name);
            setError("");
            setStep("appearance");
          }}
        >
          <h1 id="character-creation-title">建立角色</h1>
          <NameField
            value={name}
            error={error}
            onInput={(value) => {
              setName(value);
              setError("");
            }}
          />
          <div class="character-selection-actions">
            <button type="button" onClick={onCancel}>
              返回選角
            </button>
            <button type="submit">下一步</button>
          </div>
        </form>
      ) : (
        <div class="character-selection-panel">
          <h1 id="character-creation-title" key={step} ref={focus} tabIndex={-1}>
            {step === "appearance" ? "選擇造型" : "確認角色"}
          </h1>
          <div class="character-creation-preview">
            <div class="character-preview">
              <PaperDollPreview character={character} direction={direction} />
            </div>
            {step === "appearance" ? (
              <div class="character-appearance-controls">
                <fieldset class="character-appearance-options">
                  <legend>角色造型</legend>
                  {(["male", "female"] as const).map((option) => (
                    <label key={option}>
                      <input
                        type="radio"
                        name="appearance"
                        value={option}
                        checked={appearance === option}
                        onChange={() => setAppearance(option)}
                      />
                      {appearances[option]}
                    </label>
                  ))}
                </fieldset>
                <fieldset class="character-selection-actions character-preview-directions">
                  <legend>預覽方向</legend>
                  {directions.map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={direction === value}
                      onClick={() => setDirection(value)}
                    >
                      {label}
                    </button>
                  ))}
                </fieldset>
              </div>
            ) : (
              <dl class="character-confirmation">
                <dt>角色名字</dt>
                <dd>{name}</dd>
                <dt>造型</dt>
                <dd>{appearances[appearance]}</dd>
                <dt>職業</dt>
                <dd>初心者</dd>
              </dl>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {step === "appearance" ? (
            <div class="character-selection-actions">
              <button type="button" onClick={() => setStep("name")}>
                返回改名
              </button>
              <button type="button" onClick={() => setStep("confirm")}>
                下一步
              </button>
            </div>
          ) : (
            <div class="character-selection-actions">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setError("");
                  setStep("appearance");
                }}
              >
                返回修改
              </button>
              <button type="button" disabled={pending} onClick={() => void create()}>
                建立角色並進城
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function LegacySave({
  roster,
  legacy,
  onReplacementStaged,
  onPlayWithoutSaving,
}: {
  roster: CharacterRoster;
  legacy: LegacyCharacter;
  onReplacementStaged: (replacement: LegacyReplacement) => void;
  onPlayWithoutSaving: () => void;
}) {
  const [name, setName] = useState("");
  const [recoveryChoice, setRecoveryChoice] = useState<"restore" | "discard">();
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");
  const { preview } = legacy;
  const naming = legacy.status === "loaded" || recoveryChoice === "restore";

  async function updateLegacy(operation: () => Promise<LegacyChange>) {
    if (pending) return;
    setPending(true);
    setError("");
    const result = await operation();
    setPending(false);

    switch (result.status) {
      case "discard-staged":
        onReplacementStaged(result.replacement);
        break;
      case "duplicate-name":
        setNameError(duplicateName);
        break;
      case "invalid-name":
        setNameError(invalidName);
        break;
      case "busy":
        setError("另一分頁正在處理舊存檔，請再試一次。");
        break;
      case "write-failed":
        setError("無法儲存變更，請再試一次。");
        break;
    }
  }

  function migrateLegacyCharacter(input: string) {
    const source = recoveryChoice === "restore" ? "backup" : "primary";
    void updateLegacy(() => roster.migrateLegacyCharacter(input, source));
  }

  function discardLegacySave(confirmUsableBackup: boolean) {
    void updateLegacy(() => roster.discardLegacySave(confirmUsableBackup));
  }

  return (
    <section class="character-selection" aria-labelledby="legacy-save-title">
      <div class="character-selection-panel">
        {naming && preview ? (
          <>
            <h1 id="legacy-save-title">舊角色已找到</h1>
            <p>{legacyTabHint}</p>
            <div class="character-creation-preview">
              <div class="character-preview">
                <PaperDollPreview character={preview} />
              </div>
              <p>
                {jobNames[preview.job]} · Base {preview.baseLevel} · Job {preview.jobLevel}
              </p>
            </div>
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                const result = roster.checkName(name);
                if (result.status !== "valid") {
                  setNameError(result.status === "invalid-name" ? invalidName : duplicateName);
                  event.currentTarget.querySelector("input")?.focus();
                  return;
                }
                migrateLegacyCharacter(result.name);
              }}
            >
              <NameField
                value={name}
                error={nameError}
                onInput={(value) => {
                  setName(value);
                  setNameError("");
                }}
              />
              <div class="character-selection-actions">
                <button type="button" disabled={pending} onClick={() => migrateLegacyCharacter("")}>
                  略過，以冒險者繼續
                </button>
                <button type="submit" disabled={pending}>
                  {recoveryChoice === "restore" ? "還原並儲存名字" : "儲存名字"}
                </button>
                {recoveryChoice === "restore" && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setRecoveryChoice(undefined)}
                  >
                    返回復原選項
                  </button>
                )}
              </div>
            </form>
          </>
        ) : recoveryChoice === "discard" ? (
          <>
            <h1 id="legacy-save-title" key="discard" ref={focus} tabIndex={-1}>
              以新角色取代舊角色？
            </h1>
            <p>新角色建立成功後，選角畫面會使用新角色。舊角色的原始存檔及備份會留在瀏覽器封存。</p>
            <div class="character-selection-actions">
              <button type="button" disabled={pending} onClick={() => setRecoveryChoice(undefined)}>
                取消
              </button>
              <button type="button" disabled={pending} onClick={() => discardLegacySave(true)}>
                放棄還原並開新角色
              </button>
            </div>
          </>
        ) : legacy.status === "read-failed" ? (
          <>
            <h1 id="legacy-save-title" ref={focus} tabIndex={-1}>
              無法讀取存檔
            </h1>
            <p>你可以重試讀取，或使用新角色遊玩。選擇不存檔時，此次進度會在離開網頁後消失。</p>
            <div class="character-selection-actions">
              <button type="button" onClick={roster.refresh}>
                重試讀取
              </button>
              <button type="button" onClick={onPlayWithoutSaving}>
                不存檔遊玩
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 id="legacy-save-title" ref={focus} tabIndex={-1}>
              {legacy.status === "legacy-save" ? "舊版存檔，請開新角色" : "存檔需要復原"}
            </h1>
            <p>
              {preview
                ? "無法使用主存檔。你可以從最近的備份繼續。"
                : "舊存檔無法使用。建立新角色後，舊存檔會留在瀏覽器封存。"}
            </p>
            <p>{legacyTabHint}</p>
            <div class="character-selection-actions">
              {preview && (
                <button type="button" onClick={() => setRecoveryChoice("restore")}>
                  從備份還原
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (preview) setRecoveryChoice("discard");
                  else discardLegacySave(false);
                }}
              >
                開新角色
              </button>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  );
}

export function CharacterSelection({
  roster,
  onEnter,
  onPlayWithoutSaving,
}: {
  roster: CharacterRoster;
  onEnter: Enter;
  onPlayWithoutSaving: () => void;
}) {
  const { slots, legacy, initialSelection } = useSyncExternalStore(
    roster.subscribe,
    roster.getSnapshot,
  );
  const [selection, setSelected] = useState<CharacterSlotNumber>();
  const selected = selection ?? initialSelection;
  const [creation, setCreation] = useState<Creation>();
  const [managed, setManaged] = useState<RosterCharacter>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const focusSlot = useCallback((node: HTMLButtonElement | null) => {
    selectedButton.current = node;
    focus(node);
  }, []);
  const enter = async (identity: CharacterIdentity) => {
    setPending(true);
    setError("");
    const problem = await onEnter(identity);
    if (problem) {
      setCreation(undefined);
      setError(problem);
      setPending(false);
      roster.refresh();
    }
    return problem;
  };

  if (legacy && !creation?.replacement) {
    return (
      <LegacySave
        key={legacy.status}
        roster={roster}
        legacy={legacy}
        onReplacementStaged={(replacement) => setCreation({ slot: 1, replacement })}
        onPlayWithoutSaving={onPlayWithoutSaving}
      />
    );
  }
  if (creation !== undefined) {
    return (
      <CharacterCreation
        target={creation}
        roster={roster}
        onCancel={() => {
          setCreation(undefined);
          roster.refresh();
        }}
        onEnter={enter}
      />
    );
  }

  function openManagement(character: RosterCharacter) {
    setSelected(character.slot);
    setManaged(character);
  }

  const current = slots.find((slot) => slot.slot === selected);
  const full = slots.every((slot) => slot.status === "occupied");
  return (
    <section class="character-selection" aria-labelledby="character-selection-title">
      <div class="character-selection-panel">
        <h1 id="character-selection-title">選擇角色</h1>
        <fieldset class="character-slot-grid" aria-label="角色欄">
          {slots.map((entry) => {
            const preview = entry.status === "occupied" ? entry.preview : null;
            const name =
              entry.status === "occupied"
                ? entry.name || unnamedCharacterName
                : entry.status === "delete-pending"
                  ? `${entry.name || unnamedCharacterName}（刪除待完成）`
                  : entry.status === "empty"
                    ? "空欄"
                    : "無法讀取";
            const active = entry.slot === selected;
            const renderSlot = (artwork: VNode | null) => (
              <button
                key={entry.slot}
                type="button"
                class="character-slot"
                aria-label={`第 ${entry.slot} 欄：${name}`}
                aria-describedby={preview ? `character-slot-details-${entry.slot}` : undefined}
                aria-pressed={active}
                tabIndex={active ? 0 : -1}
                ref={active ? focusSlot : undefined}
                onClick={() => {
                  setSelected(entry.slot);
                  setError("");
                }}
                onKeyDown={(event) => {
                  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[
                    event.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown"
                  ];
                  if (!offset) return;
                  event.preventDefault();
                  const index = (entry.slot - 1 + offset + slots.length) % slots.length;
                  setSelected(slots[index]?.slot ?? selected);
                  setError("");
                }}
              >
                <span class="character-slot-index" aria-hidden="true">
                  {entry.slot}
                </span>
                {artwork && (
                  <span class="character-slot-preview" aria-hidden="true">
                    {artwork}
                  </span>
                )}
                <span class="character-slot-text">
                  <strong>{name}</strong>
                  {preview && (
                    <small id={`character-slot-details-${entry.slot}`}>
                      {jobNames[preview.job]} · Base {preview.baseLevel} · Job {preview.jobLevel}
                    </small>
                  )}
                </span>
              </button>
            );
            return preview ? (
              <PaperDollPreview
                key={entry.slot}
                character={preview}
                layout={(artwork, feedback) => (
                  <div class="character-slot-entry">
                    {renderSlot(artwork)}
                    {feedback}
                  </div>
                )}
              />
            ) : (
              renderSlot(null)
            );
          })}
        </fieldset>
        <div class="character-selection-footer">
          {full && <p role="status">角色欄已滿</p>}
          {error && <p role="alert">{error}</p>}
          <div class="character-selection-actions">
            {current?.status === "occupied" ? (
              <>
                <button type="button" disabled={pending} onClick={() => void enter(current)}>
                  進入城鎮
                </button>
                <button type="button" disabled={pending} onClick={() => openManagement(current)}>
                  管理角色
                </button>
              </>
            ) : current?.status === "delete-pending" ? (
              <button type="button" disabled={pending} onClick={() => openManagement(current)}>
                完成刪除
              </button>
            ) : current?.status === "empty" ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => setCreation({ slot: current.slot })}
              >
                建立角色
              </button>
            ) : (
              <button type="button" onClick={roster.refresh}>
                重試讀取
              </button>
            )}
          </div>
        </div>
      </div>
      {managed && (
        <CharacterManagement
          key={managed.id}
          slot={managed}
          cleanupPending={managed.status === "delete-pending"}
          character={managed.preview}
          onClose={() => {
            if (
              !roster
                .getSnapshot()
                .slots.some((slot) => slot.status === "occupied" && slot.id === managed.id)
            ) {
              selectedButton.current?.focus();
            }
            setManaged(undefined);
          }}
          onRename={roster.rename}
          onDelete={roster.delete}
        />
      )}
    </section>
  );
}
