// Cosa vuol dire ogni badge del professionista, mostrato passando sopra il
// badge, toccandolo o raggiungendolo da tastiera (BadgeInfo). Ogni frase
// dice solo quello che il sito controlla davvero, con le parole scelte
// dall'utente (docs/CHANGELOG.md §338):
// - "Verificato": documento e selfie approvati da Didit e intestati alla
//   persona dei dati fiscali (identity-verification.service.ts,
//   `matchDocumentToFiscal`), per un'azienda il legale rappresentante.
// - "Sponsorizzato": boost a pagamento attivo, che alza il profilo nei
//   risultati (ranking boost → voto → recensioni).
// - "Nuovo profilo": iscritto da meno di 30 giorni (new-profile.util.ts).
// - "Assicurazione RC": solo dichiarata, nessun controllo.
// - "Privato" / "Partita IVA" / "Azienda": tipo scelto all'iscrizione e
//   confermato dai dati fiscali (`professionalKindOf`); per un privato i
//   diritti del consumatore non si applicano (Codice del consumo art. 49-bis).
// - "Lavoro fatto tramite il sito" (collaudo O-03, prima "Lavoro confermato"): recensione possibile solo dopo che il cliente ha
//   confermato la fine del lavoro (reviews.service.ts).
export type BadgeInfoKey = "verified" | "stripeVerified" | "boosted" | "newProfile" | "liabilityInsurance" | "confirmedJob" | "kindPrivate" | "kindVat" | "kindBusiness";

export const BADGE_INFO: Record<BadgeInfoKey, { title: string; text: string; note?: string }> = {
  verified: {
    title: "Verificato",
    text: "Ha confermato la sua identità.",
    note: "Non è una garanzia sulla qualità del lavoro.",
  },
  stripeVerified: {
    // Prima "Identità verificata da Stripe": sembrava una garanzia di Stripe
    // per il cliente (collaudo del 29/10/2026, M-14; scelta di Luca il 30/10).
    // Poi "Pagamenti online attivi", accorciato in "Paga online" (Luca,
    // docs/changelog/2026-11-04-prezzi-e-foto-profilo.md). Poi "Pagamenti
    // online": "Paga online" sembrava "si paga solo online" (Luca,
    // docs/changelog/2026-11-06-filtro-pagamenti-online.md).
    title: "Pagamenti online",
    // "I soldi restano fermi fino alla tua conferma": scelta di Luca del 17/12/2026
    // (docs/changelog/2026-12-17-pagamento-protetto.md); con i 7 giorni, come nelle altre
    // scritte (docs/changelog/2026-12-17-pagamento-protetto-limiti.md).
    text: "Puoi pagare online con carta: il professionista riceve i soldi solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi. Stripe, il servizio dei pagamenti, ha controllato i dati del professionista per farlo incassare.",
    note: "Non è una garanzia sulla qualità del lavoro.",
  },
  boosted: {
    title: "Sponsorizzato",
    text: "Pacchetto di visibilità a pagamento.",
  },
  newProfile: {
    // Prima "Nuovo profilo": accanto a "3 lavori terminati" non tornava (punto 13,
    // docs/changelog/2026-11-08-prova-persone-simulate.md).
    title: "Da poco sul sito",
    text: "Sul sito da meno di 30 giorni.",
  },
  liabilityInsurance: {
    title: "Assicurazione RC dichiarata",
    text: "Il professionista dichiara di possedere un'assicurazione per i danni causati durante il lavoro.",
  },
  confirmedJob: {
    title: "Lavoro fatto tramite il sito",
    text: "Recensione di un cliente che ha prenotato il lavoro sul sito.",
  },
  kindPrivate: {
    title: "Privato",
    text: "Lavora in modo occasionale, senza partita IVA.",
    note: "Non valgono i diritti del consumatore, come quello di ripensarci (recesso) entro 14 giorni.",
  },
  kindVat: {
    title: "Partita IVA",
    // Detto con quello che conta per il cliente (punto 12,
    // docs/changelog/2026-11-08-prova-persone-simulate.md).
    text: "Può farti la fattura: lavora in proprio con partita IVA.",
  },
  kindBusiness: {
    title: "Azienda",
    text: "Impresa con partita IVA.",
  },
};
