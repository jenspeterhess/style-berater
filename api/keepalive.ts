import { admin, json } from "../server/lib/http.js";

/**
 * Täglicher Wachhalte-Aufruf (Vercel Cron, siehe vercel.json): Eine kleine Abfrage hält das kostenlose
 * Supabase-Projekt aktiv, das sonst nach etwa einer Woche ohne Nutzung pausiert wird.
 * Gibt keine Daten preis – nur, ob die Datenbank geantwortet hat.
 */
export default {
  async fetch(): Promise<Response> {
    const { error } = await admin().from("profiles").select("id", { count: "exact", head: true });
    if (error) console.error("[keepalive]", error.message);
    return json({ ok: !error, at: new Date().toISOString() }, error ? 503 : 200);
  },
};
