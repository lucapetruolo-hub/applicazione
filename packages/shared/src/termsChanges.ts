/**
 * Versioni dei Termini di Servizio (punto 12 dei Termini, Reg. UE 2019/1150
 * art. 3; collaudo del 29/10/2026, M-04; docs/changelog/2026-10-30-termini-privacy-obblighi.md).
 *
 * Per cambiare i Termini: aggiungere qui una voce in fondo, con la data in
 * cui la pubblichiamo e quella da cui vale, almeno TERMS_NOTICE_DAYS dopo
 * (lo controlla un test). Dal giorno di pubblicazione l'API manda a tutti
 * gli account l'avviso sul sito e per email (`TermsNoticeService`), una
 * volta sola per versione; la pagina /termini mostra il riquadro e la
 * cronologia. `notify: false` solo per le versioni di prima del lancio.
 */
export type TermsChange = {
  /** Uguale a `publishedAt`, unico. */
  version: string;
  /** AAAA-MM-GG */
  publishedAt: string;
  /** AAAA-MM-GG, da cui valgono. */
  effectiveAt: string;
  /** Cosa cambia, una riga per voce, per l'email e la pagina. */
  summary: string[];
  notify: boolean;
};

/** Preavviso minimo ai professionisti: 15 giorni (P2B art. 3 c. 2). */
export const TERMS_NOTICE_DAYS = 15;

export const TERMS_CHANGES: readonly TermsChange[] = [
  {
    version: "2026-10-30",
    publishedAt: "2026-10-30",
    effectiveAt: "2026-10-30",
    summary: [
      "Le modifiche ai termini si annunciano per email almeno 15 giorni prima.",
      "Nuove regole per i professionisti: ordine dei risultati, sospensione, dati e reclami.",
      "Nuovo punto sul diritto di recesso dei clienti.",
      "Un lavoro non andato bene si segnala entro 7 giorni e prima di confermarlo; dopo resta la chat con il professionista, senza rimborso.",
      "Per i professionisti nuovi al massimo 3.000 € di pagamenti online non ancora sbloccati.",
      "Il professionista può rispondere alle recensioni; il cliente può aggiornarne una dopo una segnalazione a lavoro chiuso.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    version: "2026-11-02",
    publishedAt: "2026-11-02",
    effectiveAt: "2026-11-02",
    summary: [
      "Ogni persona o impresa può avere un solo account professionista.",
      "I mesi gratuiti spettano una sola volta per persona o impresa, anche dopo aver chiuso un account.",
      "Le recensioni con segnali di possibile falsità le controlla una persona del nostro team prima di pubblicarle.",
      "La ricevuta del lavoro occasionale è un documento del professionista: la piattaforma la compila con i dati del lavoro, lui la controlla, la numera e la firma.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    version: "2026-11-03",
    publishedAt: "2026-11-03",
    effectiveAt: "2026-11-03",
    summary: [
      "Detto in chiaro che la piattaforma è un servizio di intermediazione e che l'abbonamento dei professionisti comprende gli strumenti per richieste, preventivi, agenda, promemoria e documenti.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Controllo pre-lancio dell'08/11/2026 (E4-02, E3-05, E4-03) e canale del professionista.
    version: "2026-11-08",
    publishedAt: "2026-11-08",
    effectiveAt: "2026-11-08",
    summary: [
      "Ordine dei risultati: chi non ha ancora completato la verifica dell'identità compare dopo chi l'ha completata; partendo dal problema, prima chi indica proprio quel lavoro tra i suoi servizi.",
      "La commissione di Stripe su una contestazione bancaria è a carico del professionista anche quando la banca gli dà ragione.",
      "Per i professionisti: i lavori dei clienti arrivati dal link personale non contano nei lavori compresi nell'abbonamento.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Acconto sul prezzo minimo (Luca, docs/changelog/2026-11-18-importo-acconto.md) e bacheca
    // "Lavori cercati" (docs/changelog/2026-11-18-bacheca-cliente.md): stesso giorno, una versione sola.
    version: "2026-11-18",
    publishedAt: "2026-11-18",
    effectiveAt: "2026-11-18",
    summary: [
      "La percentuale dell'acconto online si calcola sul prezzo minimo del preventivo, non più sul massimo.",
      "Le richieste rimaste senza preventivi possono comparire, senza dati personali, nella pagina pubblica \"Lavori cercati\": il cliente le può togliere quando vuole.",
      "Dalla pagina \"Lavori cercati\" un professionista risponde solo alle richieste del suo mestiere entro 100 km; al massimo 5 preventivi per richiesta.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Spostare la data e lavoro terminato in anticipo (Luca, docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md)
    // e correzioni del punto 5 (docs/changelog/2026-11-19-revisione-termini-e-video.md);
    // richieste inoltrate in "Lavori cercati" (docs/changelog/2026-11-19-inoltrate-in-lavori-cercati.md).
    version: "2026-11-19",
    publishedAt: "2026-11-19",
    effectiveAt: "2026-11-19",
    summary: [
      "Dopo l'accettazione anche il professionista può proporre un'altra data, e si può spostare una sola visita di un lavoro ricorrente: finché l'altro non accetta resta la data fissata, e senza risposta prima dell'appuntamento la proposta scade.",
      "Se è il professionista a chiedere per primo di spostare l'appuntamento, finché la proposta aspetta risposta il cliente può annullare senza perdere l'acconto.",
      "Prima del giorno fissato il lavoro si chiude solo dopo che il cliente ha confermato che è già finito.",
      "Correzioni al punto 5: l'acconto online si calcola sul prezzo minimo anche dove era rimasto scritto il massimo; se il cliente annulla dentro il preavviso e il preventivo lo prevede, l'acconto pagato online non è rimborsabile, come il cliente vede già prima di accettare.",
      "Una richiesta a un professionista scelto, se il cliente lascia acceso \"Poi in Lavori cercati\", può comparire nella pagina \"Lavori cercati\" quando nessuno ha mandato un preventivo neanche dopo l'inoltro.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Passaggio a un livello superiore a prezzo intero con un mese nuovo da quel giorno
    // (decisione di Luca, docs/changelog/2026-11-25-passaggio-di-livello.md).
    version: "2026-11-25",
    publishedAt: "2026-11-25",
    effectiveAt: "2026-11-25",
    summary: [
      "Passando a un livello superiore con un abbonamento a pagamento si paga subito il prezzo mensile intero del nuovo livello, senza la quota di 10 € e senza riduzioni per i giorni rimasti: da quel giorno parte un nuovo mese e i lavori compresi ripartono da zero.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Risposte del commercialista (docs/changelog/2026-11-26-recesso-abbonamento.md e
    // 2026-11-26-ritenuta-cliente-azienda.md).
    version: "2026-11-26",
    publishedAt: "2026-11-26",
    effectiveAt: "2026-11-26",
    summary: [
      "Chi lavora senza partita IVA vede i prezzi dell'abbonamento con l'IVA inclusa e può recedere entro 14 giorni dal primo pagamento di un livello, con il rimborso di quanto pagato meno la parte già usata.",
      "Se il professionista lavora senza partita IVA e il cliente è un'impresa che trattiene la ritenuta d'acconto, online si paga al massimo l'80% del preventivo e il resto si regola di persona.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Pulsante di recesso, art. 54-bis del Codice del consumo (docs/changelog/2026-12-02-recesso-54-bis.md),
    // e tempi delle segnalazioni (docs/changelog/2026-12-02-tempi-segnalazioni.md).
    version: "2026-12-02",
    publishedAt: "2026-12-02",
    effectiveAt: "2026-12-02",
    summary: [
      "Sulle segnalazioni decidiamo entro 2 giorni lavorativi, e una scadenza che cade tra le 21 e le 8 si sposta alle 9 del mattino.",
      "Il nostro team può chiedere informazioni anche al cliente: se non risponde entro 72 ore, decide con quello che ha.",
      "Il recesso dall'abbonamento di chi lavora senza partita IVA si fa con \"Recedi dal contratto qui\" nella pagina Abbonamento: vale subito, l'abbonamento si chiude e il rimborso arriva entro 14 giorni.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Perdite a carico di Stripe e tetto tolto (docs/changelog/2026-12-03-perdite-a-stripe-senza-tetto.md).
    version: "2026-12-03",
    publishedAt: "2026-12-03",
    effectiveAt: "2026-12-03",
    summary: ["Non c'è più un limite agli importi che un professionista nuovo può chiedere online: né i 2.000 € per lavoro né i 3.000 € non ancora sbloccati."],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Migliorie sui tempi delle segnalazioni (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
    version: "2026-12-10",
    publishedAt: "2026-12-10",
    effectiveAt: "2026-12-10",
    summary: [
      "Il ricorso del professionista si decide entro 5 giorni lavorativi, e le nostre scadenze non cadono mai in un giorno festivo.",
      "Finché una segnalazione è aperta il professionista non può annullare il lavoro, e il saldo online si addebita 24 ore dopo la sua chiusura.",
      "Con una contestazione in banca aperta sul pagamento decide la banca: la piattaforma non manda rimborsi finché non ha deciso.",
      "Se il cliente chiude l'account mentre la chat della segnalazione è aperta, per i lavori pagati online la segnalazione passa al nostro team.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Tre frasi che i siti simili hanno e a noi mancavano (docs/changelog/2026-12-16-imparato-dai-siti-simili.md).
    version: "2026-12-16",
    publishedAt: "2026-12-16",
    effectiveAt: "2026-12-16",
    summary: [
      "È vietato offrire o chiedere soldi, sconti o regali in cambio di una recensione, e impedire a un cliente di lasciarla.",
      "Il bollino \"Verificato\" indica solo che l'identità del professionista è stata controllata: non è una garanzia sul suo lavoro.",
      "Il professionista lavora in autonomia: usare la piattaforma non crea un rapporto di lavoro, di agenzia o di collaborazione.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Babysitter e Dogsitter (docs/changelog/2026-12-17-babysitter-casellario-in-regola.md e
    // 2026-12-17-segnala-un-fatto-grave.md, 2026-12-17-mestieri-di-cura-incontro-emergenze.md, stesso giorno e prima del lancio: una sola versione).
    version: "2026-12-17",
    publishedAt: "2026-12-17",
    effectiveAt: "2026-12-17",
    summary: [
      "Nuovo punto 14 per Babysitter e Dogsitter: il bollino Verificato vuol dire solo identità controllata, non precedenti penali; scelta, istruzioni e sorveglianza restano del cliente.",
      "Il certificato del casellario la babysitter lo dichiara sul profilo e lo mostra al primo incontro; quando lavora per una famiglia in modo stabile, il datore di lavoro è la famiglia.",
      "Il proprietario garantisce microchip e vaccini e avvisa se l'animale è aggressivo (lo dichiara con una casella nella richiesta); niente animali pericolosi; regole per l'animale non ripreso; la pensione per cani solo con le autorizzazioni di Comune e ASL; dopo l'accettazione il proprietario può scrivere chi chiamare in emergenza e il veterinario.",
      "Incontro di conoscenza per Babysitter e Dogsitter: se il cliente lo chiede è gratis, chi manda il preventivo lo accetta, e se dopo l'incontro il cliente non va avanti annulla senza costi e riceve indietro l'acconto.",
      "Nuovo \"Segnala un fatto grave\" (punto 6): prima il 112, poi lo esaminiamo entro 24 ore; se segnala il cliente, il professionista non riceve richieste nuove fino alla decisione, al massimo per 7 giorni. Per Babysitter e Dogsitter la segnalazione di un lavoro non andato bene non richiede foto.",
      "Ordine dei risultati: al posto della valutazione media conta il punteggio delle recensioni, una media delle stelle in cui poche recensioni pesano meno di tante (ogni profilo parte come se avesse 5 recensioni da 4 stelle).",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Contatto di emergenza anche per la babysitter, spese del veterinario (docs/changelog/2026-12-20-emergenze-babysitter.md).
    version: "2026-12-20",
    publishedAt: "2026-12-20",
    effectiveAt: "2026-12-20",
    summary: [
      "Babysitter e Dogsitter: dopo l'accettazione il cliente può scrivere chi chiamare in emergenza se lui non risponde (prima solo nel Dogsitter).",
      "Dogsitter: se il professionista anticipa le spese del veterinario, il proprietario gliele restituisce.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Da quando partono i 7 giorni per segnalare, con le parole delle altre pagine (docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
    version: "2026-12-21",
    publishedAt: "2026-12-21",
    effectiveAt: "2026-12-21",
    summary: [
      "Punto 6, scritto più chiaro: i 7 giorni per segnalare un lavoro non andato bene partono da quando il professionista lo ha segnato come terminato, o dalla fine dell'appuntamento se viene dopo. La regola non cambia.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // Le stesse parole delle altre pagine, la regola non cambia (docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
    version: "2026-12-22",
    publishedAt: "2026-12-22",
    effectiveAt: "2026-12-22",
    summary: [
      "Punto 5, solo parole più chiare: \"prezzo più basso del preventivo\" al posto di \"prezzo minimo\" e \"segna il lavoro come terminato\" al posto di \"chiude il lavoro\", come nelle altre pagine. La regola non cambia.",
      "Punto 6: dopo una segnalazione chiusa il saldo rimasto si addebita sulla carta solo se l'importo finale non supera il massimo del preventivo, come al punto 5; sopra il massimo lo paga il cliente.",
      // Il sito lo faceva già, i Termini non lo dicevano (docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md).
      "Punto 5: scritto che, se l'importo finale supera il prezzo più basso del preventivo, il saldo si addebita non prima di 48 ore da quando il cliente lo riceve, e che in quel tempo può segnalare un problema e fermare l'addebito. Il sito lo faceva già.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
  {
    // docs/changelog/2026-12-23-misure-confermate-da-una-persona.md
    version: "2026-12-23",
    publishedAt: "2026-12-23",
    effectiveAt: "2026-12-23",
    summary: [
      "Punto 6: le conseguenze di una segnalazione accolta (avvertimento, profilo più in basso, niente nuove richieste) non scattano più da sole. Le conferma una persona del nostro team, che può non applicarle.",
      // docs/changelog/2026-12-23-clausole-da-approvare.md
      "Punto 4: chi lavora con partita IVA o come azienda approva a parte i punti 2, 4, 5, 6, 9 e 10, con un codice ricevuto per email, prima di mandare un preventivo nuovo.",
      "Punto 5: scritto l'importo della commissione che Stripe applica al professionista su ogni contestazione bancaria, oggi 20 €.",
      // docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md
      "Punti 5 e 11: nei 14 giorni dall'accettazione il cliente che annulla riprende sempre l'acconto. Dopo, se annulla tardi e il preventivo lo prevede, al professionista resta al massimo il 30% del prezzo.",
      "Punto 11: il recesso vale anche per i lavori urgenti; non vale per le babysitter e per i traslochi con una data fissata.",
      // docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md
      "Punto 11: se il lavoro inizia prima dei 14 giorni, il cliente lo chiede con una casella. Prima di accettare vede i contatti di chi esegue il lavoro. Aggiunto il modulo per ripensarci.",
      // docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md
      "Punto 11: per ripensarci c'è il pulsante \"Recedi dal contratto qui\", con la ricevuta per email. Vale anche a lavoro iniziato: si paga solo la parte già fatta.",
      // docs/changelog/2026-12-23-testi-chiesti-dal-legale.md
      "Punto 6: confermando accetti il lavoro come lo vedi, e restano i diritti per i difetti nascosti. I difetti si segnalano al professionista per iscritto appena si scoprono. Con una contestazione in banca aperta sospendiamo la nostra decisione.",
      "Punto 10: scritto quali lavori di traslochi e sgomberi può offrire chi lavora senza partita IVA, e che per sgomberi e smaltimento serve il numero dell'Albo gestori ambientali.",
    ],
    // Prima del lancio: nessun avviso agli account di prova.
    notify: false,
  },
];

export function findTermsChange(version: string): TermsChange | undefined {
  return TERMS_CHANGES.find((change) => change.version === version);
}

/** L'ultima versione da annunciare già pubblicata a `today` (AAAA-MM-GG), se c'è. */
export function termsChangeToAnnounce(today: string, changes: readonly TermsChange[] = TERMS_CHANGES): TermsChange | null {
  const published = changes.filter((change) => change.notify && change.publishedAt <= today);
  return published.at(-1) ?? null;
}

/** Versione dei Termini in vigore a `today` (AAAA-MM-GG): salvata con l'accettazione di un preventivo. */
export function termsVersionInForce(today: string, changes: readonly TermsChange[] = TERMS_CHANGES): string | null {
  return changes.filter((change) => change.effectiveAt <= today).at(-1)?.version ?? null;
}

/** Data in italiano, "15 novembre 2026". */
export function formatTermsDate(isoDay: string): string {
  return new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
}
