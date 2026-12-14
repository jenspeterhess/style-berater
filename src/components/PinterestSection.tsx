import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, RefreshCw, Sparkles, Unplug } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { callApi, errorMessage } from "@/lib/api";
import { ageOf, type Person } from "@/lib/people";
import { supabase } from "@/lib/supabase";
import { AdviceView } from "./AdviceView";
import { Button, Confirm, RenderOverlay, Spinner, cx } from "./ui";
import { formatDate, type Advice, type Item } from "@shared/wardrobe";

type Status = { configured: boolean; connected: boolean; username: string | null; board: { id: string; name: string } | null; synced_at: string | null };
type Board = { id: string; name: string; pin_count: number | null };
type PinRow = { id: string; pin_id: string; title: string | null; link: string | null; image_url: string; advice: Advice | null; pinned_at: string | null };

const RESULT: Record<string, [ok: boolean, text: string]> = {
  verbunden: [true, "Pinterest ist verbunden. Wähle jetzt ein Board."],
  abgebrochen: [false, "Die Verbindung zu Pinterest wurde nicht abgeschlossen."],
  fehler: [false, "Pinterest hat die Verbindung nicht angenommen. Bitte versuche es erneut."],
};

/**
 * Pinterest-Board als Inspirationsquelle der Person: verbinden, Board wählen, Pins nachstylen, Stil-Profil ableiten.
 * Gelesen wird nur das gewählte eigene Board; die Zugangsdaten bleiben auf dem Server.
 */
export function PinterestSection({ person, wardrobe, wishlist }: { person: Person; wardrobe: Item[]; wishlist: Item[] }) {
  const qc = useQueryClient();
  const call = <T,>(action: string, extra: Record<string, unknown> = {}) => callApi<T>("/api/pinterest", { action, person_id: person.id, ...extra });
  const [params, setParams] = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [confirm, setConfirm] = useState(false);

  // Rückmeldung nach dem Rücksprung von Pinterest – einmal zeigen, dann aus der Adresse nehmen.
  const result = params.get("pinterest");
  useEffect(() => {
    if (!result) return;
    const [ok, text] = RESULT[result] ?? [false, ""];
    if (text) (ok ? toast.success : toast.error)(text);
    setParams({}, { replace: true });
  }, [result, setParams]);

  const status = useQuery({ queryKey: ["pinterest", person.id], queryFn: () => call<Status>("status"), staleTime: 60_000 });
  const s = status.data;
  const pickBoard = !!s?.connected && (!s.board || choosing);
  const boards = useQuery({ queryKey: ["pinterest-boards", person.id], queryFn: async () => (await call<{ boards: Board[] }>("boards")).boards, enabled: pickBoard, staleTime: 60_000 });
  const pins = useQuery({
    queryKey: ["pins", person.id],
    enabled: !!s?.board,
    queryFn: async () => {
      const { data, error } = await supabase.from("pins").select("id,pin_id,title,link,image_url,advice,pinned_at").eq("person_id", person.id).order("pinned_at", { ascending: false, nullsFirst: false }).limit(60);
      if (error) throw new Error("Die Pins konnten nicht geladen werden.");
      return (data ?? []) as PinRow[];
    },
  });

  const setStatus = (next: Status) => qc.setQueryData(["pinterest", person.id], next);
  const connect = useMutation({ mutationFn: () => call<{ url: string }>("connect"), onSuccess: ({ url }) => window.location.assign(url), onError: (e) => toast.error(errorMessage(e)) });
  const sync = useMutation({
    mutationFn: () => call<{ total: number; added: number; synced_at: string }>("sync"),
    onSuccess: async (r, _v, _c) => {
      if (s) setStatus({ ...s, synced_at: r.synced_at });
      await qc.invalidateQueries({ queryKey: ["pins", person.id] });
      if (r.added) toast.success(r.added === 1 ? "1 neuer Pin" : `${r.added} neue Pins`);
      else if (!r.total) toast.message("Auf diesem Board sind noch keine Pins mit Bild.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const choose = useMutation({
    mutationFn: (b: Board) => call<Status>("board", { board_id: b.id, board_name: b.name }),
    onSuccess: (next) => (setStatus(next), setChoosing(false), setOpenId(null), qc.removeQueries({ queryKey: ["pins", person.id] })),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const disconnect = useMutation({
    mutationFn: () => call<Status>("disconnect"),
    onSuccess: (next) => (setStatus(next), setConfirm(false), qc.removeQueries({ queryKey: ["pins", person.id] }), toast.success("Pinterest ist getrennt")),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const restyle = useMutation({
    mutationFn: (pin: PinRow) =>
      call<Advice>("restyle", {
        pin: pin.id,
        person: { name: person.name, age: ageOf(person), audience: person.audience },
        items: wardrobe.map(({ id, name, category, colors, style, season }) => ({ id, name, category, colors, style, season })),
        wishlist: wishlist.map((i) => i.name).slice(0, 60),
      }),
    onSuccess: (advice, pin) => qc.setQueryData<PinRow[]>(["pins", person.id], (list) => list?.map((p) => (p.id === pin.id ? { ...p, advice } : p))),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const profile = useMutation({
    mutationFn: () => call<{ profile: string; at: string }>("profile"),
    onSuccess: () => (qc.invalidateQueries({ queryKey: ["people"] }), toast.success("Stil-Profil aktualisiert")),
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Beim Öffnen einmal nach neuen Pins sehen, wenn der letzte Abgleich länger als eine Stunde her ist.
  const synced = useRef<string | null>(null);
  const boardId = s?.board?.id ?? null;
  const stale = !s?.synced_at || Date.now() - new Date(s.synced_at).getTime() > 3_600_000;
  const { mutate: runSync } = sync;
  useEffect(() => {
    if (!boardId || !stale || synced.current === boardId) return;
    synced.current = boardId;
    runSync();
  }, [boardId, stale, runSync]);

  const heading = <h2 className="font-sans text-[13px] font-semibold tracking-wider text-muted-foreground uppercase">Pinterest</h2>;
  if (status.isPending) return null;
  if (!s || status.isError) return null;
  if (!s.configured)
    return (
      <section className="flex flex-col gap-2.5">
        {heading}
        <p className="rounded-(--radius-card) bg-card p-4 text-sm leading-relaxed text-muted-foreground">Ein Pinterest-Board lässt sich hier verbinden, sobald die Pinterest-Zugangsdaten für die App hinterlegt sind. Bis dahin funktioniert „Bild wählen“ mit jedem gespeicherten Pin.</p>
      </section>
    );
  if (!s.connected)
    return (
      <section className="flex flex-col gap-2.5">
        {heading}
        <div className="flex flex-col gap-3 rounded-(--radius-card) bg-card p-4">
          <p className="text-sm leading-relaxed text-muted-foreground">Verbinde ein eigenes Board, etwa „Style-Ideen“. Alles, was {person.name} dort merkt, erscheint hier und lässt sich mit einem Tippen nachstylen.</p>
          <Button busy={connect.isPending} onClick={() => connect.mutate()}>
            Pinterest verbinden
          </Button>
        </div>
      </section>
    );

  if (pickBoard)
    return (
      <section className="flex flex-col gap-2.5">
        {heading}
        <div className="flex flex-col gap-3 rounded-(--radius-card) bg-card p-4">
          <p className="text-sm font-semibold">Welches Board soll die Inspiration liefern?</p>
          {boards.isPending ? (
            <Spinner />
          ) : boards.isError ? (
            <p className="text-sm text-destructive">{errorMessage(boards.error)}</p>
          ) : !boards.data.length ? (
            <p className="text-sm text-muted-foreground">Auf diesem Pinterest-Konto gibt es noch kein Board. Lege in Pinterest eines an und merke dort ein paar Outfits.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {boards.data.map((b) => (
                <li key={b.id}>
                  <button type="button" disabled={choose.isPending} onClick={() => choose.mutate(b)} className={cx("flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border px-4 py-2 text-left text-sm font-semibold transition active:scale-[0.99]", s.board?.id === b.id && "border-primary")}>
                    <span className="min-w-0 truncate">{b.name}</span>
                    {b.pin_count != null && <span className="shrink-0 text-xs font-medium text-muted-foreground">{b.pin_count === 1 ? "1 Pin" : `${b.pin_count} Pins`}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {s.board && (
            <Button variant="ghost" size="sm" onClick={() => setChoosing(false)}>
              Abbrechen
            </Button>
          )}
        </div>
      </section>
    );

  const list = pins.data ?? [];
  const open = list.find((p) => p.id === openId) ?? null;
  const busyPin = restyle.isPending ? restyle.variables?.id : null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          {heading}
          <p className="mt-0.5 truncate text-sm font-semibold">
            {s.board!.name}
            <span className="font-medium text-muted-foreground"> · {list.length === 1 ? "1 Pin" : `${list.length} Pins`}</span>
          </p>
        </div>
        <Button size="sm" variant="soft" busy={sync.isPending} onClick={() => sync.mutate()}>
          {!sync.isPending && <RefreshCw className="size-4" />} Aktualisieren
        </Button>
      </div>

      {pins.isPending ? (
        <div className="grid place-items-center py-8">
          <Spinner />
        </div>
      ) : !list.length ? (
        <p className="rounded-(--radius-card) bg-card p-4 text-sm leading-relaxed text-muted-foreground">{sync.isPending ? "Die Pins werden geholt." : "Auf diesem Board sind noch keine Pins mit Bild. Merke in Pinterest ein paar Outfits auf dem Board und tippe dann auf „Aktualisieren“."}</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-label={p.title ? `Pin „${p.title}“ nachstylen` : "Pin nachstylen"}
              aria-pressed={open?.id === p.id}
              disabled={restyle.isPending}
              onClick={() => (setOpenId(p.id), !p.advice && restyle.mutate(p))}
              className={cx("relative aspect-[3/4] overflow-hidden rounded-2xl bg-muted transition active:scale-[0.98]", open?.id === p.id && "ring-2 ring-primary ring-offset-2 ring-offset-background")}
            >
              <img src={p.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
              {p.advice && (
                <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-accent text-accent-foreground" aria-label="schon nachgestylt">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              )}
              {busyPin === p.id && <RenderOverlay label="Wird zerlegt" />}
            </button>
          ))}
        </div>
      )}

      {open?.advice && (
        <>
          <div className="mt-1 flex items-center justify-between gap-3">
            <h3 className="min-w-0 truncate text-xl leading-tight">{open.advice.title}</h3>
            <Button size="sm" variant="ghost" disabled={restyle.isPending} onClick={() => restyle.mutate(open)}>
              Neu nachstylen
            </Button>
          </div>
          <AdviceView key={open.id + open.advice.item_ids.join()} advice={open.advice} wardrobe={wardrobe} wished={new Set(wishlist.map((i) => i.id))} occasion={null} label="Der Look" emptyText="Für diesen Look ist noch nichts Passendes im Schrank." />
        </>
      )}

      <div className="flex flex-col gap-3 rounded-(--radius-card) bg-card p-4">
        <div>
          <p className="text-sm font-semibold">Stil-Profil von {person.name}</p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{person.style_profile ?? "Aus den neuesten Pins lässt sich ableiten, welche Farben, Schnitte und Stile gefallen. Der Styling-Experte richtet seine Empfehlungen danach aus."}</p>
          {person.style_profile_at && <p className="mt-1 text-xs text-muted-foreground">Stand {formatDate(person.style_profile_at)}</p>}
        </div>
        <Button size="sm" variant="soft" className="self-start" busy={profile.isPending} disabled={list.length < 3} onClick={() => profile.mutate()}>
          {!profile.isPending && <Sparkles className="size-4" />}
          {profile.isPending ? "Wird ausgewertet" : person.style_profile ? "Stil-Profil aktualisieren" : "Stil-Profil erstellen"}
        </Button>
        {list.length < 3 && <p className="text-xs text-muted-foreground">Dafür braucht es mindestens drei Pins.</p>}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {s.username && <span>Verbunden als {s.username}</span>}
        <button type="button" className="h-8 font-semibold underline underline-offset-2" onClick={() => setChoosing(true)}>
          Board wechseln
        </button>
        <button type="button" className="inline-flex h-8 items-center gap-1 font-semibold underline underline-offset-2" onClick={() => setConfirm(true)}>
          <Unplug className="size-3" /> Pinterest trennen
        </button>
      </div>
      <Confirm open={confirm} onClose={() => setConfirm(false)} title="Pinterest trennen?" text={`Die Verbindung und die hier gespeicherten Pins von ${person.name} werden entfernt. In Pinterest selbst ändert sich nichts.`} action="Trennen" busy={disconnect.isPending} onConfirm={() => disconnect.mutate()} />
    </section>
  );
}
