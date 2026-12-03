// PROTOTYPE（拋棄式）：M6 角色視窗與技能視窗的手機版面，回答〈M6 角色視窗與技能視窗的手機版面〉。
// 三種版面以 ?variant=A|B|C 切換；數值是假資料，不接 session、不存檔。只在 dev 顯示。
import { useEffect, useState } from "preact/hooks";

const statKeys = ["STR", "AGI", "VIT", "INT", "DEX", "LUK"] as const;
type StatKey = (typeof statKeys)[number];
type Stats = Record<StatKey, number>;
const baseLevel = 12;
const cost = (x: number) => Math.floor((x - 1) / 10) + 2;

function derive(s: Stats) {
  return {
    攻擊: s.STR + Math.floor(s.STR / 10) ** 2 + Math.floor(s.DEX / 5) + Math.floor(s.LUK / 5),
    MATK: `${s.INT + Math.floor(s.INT / 7) ** 2}~${s.INT + Math.floor(s.INT / 5) ** 2}`,
    HIT: baseLevel + s.DEX,
    FLEE: `${baseLevel + s.AGI} + ${1 + Math.floor(s.LUK / 10)}`,
    DEF: `3 + ${s.VIT}`,
    MDEF: `0 + ${s.INT}`,
    爆擊: 1 + Math.floor(s.LUK / 3),
    ASPD: Math.round(156 + (s.AGI * 4 + s.DEX) / 25),
  };
}

function useStats() {
  const [stats, setStats] = useState<Stats>({ STR: 9, AGI: 5, VIT: 5, INT: 1, DEX: 6, LUK: 1 });
  const [pending, setPending] = useState<Stats>({ STR: 0, AGI: 0, VIT: 0, INT: 0, DEX: 0, LUK: 0 });
  const [points, setPoints] = useState(23);
  const preview = Object.fromEntries(statKeys.map((k) => [k, stats[k] + pending[k]])) as Stats;
  const spent = statKeys.reduce((sum, k) => {
    let c = 0;
    for (let x = stats[k]; x < preview[k]; x++) c += cost(x);
    return sum + c;
  }, 0);
  const left = points - spent;
  return {
    stats, preview, left, dirty: spent > 0,
    plus: (k: StatKey) => cost(preview[k]) <= left && setPending({ ...pending, [k]: pending[k] + 1 }),
    minus: (k: StatKey) => pending[k] > 0 && setPending({ ...pending, [k]: pending[k] - 1 }),
    confirm: () => { setStats(preview); setPoints(left); setPending({ STR: 0, AGI: 0, VIT: 0, INT: 0, DEX: 0, LUK: 0 }); },
    cancel: () => setPending({ STR: 0, AGI: 0, VIT: 0, INT: 0, DEX: 0, LUK: 0 }),
  };
}

function useSkills() {
  const [level, setLevel] = useState(2);
  const [points, setPoints] = useState(3);
  return { level, points, learn: () => points > 0 && level < 9 && (setLevel(level + 1), setPoints(points - 1)) };
}

type S = ReturnType<typeof useStats>;
type K = ReturnType<typeof useSkills>;

function Derived({ s, cols }: { s: S; cols: number }) {
  const now = derive(s.stats), next = derive(s.preview);
  return (
    <dl class="pw-derived" style={{ gridTemplateColumns: `repeat(${cols}, auto 1fr)` }}>
      {Object.keys(now).map((k) => {
        const a = String(now[k as keyof typeof now]), b = String(next[k as keyof typeof next]);
        return (<><dt>{k}</dt><dd class={a !== b ? "pw-up" : ""}>{a !== b ? `${a}→${b}` : a}</dd></>);
      })}
    </dl>
  );
}

function StatRows({ s }: { s: S }) {
  return (
    <table class="pw-stats"><tbody>
      {statKeys.map((k) => (
        <tr key={k}>
          <th>{k}</th>
          <td class={s.preview[k] !== s.stats[k] ? "pw-up" : ""}>{s.preview[k]}</td>
          <td class="pw-cost">{cost(s.preview[k])}</td>
          <td><button type="button" onClick={() => s.minus(k)}>−</button><button type="button" onClick={() => s.plus(k)}>＋</button></td>
        </tr>
      ))}
    </tbody></table>
  );
}

function Confirm({ s }: { s: S }) {
  return (
    <div class="pw-confirm">
      <span>素質點 <b>{s.left}</b></span>
      <button type="button" disabled={!s.dirty} onClick={s.cancel}>取消</button>
      <button type="button" disabled={!s.dirty} onClick={s.confirm}>確認</button>
    </div>
  );
}

function SkillPanel({ k }: { k: K }) {
  return (
    <div class="pw-skill">
      <p>技能點 <b>{k.points}</b></p>
      <div class="pw-skill-row">
        <span>基本技能 Lv {k.level}/9</span>
        <button type="button" onClick={k.learn}>學習</button>
      </div>
      <p class="pw-note">{k.level >= 3 ? "已解鎖坐下" : "3 級解鎖坐下"}；學滿 9 級才能轉職</p>
    </div>
  );
}

// A：右側抽屜。角色與技能是同一個抽屜的兩個分頁，佔右側約 45%，左半邊留給戰鬥與搖桿。
function VariantA({ s, k }: { s: S; k: K }) {
  const [tab, setTab] = useState<"char" | "skill" | null>(null);
  return (
    <>
      <div class="pw-open"><button type="button" onClick={() => setTab(tab === "char" ? null : "char")}>角色</button><button type="button" onClick={() => setTab(tab === "skill" ? null : "skill")}>技能</button></div>
      {tab && (
        <aside class="pw-a">
          <nav><button type="button" aria-pressed={tab === "char"} onClick={() => setTab("char")}>角色</button><button type="button" aria-pressed={tab === "skill"} onClick={() => setTab("skill")}>技能</button><button type="button" onClick={() => setTab(null)}>✕</button></nav>
          {tab === "char" ? (<div class="pw-a-body"><StatRows s={s} /><Derived s={s} cols={1} /></div>) : <SkillPanel k={k} />}
          {tab === "char" && <Confirm s={s} />}
        </aside>
      )}
    </>
  );
}

// B：上方橫條。視窗貼在畫面頂端、高約 40%，六維橫排成一列，衍生數值兩列，下方戰鬥區、搖桿與按鍵完全不擋。
function VariantB({ s, k }: { s: S; k: K }) {
  const [tab, setTab] = useState<"char" | "skill" | null>(null);
  return (
    <>
      <div class="pw-open pw-open-b"><button type="button" onClick={() => setTab(tab === "char" ? null : "char")}>角色</button><button type="button" onClick={() => setTab(tab === "skill" ? null : "skill")}>技能</button></div>
      {tab === "char" && (
        <section class="pw-b">
          <div class="pw-b-stats">
            {statKeys.map((key) => (
              <div key={key} class="pw-b-stat">
                <span>{key}</span>
                <b class={s.preview[key] !== s.stats[key] ? "pw-up" : ""}>{s.preview[key]}</b>
                <small>需 {cost(s.preview[key])}</small>
                <div><button type="button" onClick={() => s.minus(key)}>−</button><button type="button" onClick={() => s.plus(key)}>＋</button></div>
              </div>
            ))}
            <Confirm s={s} />
          </div>
          <Derived s={s} cols={4} />
        </section>
      )}
      {tab === "skill" && (<section class="pw-b pw-b-skill"><SkillPanel k={k} /></section>)}
    </>
  );
}

// C：RO 式小浮窗。兩個可拖曳、可縮成標題列的小視窗，可同時開；預設角色在左上、技能在右上。
function Floating({ title, x, y, children }: { title: string; x: number; y: number; children: preact.ComponentChildren }) {
  const [pos, setPos] = useState({ x, y });
  const [min, setMin] = useState(false);
  return (
    <section class="pw-c" style={{ left: pos.x, top: pos.y }}>
      <header
        onPointerDown={(e) => {
          const sx = e.clientX - pos.x, sy = e.clientY - pos.y;
          const el = e.currentTarget; el.setPointerCapture(e.pointerId);
          const move = (m: PointerEvent) => setPos({ x: m.clientX - sx, y: m.clientY - sy });
          el.addEventListener("pointermove", move);
          el.addEventListener("pointerup", () => el.removeEventListener("pointermove", move), { once: true });
        }}
      >
        <span>{title}</span><button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMin(!min)}>{min ? "▢" : "–"}</button>
      </header>
      {!min && children}
    </section>
  );
}

function VariantC({ s, k }: { s: S; k: K }) {
  const [char, setChar] = useState(false);
  const [skill, setSkill] = useState(false);
  return (
    <>
      <div class="pw-open"><button type="button" aria-pressed={char} onClick={() => setChar(!char)}>角色</button><button type="button" aria-pressed={skill} onClick={() => setSkill(!skill)}>技能</button></div>
      {char && (<Floating title="角色" x={8} y={44}><div class="pw-c-char"><StatRows s={s} /><Derived s={s} cols={1} /></div><Confirm s={s} /></Floating>)}
      {skill && (<Floating title="技能" x={560} y={44}><SkillPanel k={k} /></Floating>)}
    </>
  );
}

const variants = { A: ["右側抽屜", VariantA], B: ["上方橫條", VariantB], C: ["RO 式小浮窗", VariantC] } as const;
type Key = keyof typeof variants;
const keys: Key[] = ["A", "B", "C"];

export function PrototypeMobileWindows() {
  const [variant, setVariant] = useState<Key>(() => (new URLSearchParams(location.search).get("variant") as Key) ?? "A");
  const s = useStats();
  const k = useSkills();
  const go = (step: number) => {
    const next = keys[(keys.indexOf(variant) + step + keys.length) % keys.length] ?? "A";
    const url = new URL(location.href); url.searchParams.set("variant", next);
    history.replaceState(null, "", url); setVariant(next);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "[") go(-1); if (e.key === "]") go(1); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const [name, View] = variants[variant] ?? variants.A;
  return (
    <div class="pw-root">
      <style>{css}</style>
      <View s={s} k={k} />
      <div class="pw-switch"><button type="button" onClick={() => go(-1)}>◀</button><span>{variant}（{name}）</span><button type="button" onClick={() => go(1)}>▶</button></div>
    </div>
  );
}

const css = `
.pw-root{position:fixed;inset:0;pointer-events:none;z-index:20;font-size:12px;color:#4a3020}
.pw-root button{pointer-events:auto;min-block-size:32px;min-inline-size:32px;padding:0 .4rem;font-size:12px}
.pw-root section,.pw-root aside{pointer-events:auto;background:#eedfb8f2;border:2px solid #6b4a2b;border-radius:4px;box-shadow:inset 0 0 0 1px #fff6dc}
.pw-up{color:#b5462f;font-weight:bold}
.pw-open{position:absolute;top:44px;right:6px;display:flex;flex-direction:column;gap:4px}
.pw-open-b{top:auto;bottom:40%;right:6px}
.pw-stats{border-collapse:collapse}.pw-stats th,.pw-stats td{padding:0 4px;text-align:left}.pw-cost{color:#7a5a3a}
.pw-stats button{min-block-size:28px!important;min-inline-size:32px!important}
.pw-derived{display:grid;gap:0 6px;margin:0}.pw-derived dt{color:#7a5a3a}.pw-derived dd{margin:0}
.pw-confirm{display:flex;gap:6px;align-items:center;justify-content:flex-end;padding:4px}
.pw-skill{padding:6px}.pw-skill p{margin:2px 0}.pw-skill-row{display:flex;gap:8px;align-items:center}.pw-note{color:#7a5a3a}
.pw-a{position:absolute;top:0;right:0;bottom:0;width:45%;display:flex;flex-direction:column}
.pw-a nav{display:flex;gap:4px;padding:4px}.pw-a nav button[aria-pressed=true]{background:#6b4a2b;color:#fff6dc}
.pw-a-body{display:flex;gap:10px;padding:4px;overflow:auto;flex:1}
.pw-b{position:absolute;top:0;left:0;right:0;max-height:40%;padding:4px;display:flex;flex-direction:column;gap:2px}
.pw-b-stats{display:flex;gap:6px;align-items:center}.pw-b-stat{display:grid;justify-items:center;line-height:1.1}
.pw-b-stat button{min-block-size:26px!important;min-inline-size:28px!important}.pw-b-skill{right:auto;width:320px}
.pw-c{position:absolute;width:250px;opacity:.94}.pw-c header{display:flex;justify-content:space-between;align-items:center;padding:0 4px;background:#6b4a2b;color:#fff6dc;touch-action:none;cursor:move}
.pw-c-char{display:flex;gap:6px;padding:4px}
.pw-switch{position:absolute;bottom:4px;left:50%;translate:-50% 0;pointer-events:auto;display:flex;gap:6px;align-items:center;background:#111c;color:#fff;border-radius:999px;padding:2px 8px}
`;
