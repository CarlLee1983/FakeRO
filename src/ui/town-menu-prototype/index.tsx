// 試玩原型：城鎮分頁、裝備工作桌與城鎮廣場，哪一種最容易找到並完成裝備操作？
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  EquipmentPicker,
  ResourceStrip,
  StationPanel,
  type TownSection,
  useTownDemo,
} from "./stations";
import "./navigation.css";

const variants = ["A", "B", "C"] as const;
type Variant = (typeof variants)[number];

const variantNames = {
  A: "城鎮分頁",
  B: "裝備工作桌",
  C: "城鎮廣場",
} satisfies Record<Variant, string>;

const sections = ["character", "bag", "smith", "shop"] as const;
const stationNames = {
  character: "角色",
  bag: "背包",
  smith: "鐵匠",
  shop: "商店",
} satisfies Record<TownSection, string>;

const workbenchActions = {
  character: "比較與穿戴",
  bag: "查看背包",
  smith: "強化裝備",
  shop: "前往商店",
} satisfies Record<TownSection, string>;

const places = {
  character: { name: "旅人小屋", action: "角色與裝備" },
  bag: { name: "行囊架", action: "查看背包" },
  smith: { name: "鐵匠鋪", action: "精煉與插拔卡" },
  shop: { name: "雜貨店", action: "購買與出售" },
} satisfies Record<TownSection, { name: string; action: string }>;

type View = { variant: Variant; section?: TownSection };

function variantFrom(params: string): Variant | undefined {
  const param = new URLSearchParams(params).get("variant");
  return variants.find((variant) => variant === param);
}

function readVariant(): Variant {
  const { protocol, search, hash } = window.location;
  const fragmentVariant = protocol === "file:" ? variantFrom(hash.slice(1)) : undefined;
  return fragmentVariant ?? variantFrom(search) ?? "B";
}

function entryView(variant: Variant): View {
  return { variant, section: variant === "C" ? undefined : "character" };
}

function VariantSwitcher({
  variant,
  cycle,
}: {
  variant: Variant;
  cycle: (offset: -1 | 1) => void;
}) {
  return (
    <nav class="town-demo-switcher" aria-label="切換試玩版本">
      <button
        class="town-demo-cycle"
        type="button"
        aria-label="上一個版本"
        onClick={() => cycle(-1)}
      >
        <span aria-hidden="true">←</span>
      </button>
      <output>
        <span class="town-demo-variant-letter">{variant}</span>
        {variantNames[variant]}
      </output>
      <button
        class="town-demo-cycle"
        type="button"
        aria-label="下一個版本"
        onClick={() => cycle(1)}
      >
        <span aria-hidden="true">→</span>
      </button>
    </nav>
  );
}

export function TownMenuPrototype() {
  const [view, setView] = useState(() => entryView(readVariant()));
  const demo = useTownDemo();
  const { variant } = view;
  const currentVariant = useRef(variant);
  const section = view.section ?? "character";
  const titleRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stationTitleRef = useRef<HTMLHeadingElement>(null);
  const focusAfterNavigation = useRef<TownSection | "title" | "station">();

  const openVariant = useCallback((next: Variant) => {
    if (currentVariant.current === next) return;
    currentVariant.current = next;
    if (contentRef.current?.contains(document.activeElement)) {
      focusAfterNavigation.current = "title";
    }
    setView(entryView(next));
    window.scrollTo(0, 0);
  }, []);

  const cycle = useCallback(
    (offset: -1 | 1) => {
      const next = variants.at(variants.indexOf(currentVariant.current) + offset) ?? variants[0];
      if (window.location.protocol === "file:") {
        // Browsers can reject query changes through history.pushState on file URLs.
        window.location.hash = `variant=${next}`;
      } else {
        const url = new URL(window.location.href);
        url.searchParams.set("variant", next);
        history.pushState(history.state, "", url);
      }
      openVariant(next);
    },
    [openVariant],
  );

  useEffect(() => {
    function syncVariantFromUrl() {
      openVariant(readVariant());
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        contentRef.current?.querySelector("dialog[open]")
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select, [role='textbox']"))
      ) {
        return;
      }
      const offset = event.key === "ArrowLeft" ? -1 : 1;
      const stationNav =
        target instanceof Element ? target.closest(".town-demo-tabs, .town-demo-actions") : null;
      if (stationNav && target instanceof HTMLButtonElement) {
        const buttons = Array.from(stationNav.querySelectorAll("button"));
        const next = (buttons.indexOf(target) + offset + buttons.length) % buttons.length;
        event.preventDefault();
        buttons[next]?.focus();
        return;
      }
      event.preventDefault();
      cycle(offset);
    }

    window.addEventListener("popstate", syncVariantFromUrl);
    window.addEventListener("hashchange", syncVariantFromUrl);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", syncVariantFromUrl);
      window.removeEventListener("hashchange", syncVariantFromUrl);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [cycle, openVariant]);

  useLayoutEffect(() => {
    const destination = focusAfterNavigation.current;
    focusAfterNavigation.current = undefined;
    if (destination === "title") {
      titleRef.current?.focus({ preventScroll: true });
    } else if (destination === "station") {
      stationTitleRef.current?.focus();
    } else if (destination) {
      contentRef.current
        ?.querySelector<HTMLButtonElement>(`[data-place="${destination}"]`)
        ?.focus();
    }
  }, [view]);

  function navigate(next: TownSection, focusStation = true) {
    if (next === view.section) return;
    if (focusStation) focusAfterNavigation.current = "station";
    setView({ variant, section: next });
  }

  function returnToPlaza() {
    focusAfterNavigation.current = section;
    setView(entryView("C"));
  }

  function reset() {
    demo.reset();
    setView(entryView(variant));
    window.scrollTo(0, 0);
  }

  const station = (
    <section class="town-demo-station" aria-labelledby="town-demo-station-title">
      {variant !== "C" && (
        <h2 id="town-demo-station-title" ref={stationTitleRef} tabIndex={-1}>
          {stationNames[section]}
        </h2>
      )}
      <StationPanel
        key={section}
        section={section}
        demo={demo}
        navigate={navigate}
        externalPicker={variant === "B" && section !== "shop"}
      />
    </section>
  );

  return (
    <div class={`town-prototype town-prototype--${variant}`} lang="zh-Hant">
      <header class="town-demo-header">
        <div class="town-demo-header-inner">
          <p class="town-demo-game-title">風車鎮獵記</p>
          <button class="town-demo-reset" type="button" onClick={reset}>
            重設試玩
          </button>
        </div>
      </header>
      <div class="town-demo-frame">
        <div class="town-demo-masthead">
          <h1 ref={titleRef} tabIndex={-1}>
            {variant === "A" ? "風車鎮" : variantNames[variant]}
          </h1>
        </div>
        <div class="town-demo-resources">
          <ResourceStrip demo={demo} />
        </div>
        <div class="town-demo-content" ref={contentRef}>
          {variant === "A" && (
            <div class="town-demo-directory">
              <nav class="town-demo-tabs" aria-label="城鎮分頁">
                {sections.map((destination) => (
                  <button
                    key={destination}
                    type="button"
                    aria-current={section === destination ? "location" : undefined}
                    onClick={() => navigate(destination, false)}
                  >
                    {stationNames[destination]}
                  </button>
                ))}
              </nav>
              {station}
            </div>
          )}
          {variant === "B" && (
            <div class="town-demo-workbench">
              <aside class="town-demo-instances" aria-labelledby="town-demo-instances-title">
                <h2 id="town-demo-instances-title">選擇裝備</h2>
                <EquipmentPicker demo={demo} />
              </aside>
              <div class="town-demo-workspace">
                <nav class="town-demo-actions" aria-label="裝備操作">
                  {sections.map((destination) => (
                    <button
                      key={destination}
                      type="button"
                      aria-current={section === destination ? "location" : undefined}
                      onClick={() => navigate(destination)}
                    >
                      {workbenchActions[destination]}
                    </button>
                  ))}
                </nav>
                {station}
              </div>
            </div>
          )}
          {variant === "C" &&
            (view.section ? (
              <div class="town-demo-place">
                <div class="town-demo-place-header">
                  <button type="button" class="town-demo-return" onClick={returnToPlaza}>
                    <span aria-hidden="true">←</span> 回廣場
                  </button>
                  <h2 id="town-demo-station-title" ref={stationTitleRef} tabIndex={-1}>
                    {places[section].name}
                  </h2>
                </div>
                {station}
              </div>
            ) : (
              <nav class="town-demo-plaza" aria-label="選擇城鎮地點">
                {sections.map((destination) => (
                  <button
                    key={destination}
                    type="button"
                    class="town-demo-destination"
                    data-place={destination}
                    onClick={() => navigate(destination)}
                  >
                    <span class="town-demo-place-name">{places[destination].name}</span>
                    <span class="town-demo-place-action">{places[destination].action}</span>
                    <span class="town-demo-place-arrow" aria-hidden="true">
                      →
                    </span>
                  </button>
                ))}
              </nav>
            ))}
        </div>
      </div>
      <VariantSwitcher variant={variant} cycle={cycle} />
    </div>
  );
}
