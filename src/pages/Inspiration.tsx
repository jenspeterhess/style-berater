import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ClipboardPaste, ImagePlus, Trash2 } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { callApi, errorMessage } from "@/lib/api";
import { ofPerson, useItems } from "@/lib/data";
import { blobToDataUrl, resizeImage } from "@/lib/images";
import { ageOf, useActivePerson } from "@/lib/people";
import { AdviceView } from "@/components/AdviceView";
import { PinterestSection } from "@/components/PinterestSection";
import { ARTIFACT } from "@/lib/target";
import { Button, FileInput, RenderOverlay, Spinner, cx } from "@/components/ui";
import type { Advice } from "@shared/wardrobe";

/** Nachgestylte Bilder bleiben je Person auf dem Gerät – mit kleinem Vorschaubild, ohne das Original zu speichern. */
type Entry = { id: string; at: string; thumb: string; advice: Advice };
const key = (personId: string | undefined) => `inspiration-${personId ?? ""}`;
function load(personId: string | undefined): Entry[] {
  try {
    return (JSON.parse(localStorage.getItem(key(personId)) ?? "[]") as Entry[]).slice(0, 8);
  } catch {
    return [];
  }
}
function store(personId: string | undefined, list: Entry[]) {
  try {
    localStorage.setItem(key(personId), JSON.stringify(list.slice(0, 8)));
  } catch {
    /* voller Speicher: Der Verlauf gilt dann nur bis zum Neuladen */
  }
}

export default function Inspiration() {
  const { active } = useActivePerson();
  const items = useItems();
  const wardrobe = ofPerson(items.data, active?.id, "wardrobe");
  const wishlist = ofPerson(items.data, active?.id, "wishlist");
  const input = useRef<HTMLInputElement>(null);
  // Verlauf je Person; neue Einträge kommen aus dem Zustand, alte aus dem Gerätespeicher.
  const [lists, setLists] = useState<Record<string, Entry[]>>({});
  const slot = active?.id ?? "";
  const list = lists[slot] ?? load(active?.id);
  const [openId, setOpenId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const current = list.find((e) => e.id === openId) ?? list[0];
  const update = (next: Entry[]) => (setLists((l) => ({ ...l, [slot]: next })), store(active?.id, next));

  const restyle = useMutation({
    mutationFn: async (file: Blob) => {
      if (!active) throw new Error("Bitte wähle zuerst einen Schrank.");
      const image = await blobToDataUrl(await resizeImage(file, 1280));
      const thumb = await blobToDataUrl(await resizeImage(file, 360, "image/jpeg", 0.7));
      setPreview(thumb);
      const advice = await callApi<Advice>("/api/inspire", {
        image,
        person: { name: active.name, age: ageOf(active), audience: active.audience },
        items: wardrobe.map(({ id, name, category, colors, style, season }) => ({ id, name, category, colors, style, season })),
        wishlist: wishlist.map((i) => i.name).slice(0, 60),
      });
      return { id: crypto.randomUUID(), at: new Date().toISOString(), thumb, advice } satisfies Entry;
    },
    onSuccess: (entry) => (update([entry, ...list]), setOpenId(entry.id)),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => setPreview(null),
  });

  function pick(files: File[]) {
    const file = files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Bitte wähle ein Bild (Foto oder Screenshot).");
    restyle.mutate(file);
  }
  async function paste() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return restyle.mutate(await item.getType(type));
      }
      toast.message("In der Zwischenablage liegt kein Bild. Kopiere das Bild selbst, nicht den Link.");
    } catch {
      toast.error("Die Zwischenablage ließ sich nicht lesen. Nimm stattdessen „Bild wählen“.");
    }
  }

  return (
    <div
      className="flex flex-col gap-5 px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]"
      onPaste={(e) => {
        const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
        if (file) (e.preventDefault(), restyle.mutate(file));
      }}
    >
      <header className="flex items-center gap-3">
        <Link to="/heute" aria-label="Zurück" className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted-foreground">{active ? `Für ${active.name}` : ""}</p>
          <h1 className="text-[1.75rem] leading-[1.05]">Look nachstylen</h1>
        </div>
      </header>

      <section className="flex flex-col gap-4 rounded-(--radius-card) bg-card p-5">
        <p className="text-sm leading-relaxed text-muted-foreground">Ein Outfit von Pinterest, Instagram oder aus einem Magazin: Speichere das Bild oder mach einen Screenshot. Ich baue den Look mit deinem Schrank nach und sage, was dafür fehlt.</p>
        <div className="flex gap-2.5">
          <Button className="flex-1" busy={restyle.isPending} onClick={() => input.current?.click()}>
            {!restyle.isPending && <ImagePlus className="size-4" />}
            {restyle.isPending ? "Wird nachgestylt" : "Bild wählen"}
          </Button>
          <Button variant="soft" disabled={restyle.isPending} onClick={paste}>
            <ClipboardPaste className="size-4" /> Einfügen
          </Button>
        </div>
        <FileInput inputRef={input} accept="image/*" onFiles={pick} />
      </section>

      {items.isPending ? (
        <div className="grid place-items-center py-10">
          <Spinner />
        </div>
      ) : restyle.isPending && preview ? (
        <div className="relative mx-auto aspect-[3/4] w-2/3 overflow-hidden rounded-(--radius-card)">
          <img src={preview} alt="Dein Inspirationsbild" className="size-full object-cover" />
          <RenderOverlay label="Der Look wird zerlegt" hint="etwa 20 Sekunden" />
        </div>
      ) : current ? (
        <>
          {list.length > 1 && (
            <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 py-1" role="tablist" aria-label="Zuletzt nachgestylt">
              {list.map((e) => (
                <button key={e.id} type="button" role="tab" aria-selected={e.id === current.id} aria-label={e.advice.title} onClick={() => setOpenId(e.id)} className={cx("size-16 shrink-0 overflow-hidden rounded-2xl transition active:scale-95", e.id === current.id && "ring-2 ring-primary ring-offset-2 ring-offset-background")}>
                  <img src={e.thumb} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="flex items-start gap-3.5">
            <img src={current.thumb} alt={`Inspirationsbild „${current.advice.title}“`} className="aspect-[3/4] w-28 shrink-0 rounded-2xl object-cover" />
            <div className="min-w-0 flex-1">
              <h2 className="text-xl leading-tight">{current.advice.title}</h2>
              <p className="mt-1 text-xs text-muted-foreground">Das Bild bleibt nur als kleine Vorschau auf diesem Gerät.</p>
              <button type="button" className="mt-2 inline-flex h-9 items-center gap-1.5 text-xs font-semibold text-muted-foreground" onClick={() => (update(list.filter((e) => e.id !== current.id)), setOpenId(null))}>
                <Trash2 className="size-3.5" /> Entfernen
              </button>
            </div>
          </div>
          <AdviceView key={current.id} advice={current.advice} wardrobe={wardrobe} wished={new Set(wishlist.map((i) => i.id))} occasion={null} label="Der Look" emptyText="Für diesen Look ist noch nichts Passendes im Schrank." />
        </>
      ) : null}

      {!ARTIFACT && active && !items.isPending && <PinterestSection key={active.id} person={active} wardrobe={wardrobe} wishlist={wishlist} />}
    </div>
  );
}
