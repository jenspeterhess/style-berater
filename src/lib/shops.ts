import { useSyncExternalStore } from "react";
import { SHOPS, type ShopId } from "@shared/shops";

/** Welche Shops bei Kauftipps bevorzugt werden – gemerkt auf diesem Gerät. */
export type ShopPrefs = { ids: ShopId[]; others: boolean };
const KEY = "shops";
const DEFAULT: ShopPrefs = { ids: [], others: true };
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: ShopPrefs } | null = null;

function read(): ShopPrefs {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* ohne Speicher gilt die Voreinstellung */
  }
  if (cache && cache.raw === raw) return cache.value;
  let value = DEFAULT;
  try {
    const p = JSON.parse(raw ?? "null") as Partial<ShopPrefs> | null;
    if (p) value = { ids: SHOPS.map((s) => s.id).filter((id) => p.ids?.includes(id)), others: p.others !== false };
  } catch {
    /* unlesbar: Voreinstellung */
  }
  cache = { raw, value };
  return value;
}
export function setShopPrefs(next: ShopPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* gilt dann nur bis zum Neuladen */
  }
  cache = { raw: JSON.stringify(next), value: next };
  listeners.forEach((l) => l());
}
export const useShopPrefs = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), read);
export const preferredDomains = (p: ShopPrefs) => SHOPS.filter((s) => p.ids.includes(s.id)).map((s) => s.domain);
