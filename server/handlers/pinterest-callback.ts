import { admin } from "../lib/http.js";
import { configured, exchangeCode, fetchUsername, readState } from "../lib/pinterest.js";

/** Öffentliche Adresse der App – hinter Vercel steht sie in den weitergeleiteten Kopfzeilen. */
export function originOf(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  return host ? `${proto.split(",")[0]}://${host.split(",")[0]}` : new URL(req.url).origin;
}

/**
 * Rücksprung von Pinterest nach der Zustimmung: tauscht den Code gegen den Zugang, speichert ihn zur Person
 * und leitet zurück in die App. Wem die Verbindung gehört, steht signiert im „state“.
 */
export default async function handler(req: Request): Promise<Response> {
  const origin = originOf(req);
  const back = (result: string) => Response.redirect(`${origin}/inspiration?pinterest=${result}`, 302);
  try {
    const url = new URL(req.url, origin);
    const who = readState(url.searchParams.get("state"));
    const code = url.searchParams.get("code");
    if (!configured() || !who || !code) return back("abgebrochen");
    const tokens = await exchangeCode(code, origin);
    const username = await fetchUsername(tokens.access_token).catch(() => null);
    // Die Person muss zu dem Konto gehören, das die Verbindung gestartet hat.
    const { data: person } = await admin().from("people").select("id").eq("id", who.personId).eq("user_id", who.userId).maybeSingle();
    if (!person) return back("abgebrochen");
    const { error } = await admin().from("pinterest_accounts").upsert({ person_id: who.personId, user_id: who.userId, ...tokens, username, board_id: null, board_name: null, synced_at: null });
    if (error) throw new Error(error.message);
    return back("verbunden");
  } catch (e) {
    console.error("[pinterest] Rücksprung", e instanceof Error ? e.message : e);
    return back("fehler");
  }
}
