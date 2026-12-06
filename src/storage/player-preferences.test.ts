import { expect, test } from "vitest";
import { createPlayerPreferences } from "./player-preferences";

function memoryStorage() {
  const stored = new Map<string, string>();
  return {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  };
}

test("另一個呼叫端在語言寫入期間靜音，重開後保留兩筆更新", () => {
  const storage = memoryStorage();
  const first = createPlayerPreferences(() => storage);
  expect(first.setVolume(0.5)).toBe(true);
  expect(first.setLocale("zh-TW")).toBe(true);

  const second = createPlayerPreferences(() => ({
    ...storage,
    setItem(key, value) {
      expect(first.setVolume(0)).toBe(true);
      storage.setItem(key, value);
    },
  }));
  expect(second.loadVolume()).toEqual({ status: "loaded", value: 0.5 });
  expect(second.loadLocale()).toEqual({ status: "loaded", value: "zh-TW" });
  expect(second.setLocale("en")).toBe(true);

  const reopened = createPlayerPreferences(() => storage);
  expect(reopened.loadVolume()).toEqual({ status: "loaded", value: 0 });
  expect(reopened.loadLocale()).toEqual({ status: "loaded", value: "en" });
});

test("沒有儲存的設定保持空白，可以先保存其中一項", () => {
  const storage = memoryStorage();
  const preferences = createPlayerPreferences(() => storage);

  expect(preferences.loadVolume()).toEqual({ status: "empty" });
  expect(preferences.loadLocale()).toEqual({ status: "empty" });
  expect(preferences.setVolume(0.5)).toBe(true);

  const reopened = createPlayerPreferences(() => storage);
  expect(reopened.loadVolume()).toEqual({ status: "loaded", value: 0.5 });
  expect(reopened.loadLocale()).toEqual({ status: "empty" });
});

test("音量超出範圍或語言標籤格式無效時，保留前一次設定", () => {
  const storage = memoryStorage();
  const preferences = createPlayerPreferences(() => storage);

  expect(preferences.setVolume(1)).toBe(true);
  expect(preferences.setLocale("zh-Hant-TW")).toBe(true);
  expect(preferences.setVolume(1.5)).toBe(false);
  expect(preferences.setLocale(" zh_TW ")).toBe(false);
  expect(preferences.loadVolume()).toEqual({ status: "loaded", value: 1 });
  expect(preferences.loadLocale()).toEqual({ status: "loaded", value: "zh-Hant-TW" });
});

test.each(["-1", "{"])("音量設定損壞時仍可讀寫語言，也可重存音量", (raw) => {
  const storage = memoryStorage();
  storage.setItem("fakero:preferences:volume", raw);
  const preferences = createPlayerPreferences(() => storage);

  expect(preferences.loadVolume()).toEqual({ status: "read-failed" });
  expect(preferences.setLocale("en")).toBe(true);
  expect(preferences.loadLocale()).toEqual({ status: "loaded", value: "en" });
  expect(preferences.setVolume(0.5)).toBe(true);
  expect(preferences.loadVolume()).toEqual({ status: "loaded", value: 0.5 });
});

test("瀏覽器儲存暫時無法使用時回報失敗，恢復後仍可讀到原設定", () => {
  const storage = memoryStorage();
  let available = true;
  const preferences = createPlayerPreferences(() => {
    if (!available) throw new Error("localStorage unavailable");
    return storage;
  });

  expect(preferences.setVolume(0)).toBe(true);
  expect(preferences.setLocale("zh-TW")).toBe(true);
  available = false;
  expect(preferences.loadVolume()).toEqual({ status: "read-failed" });
  expect(preferences.loadLocale()).toEqual({ status: "read-failed" });
  expect(preferences.setVolume(1)).toBe(false);
  expect(preferences.setLocale("en")).toBe(false);
  available = true;
  expect(preferences.loadVolume()).toEqual({ status: "loaded", value: 0 });
  expect(preferences.loadLocale()).toEqual({ status: "loaded", value: "zh-TW" });
});
