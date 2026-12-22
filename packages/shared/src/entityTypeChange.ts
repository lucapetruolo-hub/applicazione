/**
 * Regole del passaggio tra privato, partita IVA e azienda
 * (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md): una fonte
 * sola per la pagina Dati fiscali, l'Admin e il server.
 */
type EntityType = string | null | undefined;

const isCompany = (type: EntityType) => type === "BUSINESS";

/**
 * Prima si chiude tutto quello che è aperto (lavori, segnalazioni, soldi)?
 * Aprire la partita IVA non si ferma mai: la persona resta la stessa e
 * risponde degli stessi lavori. Chiuderla, o passare da persona ad azienda e
 * viceversa, cambia chi fa la fattura o chi risponde del lavoro.
 */
export function entityTypeChangeNeedsClosure(from: EntityType, to: EntityType): boolean {
  if (!from || !to || from === to) return false;
  return !(from === "PRIVATE_INDIVIDUAL" && to === "SOLE_PROPRIETOR");
}

/**
 * Il conto Stripe di una persona non diventa quello di un'azienda (né il
 * contrario). Privato e partita IVA per Stripe sono la stessa persona.
 */
export function entityTypeChangeNeedsNewStripeAccount(from: EntityType, to: EntityType): boolean {
  return !!from && !!to && isCompany(from) !== isCompany(to);
}

/** Torna privato chi aveva la partita IVA: deve confermare di averla chiusa. */
export function entityTypeChangeClosesVat(from: EntityType, to: EntityType): boolean {
  return to === "PRIVATE_INDIVIDUAL" && (from === "SOLE_PROPRIETOR" || from === "BUSINESS");
}

export const VAT_CLOSED_REQUIRED_MESSAGE = "Per passare a privato conferma di aver chiuso la partita IVA.";
export const STRIPE_COMPANY_CHANGE_MESSAGE =
  "Hai già collegato i pagamenti online, e il conto di una persona non può diventare quello di un'azienda, né il contrario. Scrivici: lo facciamo insieme. Intanto lavori e incassi come adesso.";

/** "Per ora non puoi cambiare: hai ancora 2 lavori accettati da finire e 1 segnalazione di un cliente. …" */
export function entityTypeChangeBlockedMessage(blockers: readonly string[]): string {
  const list = blockers.length <= 1 ? (blockers[0] ?? "") : `${blockers.slice(0, -1).join(", ")} e ${blockers[blockers.length - 1]}`;
  return `Per ora non puoi cambiare: hai ancora ${list}. Un lavoro si chiude con i dati con cui è stato accettato.`;
}

/** Quello che è aperto, in parole (`entityTypeChangeBlockedMessage`). */
export function entityTypeChangeBlockers(open: { jobs: number; issues: number; bankDisputes: number; heldLabel: string | null; owedLabel: string | null }): string[] {
  const blockers: string[] = [];
  if (open.jobs > 0) blockers.push(open.jobs === 1 ? "1 lavoro accettato da finire" : `${open.jobs} lavori accettati da finire`);
  if (open.issues > 0) blockers.push(open.issues === 1 ? "1 segnalazione di un cliente" : `${open.issues} segnalazioni di clienti`);
  if (open.bankDisputes > 0) blockers.push(open.bankDisputes === 1 ? "1 contestazione in banca" : `${open.bankDisputes} contestazioni in banca`);
  if (open.heldLabel) blockers.push(`${open.heldLabel} pagati online che devono ancora arrivarti`);
  if (open.owedLabel) blockers.push(`${open.owedLabel} da restituire per rimborsi`);
  return blockers;
}

/** L'avviso prima di salvare: cosa cambia e cosa resta. La riga sull'IVA esce solo per chi la applica (un'azienda sempre). */
export function entityTypeChangeNotice(from: EntityType, to: EntityType, chargesVat?: boolean | null): { changes: string[]; stays: string } | null {
  if (!from || !to || from === to) return null;
  const changes: string[] = [];
  if (to === "PRIVATE_INDIVIDUAL") {
    changes.push("Per i lavori che finisci da ora dai al cliente una ricevuta per lavoro occasionale, non una fattura.");
    changes.push("I lavori già finiti restano con la fattura.");
    changes.push("Va bene solo per lavori saltuari: se lavori con continuità serve la partita IVA.");
  } else {
    changes.push(isCompany(to) ? "Per i lavori che finisci da ora la fattura la fa l'azienda." : "Per i lavori che finisci da ora fai la fattura al cliente.");
    if (from === "PRIVATE_INDIVIDUAL") {
      changes.push("I lavori già finiti restano con la ricevuta.");
      changes.push(
        isCompany(to) || chargesVat
          ? "I prezzi già accettati dai clienti non aumentano: l'IVA è compresa e la versi tu. Per esempio, su 122 € ne versi 22."
          : "I prezzi già accettati dai clienti restano uguali.",
      );
    }
  }
  if (isCompany(from) !== isCompany(to)) changes.push("Documento e selfie si rifanno, se la persona verificata non è la stessa.");
  return { changes, stays: "Recensioni, lavori e abbonamento restano." };
}
