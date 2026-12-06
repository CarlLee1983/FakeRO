import { z } from "zod";

const volumeKey = "fakero:preferences:volume";
const localeKey = "fakero:preferences:locale";
const volumeSchema = z.number().min(0).max(1);
const localeSchema = z.string().refine((locale) => {
  try {
    return Intl.getCanonicalLocales(locale).length === 1;
  } catch {
    return false;
  }
});

type LoadResult<Value> =
  | { readonly status: "loaded"; readonly value: Value }
  | { readonly status: "empty" | "read-failed" };

export function createPlayerPreferences(getStorage: () => Pick<Storage, "getItem" | "setItem">) {
  function load<Value>(key: string, schema: z.ZodType<Value>): LoadResult<Value> {
    try {
      const raw = getStorage().getItem(key);
      if (raw === null) return { status: "empty" };
      return { status: "loaded", value: schema.parse(JSON.parse(raw)) };
    } catch {
      return { status: "read-failed" };
    }
  }

  function write<Value>(key: string, schema: z.ZodType<Value>, value: Value): boolean {
    try {
      const parsed = schema.parse(value);
      getStorage().setItem(key, JSON.stringify(parsed));
      return true;
    } catch {
      return false;
    }
  }

  return {
    loadVolume: () => load(volumeKey, volumeSchema),
    loadLocale: () => load(localeKey, localeSchema),
    setVolume: (volume: number) => write(volumeKey, volumeSchema, volume),
    setLocale: (locale: string) => write(localeKey, localeSchema, locale),
  };
}
