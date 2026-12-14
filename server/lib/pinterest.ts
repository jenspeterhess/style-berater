import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError, admin, env } from "./http.js";

const API = "https://api.pinterest.com/v5";
export const SCOPES = "boards:read,pins:read,user_accounts:read";
export const configured = () => !!(process.env.PINTEREST_APP_ID && process.env.PINTEREST_APP_SECRET);

/** Adresse, an die Pinterest nach der Zustimmung zurückleitet. Muss in der Pinterest-App genau so eingetragen sein. */
export const redirectUri = (origin: string) => `${origin}/api/pinterest-callback`;

// ---- „state“: wem die Verbindung gehört, signiert, damit niemand einen fremden Pinterest-Zugang unterschieben kann.
const sign = (payload: string) => createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(payload).digest("base64url");
export function makeState(userId: string, personId: string) {
  const payload = Buffer.from(JSON.stringify({ u: userId, p: personId, e: Date.now() + 15 * 60_000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
export function readState(state: string | null): { userId: string; personId: string } | null {
  const [payload, mac] = (state ?? "").split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { u, p, e } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; p: string; e: number };
    return e > Date.now() ? { userId: u, personId: p } : null;
  } catch {
    return null;
  }
}

// ---- Zugangs-Token holen und erneuern
type TokenResponse = { access_token: string; refresh_token?: string; expires_in?: number };
async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const basic = Buffer.from(`${env("PINTEREST_APP_ID")}:${env("PINTEREST_APP_SECRET")}`).toString("base64");
  const res = await fetch(`${API}/oauth/token`, { method: "POST", headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
  if (!res.ok) {
    console.error("[pinterest] token", res.status, (await res.text()).slice(0, 300));
    throw new HttpError(502, "Pinterest hat die Anmeldung nicht angenommen. Bitte verbinde Pinterest erneut.");
  }
  return (await res.json()) as TokenResponse;
}
const expiry = (t: TokenResponse) => (t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null);

export async function exchangeCode(code: string, origin: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin), continuous_refresh: "true" });
  return { access_token: t.access_token, refresh_token: t.refresh_token ?? null, expires_at: expiry(t) };
}

export type Account = { person_id: string; user_id: string; access_token: string; refresh_token: string | null; expires_at: string | null; username: string | null; board_id: string | null; board_name: string | null; synced_at: string | null };

export async function loadAccount(userId: string, personId: string): Promise<Account | null> {
  const { data } = await admin().from("pinterest_accounts").select("*").eq("person_id", personId).eq("user_id", userId).maybeSingle();
  return (data as Account | null) ?? null;
}

/** Gültiges Token der Verbindung; läuft es in den nächsten Tagen ab, wird es vorher erneuert. */
async function accessToken(account: Account) {
  const soon = account.expires_at && new Date(account.expires_at).getTime() - Date.now() < 3 * 86_400_000;
  if (!soon || !account.refresh_token) return account.access_token;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: account.refresh_token });
  const next = { access_token: t.access_token, refresh_token: t.refresh_token ?? account.refresh_token, expires_at: expiry(t) };
  await admin().from("pinterest_accounts").update(next).eq("person_id", account.person_id).eq("user_id", account.user_id);
  Object.assign(account, next);
  return next.access_token;
}

async function get<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new HttpError(401, "Die Verbindung zu Pinterest ist abgelaufen. Bitte verbinde Pinterest erneut.");
  if (res.status === 429) throw new HttpError(429, "Pinterest lässt gerade keine weiteren Abrufe zu. Bitte versuche es später erneut.");
  if (!res.ok) {
    console.error("[pinterest]", path.split("?")[0], res.status, (await res.text()).slice(0, 300));
    throw new HttpError(502, "Pinterest hat gerade nicht geantwortet. Bitte versuche es erneut.");
  }
  return (await res.json()) as T;
}

export async function fetchUsername(token: string) {
  return (await get<{ username?: string }>(token, "/user_account")).username ?? null;
}

export type Board = { id: string; name: string; pin_count: number | null };
export async function listBoards(account: Account): Promise<Board[]> {
  const token = await accessToken(account);
  const data = await get<{ items?: { id: string; name: string; pin_count?: number }[] }>(token, "/boards?page_size=100");
  return (data.items ?? []).map((b) => ({ id: b.id, name: b.name, pin_count: b.pin_count ?? null }));
}

type ApiPin = { id: string; title?: string | null; description?: string | null; link?: string | null; created_at?: string; media?: { images?: Record<string, { url?: string; width?: number }> } };
export type Pin = { pin_id: string; title: string | null; link: string | null; image_url: string; pinned_at: string | null };

/** Größtes Bild bis etwa 1200 px Breite – genug zum Erkennen, klein genug zum Laden. */
export function pinImage(pin: ApiPin): string | null {
  const images = Object.values(pin.media?.images ?? {}).filter((i): i is { url: string; width?: number } => typeof i.url === "string" && i.url.startsWith("https://"));
  if (!images.length) return null;
  const fits = images.filter((i) => (i.width ?? 0) <= 1200).sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  return (fits[0] ?? images.sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0]!).url;
}

/** Die neuesten Pins eines Boards (höchstens `limit`). Video-Pins ohne Bild werden ausgelassen. */
export async function listBoardPins(account: Account, boardId: string, limit = 60): Promise<Pin[]> {
  const token = await accessToken(account);
  const pins: Pin[] = [];
  let bookmark: string | undefined;
  for (let page = 0; page < 3 && pins.length < limit; page++) {
    const q = new URLSearchParams({ page_size: "50" });
    if (bookmark) q.set("bookmark", bookmark);
    const data = await get<{ items?: ApiPin[]; bookmark?: string | null }>(token, `/boards/${encodeURIComponent(boardId)}/pins?${q}`);
    for (const p of data.items ?? []) {
      const image_url = pinImage(p);
      if (image_url) pins.push({ pin_id: p.id, title: (p.title || p.description || "").trim().slice(0, 200) || null, link: p.link?.startsWith("https://") ? p.link.slice(0, 600) : null, image_url, pinned_at: p.created_at ?? null });
    }
    if (!data.bookmark) break;
    bookmark = data.bookmark;
  }
  return pins.slice(0, limit);
}
