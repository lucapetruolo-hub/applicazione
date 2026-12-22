import { z } from "zod";
import "./zod";
import { professionalEntityTypes, type ProfessionalEntityTypeValue } from "./schemas";

/** "Togli verifica" dall'area admin: il motivo arriva al professionista. */
export const unverifyProfessionalSchema = z.object({
  note: z.string().trim().min(3, "Scrivi il motivo.").max(500),
});
export type UnverifyProfessionalInput = z.infer<typeof unverifyProfessionalSchema>;

/**
 * Decisione sul controllo a mano presa in /admin/verifiche
 * (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md): con
 * "Rifiuta" il motivo arriva al professionista, che rifà la verifica.
 */
export const identityManualDecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("APPROVE") }),
  z.object({ decision: z.literal("DECLINE"), reason: z.string().trim().min(10, "Scrivi il motivo: lo legge il professionista.").max(400) }),
]);
export type IdentityManualDecisionInput = z.infer<typeof identityManualDecisionSchema>;

/** Motivi pronti per "Rifiuta": si possono cambiare prima di mandarli. */
export const IDENTITY_DECLINE_REASONS: { label: string; text: string }[] = [
  { label: "Foto sfocata", text: "La foto del documento non si legge bene: rifalla con più luce e senza riflessi." },
  { label: "Documento scaduto", text: "Il documento è scaduto: rifai la verifica con un documento valido." },
  { label: "Dati diversi", text: "Nome o data di nascita sul documento non sono gli stessi dei tuoi dati fiscali: correggili o usa il documento giusto." },
  { label: "Persona diversa", text: "La persona nella foto non sembra quella del documento: rifai la foto tenendo il documento accanto al viso." },
  { label: "Documento già usato", text: "Questo documento è già usato da un altro account: scrivici dalla pagina Contatti se è un errore." },
];

/**
 * "Cambia tipo" in /admin/verifiche (migliorie del collaudo, gruppo 8): chi si
 * è iscritto col tipo sbagliato (es. una S.R.L. come privato). Il
 * professionista lo cambia anche da sé in Dati fiscali, con le regole di
 * entityTypeChange.ts; qui l'admin corregge senza quei blocchi, tranne Stripe.
 */
export const PROFESSIONAL_ENTITY_TYPES = professionalEntityTypes;
/** Stesse parole della registrazione e dei dati fiscali. */
export const PROFESSIONAL_ENTITY_TYPE_LABEL: Record<ProfessionalEntityTypeValue, string> = {
  PRIVATE_INDIVIDUAL: "Privato, senza Partita IVA",
  SOLE_PROPRIETOR: "Con Partita IVA",
  BUSINESS: "Azienda",
};
export const changeProfessionalEntityTypeSchema = z.object({
  entityType: z.enum(PROFESSIONAL_ENTITY_TYPES),
  note: z.string().trim().min(3, "Scrivi il motivo.").max(500),
});
export type ChangeProfessionalEntityTypeInput = z.infer<typeof changeProfessionalEntityTypeSchema>;

export type ProfessionalVerificationFilter = "pending" | "verified";

/** Riga dell'elenco in /admin/verifiche. */
export type ProfessionalVerificationRow = {
  professionalProfileId: string;
  userId: string;
  businessName: string;
  ownerName: string;
  email: string;
  phone: string | null;
  categoryLabel: string;
  city: string;
  createdAt: string;
  /** Partita IVA o codice fiscale inseriti nei dati fiscali, se compilati. */
  vatNumber: string | null;
  codiceFiscale: string | null;
  hasLiabilityInsurance: boolean;
  /** Tipo dei dati fiscali, o quello scelto all'iscrizione se non li ha ancora salvati. */
  entityType: ProfessionalEntityTypeValue | null;
  /** Ha già collegato Stripe: il tipo su Stripe non si cambia da qui. */
  stripeConnected: boolean;
  verified: boolean;
  /** Ha premuto "Richiedi la verifica" (docs/CHANGELOG.md §201). */
  verificationRequestedAt: string | null;
  verifiedAt: string | null;
  verifiedByName: string | null;
  verificationNote: string | null;
  /** Ultima verifica di documento e selfie (Didit, docs/CHANGELOG.md §253). */
  identity: {
    id: string;
    status: "STARTED" | "PROCESSING" | "APPROVED" | "NEEDS_REVIEW" | "DECLINED" | "EXPIRED";
    reason: string | null;
    provider: string;
    providerSessionId: string;
    updatedAt: string;
    /** Fatta con DIDIT_SANDBOX: dal lancio non tiene il badge (§338). */
    sandbox: boolean;
    /** Scadenza del documento letta dal fornitore, se c'è. */
    documentExpiresAt: string | null;
    /** Solo se approvata: fino a quando tiene il badge (scadenza del documento o 5 anni). */
    validUntil: string | null;
    /** Controllo a mano (docs/changelog/2026-12-10-verifica-a-mano.md): pagina della console dove si decide. */
    manualReview: boolean;
    consoleUrl: string | null;
    /**
     * Altri account con lo stesso documento (impronta del numero, mai il numero:
     * docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
     */
    sameDocumentAccounts: number;
    /** Gli altri account con lo stesso documento (al massimo 5), anche chiusi. */
    sameDocumentProfiles: { professionalProfileId: string; userId: string; businessName: string; closed: boolean }[];
    /** Esito positivo fermato perché il documento è già su un altro account: decide una persona. */
    duplicateHeld: boolean;
    /** Controllo a mano da decidere: entro quando (2 giorni lavorativi promessi al professionista). */
    decideBy: string | null;
  } | null;
  /** Verifiche di codice fiscale e partita IVA (VIES, Openapi). */
  taxIdChecks: { kind: "CODICE_FISCALE" | "PARTITA_IVA"; status: "PENDING" | "VALID" | "INVALID" | "REVIEW"; detail: string | null; officialName: string | null }[];
};

/** Una riga del confronto "scritto dal professionista" / "letto dal documento". */
export type IdentityDocumentCheckField = {
  label: string;
  written: string | null;
  document: string | null;
  /** null = non si può confrontare (manca uno dei due). */
  same: boolean | null;
};

/**
 * Confronto per il controllo a mano in /admin/verifiche
 * (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md): letto al
 * momento dal fornitore, mai salvato. Le foto non passano da nessuna IA: il
 * suggerimento nasce solo da dati e avvisi del fornitore.
 */
export type IdentityDocumentCheck = {
  /** Il fornitore ha letto i dati del documento. */
  readable: boolean;
  /** Verifica di prova: i dati del documento sono finti. */
  sandbox: boolean;
  fields: IdentityDocumentCheckField[];
  /** Avvisi del fornitore, in parole semplici. */
  warnings: string[];
  sameDocumentAccounts: number;
  suggestion: { tone: "ok" | "warn" | "danger"; text: string };
};
