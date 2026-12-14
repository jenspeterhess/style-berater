import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api";
import { ofPerson, useItems } from "@/lib/data";
import { loadAdvice, saveAdvice, useExpert, type StoredAdvice } from "@/lib/expert";
import { useActivePerson } from "@/lib/people";
import { AdviceView } from "@/components/AdviceView";
import { Button, Chip, ChipRow, Spinner } from "@/components/ui";
import { OCCASIONS, type OccasionId } from "@shared/wardrobe";

export default function Expert() {
  const { active } = useActivePerson();
  const items = useItems();
  const wardrobe = ofPerson(items.data, active?.id, "wardrobe");
  const wishlist = ofPerson(items.data, active?.id, "wishlist");
  const [params, setParams] = useSearchParams();
  const occasion = (OCCASIONS.find((o) => o.id === params.get("anlass"))?.id ?? "freizeit") as OccasionId;
  const label = OCCASIONS.find((o) => o.id === occasion)!.label;
  const expert = useExpert();
  const [fresh, setFresh] = useState<Record<string, StoredAdvice>>({});
  const slot = `${active?.id}-${occasion}`;
  const current = fresh[slot] ?? loadAdvice(active?.id, occasion, new Set(wardrobe.map((i) => i.id)));
  const wished = new Set(wishlist.map((i) => i.id));

  function ask(another: boolean) {
    if (!active) return;
    const seen = another && current ? current.seen : [];
    expert.mutate(
      { person: active, occasion: label, items: wardrobe, wishlist, exclude: seen },
      { onSuccess: (advice) => setFresh((f) => ({ ...f, [slot]: saveAdvice(active.id, occasion, advice, seen) })), onError: (e) => toast.error(errorMessage(e)) },
    );
  }

  const advice = current?.advice;
  return (
    <div className="flex flex-col gap-5 px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
      <header className="flex items-center gap-3">
        <Link to="/heute" aria-label="Zurück" className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted-foreground">{active ? `Für ${active.name}` : ""}</p>
          <h1 className="text-[1.75rem] leading-[1.05]">Styling-Experte</h1>
        </div>
      </header>

      <ChipRow label="Anlass">
        {OCCASIONS.map((o) => (
          <Chip key={o.id} active={occasion === o.id} onClick={() => setParams({ anlass: o.id }, { replace: true })}>
            {o.label}
          </Chip>
        ))}
      </ChipRow>

      {items.isPending ? (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      ) : !advice ? (
        <section className="flex flex-col gap-4 rounded-(--radius-card) bg-card p-5">
          <div>
            <h2 className="text-xl leading-tight">Was trage ich: {label}?</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {wardrobe.length ? "Der Experte stellt einen Look aus dem Schrank zusammen und sagt, welche Teile dafür noch fehlen." : "Der Schrank ist noch leer. Der Experte sagt dir trotzdem, welche Teile sich für diesen Anlass lohnen."}
            </p>
          </div>
          <Button block busy={expert.isPending} onClick={() => ask(false)}>
            {!expert.isPending && <Sparkles className="size-4" />}
            {expert.isPending ? "Der Experte überlegt" : "Empfehlung holen"}
          </Button>
        </section>
      ) : (
        <>
          <AdviceView advice={advice} wardrobe={wardrobe} wished={wished} occasion={occasion} label="Die Empfehlung" emptyText="Für diesen Anlass ist noch nichts Passendes im Schrank." />
          <Button variant="soft" block busy={expert.isPending} onClick={() => ask(true)}>
            {!expert.isPending && <RefreshCw className="size-4" />} Anderer Vorschlag
          </Button>
        </>
      )}
    </div>
  );
}
