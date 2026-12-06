import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Character } from "../domain/character";
import { normalizeCharacterName, unnamedCharacterName } from "../domain/character-name";
import type { CharacterIdentity, CharacterRoster } from "../session/character-roster";
import { jobNames } from "../session/town-details";
import { PaperDollPreview } from "./paper-doll-preview";
import "./character-management.css";

interface CharacterManagementProps {
  slot: CharacterIdentity & { readonly name: string };
  character: Character | null;
  cleanupPending?: boolean;
  onClose: () => void;
  onRename: CharacterRoster["rename"];
  onDelete: CharacterRoster["delete"];
}

const operationErrors = {
  "invalid-name": "請輸入 1 至 12 個中文字、英文字母或數字。",
  "duplicate-name": "已有角色使用這個名字。",
  "name-changed": "角色名字已變更。請關閉並重新選取角色後確認。",
  "cleanup-pending": "無法完成存檔清理。請重試。",
  busy: "角色正在其他視窗使用。請稍後重試。",
  missing: "找不到此角色。請關閉並重新選取角色。",
  "write-failed": "無法儲存變更。請重試。",
};

const titles = { manage: "管理角色", rename: "改名", delete: "永久刪除角色", cleanup: "完成刪除" };

export function CharacterManagement({
  slot,
  character,
  cleanupPending,
  onClose,
  onRename,
  onDelete,
}: CharacterManagementProps) {
  const titleId = useId();
  const errorId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const [step, setStep] = useState<keyof typeof titles>(cleanupPending ? "cleanup" : "manage");
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const displayName = slot.name || unnamedCharacterName;

  useLayoutEffect(() => dialog.current?.showModal(), []);
  useLayoutEffect(() => {
    if (step === "rename") field.current?.focus();
    if (step === "delete" || step === "cleanup") cancel.current?.focus();
  }, [step]);

  function choose(next: keyof typeof titles) {
    setInput(next === "rename" ? slot.name : "");
    setMessage("");
    setStep(next);
  }

  function dismiss(event?: Event) {
    event?.preventDefault();
    if (event && inFlight.current) return;
    dialog.current?.close();
    onClose();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (inFlight.current || step === "manage") return;
    const name = step === "rename" ? normalizeCharacterName(input) : slot.name;
    if (name === null) {
      setMessage(operationErrors["invalid-name"]);
      return;
    }
    if (step === "delete" && input !== displayName) return;

    inFlight.current = true;
    setPending(true);
    setMessage("");
    try {
      const { status } =
        step === "rename" ? await onRename(slot, name) : await onDelete(slot, name);
      if (status === "renamed" || status === "deleted") {
        dismiss();
      } else {
        if (status === "cleanup-pending") setStep("cleanup");
        setMessage(operationErrors[status]);
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      class="transaction-dialog character-management"
      aria-labelledby={titleId}
      onCancel={dismiss}
    >
      <h1 id={titleId}>{titles[step]}</h1>
      <div class="character-management-summary">
        {character && (
          <div class="character-management-preview">
            <PaperDollPreview character={character} />
          </div>
        )}
        <div>
          <strong>{displayName}</strong>
          {character ? (
            <p>
              {jobNames[character.job]} · Base {character.baseLevel} / Job {character.jobLevel}
            </p>
          ) : (
            step !== "cleanup" && <p>無法讀取角色外觀及進度。</p>
          )}
        </div>
      </div>
      {step === "manage" ? (
        <form class="transaction-actions" method="dialog" onSubmit={dismiss}>
          <button type="submit" autofocus>
            關閉
          </button>
          <button type="button" onClick={() => choose("rename")}>
            改名
          </button>
          <button type="button" onClick={() => choose("delete")}>
            刪除角色
          </button>
        </form>
      ) : (
        <form onSubmit={submit}>
          {step === "delete" && <p>此操作會永久刪除角色及其進度。</p>}
          {step === "cleanup" ? (
            <p>請重試清理角色的存檔，完成後可重用此欄。</p>
          ) : (
            <label>
              {step === "rename" ? "新名字" : `輸入「${displayName}」確認`}
              <input
                ref={field}
                value={input}
                onInput={(event) => {
                  setInput(event.currentTarget.value);
                  setMessage("");
                }}
                aria-describedby={message ? errorId : undefined}
                autocapitalize="off"
                autocomplete="off"
                spellcheck={false}
                disabled={pending}
              />
            </label>
          )}
          <div role="status">{pending && "正在儲存變更…"}</div>
          {message && (
            <p role="alert" id={errorId}>
              {message}
            </p>
          )}
          <div class="transaction-actions">
            <button
              ref={cancel}
              type="button"
              onClick={() => (step === "cleanup" ? dismiss() : choose("manage"))}
              disabled={pending}
            >
              {step === "cleanup" ? "關閉" : "取消"}
            </button>
            <button
              type="submit"
              disabled={pending || (step === "delete" && input !== displayName)}
            >
              {step === "rename" ? "儲存新名字" : step === "cleanup" ? "重試刪除" : "永久刪除"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
