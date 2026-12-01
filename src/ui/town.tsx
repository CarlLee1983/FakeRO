import { type Character, experienceRequired } from "../domain/character";
import { meadow } from "../domain/meadow";

function Experience({
  track,
  level,
  amount,
}: {
  track: "base" | "job";
  level: number;
  amount: number;
}) {
  const name = track === "base" ? "Base" : "Job";
  const required = experienceRequired(track, level);

  return (
    <div class="experience">
      <div class="experience-label">
        <strong>
          {name} 等級 {level}
        </strong>
        <span>{required === 0 ? "MAX" : `${amount} / ${required}`}</span>
      </div>
      <progress
        aria-label={`${name} 經驗`}
        max={required || 1}
        value={required === 0 ? 1 : amount}
      />
    </div>
  );
}

export function Town({ character, depart }: { character: Character; depart: () => void }) {
  return (
    <section class="town" aria-labelledby="town-title">
      <header class="town-header">
        <p>風車鎮獵記</p>
        <h1 id="town-title">風車鎮</h1>
      </header>
      <div class="town-grid">
        <section class="town-panel" aria-labelledby="character-title">
          <h2 id="character-title">角色狀態</h2>
          <Experience track="base" level={character.baseLevel} amount={character.baseExperience} />
          <Experience track="job" level={character.jobLevel} amount={character.jobExperience} />
          <dl class="stats">
            <div>
              <dt>生命上限</dt>
              <dd>{character.maxHealth}</dd>
            </div>
            <div>
              <dt>攻擊</dt>
              <dd>{character.attack}</dd>
            </div>
            <div>
              <dt>防禦</dt>
              <dd>{character.defense}</dd>
            </div>
            <div>
              <dt>錢</dt>
              <dd>{character.money}</dd>
            </div>
            <div>
              <dt>紅藥</dt>
              <dd>{character.potions}</dd>
            </div>
            {meadow.materials.map(({ id, name }) => (
              <div key={id}>
                <dt>{name}</dt>
                <dd>{character.materials[id] ?? 0}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section class="town-panel hunting-ground" aria-labelledby="meadow-title">
          <h2 id="meadow-title">{meadow.name}</h2>
          <dl>
            <div>
              <dt>主要怪物</dt>
              <dd>{meadow.monsters.map(({ name }) => name).join("、")}</dd>
            </div>
            <div>
              <dt>可得素材</dt>
              <dd>{meadow.materials.map(({ name }) => name).join("、")}</dd>
            </div>
          </dl>
          <button type="button" onClick={depart}>
            出發前往風車草原
          </button>
        </section>
      </div>
    </section>
  );
}
