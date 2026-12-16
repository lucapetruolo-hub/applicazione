import { personalizeEventMessage } from "./timelineText";

/**
 * Colonna "Ultimo aggiornamento" della vista Elenco, per professionista e
 * cliente (docs/changelog/2026-12-01-ultimo-aggiornamento.md): l'ultimo passo
 * della cronologia della conversazione (`ConversationEvent`), con quando e cosa.
 */
export type LastUpdate = { at: string; text: string };

export type LastUpdateEvent = {
  actor: "CLIENT" | "PROFESSIONAL" | "SYSTEM";
  automatic: boolean;
  hidden: boolean;
  message: string;
  createdAt: Date;
};

/**
 * Cosa scrivere nella colonna. I passi automatici ("Il cliente ha accettato il
 * preventivo.") hanno già il testo; un messaggio scritto a mano non si copia
 * nella riga (può essere lungo e personale): dice solo chi l'ha scritto.
 */
export function lastUpdateText(event: Omit<LastUpdateEvent, "createdAt">, audience: "PROFESSIONAL" | "CLIENT"): string {
  if (event.hidden) return "Messaggio nascosto";
  // Solo la prima parte: "…ha accettato il preventivo e pagato l'acconto online: lavoro fissato, …".
  // In seconda persona per chi ha fatto il passo, come in chat: al cliente non
  // "Il cliente ha inviato una richiesta di preventivo direttamente a te"
  // (docs/changelog/2026-12-16-giro-di-tutte-le-pagine.md).
  if (event.automatic || event.actor === "SYSTEM") {
    const message = event.actor === "SYSTEM" ? event.message : personalizeEventMessage(event.message, event.actor, audience);
    return message.split(": ")[0]!.trim().replace(/\.$/, "");
  }
  if (event.actor === audience) return "Tuo messaggio";
  return event.actor === "CLIENT" ? "Messaggio del cliente" : "Messaggio del professionista";
}

export function lastUpdateOf(event: LastUpdateEvent | null | undefined, audience: "PROFESSIONAL" | "CLIENT"): LastUpdate | null {
  return event ? { at: event.createdAt.toISOString(), text: lastUpdateText(event, audience) } : null;
}
