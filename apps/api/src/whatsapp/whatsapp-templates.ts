import {
  WHATSAPP_NAME_MAX,
  whatsappParam,
  type WhatsAppMessageType,
} from "@professionisti/shared";

/**
 * Modelli dei messaggi WhatsApp da far approvare a Meta (WhatsApp Manager →
 * Modelli di messaggio), lingua "it". I testi qui sotto sono quelli da
 * incollare: un modello approvato non si cambia senza una nuova
 * approvazione, quindi nome, categoria, testo e pulsanti devono restare
 * uguali a questo file (istruzioni in docs/whatsapp-modelli.md).
 *
 * Regole di Meta rispettate: niente variabili all'inizio o alla fine del
 * testo, nessuna promozione (categoria "utility": un aggiornamento su un
 * appuntamento già preso), piè di pagina di massimo 60 caratteri.
 *
 * Il giorno si scrive sempre per intero ("giovedì 5 novembre"), mai
 * "domani": un promemoria trattenuto dalle ore di silenzio può arrivare la
 * mattina stessa dell'appuntamento.
 */
export const WHATSAPP_FOOTER =
  "Messaggio automatico, le risposte non vengono lette";

/** Testo del pulsante di risposta rapida che spegne i promemoria. */
export const WHATSAPP_STOP_BUTTON = "Non ricevere più";

/** Pulsanti del promemoria al cliente (Luca, 29/10/2026): la risposta avvisa il professionista. */
export const CLIENT_REPLY_BUTTONS = {
  confirm: "Ci sarò",
  cantCome: "Non posso più",
} as const;

/** Piè di pagina dei messaggi con i pulsanti di risposta. */
export const WHATSAPP_REPLY_FOOTER =
  "Messaggio automatico: rispondi con i pulsanti";

export type WhatsAppTemplateDefinition = {
  name: string;
  category: "utility" | "authentication";
  body: string;
  /** Esempio dei parametri per la richiesta di approvazione a Meta. */
  example: string[];
  /** Pulsante "Apri": testo e indirizzo (dominio del sito + parte variabile). */
  urlButton?: { text: string; exampleSuffix: string };
  /**
   * Pulsanti di risposta rapida, per primi: con più di tre pulsanti WhatsApp
   * ne mostra due e mette gli altri sotto "Vedi tutte le opzioni". Poi "Non
   * ricevere più" e per ultimo "Apri".
   */
  replyButtons?: readonly string[];
  stopButton: boolean;
  footer: string | null;
};

const AGENDA_BUTTON = {
  text: "Apri l'agenda",
  exampleSuffix: "dashboard/agenda",
};
const EXAMPLE_DAY = "giovedì 5 novembre";
const EXAMPLE_JOBS = [
  ["08:30", "Perdita sotto il lavandino · a domicilio a Latina"],
  ["11:00", "Sostituzione rubinetto · a domicilio a Sabaudia"],
  ["15:00", "Controllo caldaia · online"],
] as const;
const DAY_END =
  "\n\nIndirizzi e contatti dei clienti sono nella tua agenda. Buon lavoro!";

/** Righe dei lavori: "• *{{n}}* · {{n+1}}" (ora in grassetto), dalla variabile `from`. */
function jobLines(count: number, from: number): string {
  return Array.from(
    { length: count },
    (_, i) => `• *{{${from + i * 2}}}* · {{${from + i * 2 + 1}}}`,
  ).join("\n");
}

/**
 * Riepilogo della sera al professionista (Luca, 28/10/2026): "*I tuoi 3
 * lavori di giovedì 5 novembre*" e un lavoro per riga con l'ora in
 * grassetto, poi cosa e dove. Un modello per 1, 2 e 3 lavori e uno per 4 o
 * più (i primi tre e "e altri N"): Meta non accetta variabili vuote né a
 * capo dentro una variabile. Si paga a messaggio, non a caratteri.
 */
export const PROFESSIONAL_DAY_TEMPLATES: readonly WhatsAppTemplateDefinition[] =
  [
    {
      name: "riepilogo_lavori_1",
      category: "utility",
      body: `*Il tuo lavoro di {{1}}*\n\n${jobLines(1, 2)}\n\nIndirizzo e contatti del cliente sono nella tua agenda. Buon lavoro!`,
      example: [EXAMPLE_DAY, ...EXAMPLE_JOBS[0]],
      urlButton: AGENDA_BUTTON,
      stopButton: true,
      footer: WHATSAPP_FOOTER,
    },
    {
      name: "riepilogo_lavori_2",
      category: "utility",
      body: `*I tuoi 2 lavori di {{1}}*\n\n${jobLines(2, 2)}${DAY_END}`,
      example: [EXAMPLE_DAY, ...EXAMPLE_JOBS[0], ...EXAMPLE_JOBS[1]],
      urlButton: AGENDA_BUTTON,
      stopButton: true,
      footer: WHATSAPP_FOOTER,
    },
    {
      name: "riepilogo_lavori_3",
      category: "utility",
      body: `*I tuoi 3 lavori di {{1}}*\n\n${jobLines(3, 2)}${DAY_END}`,
      example: [EXAMPLE_DAY, ...EXAMPLE_JOBS.flat()],
      urlButton: AGENDA_BUTTON,
      stopButton: true,
      footer: WHATSAPP_FOOTER,
    },
    {
      name: "riepilogo_lavori_piu",
      category: "utility",
      body: `*I tuoi {{1}} lavori di {{2}}*\n\n${jobLines(3, 3)}\n…e {{9}}.${DAY_END}`,
      example: ["5", EXAMPLE_DAY, ...EXAMPLE_JOBS.flat(), "altri 2 lavori"],
      urlButton: AGENDA_BUTTON,
      stopButton: true,
      footer: WHATSAPP_FOOTER,
    },
  ];

// "Non posso più" non annulla: lo dice il messaggio stesso, come l'email del
// giorno prima (prova alla cieca del 17/12, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
const CLIENT_REMINDER_END =
  "\n\nCi sarai? Rispondi con un pulsante qui sotto: «Non posso più» avvisa il professionista ma non annulla: l'appuntamento resta finché non proponi un'altra data o lo annulli dalla richiesta. «Non ricevere più» ferma tutti i nostri messaggi WhatsApp, non le email.";
const REQUEST_BUTTON = {
  text: "Apri la richiesta",
  exampleSuffix: "le-mie-richieste?open=esempio",
};

/**
 * Promemoria al cliente (Luca, 29/10/2026): data e ora in grassetto e i
 * pulsanti "Ci sarò" e "Non posso più". Con un acconto che resta al
 * professionista se si annulla tardi parte prima del preavviso e dice fino
 * a quando si può annullare riavendolo (`depositDeadline`).
 */
export const CLIENT_REMINDER_TEMPLATES = {
  standard: {
    name: "promemoria_appuntamento_cliente",
    category: "utility",
    body: `*Promemoria: {{1}}*\n\nHai l'appuntamento con {{2}}. Indirizzo e dettagli sono nella tua richiesta.${CLIENT_REMINDER_END}`,
    example: ["giovedì 5 novembre alle 10:30", "Rossi Idraulica"],
    urlButton: REQUEST_BUTTON,
    replyButtons: [CLIENT_REPLY_BUTTONS.confirm, CLIENT_REPLY_BUTTONS.cantCome],
    stopButton: true,
    footer: WHATSAPP_REPLY_FOOTER,
  },
  depositDeadline: {
    name: "promemoria_appuntamento_acconto",
    category: "utility",
    body: `*Promemoria: {{1}}*\n\nHai l'appuntamento con {{2}}. Se non puoi più esserci, annulla dalla tua richiesta entro {{3}}: così l'acconto ti torna indietro.${CLIENT_REMINDER_END}`,
    example: [
      "giovedì 5 novembre alle 10:30",
      "Rossi Idraulica",
      "martedì 3 novembre alle 10:30",
    ],
    urlButton: REQUEST_BUTTON,
    replyButtons: [CLIENT_REPLY_BUTTONS.confirm, CLIENT_REPLY_BUTTONS.cantCome],
    stopButton: true,
    footer: WHATSAPP_REPLY_FOOTER,
  },
} satisfies Record<string, WhatsAppTemplateDefinition>;

const CANCELED_BUTTON = {
  text: "Vedi i dettagli",
  exampleSuffix: "le-mie-richieste?open=esempio",
};
/**
 * Appuntamento annullato. Al cliente che aveva pagato online, quando annulla
 * il professionista, il messaggio dice subito che i soldi tornano (`refund`):
 * prima c'era solo "Trovi i dettagli sul sito" e la prima domanda di chi
 * legge è che fine fa l'acconto. Stesso tipo e stesso invio, un modello in
 * più da far approvare a Meta (Luca, 22/12/2026,
 * docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
 */
export const BOOKING_CANCELED_TEMPLATES: Record<
  "standard" | "refund" | "skip",
  WhatsAppTemplateDefinition
> = {
  // Visita saltata di un lavoro ricorrente: "il lavoro è stato annullato" faceva credere annullate anche le altre
  // visite. Stesso tipo e stesso invio, un modello in più da far approvare a Meta, con le parole dell'email
  // "Questa volta la visita salta" (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
  // {{2}} è sempre chi l'ha saltata: l'avviso parte solo verso l'altro (prova alla cieca: "chi ha deciso?";
  // "l'ha saltata" da solo sembrava "non si è presentata", da qui "ha avvisato che la salta").
  skip: {
    name: "visita_saltata",
    category: "utility",
    body: "Questa volta la visita di {{1}} non si fa: {{2}} ha avvisato che la salta. Le altre visite restano in programma, non devi fare nulla. Trovi i dettagli sul sito.",
    example: ["giovedì 5 novembre alle 10:30", "Rossi Idraulica"],
    urlButton: CANCELED_BUTTON,
    stopButton: true,
    footer: WHATSAPP_FOOTER,
  },
  standard: {
    name: "appuntamento_annullato",
    category: "utility",
    // "Il lavoro", come email e campanella: "l'appuntamento annullato" lasciava il dubbio "solo quel giorno o tutto?"
    // (prova alla cieca e Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
    body: "Il lavoro di {{1}} con {{2}} è stato annullato. Trovi i dettagli sul sito.",
    example: ["giovedì 5 novembre alle 10:30", "Rossi Idraulica"],
    urlButton: CANCELED_BUTTON,
    stopButton: true,
    footer: WHATSAPP_FOOTER,
  },
  refund: {
    name: "appuntamento_annullato_acconto",
    category: "utility",
    // Chi ha annullato e la cifra: senza, alla prova alla cieca "è stato annullato" lasciava il dubbio
    // "da me per sbaglio?" e un messaggio sui soldi senza cifra sembrava una truffa.
    body: "Il lavoro di {{1}} è stato annullato da {{2}}. I {{3}} che avevi pagato online ti tornano per intero sulla carta: non devi fare nulla. Trovi i dettagli sul sito.",
    example: ["giovedì 5 novembre alle 10:30", "Rossi Idraulica", "24 €"],
    urlButton: CANCELED_BUTTON,
    stopButton: true,
    footer: WHATSAPP_FOOTER,
  },
};

export const WHATSAPP_TEMPLATES: Record<
  WhatsAppMessageType,
  WhatsAppTemplateDefinition
> = {
  BOOKING_REMINDER_CLIENT: CLIENT_REMINDER_TEMPLATES.standard,
  BOOKING_REMINDER_PROFESSIONAL: PROFESSIONAL_DAY_TEMPLATES[0]!,
  PROFESSIONAL_ON_THE_WAY: {
    name: "professionista_in_arrivo",
    category: "utility",
    body: "Sta arrivando {{1}} per l'appuntamento di oggi alle {{2}}. A tra poco.",
    example: ["Rossi Idraulica", "10:30"],
    urlButton: {
      text: "Apri la richiesta",
      exampleSuffix: "le-mie-richieste?open=esempio",
    },
    stopButton: true,
    footer: WHATSAPP_FOOTER,
  },
  BOOKING_CANCELED: BOOKING_CANCELED_TEMPLATES.standard,
  // Modello di autenticazione: il testo lo scrive Meta ("<codice> è il tuo
  // codice di verifica.") con l'avviso di non condividerlo, la scadenza di
  // 10 minuti e il pulsante "Copia codice". Qui solo per l'anteprima.
  PHONE_VERIFICATION_CODE: {
    name: "codice_verifica_numero",
    category: "authentication",
    body: "{{1}} è il tuo codice di verifica. Per la tua sicurezza, non condividerlo. Scade tra 10 minuti.",
    example: ["493027"],
    stopButton: false,
    footer: null,
  },
};

export const WHATSAPP_LANGUAGE = "it";

/** Posizione del pulsante "Apri" nel modello: primo, o dopo le risposte rapide. */
export function urlButtonIndex(template: WhatsAppTemplateDefinition): number {
  return template.replyButtons
    ? template.replyButtons.length + (template.stopButton ? 1 : 0)
    : 0;
}

/** Il testo che leggerà chi riceve, con i parametri al loro posto (anteprima, test, registro). */
export function renderWhatsAppText(
  type: WhatsAppMessageType,
  params: string[],
): string {
  return renderTemplateText(WHATSAPP_TEMPLATES[type], params);
}

/** Nome di un'attività o di una persona nei messaggi: al massimo 30 caratteri. */
export function whatsappName(value: string | null | undefined): string {
  return whatsappParam(value, WHATSAPP_NAME_MAX);
}

const TIME = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  hour: "2-digit",
  minute: "2-digit",
});
const DAY_TIME = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** "10:30" da un orario di parete (CLAUDE.md, docs/CHANGELOG.md §287). */
export function whatsappTime(scheduledAt: Date): string {
  return TIME.format(scheduledAt);
}

/** "giovedì 5 novembre". */
export function whatsappDay(scheduledAt: Date): string {
  return DAY_TIME.format(scheduledAt);
}

/** Un lavoro nel riepilogo della sera. */
export type ProfessionalDayJob = {
  scheduledAt: Date;
  /** La prima riga della descrizione senza contatti, o il mestiere. */
  what: string | null;
  /** Il comune del lavoro, o "online". */
  where: string | null;
};

const HOME_PREFIX = "a domicilio a ";

/**
 * Dove si fa un lavoro del riepilogo: "a domicilio a Latina", "online" o, per
 * le prenotazioni senza tipo, solo il comune
 * (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
 */
export function whatsappJobWhere(
  serviceMode: string | null | undefined,
  city: string | null | undefined,
): string | null {
  if (serviceMode === "ONLINE") return "online";
  const town = city?.trim() || null;
  if (serviceMode === "HOME") return town ? `${HOME_PREFIX}${town}` : "a domicilio";
  return town;
}

/** Le due variabili di un lavoro: l'ora ("08:30") e "Perdita sotto il lavandino · a domicilio a Latina". */
export function professionalDayJobParams(
  job: ProfessionalDayJob,
): [string, string] {
  const detail = [
    job.what?.trim() ? whatsappParam(job.what, 40) : null,
    // Il comune resta entro la misura dei nomi anche dopo "a domicilio a ".
    job.where?.trim() ? whatsappParam(job.where, WHATSAPP_NAME_MAX + HOME_PREFIX.length) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return [whatsappTime(job.scheduledAt), detail || "dettagli nell'agenda"];
}

/** Il modello giusto per il numero di lavori e le sue variabili. */
export function professionalDayMessage(jobs: ProfessionalDayJob[]): {
  template: WhatsAppTemplateDefinition;
  bodyParams: string[];
} {
  const day = whatsappDay(jobs[0]!.scheduledAt);
  const lines = jobs.slice(0, 3).flatMap(professionalDayJobParams);
  if (jobs.length <= 3)
    return {
      template: PROFESSIONAL_DAY_TEMPLATES[jobs.length - 1]!,
      bodyParams: [day, ...lines],
    };
  const others = jobs.length - 3;
  return {
    template: PROFESSIONAL_DAY_TEMPLATES[3]!,
    bodyParams: [
      String(jobs.length),
      day,
      ...lines,
      others === 1 ? "un altro lavoro" : `altri ${others} lavori`,
    ],
  };
}

/** Testo di un modello con le sue variabili, come lo vede chi lo riceve. */
export function renderTemplateText(
  template: WhatsAppTemplateDefinition,
  params: string[],
): string {
  return template.body.replace(
    /\{\{(\d+)\}\}/g,
    (_, n: string) => params[Number(n) - 1] ?? "",
  );
}

/** "giovedì 5 novembre alle 10:30". */
export function whatsappDayTime(scheduledAt: Date): string {
  return `${DAY_TIME.format(scheduledAt)} alle ${TIME.format(scheduledAt)}`;
}
