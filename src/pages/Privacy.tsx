import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

const SECTIONS: [string, string][] = [
  ["Wofür die App da ist", "Style Berater ist ein privater, nicht-kommerzieller Kleiderschrank für einen kleinen, eingeladenen Kreis. Es gibt keine Werbung und keinen Verkauf von Daten."],
  ["Welche Daten gespeichert werden", "E-Mail-Adresse zur Anmeldung, Fotos und Angaben zu Kleidungsstücken, gespeicherte Looks, importierte Bestellbestätigungen sowie – falls erstellt – Fotos für den Avatar. Die Daten liegen bei Supabase (Datenbank und privater Bildspeicher) und sind nur für das eigene Konto sichtbar."],
  ["KI-Verarbeitung", "Zum Erkennen von Kleidungsstücken, für Empfehlungen und für die Anprobe werden Bilder und Texte an KI-Dienste von Anthropic und OpenAI gesendet. Das geschieht nur auf eigene Aktion hin."],
  ["Pinterest", "Wer Pinterest verbindet, erlaubt der App, die eigenen Boards und die Pins darauf zu lesen. Gelesen wird nur das gewählte Board. Die App schreibt nichts nach Pinterest, veröffentlicht nichts und gibt Pinterest-Daten nicht an Dritte weiter, abgesehen von der Auswertung der Pin-Bilder durch den KI-Dienst von Anthropic. Die Verbindung lässt sich in der App jederzeit trennen; dabei werden die gespeicherten Pins und Zugangsdaten gelöscht."],
  ["Löschen", "In den Einstellungen lassen sich jederzeit alle Daten samt Konto endgültig löschen."],
];

/** Kurze, öffentliche Datenschutzerklärung – auch als Nachweis für die Pinterest-Anbindung. */
export default function Privacy() {
  return (
    <div className="px-6 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
      <Link to="/" aria-label="Zurück" className="-ml-2 grid size-11 place-items-center rounded-full">
        <ArrowLeft className="size-5" />
      </Link>
      <h1 className="mt-2 text-[2.25rem] leading-[1.04]">Datenschutz</h1>
      <div className="mt-6 flex flex-col gap-5">
        {SECTIONS.map(([title, text]) => (
          <section key={title}>
            <h2 className="text-lg leading-tight">{title}</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{text}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
