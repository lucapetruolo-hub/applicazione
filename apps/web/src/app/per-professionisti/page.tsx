import type { Metadata } from "next";
import type { LaunchOffer } from "@professionisti/shared";
import { PerProfessionistiContent } from "./PerProfessionistiContent";
import { API_URL } from "@/lib/apiUrl";
import { openGraphFor } from "@/lib/openGraph";

export const metadata: Metadata = {
  // Le parole che cerca un artigiano su Google (docs/changelog/2026-11-12-pagina-per-professionisti.md).
  title: "Lavora come professionista nella tua zona",
  description: "Iscriviti come professionista: ricevi richieste di lavoro dai clienti della tua zona, senza costo per contatto. Preventivi, agenda e recensioni in un posto.",
  alternates: { canonical: "/per-professionisti" },
  openGraph: openGraphFor("/per-professionisti"),
};

// Offerta dei mesi gratis aggiornata ogni 10 minuti: letta dal server così la
// banda non compare dopo, spostando i prezzi.
export const revalidate = 600;

async function loadLaunchOffer(): Promise<LaunchOffer | null> {
  try {
    const res = await fetch(`${API_URL}/subscriptions/founders`, {
      next: { revalidate },
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? ((await res.json()) as LaunchOffer) : null;
  } catch {
    // API addormentata o irraggiungibile: niente banda, resta il mese gratuito.
    return null;
  }
}

export default async function PerProfessionistiPage() {
  return <PerProfessionistiContent founders={await loadLaunchOffer()} />;
}
