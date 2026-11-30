import type { ReviewHoldReason } from "@professionisti/shared";

/**
 * Regole prima dell'IA (docs/changelog/2026-11-30-regole-prima-dell-ia.md,
 * miglioria 3 scelta da Luca il 30/11/2026). Nei casi più chiari la proposta
 * la scrivono le regole del sito, senza chiamare l'IA: si spiega sempre allo
 * stesso modo, funziona anche senza chiave o credito e nessun testo del caso
 * esce dal sito. La proposta resta come quella dell'IA: visibile, con
 * Approva e Modifica, e decide sempre l'admin. Quando una regola non sa
 * decidere risponde null e la proposta la scrive l'IA come prima.
 *
 * Le regole vengono dalle istruzioni dell'IA (`CASE_ADVICE_RULES` e
 * `MONEY_RULES`) e dalle risposte di Luca al banco dei 40 casi
 * (analisi/admin-automatico/banco/ della cartella del progetto): sui 4 casi
 * di recensioni fermate del banco danno la decisione finale di Luca 4 volte su 4.
 */

/** Valore di `admin_case_advice.model` per le proposte scritte dalle regole. */
export const RULES_MODEL = "regole";

export type RuleAdvice = { decision: string; reason: string; ground: string | null; note: string | null };

/** Sotto questa lunghezza un testo non racconta un lavoro ("Tutto bene."). */
const SHORT_TEXT = 30;
/** Da questa lunghezza un testo racconta il lavoro ("ha sistemato la tapparella in mezz'ora"). */
const DETAILED_TEXT = 40;

const FAKE_REVIEW_GROUND = "legge-recensione-falsa";

/** Recensione fermata dal sito: pubblicarla o no. */
export function heldReviewRule(review: { reasons: readonly ReviewHoldReason[]; comment: string | null; photoCount: number }): RuleAdvice | null {
  const text = (review.comment ?? "").trim();
  const linked = review.reasons.filter((r) => r === "SAME_PHONE" || r === "SAME_ADDRESS" || r === "SAME_EMAIL");
  if (linked.length > 0) {
    const what = linked.map((r) => (r === "SAME_PHONE" ? "lo stesso telefono" : r === "SAME_ADDRESS" ? "lo stesso indirizzo" : "la stessa email")).join(" e ");
    return {
      decision: "HIDE",
      reason: `Cliente e professionista hanno ${what}: la recensione può essere del professionista stesso o di un suo parente.`,
      ground: FAKE_REVIEW_GROUND,
      note: "La recensione non è stata pubblicata perché risulta scritta da una persona legata al professionista. Le recensioni devono venire da clienti che hanno avuto il lavoro.",
    };
  }
  if (review.reasons.includes("BOOKED_AFTER_APPOINTMENT") && text.length < SHORT_TEXT && review.photoCount === 0) {
    return {
      decision: "HIDE",
      reason: "Il lavoro è stato inserito quando l'orario era già passato e la recensione non racconta niente, senza foto: è un segnale forte di recensione inventata.",
      ground: FAKE_REVIEW_GROUND,
      note: "La recensione non è stata pubblicata perché non risulta legata a un lavoro fatto davvero tramite il sito.",
    };
  }
  if (review.reasons.length > 0 && review.reasons.every((r) => r === "NEW_CLIENT_DIRECT") && text.length >= DETAILED_TEXT && review.photoCount > 0) {
    return {
      decision: "PUBLISH",
      reason: "Il cliente è nuovo, ma il testo racconta il lavoro e ci sono le foto: sono i segni di un lavoro vero.",
      ground: null,
      note: null,
    };
  }
  return null;
}

/** Contestazione in banca: mandare le prove o no. */
export function bankDisputeRule(job: {
  bookingStatus: string;
  professionalCompleted: boolean;
  clientConfirmed: boolean;
  autoClosed: boolean;
  photoCount: number;
  issue: { status: string } | null;
  paidEurCents: number;
  refundedEurCents: number;
}): RuleAdvice | null {
  if (job.bookingStatus === "CANCELED") {
    return {
      decision: "DONT_CONTEST",
      reason: "Il lavoro risulta annullato: non c'è un lavoro fatto da dimostrare alla banca.",
      ground: null,
      note: "Non mandare le prove: il lavoro è annullato. La commissione della banca per la contestazione la paga il professionista.",
    };
  }
  if (job.paidEurCents > 0 && job.refundedEurCents >= job.paidEurCents) {
    return {
      decision: "DONT_CONTEST",
      reason: "Il cliente ha già avuto indietro tutto quello che aveva pagato.",
      ground: null,
      note: "Non mandare le prove: il pagamento è già rimborsato per intero.",
    };
  }
  if (job.issue?.status === "UPHELD") {
    return {
      decision: "DONT_CONTEST",
      reason: "Sul sito il problema segnalato dal cliente è stato accolto: il cliente ha ragione.",
      ground: null,
      note: "Non mandare le prove: abbiamo già dato ragione al cliente sul problema del lavoro.",
    };
  }
  const issueAgainst = job.issue !== null && job.issue.status !== "REJECTED" && job.issue.status !== "RESOLVED";
  if (job.professionalCompleted && (job.clientConfirmed || job.autoClosed) && !issueAgainst) {
    const photos = job.photoCount > 0 ? `, le ${job.photoCount === 1 ? "foto" : `${job.photoCount} foto`} del lavoro finito` : "";
    return {
      decision: "CONTEST",
      reason: job.clientConfirmed
        ? "Il lavoro risulta finito dal professionista e confermato dal cliente, senza problemi aperti: è stato fatto come concordato."
        : "Il lavoro risulta finito dal professionista e chiuso senza segnalazioni del cliente: è stato fatto come concordato.",
      ground: null,
      note: `Mandare alla banca il preventivo accettato, i messaggi della chat${photos} e la ${job.clientConfirmed ? "conferma di fine lavoro del cliente" : "chiusura del lavoro senza segnalazioni"}.`,
    };
  }
  return null;
}

/**
 * Rimborso chiesto: lo approvano le regole solo quando lo chiede il
 * professionista stesso (i soldi sono suoi) e l'importo non supera quello
 * pagato e non ancora rimborsato. Se lo chiede il cliente decide l'IA:
 * il motivo va letto (banco dei casi di soldi, 30/11/2026: casi 6 e 7).
 */
export function refundRule(refund: { byProfessional: boolean; amountEurCents: number; paidEurCents: number; refundedEurCents: number }): RuleAdvice | null {
  if (!refund.byProfessional || refund.amountEurCents <= 0) return null;
  if (refund.amountEurCents > refund.paidEurCents - refund.refundedEurCents) return null;
  return {
    decision: "REFUND_APPROVED",
    reason: "Il rimborso lo chiede il professionista stesso e non supera quanto pagato sul sito.",
    ground: null,
    note: "Rimborso approvato su richiesta del professionista, dal suo saldo.",
  };
}
