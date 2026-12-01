"use client";

import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useJourneyMenuHrefs } from "@/components/verification/SetupJourney";
import { useClientToDoCount } from "@/lib/clientToDoCount";

/**
 * Voci di menu con un pallino "da fare", senza numero (docs/CHANGELOG.md
 * §273-§275): "Agenda" senza disponibilità nei prossimi giorni, e la voce del
 * passo da fare adesso del percorso "Completa il profilo"; per il cliente
 * "Le mie richieste" quando c'è qualcosa in "Tocca a te"
 * (docs/changelog/2026-12-01-tocca-a-te-cliente.md). Lo usano il menu
 * laterale (anche da telefono) e la tendina "Il mio account".
 */
export function useNavAttention(): ReadonlySet<string> {
  const { user, token } = useAuth();
  const pathname = usePathname();
  const professional = Boolean(user?.isProfessional);
  const journeyHrefs = useJourneyMenuHrefs(token, professional, pathname);
  const clientToDo = useClientToDoCount(token, Boolean(user) && !professional, pathname === "/le-mie-richieste");
  const hrefs = new Set(professional ? journeyHrefs : []);
  if (professional && user?.agendaAttention) hrefs.add("/dashboard/agenda");
  if (clientToDo) hrefs.add("/le-mie-richieste");
  return hrefs;
}
