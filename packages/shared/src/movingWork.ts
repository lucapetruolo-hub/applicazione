import { POPULAR_SERVICES, type ProfessionalCategorySlug } from "./categories";

/**
 * Chi può fare cosa in "Traslochi e sgomberi"
 * (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md, decisione di Luca
 * del 23/12/2026):
 * - portare via i rifiuti di altri richiede l'Albo gestori ambientali (art. 212
 *   c. 5 D.Lgs. 152/2006, art. 256 per le sanzioni), dove si iscrivono solo le
 *   imprese: serve partita IVA e il numero di iscrizione;
 * - portare cose di altri a pagamento richiede l'albo degli autotrasportatori
 *   (L. 298/1974, artt. 26 e 40): non può farlo chi lavora da privato;
 * - smontare, imballare e aiutare a caricare, senza trasporto, lo fanno tutti.
 * I numeri sono dichiarati dal professionista: il sito non li verifica.
 */
export const MOVING_CATEGORY: ProfessionalCategorySlug = "traslochi";

/** Lavori senza trasporto né rifiuti: gli unici per chi lavora da privato. */
export const MOVING_IN_HOUSE_SERVICES = [
  "Smontaggio e montaggio mobili",
  "Imballaggio oggetti",
  "Carico e scarico, senza trasporto",
] as const;
export type MovingInHouseService = (typeof MOVING_IN_HOUSE_SERVICES)[number];

export const WASTE_REGISTER_NUMBER_MAX_LENGTH = 40;

export type MovingWorkKind = "WASTE" | "TRANSPORT" | "IN_HOUSE" | "OTHER";

/** Il cliente ha già il mezzo: "caricare il furgone" non chiede un trasporto. */
const OWN_VEHICLE =
  /senza trasporto|al trasporto (ci )?pens\w+|caric\w+ (e scaric\w+ )?(sul|sull|il|un|nel) (mio |nostro )?(furgon\w*|camion\w*)|scaric\w+ (dal |il |un )(mio |nostro )?(furgon\w*|camion\w*)|(ho|abbiamo|noleggi\w+) (gia )?(il|un) (furgon\w*|camion\w*)|(furgon\w*|camion\w*) (ce l (ho|abbiamo)|mio|nostro|a noleggio|noleggiat\w*)/g;
const WASTE = /\b(sgomber|svuot|smalti|ingombrant|discaric|rifiut|isola ecologic|macerie|calcinacc|buttar|buttat)/;
const TRANSPORT = /\b(trasloc|trasport|trasfer|furgon|camion|consegn|portar|montacaric|autoscal|ritir|spedi|altra casa|casa nuova|nuova casa)/;
const IN_HOUSE: readonly { service: MovingInHouseService; words: RegExp }[] = [
  { service: "Smontaggio e montaggio mobili", words: /\b(smont|montare|montaggio|montarl|rimont|assembl)/ },
  { service: "Imballaggio oggetti", words: /\b(imball|inscatol|scatolon)/ },
  { service: "Carico e scarico, senza trasporto", words: /\b(caric|scaric|spostar|spostamento|facchin)/ },
];

function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Che lavoro chiede un testo (richiesta del cliente, prestazione o voce di preventivo). */
export function movingWork(text: string): { kind: MovingWorkKind; services: MovingInHouseService[] } {
  const value = plain(text);
  const withoutOwnVehicle = value.replace(OWN_VEHICLE, " ");
  const services = IN_HOUSE.filter((item) => item.words.test(value)).map((item) => item.service);
  if (WASTE.test(value)) return { kind: "WASTE", services };
  // Con il mezzo del cliente anche "trasloco" è solo un aiuto in casa.
  const ownVehicle = withoutOwnVehicle !== value;
  const transport = ownVehicle ? withoutOwnVehicle.replace(/\btrasloc\w*/g, " ") : value;
  if (TRANSPORT.test(transport)) return { kind: "TRANSPORT", services };
  return services.length > 0 ? { kind: "IN_HOUSE", services } : { kind: "OTHER", services };
}

export type MovingWorker = { isPrivate: boolean; wasteRegisterNumber: string | null | undefined };

/** Perché una prestazione di "Traslochi e sgomberi" non si può offrire, o null. */
export function movingServiceBlocked(name: string, worker: MovingWorker): "NEEDS_VAT" | "NEEDS_REGISTER" | null {
  const { kind } = movingWork(name);
  if (worker.isPrivate) return kind === "IN_HOUSE" ? null : "NEEDS_VAT";
  return kind === "WASTE" && !worker.wasteRegisterNumber?.trim() ? "NEEDS_REGISTER" : null;
}

/**
 * Il professionista può ricevere questa richiesta di "Traslochi e sgomberi"?
 * Chi lavora da privato riceve solo i lavori senza trasporto che ha spuntato;
 * se dal testo non si capisce, la richiesta va a chi ha partita IVA.
 */
export function movingRequestAllowed(description: string, worker: MovingWorker & { serviceNames: readonly string[] }): boolean {
  const { kind, services } = movingWork(description);
  if (!worker.isPrivate) return kind !== "WASTE" || !!worker.wasteRegisterNumber?.trim();
  if (kind !== "IN_HOUSE") return false;
  const offered = new Set(worker.serviceNames.flatMap((name) => movingWork(name).services));
  return services.some((service) => offered.has(service));
}

/** Il numero dell'Albo da salvare: solo con "Traslochi e sgomberi" e con partita IVA; vuoto = nessuno. */
export function validWasteRegisterNumber(value: string | null | undefined, categorySlugs: readonly ProfessionalCategorySlug[], isPrivate: boolean): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed && !isPrivate && categorySlugs.includes(MOVING_CATEGORY) ? trimmed : null;
}

/** La prestazione è di "Traslochi e sgomberi"? Senza mestiere salvato vale se è l'unico scelto o se il nome è tra quelle suggerite. */
export function isMovingService(service: { name: string; categorySlug?: string | null }, categorySlugs: readonly string[]): boolean {
  if (!categorySlugs.includes(MOVING_CATEGORY)) return false;
  if (service.categorySlug) return service.categorySlug === MOVING_CATEGORY;
  return categorySlugs.length === 1 || POPULAR_SERVICES[MOVING_CATEGORY].includes(service.name.trim());
}

/** Toglie le prestazioni di "Traslochi e sgomberi" che il professionista non può offrire; le altre restano. */
export function allowedMovingServices<T extends { name: string }>(services: readonly T[], worker: MovingWorker, isMoving: (service: T) => boolean): T[] {
  return services.filter((service) => !isMoving(service) || movingServiceBlocked(service.name, worker) === null);
}

/** Al preventivo di chi non può fare quel lavoro. */
export const MOVING_NEEDS_VAT_MESSAGE =
  "Con \"Privato\" puoi fare solo lavori senza trasporto: smontare e montare mobili, imballare, aiutare a caricare e scaricare. Per traslochi, trasporti e sgomberi serve la partita IVA.";
export const MOVING_NEEDS_REGISTER_MESSAGE = "Per sgomberi e smaltimento scrivi prima nel profilo il numero di iscrizione all'Albo gestori ambientali.";
