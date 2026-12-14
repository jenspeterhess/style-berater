import { useState } from "react";
import { Link } from "react-router-dom";
import { BookHeart, Check, Heart, Shirt, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api";
import { useSaveOutfit } from "@/lib/data";
import { ageOf, useActivePerson } from "@/lib/people";
import { supabase } from "@/lib/supabase";
import { BuyTips } from "./BuyTips";
import { Button, ItemImage } from "./ui";
import { OCCASIONS, cap, type Advice, type Item, type MissingPiece, type OccasionId } from "@shared/wardrobe";

const STYLES: Record<string, string> = Object.fromEntries(OCCASIONS.map((o) => [o.id, o.style]));

function Missing({ piece, occasion, saved, onSaved }: { piece: MissingPiece; occasion: OccasionId | null; saved: boolean; onSaved: () => void }) {
  const { active } = useActivePerson();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function wish() {
    setBusy(true);
    // Der Wunsch bekommt dieselbe Kennung wie die Empfehlung – so bleiben die Kauftipps am Teil hängen.
    const { error } = await supabase.from("items").insert({
      id: piece.id,
      name: piece.name,
      category: piece.category,
      colors: piece.colors,
      style: (occasion && STYLES[occasion]) || "casual",
      season: "ganzjährig",
      status: "wishlist",
      source: "import",
      audience: active?.audience ?? null,
      person_id: active?.id ?? null,
      note: piece.reason,
    });
    setBusy(false);
    if (error) return toast.error("Der Wunsch konnte nicht gespeichert werden. Bitte versuche es erneut.");
    await qc.invalidateQueries({ queryKey: ["items"] });
    onSaved();
    toast.success(active ? `Auf der Wunschliste von ${active.name}` : "Auf der Wunschliste");
  }

  return (
    <article className="flex flex-col gap-3 rounded-(--radius-card) bg-card p-4">
      <div>
        <h3 className="font-sans text-[15px] font-semibold tracking-normal">{piece.name}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          {piece.colors.length > 0 && `In ${piece.colors.map(cap).join(" oder ")}. `}
          {piece.reason}
        </p>
      </div>
      <BuyTips query={{ id: piece.id, name: piece.name, colors: piece.colors, note: piece.reason, audience: active?.audience, age: active ? ageOf(active) : null }} />
      <Button size="sm" variant="soft" className="self-start" busy={busy} disabled={saved} onClick={wish}>
        {saved ? <Check className="size-4" /> : !busy && <Heart className="size-4" />}
        {saved ? "Auf der Wunschliste" : "Auf die Wunschliste"}
      </Button>
    </article>
  );
}

/**
 * Eine Empfehlung anzeigen: Leitidee, die passenden Teile aus dem Schrank und was noch fehlt.
 * Genutzt vom Styling-Experten und vom Nachstylen eines Inspirationsbilds.
 */
export function AdviceView({ advice, wardrobe, wished, occasion, label, emptyText }: { advice: Advice; wardrobe: Item[]; wished: Set<string>; occasion: OccasionId | null; label: string; emptyText: string }) {
  const { active } = useActivePerson();
  const save = useSaveOutfit();
  const [savedLook, setSavedLook] = useState<string | null>(null);
  const parts = advice.item_ids.map((id) => wardrobe.find((i) => i.id === id)).filter((i): i is Item => !!i);
  const lookKey = advice.item_ids.join();
  return (
    <>
          <section className="flex animate-rise flex-col gap-2 rounded-3xl bg-primary px-5 py-[1.125rem] text-primary-foreground">
            <p className="text-xs font-semibold tracking-wider text-[#c9c5bc] uppercase">{label}</p>
            <p className="font-serif text-[1.2rem] leading-snug font-medium">{advice.headline}</p>
            <p className="text-sm leading-relaxed text-[#d9d5cc]">{advice.advice}</p>
          </section>

          <section className="flex flex-col gap-2.5">
            <h2 className="font-sans text-[13px] font-semibold tracking-wider text-muted-foreground uppercase">Aus deinem Schrank</h2>
            {parts.length ? (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  {parts.map((i) => (
                    <Link key={i.id} to={`/teil/${i.id}`} className="flex flex-col items-center gap-1.5 rounded-[18px] bg-card p-2.5">
                      <ItemImage item={i} padded={false} className="aspect-square w-full rounded-xl p-1" />
                      <span className="w-full truncate text-center text-xs font-semibold">{i.name}</span>
                    </Link>
                  ))}
                </div>
                <div className="flex gap-2.5">
                  <Link to={`/anprobe?teile=${parts.map((i) => i.id).join(",")}`} className="flex h-13 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground">
                    <Sparkles className="size-4" /> Anprobieren
                  </Link>
                  <Button
                    variant="soft"
                    aria-label="Im Lookbook speichern"
                    className="w-13 px-0!"
                    busy={save.isPending}
                    disabled={savedLook === lookKey}
                    onClick={() =>
                      save.mutate(
                        { title: advice.title, reason: advice.advice, item_ids: parts.map((i) => i.id), image_path: null, mode: "fast", person_id: active?.id ?? null, occasion },
                        { onSuccess: () => (setSavedLook(lookKey ?? null), toast.success("Im Lookbook gespeichert")), onError: (e) => toast.error(errorMessage(e)) },
                      )
                    }
                  >
                    {savedLook === lookKey ? <Check className="size-[18px] text-accent" /> : !save.isPending && <BookHeart className="size-[18px]" />}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3 rounded-(--radius-card) bg-card p-4 text-sm text-muted-foreground">
                <Shirt className="size-5 shrink-0" strokeWidth={1.5} /> {emptyText}
              </div>
            )}
          </section>

          {advice.missing.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <h2 className="font-sans text-[13px] font-semibold tracking-wider text-muted-foreground uppercase">Das fehlt noch</h2>
              {advice.missing.map((m) => (
                <Missing key={m.id} piece={m} occasion={occasion} saved={wished.has(m.id)} onSaved={() => {}} />
              ))}
            </section>
          )}

    </>
  );
}
