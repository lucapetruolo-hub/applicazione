import { normalizePhoneNumber } from "./phoneCountries";

/**
 * "Telefono confermato" sulla richiesta, per il professionista (scelta di Luca
 * del 16/12/2026, docs/changelog/2026-12-16-telefono-confermato.md). I siti a
 * contatti a pagamento verificano il telefono di ogni cliente perché vendono
 * quel numero; qui il numero si vede solo dopo l'accettazione, quindi basta
 * dire al professionista che il cliente lo ha già confermato con il codice su
 * WhatsApp (lo stesso dei promemoria, docs/changelog/2026-10-28-promemoria-whatsapp.md).
 * Il numero non si mostra: solo il fatto che è confermato. Mai obbligatorio.
 */
export const CLIENT_PHONE_CONFIRMED_LABEL = "Telefono confermato";

/** Invito al cliente, solo con WhatsApp acceso sul sito e numero non ancora confermato. */
export const CLIENT_PHONE_CONFIRM_INVITE = "Conferma il tuo numero: sulla richiesta i professionisti leggono \"Telefono confermato\", non il numero.";

/**
 * Vero se il numero confermato è ancora quello dell'account (cambiandolo la
 * conferma decade) e, quando la richiesta ha un suo numero di contatto, è lo
 * stesso: altrimenti l'etichetta parlerebbe di un numero diverso da quello che
 * il professionista chiamerà.
 */
export function clientPhoneConfirmed(
  client: { phone: string | null; phoneVerifiedNumber: string | null; deletedAt?: Date | string | null },
  requestPhone: string | null | undefined,
): boolean {
  if (client.deletedAt || !client.phone || !client.phoneVerifiedNumber) return false;
  const verified = normalizePhoneNumber(client.phoneVerifiedNumber);
  if (!verified || verified !== normalizePhoneNumber(client.phone)) return false;
  return !requestPhone?.trim() || normalizePhoneNumber(requestPhone) === verified;
}
