/**
 * Fornitore della verifica di documento e selfie (docs/CHANGELOG.md §253).
 * Oggi Didit; per cambiarlo (es. Stripe Identity) basta un'altra classe con
 * questa forma, scelta in `identityProviderFromEnv`. Il resto del sito parla
 * solo con questa interfaccia.
 */

/** Dati letti dal documento: usati solo per il confronto, mai salvati. */
export type DocumentPerson = {
  firstName: string | null;
  lastName: string | null;
  /** AAAA-MM-GG */
  dateOfBirth: string | null;
  /** Numero personale stampato sul documento: sulla CIE è il codice fiscale. */
  personalNumber: string | null;
  /** Numero del documento: si salva solo la sua impronta, per trovare lo stesso documento su più account. */
  documentNumber?: string | null;
  /** Scadenza letta (AAAA-MM-GG), solo da mostrare all'admin. */
  expiresAt?: string | null;
};

export type IdentityDecision = {
  /** Stato grezzo del fornitore, per l'admin. */
  providerStatus: string;
  outcome: "IN_PROGRESS" | "PROCESSING" | "APPROVED" | "DECLINED" | "REVIEW" | "EXPIRED";
  person: DocumentPerson | null;
  /** Codici degli avvisi del fornitore (es. documento sfocato, volto diverso): spiegano un rifiuto nei log e nel registro azioni. */
  warnings: string[];
  /** Scadenza del documento (AAAA-MM-GG), l'unico dato del documento che si conserva (§338). */
  documentExpiresAt?: string | null;
  /** Motivo per il professionista ricavato dagli avvisi (documento scaduto, foto sfocata…), o null se non ce n'è uno preciso. */
  reason: string | null;
  /**
   * Motivo scritto da chi ha rifiutato a mano nella console del fornitore
   * (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md): lo legge il
   * professionista. null se il rifiuto è automatico o senza commento.
   */
  reviewerNote?: string | null;
};

/** Persona che ci aspettiamo sul documento, mandata al fornitore perché faccia anche lui il confronto. */
export type ExpectedDocumentPerson = { firstName: string | null; lastName: string | null; dateOfBirth: string | null };

export interface IdentityProvider {
  readonly name: string;
  /** Ambiente di prova del fornitore: i dati letti dal documento sono finti, il confronto con i dati fiscali si salta. */
  readonly sandbox: boolean;
  /** Pagina della console del fornitore dove l'admin vede il caso (null se non c'è un link diretto). */
  consoleUrl(sessionId: string): string | null;
  /** Si può chiedere il controllo a mano, senza confronto del volto (docs/changelog/2026-12-10-verifica-a-mano.md). */
  readonly manualAvailable: boolean;
  createSession(input: { reference: string; callbackUrl: string; expected?: ExpectedDocumentPerson; manualReview?: boolean }): Promise<{ sessionId: string; url: string }>;
  getDecision(sessionId: string): Promise<IdentityDecision>;
  /** Cosa non va nei flussi configurati (vuoto = tutto bene), per il controllo del sito. */
  checkWorkflows(): Promise<string[]>;
  /** Decisione presa in Admin: la scrive anche nel fornitore, con il motivo (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md). */
  updateStatus(sessionId: string, status: "Approved" | "Declined", comment: string): Promise<void>;
  /**
   * Cancella dal fornitore immagini, selfie e dati della sessione
   * (docs/changelog/2026-12-02-dati-didit-e-ia.md). `erasure` = richiesta
   * di cancellazione della persona (account chiuso): toglie anche
   * l'eventuale impronta del volto tenuta a parte. Una sessione già
   * cancellata non è un errore.
   */
  deleteSession(sessionId: string, erasure: boolean): Promise<void>;
  /** Firma del webhook valida: torna l'id della sessione, altrimenti null. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, now?: Date): string | null;
}

export class IdentityProviderError extends Error {}
