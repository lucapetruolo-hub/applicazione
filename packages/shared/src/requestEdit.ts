import { timeSlotLabel } from "./careJobs";
/**
 * Modifica di una richiesta prima del preventivo, detta al professionista
 * (docs/changelog/2026-12-01-cambiare-orario-richiesta.md, scelte di Luca):
 * nella cronologia, nella campanella e nell'email si dice cosa è cambiato,
 * non più solo "ha modificato i dettagli". Mai un dato di contatto
 * (CLAUDE.md §5 punto 9): del destinatario non si dice nulla, dell'indirizzo
 * solo che è cambiato.
 */
export type RequestEditPart = "description" | "photos" | "address";

const PART_LABEL: Record<RequestEditPart, string> = {
  description: "la descrizione",
  photos: "le foto",
  address: "l'indirizzo",
};

/** Le email sui cambi della stessa richiesta partono al massimo una ogni tanti minuti (scelta di Luca). */
export const REQUEST_EDIT_EMAIL_GAP_MINUTES = 30;

/** "mer 3 dic, 09:00–10:00": data dell'agenda (mezzanotte UTC) e fascia "HH:MM-HH:MM". */
export function requestSlotText(date: string, timeSlot: string): string {
  const day = new Date(`${date}T00:00:00.000Z`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${day}, ${timeSlotLabel(timeSlot)}`;
}

/** "la descrizione e le foto". */
export function requestEditPartsText(parts: readonly RequestEditPart[]): string {
  const labels = parts.map((part) => PART_LABEL[part]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
}

export type RequestSlot = { date: string; timeSlot: string };

/** Riga della cronologia vista da entrambi. */
export function requestEditTimelineMessage({
  from,
  to,
  slotChanged,
  parts,
}: {
  from: RequestSlot | null;
  to: RequestSlot | null;
  slotChanged: boolean;
  parts: readonly RequestEditPart[];
}): string {
  const others = requestEditPartsText(parts);
  if (!slotChanged) return others ? `Il cliente ha cambiato ${others}.` : "Il cliente ha modificato i dettagli della richiesta.";
  let slot: string;
  if (from && to) slot = `Il cliente ha cambiato l'orario: da ${requestSlotText(from.date, from.timeSlot)} a ${requestSlotText(to.date, to.timeSlot)}.`;
  else if (to) slot = `Il cliente ha scelto un orario: ${requestSlotText(to.date, to.timeSlot)}.`;
  else slot = `Il cliente ha tolto l'orario che aveva scelto (${from ? requestSlotText(from.date, from.timeSlot) : ""}): ora nessuna preferenza.`;
  return others ? `${slot} Ha cambiato anche ${others}.` : slot;
}
