"use client";

import { useDeferredValue, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import {
  CATEGORY_DESCRIPTION_EXAMPLES,
  MATERIAL_HINT,
  chosenTradesText,
  CATEGORY_URGENT_DESCRIPTION_EXAMPLES,
  MAX_CHOSEN_PROFESSIONALS,
  MAX_REQUEST_CATEGORIES,
  PROFESSIONAL_CATEGORIES,
  isPlausiblePhoneNumber,
  isProfessionalCategorySlug,
  linkSlotUsable,
  computeDirectForwardAt,
  formatClockDeadline,
  OUT_OF_SERVICE_LABELS,
  problemMatchFromDictionary,
  normalizePhoneNumber,
  profileRequestSourceOf,
  type ProblemMatchResult,
  type ProfessionalCategorySlug,
  type ProfessionalDetail,
  type GuidedRequestReach,
  type RequestTiming,
  type RequestStepKey,
  REQUEST_TIMINGS,
  REQUEST_TIMING_LABEL,
  timingForPreferredDate,
  WAITING_REQUEST_HOST_CATEGORY,
  isWaitingTradeKey,
  waitingTradeCategory,
  waitingTradeName,
  showsMaterialHint,
  DUPLICATE_REQUEST_CODE,
  requestTextContactMessage,
  requestPhotosAllowed,
  DOG_PHOTO_CATEGORY_SLUG,
  NO_REQUEST_PHOTOS_NOTE,
  withFinalDot,
  isCareCategory,
  petDeclarationRequired,
  PET_DECLARATION_ERROR,
  type CareMeetingMode,
} from "@professionisti/shared";
import { Autocomplete, Button, ButtonArrow, Icon, InfoTip, Text, XStack, YStack, brand, radiusDoc } from "@professionisti/ui";
import { MagneticButton } from "./MagneticButton";
import { CareRequestOptions } from "./CareRequestOptions";
import { ApiError, isNetworkError, type LastRequestAddress } from "@professionisti/api-client";
import { CATEGORY_WHO, joinWithOr, toTrade } from "@/lib/problemChoices";
import { apiClient } from "@/lib/apiClient";
import { sendRequestDespiteNetwork } from "@/lib/sendRequestDespiteNetwork";
import { usePhotoReorder } from "@/lib/usePhotoReorder";
import { cameFromPersonalLink } from "@/lib/personalLink";
import { setChosenParams } from "@/lib/chosenParams";
import { useAuth } from "@/lib/AuthContext";
import { useStepFocus } from "@/lib/useStepFocus";
import { MediaPreview } from "@/components/MediaPreview";
import { storedTrafficSource } from "@/lib/storedTrafficSource";
import { countPriceToolRequest, countRequestStep, isCountingDisabled } from "@/lib/siteCounts";
import { InlineAuthGate } from "@/components/InlineAuthGate";
import { ProfessionalAvatar } from "@/components/ProfessionalAvatar";
import { PhoneConfirmInvite } from "@/components/PhoneConfirmInvite";
import { RequestSentScreen } from "@/components/RequestSentScreen";
import { UploadingDots } from "@/components/UploadingDots";
import { FieldCameraIcon } from "@/components/FieldCameraIcon";
import { PhotoPicker } from "@/components/PhotoPicker";
import { TurnstileWidget, isTurnstileEnabled } from "@/components/TurnstileWidget";
import { GuidedRequestSkeleton } from "@/components/PageLoading";
import { ButtonWaitBar } from "@/components/WaitBar";
import { CategoryChoice, WaitingTradeChoice } from "@/components/CategoryChoice";
import { RequestSlotChoice, flattenFullSlots, flattenPickableSlots, pickableSlotLabel, pickableSlotValue, type PickableAgendaSlot } from "@/components/RequestSlotChoice";
import { SafetyNotice } from "@/components/ProblemBand";
import { AddressAutocompleteInput } from "@/components/AddressAutocompleteInput";
import { useComuni } from "@/lib/comuniLazy";
import { useProblemMatch } from "@/lib/problemMatchLazy";
import { PhoneNumberInput } from "@/components/PhoneNumberInput";
import { ADDRESS_NOT_CHOSEN_MESSAGE, useChosenAddress } from "@/lib/useChosenAddress";
import { cleanPostalCode, postalCodeCityProblem, usePostalCodeLookup } from "@/lib/usePostalCodeLookup";
import { useRequestMedia } from "@/lib/useRequestMedia";
import { VideoTooLongChoice } from "@/components/VideoTooLongChoice";
import { searchPhotoFor } from "@/lib/photoSearch";
import { formatResponseTime, respondsRightAway } from "@/lib/responseTime";

/**
 * Esempi da toccare sotto "Descrivi il lavoro": due dei lavori più cercati dei
 * mestieri del lancio, gli stessi del campo della home
 * (docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md).
 */
const DESCRIPTION_EXAMPLES = ["Il rubinetto perde", "Salta la corrente"] as const;

/** Elenco vuoto stabile mentre i comuni arrivano. */
const NO_CITIES: string[] = [];

// Foto E video (richiesta esplicita dell'utente), fino a 5 elementi
// (aumentato da 3, stessa richiesta).
const MAX_PHOTOS = 5;

/**
 * Fascia libera dell'agenda pubblica di un professionista, selezionabile
 * qui come data/orario preferito per l'intervento. `remaining` assente per
 * la fascia arrivata bloccata dall'URL (click diretto su una pillola
 * dell'agenda, prima che il fetch dell'agenda completa sia tornato) — solo
 * un'etichetta provvisoria, sostituita dal dato reale appena disponibile.
 */
/** Campi del passo "Dove" che possono avere un errore sotto (docs/CHANGELOG.md §349). */
type StepField = "citta" | "indirizzo" | "nome" | "telefono" | "civico" | "cap" | "provincia";
/**
 * `focus`: dove portare il cursore per un problema del passo 1 senza un campo
 * con l'errore sotto (prova con persone simulate, punto 23,
 * docs/changelog/2026-11-08-prova-persone-simulate.md: il fuoco restava su "Avanti").
 */
type StepProblem = { message: string; field?: StepField; focus?: "descrizione" | "categorie" | "quando" };

/** Porta il cursore sul primo elemento del gruppo indicato (passo 1). */
function focusStepOneTarget(target: NonNullable<StepProblem["focus"]>): void {
  if (typeof document === "undefined") return;
  const selector =
    target === "descrizione"
      ? "textarea.guided-description-input"
      : target === "categorie"
        ? '#guided-field-categorie input, #guided-field-categorie [role="checkbox"], #guided-field-categorie button'
        : 'input[name="guided-urgency-1"]';
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) return;
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.focus({ preventScroll: true });
}

/** Porta il campo sbagliato al centro dello schermo e ci mette il cursore. */
/** Porta al campo; false se il campo non è sulla pagina. */
function focusGuidedField(field: StepField): boolean {
  if (typeof document === "undefined") return false;
  const anchor = document.getElementById(`guided-field-${field}`);
  if (!anchor) return false;
  anchor.scrollIntoView({ behavior: "smooth", block: "center" });
  const input = anchor.matches("input, textarea") ? anchor : anchor.querySelector<HTMLElement>("input, textarea");
  input?.focus({ preventScroll: true });
  return true;
}

const fieldInputStyle = {
  padding: 12,
  borderRadius: 10,
  border: `1px solid ${brand.bordoCampo}`,
  fontSize: 16,
  fontFamily: "inherit",
  color: brand.grafite,
  width: "100%",
} as const;

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
      {children}
    </Text>
  );
}

export type GuidedRequestFormProps = {
  isUrgent: boolean;
  basePath: string;
  title: string;
  subtitle: string;
  submitLabel: string;
  submittingLabel: string;
  descriptionPlaceholder: string;
  /** Avvisa la pagina quando il cliente accende o spegne "Urgente". */
  onUrgentChange?: (isUrgent: boolean) => void;
};

/**
 * Titolo e sottotitolo del modulo, con la sagoma del modulo sotto finché il
 * modulo non è pronto (accesso in caricamento, o `Suspense` della pagina):
 * la pagina arriva a Google e al browser già col suo titolo, non vuota
 * (docs/CHANGELOG.md §296), e su rete lenta chi aspetta vede subito che il
 * modulo sta arrivando invece di un grande vuoto (collaudo 08/11 E8-02,
 * docs/changelog/2026-11-08-seo-e-velocita.md). La sagoma è nell'HTML che
 * manda il server, quindi compare prima che il JavaScript sia scaricato.
 */
export function GuidedRequestHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
      <YStack width="100%" maxWidth={560} gap="5">
        <YStack gap="3">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="8" color={brand.inchiostro}>
            {title}
          </Text>
          <Text color={brand.grafite70}>{subtitle}</Text>
        </YStack>
        <GuidedRequestSkeleton />
      </YStack>
    </YStack>
  );
}

export function GuidedRequestForm({
  isUrgent: isUrgentInitial,
  title,
  subtitle,
  submitLabel,
  submittingLabel,
  descriptionPlaceholder,
  onUrgentChange,
}: GuidedRequestFormProps) {
  const searchParams = useSearchParams();
  const { user, token, isLoading, refreshUser } = useAuth();
  // Urgenza scelta anche da qui, non solo arrivando da /urgente
  // (docs/CHANGELOG.md §154), al passo 1 e nel riepilogo (§344).
  // "Oggi" è l'urgente; "In settimana" e "Con calma" sono richieste normali.
  // Nessuna scelta preselezionata (da /urgente "Oggi"): il cliente decide
  // (nel test chi andava di fretta lasciava quella già scelta).
  // Dalla ricerca per problema arriva in `quando` ciò che il cliente ha già
  // scritto ("urgente", "domani", "con calma"): resta modificabile
  // (docs/changelog/2026-11-12-haiku-senza-ragionamento.md).
  const timingParam = searchParams.get("quando");
  // Mestiere che nessuno fa ancora vicino al cliente, arrivato dalla ricerca
  // (docs/changelog/2026-11-17-richieste-in-attesa.md, decisioni di Luca): la
  // richiesta resta in attesa e arriva da sola a chi lo fa appena si iscrive.
  // "Cambia" torna alla scelta normale del mestiere.
  // Un lavoro che ora è un mestiere del sito (antenne e antifurto → Antennista,
  // docs/changelog/2026-12-16-mestiere-antennista.md): un vecchio link apre la
  // richiesta normale a quel mestiere, non più l'attesa.
  const movedTradeCategory = waitingTradeCategory(searchParams.get("attesaChiave"));
  const waitingTradeParam = movedTradeCategory ? null : waitingTradeName({ key: searchParams.get("attesaChiave"), name: searchParams.get("attesa") });
  const [waitingMode, setWaitingMode] = useState(
    Boolean(waitingTradeParam) && !isUrgentInitial && !searchParams.get("professionista") && !searchParams.get("scelti"),
  );
  const waitingTrade = waitingMode ? waitingTradeParam : null;
  const [timing, setTiming] = useState<RequestTiming | null>(() => {
    const initial = isUrgentInitial ? "TODAY" : (REQUEST_TIMINGS.find((value) => value === timingParam) ?? null);
    // Per oggi non si promette nessuno: la scelta torna al cliente, tra i prossimi giorni.
    return waitingMode && initial === "TODAY" ? null : initial;
  });
  const isUrgent = timing === "TODAY";
  // Frase per il lettore di schermo quando cambia l'urgenza: cosa cambia,
  // in poche parole (§344). Vuota all'apertura, così non legge nulla.
  const [urgencyAnnouncement, setUrgencyAnnouncement] = useState("");
  // A quanti professionisti arriva, senza e con "Urgente" (§344): chiesto
  // all'API entrando nel riepilogo.
  const [reach, setReach] = useState<GuidedRequestReach | null>(null);
  function chooseTiming(next: RequestTiming) {
    if (next === timing) return;
    const nextUrgent = next === "TODAY";
    setTiming(next);
    if (nextUrgent !== isUrgent) onUrgentChange?.(nextUrgent);
    setUrgencyAnnouncement(urgencyChangeText(next));
  }
  // Modulo in 3 passi (docs/CHANGELOG.md §154): il lavoro, dove, riepilogo.
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // Richiesta diretta: inoltrarla ad altri se il professionista non
  // risponde in tempo (decisione dell'utente: attiva di default).
  const [forwardIfNoReply, setForwardIfNoReply] = useState(true);
  // "Mostra in Lavori cercati", acceso di serie (docs/changelog/2026-11-18-bacheca-cliente.md).
  const [boardAllowed, setBoardAllowed] = useState(true);
  // Babysitter e Dogsitter: incontro di conoscenza e dichiarazione sul cane (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
  const [meetingMode, setMeetingMode] = useState<CareMeetingMode | null>(null);
  const [petDeclaration, setPetDeclaration] = useState(false);

  const initialCategory = searchParams.get("categoria") ?? movedTradeCategory;
  const initialCity = searchParams.get("citta") ?? "";
  const professionalProfileId = searchParams.get("professionista") ?? undefined;
  // Arrivato dal link personale del professionista: un cliente suo, e la
  // casella d'inoltro parte spenta (decisione di Luca dell'8/11, gruppo 11:
  // eccezione al "acceso di serie" del §209 solo per questo caso,
  // docs/changelog/2026-11-08-canale-del-professionista.md).
  const [viaPersonalLink, setViaPersonalLink] = useState(false);
  useEffect(() => {
    if (!professionalProfileId || !cameFromPersonalLink(professionalProfileId)) return;
    // sessionStorage esiste solo nel browser: letto dopo il primo disegno, come il resto del modulo.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViaPersonalLink(true);
    setForwardIfNoReply(false);
  }, [professionalProfileId]);
  // Nome/foto del professionista scelto (richiesta esplicita dell'utente:
  // "il cliente deve capire" che la richiesta va a quello specifico
  // professionista, non genericamente "ai professionisti compatibili nella
  // zona") — passati via query string da chi costruisce il link (profilo
  // pubblico, agenda nei risultati di ricerca), nessun fetch aggiuntivo qui.
  // Nomi dei parametri distinti da "nome"/"cognome" (già usati più sotto per
  // il nome DEL CLIENTE, prefill di "Ripeti la richiesta") — bug reale
  // scoperto in verifica visiva: con la stessa chiave "nome", il nome del
  // professionista finiva scritto nel campo "Nome" del destinatario.
  // `fotoProfessionista` può essere una stringa vuota (professionista senza
  // immagine): trattata come assente, non come URL vuoto passato a
  // ProfessionalAvatar.
  const professionalName = searchParams.get("nomeProfessionista") || undefined;
  // Da 2 a 5 professionisti scelti nei risultati (docs/CHANGELOG.md §393):
  // una sola richiesta, che arriva solo a loro.
  const chosenParam = professionalProfileId ? "" : (searchParams.get("scelti") ?? "");
  const chosenIds = [...new Set(chosenParam.split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id)))].slice(0, MAX_CHOSEN_PROFESSIONALS);
  const chosenMode = chosenIds.length >= 2;
  const professionalImageUrl = searchParams.get("fotoProfessionista") || null;
  // Valorizzati solo quando si arriva da una fascia "generica" dell'agenda
  // pubblica di un professionista (AvailabilitySlot.maxBookings > 1, vedi
  // packages/shared/src/availability.ts): mostrati come info bloccata sotto,
  // stesso pattern già in uso per la categoria quando si arriva dal profilo
  // di un professionista specifico.
  // Fascia arrivata da un link: usata solo se ben scritta e non passata (collaudo I-07).
  const linkDate = searchParams.get("data") ?? undefined;
  const linkTimeSlot = searchParams.get("fasciaOraria") ?? undefined;
  const [linkSlotOk] = useState(() => linkSlotUsable(linkDate, linkTimeSlot));
  const preferredDate = linkSlotOk ? linkDate : undefined;
  const preferredTimeSlot = linkSlotOk ? linkTimeSlot : undefined;
  // L'orario del link non c'è più (passato, sbagliato o già preso): lo si dice sopra la scelta.
  const [linkSlotGone, setLinkSlotGone] = useState(Boolean(linkDate || linkTimeSlot) && !linkSlotOk);
  // Modalità già decisa dal tab attivo sull'agenda pubblica (A domicilio/
  // Online) quando si arriva da una pillola di quella griglia — richiesta
  // esplicita dell'utente: "differenzia sempre se si è partiti con una
  // consulenza online". Solo un prefill (resta modificabile): il backend
  // rivalida comunque che la fascia scelta offra davvero quella modalità.
  // "A domicilio" preselezionato quando l'URL non impone già una modalità
  // (richiesta esplicita dell'utente, "Verbale Cognitivo" F2.4: un default
  // ben scelto non toglie controllo — resta comunque modificabile — ma
  // rimuove una micro-decisione non necessaria essendo l'opzione più
  // frequente).
  const modalitaParam = searchParams.get("modalita");
  const initialServiceMode: "HOME" | "ONLINE" = modalitaParam === "HOME" || modalitaParam === "ONLINE" ? modalitaParam : "HOME";

  // Quando si arriva dal profilo di un professionista — sia dal bottone
  // generico "Richiedi un preventivo a [nome]" sia dal click diretto su una
  // pillola dell'agenda pubblica — offre sempre la possibilità di scegliere
  // (o cambiare) la data/orario dell'intervento tra quelli realmente liberi
  // nella sua agenda, richiesta esplicita dell'utente: "se si è cliccato
  // direttamente su un orario, inserisci già quell'orario... e dai la
  // possibilità di modificarla sempre in base alle disponibilità aggiunte
  // dal professionista". Nessuna fascia esclusa a priori (esatta o
  // generica, vedi flattenPickableSlots sopra).
  const [pickableSlots, setPickableSlots] = useState<PickableAgendaSlot[]>([]);
  const [fullSlots, setFullSlots] = useState<PickableAgendaSlot[]>([]);
  // Agenda scaricata per la modalità scelta: solo dopo si dice che non ci sono orari, senza lampeggiare.
  const [agendaLoadedFor, setAgendaLoadedFor] = useState<"HOME" | "ONLINE" | null>(null);
  // Inizializzato dalla fascia già bloccata in URL (click su una pillola
  // dell'agenda pubblica), se presente — resta comunque modificabile.
  const [selectedSlotValue, setSelectedSlotValue] = useState(preferredDate && preferredTimeSlot ? `${preferredDate}|${preferredTimeSlot}` : "");
  // Orario già cliccato nell'agenda del profilo: una scheda con "Cambia" al
  // posto dell'elenco, come "Chi ti serve" (scelta di Luca del 18/11/2026,
  // docs/changelog/2026-11-18-scelta-data-come-profilo.md). "Cambia" apre l'elenco.
  const [slotListOpen, setSlotListOpen] = useState(!(preferredDate && preferredTimeSlot));
  // Orario tolto (cambio A domicilio/Online o orario non più libero): torna l'elenco e ci resta.
  if (!slotListOpen && !selectedSlotValue) setSlotListOpen(true);
  // Aperto da "Cambia": l'elenco entra con un'animazione leggera (come il pannello
  // di "Chi ti serve") e il fuoco va sull'orario scelto, non si perde con la scheda.
  const [slotListFromChange, setSlotListFromChange] = useState(false);
  // "Altri orari": quanti giorni dell'agenda sono aperti sotto i primi tre
  // orari liberi (0 = chiusi, docs/CHANGELOG.md §349).
  // Tipo di intervento (richiesta esplicita dell'utente: "in modo che il
  // professionista già sa se può trattarsi di un intervento a domicilio o
  // online") — obbligatorio (a differenza della foto/video, non più
  // obbligatoria: richiesta esplicita dell'utente di rimuovere quel
  // vincolo su tutte le richieste di preventivo, vedi validazione sotto e
  // `guidedRequestSchema.photoUrls`). Dichiarato qui (prima dell'effetto
  // sotto, che lo referenzia) invece che vicino agli altri stati del form.
  const [serviceMode, setServiceMode] = useState<"HOME" | "ONLINE">(initialServiceMode);
  // Avviso di conferma prima di inviare senza data/orario, quando ce n'era
  // uno disponibile da scegliere — richiesta esplicita dell'utente.

  // Richieste generali chiuse per tutto il sito o per questa categoria in
  // questa città (docs/CHANGELOG.md §211): il cliente sceglie un
  // professionista dalla ricerca. Il server lo rifiuterebbe comunque.
  const [generalClosed, setGeneralClosed] = useState<"GLOBAL" | "ZONE" | null>(null);
  useEffect(() => {
    if (professionalProfileId || chosenMode) return;
    apiClient
      .generalRequestAvailability()
      .then((a) => setGeneralClosed(a.open ? null : a.closedScope))
      .catch(() => {});
  }, [professionalProfileId, chosenMode]);

  useEffect(() => {
    if (!professionalProfileId) return;
    apiClient
      .getProfessionalAgenda(professionalProfileId)
      .then((agenda) => {
        const slots = flattenPickableSlots(agenda, serviceMode);
        setPickableSlots(slots);
        setFullSlots(flattenFullSlots(agenda, serviceMode));
        setAgendaLoadedFor(serviceMode);
        // L'orario del link non è più libero: "Nessuna preferenza" e una riga che lo dice (collaudo I-07).
        if (preferredDate && preferredTimeSlot && serviceMode === initialServiceMode) {
          const linkValue = `${preferredDate}|${preferredTimeSlot}`;
          if (!slots.some((slot) => pickableSlotValue(slot) === linkValue)) {
            setSelectedSlotValue((current) => (current === linkValue ? "" : current));
            setLinkSlotGone(true);
          }
        }
      })
      .catch(() => {});
    // Nessun reset di selectedSlotValue qui: al primo giro deve restare
    // valorizzato dall'URL (se presente); ai cambi successivi di modalità
    // ci pensa già il tasto A domicilio/Online stesso (vedi onPress sotto),
    // un reset anche qui cancellerebbe il prefill dell'URL al primo render.
  }, [professionalProfileId, serviceMode, preferredDate, preferredTimeSlot, initialServiceMode]);

  // Fascia effettivamente inviata: sempre quella corrente nel selettore
  // (inizializzata dall'URL se si è cliccata una pillola dell'agenda, ma
  // sempre modificabile — vedi selectedSlotValue sopra).
  const [finalPreferredDate, finalPreferredTimeSlot] = selectedSlotValue ? (selectedSlotValue.split("|") as [string, string]) : [undefined, undefined];
  // Elenco mostrato nel selettore: le fasce reali già scaricate, più — solo
  // finché il fetch non è ancora tornato o se per qualche motivo non compare
  // tra quelle scaricate — la fascia arrivata dall'URL, così il selettore
  // mostra sempre la fascia richiesta fin dal primo render invece di un
  // momentaneo "Nessuna preferenza". Bug reale corretto: la fascia dall'URL
  // è legata a `initialServiceMode` (la modalità del tab da cui si è
  // cliccata la pillola in agenda) — mostrarla anche dopo che l'utente ha
  // cambiato modalità la faceva "trapelare" nel selettore dell'altra
  // modalità (es. una fascia A domicilio ancora elencata sotto Online),
  // quindi si applica solo finché `serviceMode` non è stato cambiato
  // rispetto a quello iniziale.
  const urlSlot: PickableAgendaSlot | null =
    preferredDate && preferredTimeSlot && serviceMode === initialServiceMode
      ? { date: preferredDate, startTime: preferredTimeSlot.split("-")[0]!, endTime: preferredTimeSlot.split("-")[1]! }
      : null;
  const displaySlots =
    urlSlot && !pickableSlots.some((s) => pickableSlotValue(s) === pickableSlotValue(urlSlot))
      ? [urlSlot, ...pickableSlots]
      : pickableSlots;

  // Più categorie insieme in una richiesta generale (docs/CHANGELOG.md
  // §259): all'invio diventa una richiesta per categoria. La prima scelta
  // guida l'esempio della descrizione.
  // Con i scelti di due mestieri ("Potrebbe farlo anche…" nei risultati) arrivano
  // anche le altre categorie: una richiesta per mestiere, ognuna ai suoi
  // scelti (docs/changelog/2026-11-17-scelti-due-mestieri.md). Anche da "A
  // elettricisti e idraulici" nei risultati, a tutti quelli dei due mestieri
  // (docs/changelog/2026-11-19-preventivo-piu-mestieri.md); mai con un professionista solo.
  const [categorySlugs, setCategorySlugs] = useState<ProfessionalCategorySlug[]>(() => {
    if (!initialCategory || !isProfessionalCategorySlug(initialCategory)) return [];
    const others = !professionalProfileId
      ? (searchParams.get("altreCategorie") ?? "").split(",").filter((slug): slug is ProfessionalCategorySlug => isProfessionalCategorySlug(slug) && slug !== initialCategory)
      : [];
    return [initialCategory, ...new Set(others)].slice(0, MAX_REQUEST_CATEGORIES);
  });
  const categorySlug: ProfessionalCategorySlug | "" = categorySlugs[0] ?? "";
  const selectedCategories = categorySlugs
    .map((slug) => PROFESSIONAL_CATEGORIES.find((c) => c.slug === slug))
    .filter((c): c is (typeof PROFESSIONAL_CATEGORIES)[number] => Boolean(c));
  const selectedCategory = selectedCategories[0];
  // Scelte a mano (o arrivate dal link del profilo o del mestiere): da lì in
  // poi la descrizione suggerisce soltanto, non cambia più la scelta.
  const [categoriesByHand, setCategoriesByHand] = useState(categorySlugs.length > 0);
  function toggleCategory(slug: ProfessionalCategorySlug) {
    setCategoriesByHand(true);
    setCategorySlugs((current) =>
      current.includes(slug) ? current.filter((s) => s !== slug) : current.length < MAX_REQUEST_CATEGORIES ? [...current, slug] : current,
    );
  }
  // Categoria per cui le richieste generali sono chiuse in questa città (§211).
  const [closedCategorySlug, setClosedCategorySlug] = useState<ProfessionalCategorySlug | null>(null);

  // Dati del professionista scelto caricati dal suo id (docs/CHANGELOG.md
  // §154): prima dipendevano dai parametri del link (nome, foto,
  // categoria) e con il solo id la pagina tornava generica. I parametri
  // restano come valore iniziale, finché la risposta non arriva.
  const [professional, setProfessional] = useState<ProfessionalDetail | null>(null);
  // A chi va la richiesta si cambia dal modulo con la X accanto a ogni
  // professionista (anche quelli riproposti da "Ripeti la richiesta"): il
  // link si riscrive come dai risultati, uno solo = richiesta diretta,
  // nessuno = richiesta generale
  // (docs/changelog/2026-11-10-ripeti-richiesta-scelti.md).
  const router = useRouter();
  const pathname = usePathname();
  const [targetNotice, setTargetNotice] = useState("");
  // Nome, foto e se accettano richieste dei professionisti scelti (§393).
  const [chosenPros, setChosenPros] = useState<ProfessionalDetail[]>([]);
  function sendOnlyTo(remaining: { id: string; businessName: string; imageUrl: string | null }[], notice: string) {
    const params = new URLSearchParams(searchParams.toString());
    setChosenParams(params, remaining);
    // La fascia dell'agenda era di quel professionista: senza di lui non vale più.
    if (professionalProfileId && remaining[0]?.id !== professionalProfileId) {
      params.delete("data");
      params.delete("fasciaOraria");
      setSelectedSlotValue("");
      setPickableSlots([]);
      setLinkSlotGone(false);
      setViaPersonalLink(false);
      setForwardIfNoReply(true);
      setProfessional(null);
    }
    setChosenPros((current) => current.filter((pro) => remaining.some((kept) => kept.id === pro.id)));
    setTargetNotice(notice);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }
  useEffect(() => {
    if (!professionalProfileId) return;
    let stale = false;
    apiClient
      .getProfessional(professionalProfileId)
      .then((detail) => {
        if (stale) return;
        setProfessional(detail);
        // Non lavora online (vedi onlineOff sotto): si torna ad "A domicilio".
        if (!detail.remoteAvailable) {
          setServiceMode("HOME");
          if (initialServiceMode === "ONLINE") setSelectedSlotValue("");
        }
        // Con più categorie (docs/CHANGELOG.md §217) resta quella del link
        // se è una delle sue, altrimenti la principale.
        setCategorySlugs(([current]) => [
          current && detail.categories?.some((category) => category.slug === current) ? current : detail.categorySlug,
        ]);
      })
      .catch((error: unknown) => {
        // Non più sul sito (eliminato, sospeso, non visibile): si toglie
        // subito, invece di farlo scoprire all'invio.
        if (stale || !(error instanceof ApiError) || error.status !== 404) return;
        sendOnlyTo([], `${professionalName ?? "Il professionista che avevi scelto"} non è più sul sito: la richiesta andrà ai professionisti della zona.`);
      });
    return () => {
      stale = true;
    };
    // sendOnlyTo cambia a ogni disegno: conta solo il professionista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [professionalProfileId]);
  const shownProfessionalName = professional?.businessName ?? professionalName;
  // Il professionista scelto non lavora online: "Online" resta visibile ma
  // spento, e un link con modalita=ONLINE torna ad "A domicilio"
  // (docs/changelog/2026-11-24-data-richiesta-senza-orari.md).
  // Stessa regola con più professionisti scelti: chi non lavora online si
  // segna, e se nessuno lo fa "Online" si spegne
  // (docs/changelog/2026-11-24-online-scelti-e-profilo.md).
  const chosenOffline = chosenMode ? chosenPros.filter((pro) => !pro.remoteAvailable) : [];
  const allChosenOffline = chosenMode && chosenPros.length > 0 && chosenOffline.length === chosenPros.length;
  const onlineOff = Boolean(professionalProfileId && professional && !professional.remoteAvailable) || allChosenOffline;
  const onlineOffText = allChosenOffline
    ? `${chosenPros.length === 1 ? "Il professionista che hai scelto non lavora" : "Nessuno dei professionisti che hai scelto lavora"} online: il lavoro si fa a domicilio.`
    : `${shownProfessionalName ?? "Il professionista"} non lavora online: il lavoro si fa a domicilio.`;
  // Online con alcuni scelti che non lavorano online: si dice chi, e non si va avanti finché non si sceglie.
  const chosenOfflineText =
    serviceMode === "ONLINE" && chosenOffline.length > 0 && !allChosenOffline
      ? `${new Intl.ListFormat("it-IT", { type: "conjunction" }).format(chosenOffline.map((pro) => pro.businessName))} ${
          chosenOffline.length === 1 ? "non lavora online: toglilo con la X o scegli \"A domicilio\"." : "non lavorano online: toglili con la X o scegli \"A domicilio\"."
        }`
      : null;
  useEffect(() => {
    if (!chosenParam) return;
    let stale = false;
    const ids = chosenParam.split(",").slice(0, MAX_CHOSEN_PROFESSIONALS);
    Promise.all(
      ids.map((id) =>
        apiClient.getProfessional(id).catch((error: unknown) => (error instanceof ApiError && error.status === 404 ? ("gone" as const) : null)),
      ),
    )
      .then((results) => {
        if (stale) return;
        const found = results.filter((detail): detail is ProfessionalDetail => Boolean(detail) && detail !== "gone");
        setChosenPros(found);
        // Nessuno dei scelti lavora online (vedi allChosenOffline sotto): si torna ad "A domicilio".
        if (found.length > 0 && found.every((pro) => !pro.remoteAvailable)) {
          setServiceMode("HOME");
          if (initialServiceMode === "ONLINE") setSelectedSlotValue("");
        }
        const gone = results.filter((detail) => detail === "gone").length;
        // Chi non è più sul sito si toglie da solo (succede con "Ripeti la richiesta").
        if (gone > 0) {
          sendOnlyTo(
            found,
            `${gone === 1 ? "Un professionista che avevi scelto non è più" : `${gone} professionisti che avevi scelto non sono più`} sul sito: ${
              found.length === 0 ? "la richiesta andrà ai professionisti della zona." : gone === 1 ? "l'abbiamo tolto." : "li abbiamo tolti."
            }`,
          );
        }
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenParam]);
  const chosenNames = chosenPros.map((pro) => pro.businessName);
  const chosenPaused = chosenPros.filter((pro) => !pro.acceptingRequests);
  // Scelti di due mestieri: una richiesta per mestiere. Se con la X è stato
  // tolto l'ultimo di un mestiere, quel mestiere non parte più
  // (docs/changelog/2026-11-17-scelti-due-mestieri.md).
  const doneByChosen = (slug: ProfessionalCategorySlug) =>
    chosenPros.some((pro) => pro.categorySlug === slug || pro.categories?.some((category) => category.slug === slug));
  const requestSlugs = chosenMode && chosenPros.length > 0 && categorySlugs.some(doneByChosen) ? categorySlugs.filter(doneByChosen) : categorySlugs;
  // Riga sotto "Quando ti serve?": cosa comporta la scelta e, per "Oggi" in
  // una richiesta generale, a quanti professionisti arriva (§344).
  // Le urgenti usano il raggio "urgente" di ogni professionista: nel test il
  // solo "5 invece di 12" sembrava una penalità, quindi si dice a chi va.
  const urgencyReachNote =
    !professionalProfileId && !chosenMode && reach
      ? reach.urgent === 0
        ? " Per ora nessuno accetta urgenze in zona."
        : ` Va a chi accetta urgenze in zona: ${reach.urgent === 1 ? "1 professionista" : `${reach.urgent} professionisti`}.`
      : "";
  const urgencyDescription = waitingTrade
    ? timing === "WEEK"
      ? "Appena arriva, il professionista sa che ti serve entro 7 giorni."
      : timing === "CALM"
        ? "Appena arriva, il professionista sa che non hai fretta: anche oltre 7 giorni."
        : // Decisione di Luca (17/11): per "Oggi" si dice subito che in giornata non c'è nessuno.
          "Per oggi non c'è nessuno che fa questo lavoro vicino a te: scegli quando ti va bene nei prossimi giorni."
    : timing === "TODAY"
      ? `Urgente: solo se serve entro 24 ore.${urgencyReachNote}`
      : timing === "WEEK"
        ? "Il professionista sa che ti serve entro 7 giorni."
        : timing === "CALM"
          ? "Il professionista sa che non hai fretta: anche oltre 7 giorni."
          : // Prima della scelta (test, §344): tutti cercavano cosa vuol dire "Oggi".
            "Oggi solo se serve entro 24 ore.";
  function urgencyChangeText(next: RequestTiming) {
    const nextUrgent = next === "TODAY";
    const head = `Quando: ${REQUEST_TIMING_LABEL[next]}${nextUrgent ? ", urgente" : ""}.`;
    if (chosenMode) return `${head} Arriva solo ai ${chosenIds.length} professionisti che hai scelto.`;
    if (professionalProfileId) {
      // L'inoltro si spiega una volta sola, al passo 3 con l'ora precisa (collaudo dell'8/11, E6-11).
      return head;
    }
    if (!reach) return head;
    const count = nextUrgent ? reach.urgent : reach.standard;
    return `${head} ${count === 0 ? "Per ora nessun professionista in zona." : `Arriva a ${count} ${count === 1 ? "professionista" : "professionisti"}.`}`;
  }
  // Senza accesso il pulsante apre l'accesso e la richiesta parte dopo (InlineAuthGate):
  // "Invia richiesta" faceva pensare che partisse subito (prova alla cieca, Luca sì il 22/12).
  const shownSubmitLabel = !user
    ? "Accedi e invia"
    : isUrgent === isUrgentInitial
      ? submitLabel
      : isUrgent
        ? "Invia richiesta urgente"
        : "Invia richiesta";
  const shownProfessionalImage = professional?.imageUrl ?? professionalImageUrl;
  // Esempio del campo "Descrivi il lavoro" specifico per la categoria scelta
  // (richiesta esplicita dell'utente) — prima di scegliere una categoria
  // resta il placeholder generico passato dal chiamante, mai un esempio
  // inventato per una categoria non ancora nota.
  const resolvedDescriptionPlaceholder = categorySlug
    ? (isUrgent ? CATEGORY_URGENT_DESCRIPTION_EXAMPLES : CATEGORY_DESCRIPTION_EXAMPLES)[categorySlug]
    : descriptionPlaceholder;
  // Prefill completo quando si arriva da "Ripeti la richiesta" (pagina
  // Le mie richieste): un lavoro simile al precedente si riparte da qui
  // con descrizione/indirizzo già compilati — restano solo le foto
  // (obbligatorie, e devono essere del problema attuale, non riciclate).
  const [description, setDescription] = useState(searchParams.get("descrizione") ?? "");
  const materialHintOn = showsMaterialHint(categorySlugs, description);
  const [city, setCity] = useState(initialCity);
  // Descrizione per prima e categorie suggerite mentre si scrive
  // (docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md): subito il
  // dizionario, gratis; uscendo dal campo lo stesso controllo della ricerca
  // (`POST /problem-match`, con l'intelligenza artificiale nei dubbi). La
  // prima categoria proposta è già scelta finché il cliente non ne tocca una.
  const suggestionsOn = !professionalProfileId && !chosenMode && !waitingTrade;
  const typedDescription = useDeferredValue(description.trim());
  const [checkedDescription, setCheckedDescription] = useState<{ text: string; result: ProblemMatchResult } | null>(null);
  // Il dizionario gira sempre (gratis, nel browser) per l'avviso di
  // sicurezza; i mestieri suggeriti e l'IA solo nella richiesta generale:
  // con professionisti scelti il mestiere è già il loro
  // (docs/changelog/2026-11-17-avviso-sicurezza-richiesta-diretta.md).
  // Dizionario scaricato al primo tocco di un campo, o subito se la descrizione arriva già scritta
  // (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md).
  const matchProblem = useProblemMatch(description.trim().length > 0);
  const dictionaryMatch = typedDescription.length < 4 || !matchProblem ? null : matchProblem(typedDescription);
  const localMatch = suggestionsOn ? dictionaryMatch : null;
  const suggestion: ProblemMatchResult | null = !localMatch
    ? null
    : checkedDescription?.text === typedDescription
      ? checkedDescription.result
      : problemMatchFromDictionary(localMatch);
  // Suggerimento sicuro: dizionario senza dubbi, nome del mestiere o risposta
  // dell'IA. Sul banco delle frasi la scheda con "Cambia" è giusta 99 volte su
  // 100 col dizionario sicuro e 96 con l'IA, ma solo 80 quando l'IA non
  // risponde e resta il dizionario nel dubbio: lì si mostrano le pillole con
  // la categoria già scelta, da controllare
  // (docs/changelog/2026-11-16-scelta-categoria-migliorie.md).
  const suggestionSure = suggestion !== null && (suggestion.source !== "dizionario" || localMatch?.confident === true);
  const safety = suggestion?.safety ?? dictionaryMatch?.safety ?? null;
  const suggestedSlugs = suggestion?.categories ?? [];
  const categoryLabelOf = (slug: ProfessionalCategorySlug) => PROFESSIONAL_CATEGORIES.find((c) => c.slug === slug)?.label ?? slug;
  const autoSlug = suggestedSlugs[0] ?? null;
  const alsoSuggested = suggestedSlugs.filter((slug) => !categorySlugs.includes(slug));
  // Con una domanda aperta (es. "Da dove arriva l'umidità?") nessun mestiere
  // si sceglie da solo: lo sceglie la risposta, come nella ricerca
  // (docs/changelog/2026-11-09-domande-preventivo.md).
  const openQuestion = suggestionsOn ? (suggestion?.question ?? null) : null;
  const autoTarget = openQuestion ? null : autoSlug;
  const [autoApplied, setAutoApplied] = useState<ProfessionalCategorySlug | null>(null);
  if (suggestionsOn && !categoriesByHand && autoApplied !== autoTarget) {
    setAutoApplied(autoTarget);
    setCategorySlugs(autoTarget ? [autoTarget] : []);
  }
  const [questionAnswer, setQuestionAnswer] = useState<{ text: string; label: string } | null>(null);
  function answerQuestion(label: string, slugs: ProfessionalCategorySlug[]) {
    setCategoriesByHand(true);
    setQuestionAnswer({ text: typedDescription, label });
    setCategorySlugs(slugs.slice(0, MAX_REQUEST_CATEGORIES));
  }
  const checkingRef = useRef("");
  // Descrizione per cui l'IA non ha risposto (errore o troppo lenta): si
  // mostra quello che ha capito il dizionario, come prima.
  const [failedDescription, setFailedDescription] = useState<string | null>(null);
  function checkDescription(text = description.trim()) {
    if (!suggestionsOn || text.length < 10 || checkingRef.current === text) return;
    checkingRef.current = text;
    apiClient
      .matchProblem({ description: text, city: city.trim() || undefined, ...uncountedSearch() }, token)
      .then((result) => setCheckedDescription({ text, result }))
      .catch(() => setFailedDescription(text));
  }
  // "Sto capendo chi ti serve…" (test con 5 persone del 16/11/2026,
  // docs/changelog/2026-11-16-scelta-categoria-attesa-ia.md): quando il
  // dizionario ha un dubbio, invece di mostrare le pillole e poi, all'arrivo
  // dell'IA, la scheda (la forma cambiava sotto gli occhi), si aspetta l'IA
  // e si mostra la forma giusta una volta sola. L'IA parte anche dopo una
  // pausa di scrittura, non solo uscendo dal campo: da telefono si scorre
  // senza uscire. Dopo 9 secondi senza risposta si torna al dizionario.
  const waitingForAi =
    suggestionsOn &&
    !categoriesByHand &&
    typedDescription.length >= 10 &&
    localMatch !== null &&
    !localMatch.confident &&
    checkedDescription?.text !== typedDescription &&
    failedDescription !== typedDescription;
  const checkAfterPause = useEffectEvent((text: string) => checkDescription(text));
  useEffect(() => {
    if (!waitingForAi) return;
    const text = typedDescription;
    const pause = setTimeout(() => checkAfterPause(text), 1500);
    const giveUp = setTimeout(() => setFailedDescription(text), 9000);
    return () => {
      clearTimeout(pause);
      clearTimeout(giveUp);
    };
  }, [waitingForAi, typedDescription]);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  // Esempi solo per una richiesta generale senza categoria di partenza: con
  // "Imbianchino" già scelto un esempio da idraulico confonderebbe.
  const [startedWithCategory] = useState(categoriesByHand);
  const showExamples = suggestionsOn && !startedWithCategory && description.trim() === "";
  const notUnderstood = suggestionsOn && typedDescription.length >= 10 && suggestedSlugs.length === 0;
  // Cambiando città o categoria l'avviso di zona si ricontrolla al passo successivo.
  const [zoneCheckedFor, setZoneCheckedFor] = useState({ city, categorySlugs });
  if (zoneCheckedFor.city !== city || zoneCheckedFor.categorySlugs !== categorySlugs) {
    setZoneCheckedFor({ city, categorySlugs });
    setGeneralClosed((current) => (current === "ZONE" ? null : current));
    setClosedCategorySlug(null);
  }
  // Facoltativa solo per una consulenza online a un professionista scelto (§210).
  const cityOptional = serviceMode === "ONLINE" && Boolean(professionalProfileId);
  const [street, setStreet] = useState(searchParams.get("via") ?? "");
  // Indirizzo scelto dai suggerimenti di Google (docs/CHANGELOG.md §214,
  // richiesta esplicita dell'utente: "farti selezionare per forza una
  // scelta così da non mettere un indirizzo a caso"). Quello arrivato da
  // "Ripeti la richiesta" o dall'account vale come già scelto. Se Google
  // non risponde si accetta il testo libero, per non bloccare la richiesta.
  const chosenAddress = useChosenAddress(Boolean(searchParams.get("via")));
  const setAddressVerified = chosenAddress.setChosen;
  // Punto dell'indirizzo scelto dai suggerimenti: "Arriva a N" conta da lì,
  // come farà lo smistamento (docs/changelog/2026-12-09-ricerca-migliorie.md).
  const [addressPoint, setAddressPoint] = useState<{ lat: number; lon: number } | null>(null);
  // Se i suggerimenti cadono mentre si scrive, si continua a scrivere in "Via o piazza".
  const streetInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (chosenAddress.lostWhileTyping) streetInputRef.current?.focus();
  }, [chosenAddress.lostWhileTyping]);
  // Elenco dei comuni scaricato a parte, subito dopo la pagina (collaudo N-01,
  // docs/changelog/2026-10-30-velocita-telefono.md): prima pesava 130 KB sul
  // primo caricamento di Richiedi preventivo e Urgente.
  const comuni = useComuni(true);
  const cityComune = comuni?.findComuneByName(city);
  /** Cambiando città l'indirizzo già scritto non vale più: si svuota insieme a civico, CAP e provincia. */
  function changeCity(next: string) {
    if (next.trim().toLowerCase() === city.trim().toLowerCase()) {
      setCity(next);
      return;
    }
    setCity(next);
    if (street.trim()) {
      setStreet("");
      setHouseNumber("");
      setPostalCode("");
      setProvince("");
    }
    setAddressVerified(false);
    setAddressPoint(null);
    const comune = comuni?.findComuneByName(next);
    if (comune) setProvince(comune.province);
  }
  // Destinatario + resto dell'indirizzo strutturato, raccolti fin da qui
  // (richiesta esplicita dell'utente: "voglio che li inserisca subito
  // appena [invia] un preventivo... ma verranno visualizzati al
  // professionista... solo quando si è conclusa la trattativa") — prima
  // raccolti solo alla schermata di accettazione preventivo. Prefillati
  // dall'account (vedi useEffect sotto, "possono essere inserite nella
  // finestra impostazioni dell'account, in modo che quando si richiede un
  // preventivo escano automaticamente compilate già nei campi"), sempre
  // modificabili qui per singola richiesta.
  const [recipientName, setRecipientName] = useState(searchParams.get("nome") ?? "");
  const [recipientSurname, setRecipientSurname] = useState(searchParams.get("cognome") ?? "");
  const [recipientPhone, setRecipientPhone] = useState(searchParams.get("telefono") ?? "");
  const [houseNumber, setHouseNumber] = useState(searchParams.get("civico") ?? "");
  const [addressExtra, setAddressExtra] = useState(searchParams.get("interno") ?? "");
  const [postalCode, setPostalCode] = useState(searchParams.get("cap") ?? "");
  const [province, setProvince] = useState(searchParams.get("provincia") ?? "");
  // A domicilio un solo campo "Indirizzo" con via e città insieme (richiesta
  // dell'utente, docs/CHANGELOG.md §264): la scelta compila città, civico, CAP
  // e provincia. Il testo mostrato nel campo è l'indirizzo intero.
  const [addressText, setAddressText] = useState(() => {
    const line = [searchParams.get("via"), searchParams.get("civico")].filter(Boolean).join(" ");
    const place = [searchParams.get("cap"), initialCity].filter(Boolean).join(" ");
    return line ? [line, place].filter(Boolean).join(", ") : "";
  });
  // Indirizzo scelto senza numero civico (es. solo la via): lo si chiede a parte.
  const [askHouseNumber, setAskHouseNumber] = useState(false);
  // Stessa cosa per CAP e provincia: Google non dà il CAP di una via senza
  // civico nelle città con più CAP (es. "Via Cesare Battisti, Roma"). Senza
  // questi campi l'errore "Indica il CAP." restava nascosto e "Avanti" non
  // faceva nulla (docs/CHANGELOG.md §356).
  const [askPostalCode, setAskPostalCode] = useState(false);
  const [askProvince, setAskProvince] = useState(false);
  // Restano visibili anche dopo la prima lettera scritta (il flag "ask" si accende scrivendo).
  const showHouseNumber = askHouseNumber || !houseNumber.trim();
  const showPostalCode = askPostalCode || !postalCode.trim();
  const showProvince = askProvince || !province.trim();
  // CAP cercato da solo appena c'è il civico, quando Google non l'ha dato
  // con l'indirizzo (§357); scritto a mano vale quello del cliente.
  const postalCodeLookup = usePostalCodeLookup({
    enabled: serviceMode === "HOME" && (askPostalCode || chosenAddress.serviceDown),
    street,
    houseNumber,
    city,
    setPostalCode,
  });

  // Istantanea dei valori reali dell'account al momento del prefill (non i
  // valori di stato, che ricadono su "" per i campi mancanti) — usata al
  // momento dell'invio per capire se il cliente ha modificato o aggiunto
  // qualcosa rispetto a quanto già salvato: richiesta esplicita
  // dell'utente ("se viene cambiato qualche campo rispetto a quelli
  // salvati e precompilati, chiedi se si vogliono salvare i nuovi dati"),
  // che estende il caso già gestito di "l'account non li aveva ancora".
  const accountSnapshotRef = useRef<Record<string, string> | null>(null);
  // True se, al momento dell'invio, almeno un campo differisce da quanto
  // già salvato nell'account (mancante in origine, oppure modificato nel
  // form) — in quel caso si propone di salvare i dati appena inseriti
  // come predefiniti dell'account.
  const [accountDataDiffers, setAccountDataDiffers] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [defaultsSaved, setDefaultsSaved] = useState(false);
  const [defaultsDeclined, setDefaultsDeclined] = useState(false);
  const [defaultsError, setDefaultsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Errore sotto il campo sbagliato del passo "Dove" (docs/CHANGELOG.md
  // §349): resta finché quel campo non cambia (`value` è il valore al momento
  // dell'errore), così sparisce da solo appena si corregge.
  const [fieldError, setFieldError] = useState<{ field: StepField; message: string; value: string } | null>(null);
  // Un problema del passo 1 (descrizione, mestiere, quando) è stato mostrato:
  // il suo campo resta rosso finché non è a posto
  // (docs/changelog/2026-11-19-campi-obbligatori-profilo.md).
  const [stepOneProblemShown, setStepOneProblemShown] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ matchedProfessionals: number; requestsCount: number } | null>(null);
  // La chiamata non è arrivata al sito: accanto all'errore compare "Riprova".
  const [networkFailed, setNetworkFailed] = useState(false);
  // Avviso "Hai già mandato questa richiesta": sotto compare "Invia comunque" (Luca, 19/11).
  const [duplicateWarned, setDuplicateWarned] = useState(false);
  // Andamento del sito (docs/CHANGELOG.md §372): ogni passo raggiunto conta
  // una volta per pagina aperta, con il lavoro scelto e se arriva dalla
  // pagina di un professionista. Dice dove ci si ferma.
  const requestOrigin = professionalProfileId ? "PROFILE" : "GENERAL";
  // Da quale pulsante del profilo è partita (§402): `da=` nell'indirizzo.
  const requestSource = profileRequestSourceOf(searchParams.get("da"));
  const countedSteps = useRef(new Set<RequestStepKey>());
  const countStepOnce = (key: RequestStepKey) => {
    if (countedSteps.current.has(key)) return;
    countedSteps.current.add(key);
    countRequestStep(key, categorySlug, requestOrigin, requestSource);
  };
  useEffect(() => {
    const key: RequestStepKey = step === 1 ? "LAVORO" : step === 2 ? "DOVE" : "RIEPILOGO";
    if (countedSteps.current.has(key)) return;
    countedSteps.current.add(key);
    countRequestStep(key, categorySlug, requestOrigin, requestSource);
  }, [step, categorySlug, requestOrigin, requestSource]);
  // Una foto/video selezionato prima di autenticarsi (`file` valorizzato)
  // resta locale — anteprima via `URL.createObjectURL`, mai caricata su
  // Cloudinary finché non esiste un token — e viene caricata solo al
  // momento dell'invio effettivo (`doSubmit`). Una volta autenticati, ogni
  // nuova selezione carica subito come prima (`file: null`, `url` è già
  // l'URL Cloudinary reale). Richiesta esplicita dell'utente, "Verbale
  // Cognitivo" F2.2: anche le foto devono restare compilabili da anonimo.
  // Ogni riquadro ha il suo stato e la sua percentuale; "Invia" aspetta che
  // tutto sia caricato (docs/changelog/2026-11-18-video-che-carica-ancora.md).
  const media = useRequestMedia(token, MAX_PHOTOS);
  const photos = media.items;
  // Chiudere la pagina mentre un video si carica o la richiesta parte lo
  // perderebbe: il browser chiede prima conferma.
  const leavingLosesWork = isSubmitting || media.uploadingCount > 0;
  useEffect(() => {
    if (!leavingLosesWork) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [leavingLosesWork]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Riga grigia (non un errore, il rosso è solo per gli errori) quando si scelgono più file dei posti liberi.
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  // Ordine delle foto: si trascinano col dito, col mouse o con le frecce
  // (richiesta di Luca del 18/11, docs/changelog/2026-11-18-luci-ia-solo-con-ia.md).
  const {
    containerRef: photoReorderRef,
    itemProps: photoReorderItemProps,
    announcement: photoReorderAnnouncement,
  } = usePhotoReorder({
    count: photos.length,
    move: (from, to) => media.move(from, to),
    label: (index) => (photos[index]?.isVideo ? `Video ${index + 1}` : `Foto ${index + 1}`),
  });

  // La foto della ricerca con foto, se la richiesta nasce da lì: già allegata, si può togliere
  // (docs/changelog/2026-11-13-ricerca-con-foto.md). Resta solo nel browser fino all'invio.
  const [photoFromSearch, setPhotoFromSearch] = useState(false);
  useEffect(() => {
    const file = searchPhotoFor(searchParams.get("descrizione") ?? "");
    if (!file) return;
    // La foto è nel browser (sessionStorage), che il server non vede: si legge solo dopo il primo disegno.
    // È già rimpicciolita e senza GPS.
    if (!media.add(file, { cleaned: true, onlyIfEmpty: true })) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhotoFromSearch(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  // Se dal testo l'IA non capisce il mestiere, guarda la prima foto per il
  // professionista (scelta di Luca, docs/changelog/2026-11-14-foto-per-il-professionista.md):
  // una sola chiamata, solo in quel caso, con la copia piccola già senza GPS.
  // Con soli video si guarda un fotogramma del primo, preso nel browser.
  const photoTurnstileToken = useRef<string | null>(null);
  const [photoTurnstileReset, setPhotoTurnstileReset] = useState(0);
  const [readingFirstPhoto, setReadingFirstPhoto] = useState(false);
  const [categoryFromPhoto, setCategoryFromPhoto] = useState<ProfessionalCategorySlug | null>(null);
  const firstPhotoTriedRef = useRef("");
  // La prima foto dell'elenco; se il cliente ha tolto le foto e restano video,
  // un fotogramma del primo video.
  // La prima foto deve essere una foto solo dove l'IA può guardarla.
  // Babysitter: niente foto; Dogsitter: foto del cane facoltative, non "del problema"
  // (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
  const photosAllowed = requestPhotosAllowed(categorySlugs);
  const dogPhotos = photosAllowed && categorySlugs.length > 0 && categorySlugs.every((slug) => slug === DOG_PHOTO_CATEGORY_SLUG);
  const firstMustBePhoto = suggestionsOn && !dogPhotos;
  // Diventata una richiesta per la babysitter: le foto già messe si tolgono (non partono e non restano caricate).
  useEffect(() => {
    if (photosAllowed || photos.length === 0) return;
    for (const photo of photos) media.remove(photo.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photosAllowed, photos.length]);
  const photoFirstOnly = firstMustBePhoto && photos.length === 0;
  const firstPhotoUrl = (photos.find((item) => !item.isVideo) ?? photos[0])?.id ?? null;
  const textNotUnderstoodByAi =
    notUnderstood && checkedDescription?.text === typedDescription && checkedDescription.result.categories.length === 0;
  useEffect(() => {
    if (!textNotUnderstoodByAi || !firstPhotoUrl) return;
    const blob = media.aiCopyOf(firstPhotoUrl);
    const key = `${typedDescription}\n${firstPhotoUrl}`;
    if (!blob || firstPhotoTriedRef.current === key) return;
    firstPhotoTriedRef.current = key;
    const text = typedDescription;
    let cancelled = false;
    void (async () => {
      setReadingFirstPhoto(true);
      try {
        for (let waited = 0; isTurnstileEnabled() && !photoTurnstileToken.current && waited < 8000; waited += 250) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        const turnstileToken = photoTurnstileToken.current ?? undefined;
        if (isTurnstileEnabled() && !turnstileToken) return;
        // Il token vale una volta sola.
        photoTurnstileToken.current = null;
        setPhotoTurnstileReset((n) => n + 1);
        const read = await apiClient.analyzeProblemPhoto(blob, { description: text, city: city.trim() || undefined, turnstileToken });
        if (!read.photoId || cancelled) return;
        const result = await apiClient.matchProblem({ description: text, city: city.trim() || undefined, photo: read.photoId, ...uncountedSearch() }, token);
        if (cancelled || result.categories.length === 0) return;
        setCheckedDescription({ text, result });
        setCategoryFromPhoto(result.question ? null : (result.categories[0] ?? null));
      } catch {
        // IA spenta, occupata o foto non leggibile: si sceglie la categoria a mano, come prima.
      } finally {
        if (!cancelled) setReadingFirstPhoto(false);
      }
    })();
    return () => {
      cancelled = true;
      setReadingFirstPhoto(false);
    };
    // aiCopiesVersion: il fotogramma di un video arriva dopo il riquadro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textNotUnderstoodByAi, firstPhotoUrl, typedDescription, city, media.aiCopiesVersion]);
  // Gate di autenticazione spostato al momento dell'invio (F2.2): il modulo
  // resta sempre compilabile da anonimo, il gate compare solo qui, senza
  // mai far perdere quanto già scritto/selezionato (nessuna navigazione).
  const [showAuthGate, setShowAuthGate] = useState(false);
  // Vero tra "l'utente si è appena autenticato dal gate" e "l'effetto sotto
  // ha potuto rileggere il nuovo token dal contesto" — l'invio vero riparte
  // da lì, mai dalla chiusura di handleSubmit (che avrebbe ancora in mano
  // il vecchio `token` nullo, un problema di closure stale).
  const [pendingSubmit, setPendingSubmit] = useState(false);

  // Prefill dai dati dell'account (richiesta esplicita dell'utente), una
  // sola volta appena `user` è disponibile: gli useState sopra sono
  // dichiarati prima che `user` sia noto (il componente ritorna null
  // mentre isLoading è vero, ma gli hook restano comunque eseguiti in
  // ordine ad ogni render), quindi il valore iniziale da solo non basta.
  // Fatto durante il render, come /account con i propri campi.
  const [prefilledFromAccount, setPrefilledFromAccount] = useState(false);
  if (user && !prefilledFromAccount) {
    setPrefilledFromAccount(true);
    // I valori arrivati dall'URL (es. "Ripeti la richiesta") hanno la
    // precedenza: l'account riempie solo i campi ancora vuoti.
    setRecipientName((prev) => prev || user.name || "");
    setRecipientSurname((prev) => prev || user.surname || "");
    setRecipientPhone((prev) => prev || user.phone || "");
    setStreet((prev) => prev || user.street || "");
    // Indirizzo già salvato nell'account: vale come scelto, finché non si cambia via o città.
    if (user.street) {
      setAddressVerified(true);
      const line = [user.street, user.houseNumber].filter(Boolean).join(" ");
      const place = [user.postalCode, user.city].filter(Boolean).join(" ");
      setAddressText((prev) => prev || [line, place].filter(Boolean).join(", "));
    }
    setHouseNumber((prev) => prev || user.houseNumber || "");
    setAddressExtra((prev) => prev || user.addressExtra || "");
    setPostalCode((prev) => prev || user.postalCode || "");
    setProvince((prev) => prev || user.province || "");
    setCity((prev) => prev || user.city || "");
  }
  // Senza un indirizzo nell'account si propone quello dell'ultima richiesta
  // a domicilio (collaudo 08/11, gruppo 7): riempie solo i campi ancora
  // vuoti, e l'indirizzo vale come già scelto, come quello dell'account.
  const lastAddressAskedRef = useRef(false);
  const [lastAddress, setLastAddress] = useState<LastRequestAddress | null>(null);
  useEffect(() => {
    if (!user || !token || user.street || searchParams.get("via") || lastAddressAskedRef.current) return;
    lastAddressAskedRef.current = true;
    let cancelled = false;
    apiClient
      .lastGuidedRequestAddress(token)
      .then(({ address }) => {
        if (!cancelled && address) setLastAddress(address);
      })
      // Solo un aiuto: se non arriva, il modulo resta com'è.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, token, searchParams]);
  // Applicato durante il render, come il prefill dall'account qui sopra.
  const [lastAddressApplied, setLastAddressApplied] = useState(false);
  if (lastAddress && !lastAddressApplied) {
    setLastAddressApplied(true);
    if (!street.trim()) {
      setStreet(lastAddress.street);
      setAddressVerified(true);
      const line = [lastAddress.street, lastAddress.houseNumber].filter(Boolean).join(" ");
      const place = [lastAddress.postalCode, lastAddress.city].filter(Boolean).join(" ");
      setAddressText((prev) => prev || [line, place].filter(Boolean).join(", "));
      setHouseNumber((prev) => prev || lastAddress.houseNumber || "");
      setAddressExtra((prev) => prev || lastAddress.addressExtra || "");
      setPostalCode((prev) => prev || lastAddress.postalCode || "");
      setProvince((prev) => prev || lastAddress.province || "");
      setCity((prev) => prev || lastAddress.city || "");
    }
  }
  // Istantanea dei valori REALI dell'account (non del form, che può
  // ricadere su valori arrivati dall'URL) — confrontata al momento
  // dell'invio per rilevare sia campi mancanti sia campi modificati.
  useEffect(() => {
    if (!user || accountSnapshotRef.current) return;
    accountSnapshotRef.current = {
      name: user.name ?? "",
      surname: user.surname ?? "",
      phone: user.phone ?? "",
      street: user.street ?? "",
      houseNumber: user.houseNumber ?? "",
      addressExtra: user.addressExtra ?? "",
      postalCode: user.postalCode ?? "",
      city: user.city ?? "",
      province: user.province ?? "",
    };
  }, [user]);

  // Prima un solo input senza `capture`, per il menu nativo del telefono
  // (richiesta dell'utente). Su Android quel menu non offre sempre la
  // fotocamera, quindi dal 15/11 dal telefono si apre il menu di PhotoPicker
  // con "Scatta una foto", "Fai un video" e "Scegli dalla galleria", come il
  // "+" della chat (docs/changelog/2026-11-15-foto-sotto-la-descrizione.md).

  // Riparte da sola non appena il token diventa disponibile dopo il gate
  // (login/registrazione appena completati dentro InlineAuthGate, senza
  // mai lasciare questa pagina) — legge il token corrente dal contesto,
  // mai quello (nullo) catturato dalla chiusura di handleSubmit.
  useEffect(() => {
    if (!pendingSubmit || !token) return;
    // Avvia l'invio vero (chiamate all'API): solo un effetto può farlo.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPendingSubmit(false);
    setShowAuthGate(false);
    // doSubmit è una function declaration più in basso, dopo i return
    // condizionali: c'è già quando l'effetto parte.
    // eslint-disable-next-line react-hooks/immutability
    void doSubmit(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSubmit, token]);

  if (isLoading) {
    return <GuidedRequestHeading title={title} subtitle={subtitle} />;
  }

  if (result) {
    return (
      <RequestSentScreen
        professionalName={professionalProfileId ? (shownProfessionalName ?? null) : null}
        professionalImageUrl={shownProfessionalImage}
        professionalVerified={professional?.verified ?? false}
        professionalKind={professional?.professionalKind ?? null}
        avgResponseTimeMinutes={professional?.avgResponseTimeMinutes ?? null}
        categorySlug={waitingTrade ? WAITING_REQUEST_HOST_CATEGORY : (selectedCategory?.slug ?? categorySlug)}
        categoryLabels={waitingTrade ? [waitingTrade] : selectedCategories.map((c) => c.label)}
        waitingTrade={waitingTrade}
        city={city}
        isUrgent={isUrgent}
        matchedProfessionals={result.matchedProfessionals}
        requestsCount={result.requestsCount}
        chosenNames={chosenMode ? chosenNames : null}
        phoneInvite={token ? <PhoneConfirmInvite token={token} /> : null}
        saveDefaults={
          accountDataDiffers && !defaultsDeclined ? (
            <div className="request-sent-save" role="group" aria-label="Salvare i dati">
              {defaultsSaved ? (
                <p role="status" className="request-sent-saved">
                  Dati salvati nel tuo account.
                </p>
              ) : (
                <>
                  <p>Salvare nome, telefono e indirizzo per la prossima volta?</p>
                  <div className="request-sent-save-actions">
                    {/* Due risposte chiare invece di "Salva / No" (docs/CHANGELOG.md §349). */}
                    <Button
                      variant="primary"
                      size="2"
                      height={44}
                      onPress={handleSaveAsDefaults}
                      disabled={savingDefaults}
                      opacity={savingDefaults ? 0.6 : 1}
                    >
                      {savingDefaults ? "Salvataggio..." : "Sì, salva"}
                    </Button>
                    <Button variant="secondary" size="2" height={44} onPress={() => setDefaultsDeclined(true)} disabled={savingDefaults}>
                      No, grazie
                    </Button>
                  </div>
                  {defaultsError ? (
                    <Text role="alert" color={brand.urgenza} fontSize={13} width="100%">
                      {defaultsError}
                    </Text>
                  ) : null}
                </>
              )}
            </div>
          ) : null
        }
      />
    );
  }

  async function handleSaveAsDefaults() {
    if (!token) return;
    setSavingDefaults(true);
    setDefaultsError(null);
    try {
      await apiClient.updateAccount(token, {
        name: recipientName.trim() || undefined,
        surname: recipientSurname.trim() || undefined,
        phone: recipientPhone.trim() || undefined,
        street: street.trim() || undefined,
        houseNumber: houseNumber.trim() || undefined,
        addressExtra: addressExtra.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        city: city.trim() || undefined,
        province: province.trim() || undefined,
      });
      await refreshUser();
      setDefaultsSaved(true);
    } catch (err) {
      setDefaultsError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setSavingDefaults(false);
    }
  }

  /** Valore attuale di un campo del passo "Dove", per sapere quando l'errore sotto di esso non vale più. */
  function fieldValue(field: StepField): string {
    switch (field) {
      case "nome":
        return `${recipientName}\u0000${recipientSurname}`;
      case "telefono":
        return recipientPhone;
      case "indirizzo":
        return `${addressText}\u0000${street}`;
      case "citta":
        return city;
      case "civico":
        return houseNumber;
      case "cap":
        return postalCode;
      case "provincia":
        return province;
    }
  }

  /** Errore sotto il campo (se ancora valido) o riga rossa in fondo per i problemi senza campo. */
  function showProblem(problem: StepProblem) {
    if (!problem.field) {
      setError(problem.message);
      if (problem.focus) setStepOneProblemShown(true);
      const target = problem.focus;
      if (target) setTimeout(() => focusStepOneTarget(target), 50);
      return;
    }
    const field = problem.field;
    setFieldError({ field, message: problem.message, value: fieldValue(field) });
    // Dopo il render: il campo può stare in un passo appena riaperto. Se il
    // campo non è sulla pagina, il messaggio va nella riga rossa in fondo:
    // un "Avanti" che non fa nulla senza dire perché non deve più capitare.
    setTimeout(() => {
      if (!focusGuidedField(field)) setError(problem.message);
    }, 50);
  }

  function fieldErrorFor(field: StepField): ReactNode {
    if (!fieldError || fieldError.field !== field || fieldError.value !== fieldValue(field)) return null;
    return (
      <span id={`guided-field-${field}-error`} role="alert" style={{ color: brand.urgenza, fontSize: 13, fontWeight: 600, flexBasis: "100%" }}>
        {fieldError.message}
      </span>
    );
  }

  function fieldInvalid(field: StepField): true | undefined {
    return fieldError && fieldError.field === field && fieldError.value === fieldValue(field) ? true : undefined;
  }

  /** Controlli del passo 1 (il lavoro) e del passo 2 (dove): null se tutto a posto. */
  function validateStep(which: 1 | 2): StepProblem | null {
    if (which === 1) {
      if (description.trim().length < 10) return { message: "Descrivi il lavoro con almeno 10 caratteri.", focus: "descrizione" };
      const contactProblem = requestTextContactMessage(description);
      if (contactProblem) return { message: contactProblem, focus: "descrizione" };
      if (!categorySlug && !waitingTrade) return { message: openQuestion ? "Rispondi alla domanda o scegli una categoria." : "Scegli almeno una categoria.", focus: "categorie" };
      // Con un orario scelto in agenda la risposta si ricava dal giorno (vedi goToStep).
      if (!timing && !finalPreferredDate) return { message: "Scegli quando ti serve.", focus: "quando" };
      if (chosenOfflineText) return { message: chosenOfflineText };
      return null;
    }
    // Città obbligatoria anche online se la richiesta è generale: decide a
    // chi arriva (docs/CHANGELOG.md §210).
    if (serviceMode === "ONLINE" && !professionalProfileId && !city.trim()) return { message: "Indica la città: la richiesta arriva ai professionisti della zona.", field: "citta" };
    // Finché l'elenco non è arrivato decide il server, che controlla la città comunque.
    if (city.trim() && comuni && !cityComune) return { message: "Scegli la città dall'elenco dei comuni.", field: "citta" };
    // Città, indirizzo e destinatario obbligatori a domicilio: per una
    // consulenza online restano facoltativi (richiesta esplicita dell'utente).
    if (serviceMode === "HOME") {
      if (chosenAddress.missing) return { message: addressText.trim() ? ADDRESS_NOT_CHOSEN_MESSAGE : "Indica l'indirizzo.", field: "indirizzo" };
      if (!city.trim()) return { message: "Indica la città in cui serve il lavoro.", field: "citta" };
      if (!street.trim()) return { message: "Indica l'indirizzo.", field: "indirizzo" };
      if (!recipientName.trim() || !recipientSurname.trim()) return { message: "Indica nome e cognome di chi riceverà il professionista.", field: "nome" };
      if (!recipientPhone.trim()) return { message: "Indica un numero di telefono.", field: "telefono" };
      if (!isPlausiblePhoneNumber(recipientPhone)) return { message: "Controlla il numero di telefono: sembra incompleto o troppo lungo.", field: "telefono" };
      if (!houseNumber.trim()) return { message: "Indica il numero civico.", field: "civico" };
      if (!postalCode.trim()) return { message: "Indica il CAP.", field: "cap" };
      if (!province.trim()) return { message: "Indica la provincia.", field: "provincia" };
    }
    return null;
  }

  async function goToStep(next: 1 | 2 | 3) {
    setError(null);
    if (next > step) {
      const problem = validateStep(1) ?? (next === 3 ? validateStep(2) : null);
      if (problem) {
        showProblem(problem);
        if (validateStep(1)) setStep(1);
        return;
      }
      // Con un orario scelto il "quando" lo dice il giorno, anche se prima si era toccata un'altra risposta.
      if (finalPreferredDate && timingForPreferredDate(finalPreferredDate) !== timing) chooseTiming(timingForPreferredDate(finalPreferredDate));
    }
    // CAP scritto a mano: se è di un'altra città lo si dice subito (§357).
    // Nel dubbio o senza risposta si va avanti.
    if (next === 3 && serviceMode === "HOME" && postalCodeLookup.typed && postalCode.trim() && city.trim()) {
      const problem = await postalCodeCityProblem(postalCode, city);
      if (problem) {
        setAskPostalCode(true);
        showProblem({ message: problem, field: "cap" });
        return;
      }
    }
    if (next === 3 && !professionalProfileId && !chosenMode && !waitingTrade) {
      for (const slug of categorySlugs) {
        const availability = await apiClient.generalRequestAvailability(slug, city).catch(() => null);
        const closed = availability && !availability.open ? availability.closedScope : null;
        setGeneralClosed(closed);
        setClosedCategorySlug(closed ? slug : null);
        if (closed) return;
      }
    }
    if (next === 3 && chosenMode) {
      setReach({ standard: chosenIds.length, urgent: chosenIds.length });
    } else if (next === 3 && waitingTrade) {
      // Nessuno vicino per ora: il riepilogo lo dice senza numero.
      setReach(null);
    } else if (next === 3) {
      // Numero vero per il riepilogo; se l'API non risponde resta il testo senza numero.
      setReach(null);
      apiClient
        .guidedRequestReach({ categorySlugs, city, serviceMode, professionalProfileId, point: serviceMode === "ONLINE" ? null : addressPoint })
        .then(setReach)
        .catch(() => setReach(null));
    }
    setStep(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit(sendAnyway = false) {
    setError(null);
    setNetworkFailed(false);
    setDuplicateWarned(false);
    const problem = validateStep(1) ?? validateStep(2);
    if (problem) {
      // Un campo del passo "Dove" sbagliato: si torna lì, con l'errore sotto il campo.
      if (problem.field) setStep(2);
      showProblem(problem);
      return;
    }
    // Dogsitter: la dichiarazione del proprietario è obbligatoria (Termini punto 14).
    if (!waitingTrade && petDeclarationRequired(requestSlugs) && !petDeclaration) {
      setError(PET_DECLARATION_ERROR);
      document.getElementById("pet-declaration")?.focus();
      return;
    }
    // Gate di autenticazione all'ultimo passo prima dell'invio (F2.2): tutto
    // il resto del modulo resta compilabile da anonimo.
    if (!user || !token) {
      setShowAuthGate(true);
      countStepOnce("ACCESSO");
      return;
    }
    await doSubmit(token, sendAnyway);
  }

  async function doSubmit(activeToken: string, sendAnyway = false) {
    setIsSubmitting(true);
    try {
      // Prima tutte le foto e i video: quelli scelti prima dell'accesso si
      // caricano ora, quelli che si stanno ancora caricando si aspettano
      // (con la percentuale sopra il pulsante). La richiesta non parte mai
      // senza un file che il cliente ha aggiunto
      // (docs/changelog/2026-11-18-video-che-carica-ancora.md).
      const uploadedUrls = await media.waitAll(activeToken);
      if (!uploadedUrls) {
        setError(
          "Una foto o un video non si è caricato, quindi la richiesta non è partita. Riprova o toglilo nel primo passo, poi premi di nuovo Invia.",
        );
        return;
      }
      // Rete caduta: si riprova da soli una volta, senza mai mandarla due volte
      // (docs/changelog/2026-11-19-errore-di-rete-in-italiano.md).
      const trimmedDescription = description.trim();
      // "Invia comunque" vale solo per il primo invio: la riprova da sola dopo
      // una rete caduta non crea mai una seconda richiesta.
      const sent = await sendRequestDespiteNetwork((isRetry) => apiClient.createGuidedRequest(activeToken, {
        ...(sendAnyway && !isRetry ? { sendAnyway: true } : {}),
        // In attesa di un mestiere: categoria di comodo, il server decide a chi arriva dal mestiere.
        categorySlug: waitingTrade ? WAITING_REQUEST_HOST_CATEGORY : ((requestSlugs[0] ?? categorySlug) as ProfessionalCategorySlug),
        extraCategorySlugs: professionalProfileId || waitingTrade ? [] : requestSlugs.slice(1),
        ...(waitingTrade
          ? { waitingTrade, waitingTradeKey: isWaitingTradeKey(searchParams.get("attesaChiave")) ? (searchParams.get("attesaChiave") ?? undefined) : undefined }
          : {}),
        description: description.trim(),
        city: city.trim() || undefined,
        address: street.trim() || undefined,
        recipientName: recipientName.trim() || undefined,
        recipientSurname: recipientSurname.trim() || undefined,
        recipientPhone: recipientPhone.trim() || undefined,
        houseNumber: houseNumber.trim() || undefined,
        addressExtra: addressExtra.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        province: province.trim() || undefined,
        isUrgent,
        timing: timing ?? (finalPreferredDate ? timingForPreferredDate(finalPreferredDate) : undefined),
        serviceMode,
        photoUrls: requestPhotosAllowed(requestSlugs) ? uploadedUrls : [],
        professionalProfileId,
        professionalProfileIds: chosenMode ? chosenIds : undefined,
        forwardIfNoReply: professionalProfileId ? forwardIfNoReply : false,
        boardAllowed,
        meetingMode: !waitingTrade && requestSlugs.some(isCareCategory) ? (meetingMode ?? undefined) : undefined,
        petDeclaration: !waitingTrade && petDeclarationRequired(requestSlugs) ? petDeclaration : undefined,
        viaProfessionalLink: professionalProfileId && viaPersonalLink ? true : undefined,
        preferredDate: finalPreferredDate,
        preferredTimeSlot: finalPreferredTimeSlot,
        trafficSource: storedTrafficSource(),
        // Per contare in admin se la categoria proposta resta (non quando arrivava dal link).
        suggestedCategorySlug: suggestionsOn && !startedWithCategory ? (autoApplied ?? undefined) : undefined,
      }), activeToken, trimmedDescription);
      // Solo per un intervento a domicilio: i campi destinatario/indirizzo
      // restano vuoti (mai riempiti) per una richiesta Online, confrontarli
      // avrebbe proposto di "salvare" dati vuoti su un account che magari
      // li aveva già — richiesta esplicita dell'utente, ma applicabile solo
      // ai campi realmente compilabili in questo invio.
      if (serviceMode === "HOME") {
        const snapshot = accountSnapshotRef.current;
        const current: Record<string, string> = {
          name: recipientName.trim(),
          surname: recipientSurname.trim(),
          phone: recipientPhone.trim(),
          street: street.trim(),
          houseNumber: houseNumber.trim(),
          addressExtra: addressExtra.trim(),
          postalCode: postalCode.trim(),
          city: city.trim(),
          province: province.trim(),
        };
        // Lo stesso numero con o senza "+39" non conta come cambiato.
        const comparable = (key: string, v: string) => (key === "phone" ? normalizePhoneNumber(v) : v);
        const differs = !snapshot || Object.keys(current).some((key) => comparable(key, current[key]!) !== comparable(key, snapshot[key] ?? ""));
        setAccountDataDiffers(differs);
      }
      setResult(sent);
      countStepOnce("INVIATA");
      countPriceToolRequest();
    } catch (err) {
      setNetworkFailed(isNetworkError(err));
      // Stessa richiesta mandata da poco: avviso, poi decide il cliente con "Invia comunque".
      setDuplicateWarned(err instanceof ApiError && err.code === DUPLICATE_REQUEST_CODE);
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSubmitting(false);
    }
  }

  // Il riquadro compare subito e il caricamento parte in sottofondo (da
  // registrati; da non registrati all'invio, dopo l'accesso, F2.2): niente
  // attese prima, così "Invia" non trova mai un file "a metà" che non sa di
  // dover aspettare (docs/changelog/2026-11-18-video-che-carica-ancora.md).
  // Cloudinary poi ridimensiona e comprime lato server.
  async function addPhoto(picked: File) {
    setPhotoError(null);
    media.add(picked);
  }

  // Più foto o video scelti insieme dalla galleria (richiesta di Luca del
  // 18/11, docs/changelog/2026-11-18-luci-ia-solo-con-ia.md): nell'ordine
  // scelto, fino a MAX_PHOTOS; quelli in più si dicono in una riga. Ognuno
  // parte subito col suo riquadro (useRequestMedia).
  async function addPhotos(picked: File[]) {
    const kept = picked.slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    setPhotoNotice(
      picked.length > kept.length
        ? `Si possono aggiungere fino a ${MAX_PHOTOS} foto o video: ne abbiamo ${kept.length === 1 ? "aggiunto 1" : `aggiunti ${kept.length}`}.`
        : null,
    );
    for (const file of kept) await addPhoto(file);
  }

  function removePhoto(id: string) {
    setPhotoNotice(null);
    media.remove(id);
  }

  // Campo della città: con il titolo "Città" nella consulenza online; a
  // domicilio insieme agli altri campi dell'indirizzo, solo se i suggerimenti
  // non funzionano (altrimenti la scelta dell'indirizzo la compila).
  const cityInput = (
    // `.guided-city`: stesso fondo bianco degli altri campi (prima grigio, docs/CHANGELOG.md §154).
    // A domicilio stessa misura e bordo degli altri campi dell'indirizzo (`.guided-city-inline`).
    <div
      id="guided-field-citta"
      className={`${serviceMode === "HOME" ? "guided-city guided-city-inline" : "guided-city"}${fieldInvalid("citta") ? " guided-invalid" : ""}`}
    >
      <YStack
        borderWidth={1}
        borderColor={serviceMode === "HOME" ? brand.bordoCampo : brand.filetto}
        borderRadius={serviceMode === "HOME" ? 6 : "4"}
        backgroundColor={brand.calce}
      >
        <Autocomplete
          items={comuni?.allItalianCityNames() ?? NO_CITIES}
          getKey={(item) => item}
          getLabel={(item) => item}
          onSelect={changeCity}
          value={city}
          onChangeText={changeCity}
          placeholder={serviceMode === "HOME" ? "Città" : "Es. Roma"}
          size="5"
          minChars={3}
        />
      </YStack>
    </div>
  );
  const cityField = (
    <YStack gap="2">
      <FieldLabel>{cityOptional ? "Città (facoltativa)" : "Città"}</FieldLabel>
      {cityInput}
      {fieldErrorFor("citta")}
      {cityOptional ? (
        // Richiesta esplicita dell'utente: "la città poiché si è
        // selezionato online non dev'essere obbligatoria... deve
        // esserci scritto che non è obbligatorio inserire la città, ma
        // se pensi che sia necessario anche un intervento sul posto
        // successivo puoi iniziare la ricerca nella zona
        // dell'intervento" — spiega sia perché il campo è facoltativo
        // sia perché può comunque avere senso compilarlo.
        // Riga breve e il perché nella "i" (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md).
        <Text fontSize={13} color={brand.grafite70} data-riga-breve="">
          Per una consulenza online la città non è obbligatoria.{" "}
          <InfoTip label="perché indicare la città" title="Città per l'online" testId="info-citta-online">
            Se in un secondo momento può servire anche un lavoro sul posto, indicala comunque: potrai usarla per iniziare la ricerca
            nella zona del lavoro.
          </InfoTip>
        </Text>
      ) : null}
    </YStack>
  );

  const stepOneInvalid = stepOneProblemShown ? validateStep(1)?.focus : undefined;
  return (
    <>
    <YStack className="guided-request-form" width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
      <YStack width="100%" maxWidth={560} gap="5">
        <YStack gap="3">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="8" color={brand.inchiostro}>
            {title}
          </Text>
          {professionalProfileId && shownProfessionalName ? (
            // Richiesta rivolta a un professionista specifico (si arriva dal
            // suo profilo pubblico o da una fascia della sua agenda): il
            // sottotitolo generico ("lo inviamo subito ai professionisti
            // compatibili nella tua zona") era fuorviante, il cliente non
            // capiva che stava scrivendo a lui e non a un elenco di
            // professionisti — richiesta esplicita dell'utente. Riquadro con
            // foto+nome al posto del sottotitolo generico, non in aggiunta.
            <>
              <XStack
                  alignItems="center"
                  gap="3"
                  alignSelf="stretch"
                  backgroundColor={brand.calce}
                  borderWidth={1}
                  borderColor={brand.filetto}
                  borderRadius={radiusDoc}
                  paddingHorizontal="4"
                  paddingVertical="3"
                >
                <ProfessionalAvatar imageUrl={shownProfessionalImage} categorySlug={selectedCategory?.slug ?? categorySlug} size={48} />
                <YStack flex={1} minWidth={0}>
                  <Text fontSize={13} color={brand.grafite70}>
                    Stai inviando una richiesta a
                  </Text>
                  <Text fontFamily="heading" fontWeight="800" fontSize="5" color={brand.grafite}>
                    {shownProfessionalName}
                  </Text>
                  {professional ? (
                    <Text fontSize={13} color={brand.grafite70}>
                      {[
                        professional.categoryLabel,
                        professional.rating !== null && professional.reviewCount > 0
                          ? `★ ${professional.rating.toLocaleString("it-IT")} (${professional.reviewCount})`
                          : null,
                        professional.avgResponseTimeMinutes !== null
                          ? respondsRightAway(professional.avgResponseTimeMinutes)
                            ? "di solito risponde subito"
                            : `di solito risponde in ${formatResponseTime(professional.avgResponseTimeMinutes)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  ) : null}
                </YStack>
                <RemoveChosenButton
                  name={shownProfessionalName}
                  onPress={() => sendOnlyTo([], `Hai tolto ${shownProfessionalName}: la richiesta andrà ai professionisti della zona.`)}
                />
              </XStack>
              {professional && !professional.acceptingRequests ? (
                // Account in pausa per l'abbonamento (docs/CHANGELOG.md §162): il server rifiuterebbe l'invio.
                <Text color={brand.urgenza} fontWeight="700">
                  {shownProfessionalName} al momento non accetta nuove richieste. Toglilo con la X: la richiesta andrà ai professionisti della tua zona.
                </Text>
              ) : (
                <Text color={brand.grafite70}>Descrivi il lavoro: la richiesta arriva a {withFinalDot(shownProfessionalName ?? "")}</Text>
              )}
            </>
          ) : chosenMode ? (
            <ChosenProsHeading
              pros={chosenPros}
              count={chosenIds.length}
              categorySlug={selectedCategory?.slug ?? categorySlug}
              paused={chosenPaused}
              offlineIds={chosenOfflineText ? chosenOffline.map((pro) => pro.id) : []}
              onRemove={(removed) =>
                sendOnlyTo(
                  chosenPros.filter((pro) => pro.id !== removed.id),
                  `Hai tolto ${removed.businessName}: ${chosenIds.length - 1 === 1 ? "la richiesta va solo all'altro professionista." : `la richiesta va ai ${chosenIds.length - 1} rimasti.`}`,
                )
              }
            />
          ) : (
            <Text color={brand.grafite70}>{waitingTrade ? "Descrivi il lavoro: oggi nessuno lo fa vicino a te, la richiesta aspetta il primo che si iscrive nella tua zona." : subtitle}</Text>
          )}
          {/* Sempre nella pagina, così i lettori di schermo leggono l'avviso quando compare. */}
          <Text role="status" color={brand.grafite70} fontSize={14} display={targetNotice ? "flex" : "none"}>
            {targetNotice}
          </Text>
        </YStack>

        {generalClosed ? (
          <GeneralRequestsClosedNotice
            scope={generalClosed}
            categorySlug={closedCategorySlug ?? (categorySlug || null)}
            categoryLabel={PROFESSIONAL_CATEGORIES.find((c) => c.slug === (closedCategorySlug ?? categorySlug))?.label ?? null}
            city={city}
            canRemove={Boolean(closedCategorySlug) && categorySlugs.length > 1}
            onRemove={() => {
              if (closedCategorySlug) toggleCategory(closedCategorySlug);
            }}
          />
        ) : null}

        {generalClosed === "GLOBAL" ? null : (
        <>
        <StepIndicator step={step} onGo={(next) => void goToStep(next)} />

        {step === 1 ? (
          <>
        <YStack gap="2">
          <FieldLabel>Dove si fa il lavoro</FieldLabel>
          {/* Prima scelta del modulo (Luca, 03/11/2026): decide il resto, con "Online" l'indirizzo non serve. */}
          {/* Resa a interruttore/toggle (richiesta esplicita dell'utente),
              non più due caselle indipendenti: un'unica pista con le due
              opzioni affiancate, quella attiva evidenziata piena — stesso
              principio già in uso per i tab "A domicilio"/"Online" di
              SearchBar (packages/ui), qui applicato inline perché questo
              toggle controlla anche la visibilità del blocco destinatario
              sotto, non solo un filtro di ricerca. */}
          <XStack
                      gap="1"
                      padding={4}
                      borderRadius="10"
                      backgroundColor={brand.gesso}
                      alignSelf="flex-start"
                      borderWidth={1}
                      borderColor={brand.filetto}
                    >
            {(
              [
                { value: "HOME", label: "A domicilio", icon: "house" },
                { value: "ONLINE", label: "Online", icon: "video" },
              ] as const
            ).map((option) => {
              const active = serviceMode === option.value;
              const off = option.value === "ONLINE" && onlineOff;
              return (
                <XStack
                  key={option.value}
                  alignItems="center"
                  gap="2"
                  paddingHorizontal="3"
                  paddingVertical="2"
                  borderRadius="10"
                  backgroundColor={active ? brand.cianografiaPieno : "transparent"}
                  cursor={off ? "not-allowed" : "pointer"}
                  opacity={off ? 0.45 : 1}
                  onPress={() => {
                                    if (off) return;
                                    setServiceMode(option.value);
                                    // Un orario scelto per una modalità può non valere per
                                    // l'altra (fasce home/online indipendenti) — richiesta
                                    // esplicita dell'utente, "differenzia sempre se si è
                                    // partiti con una consulenza online": cambiare modalità
                                    // a mano azzera la scelta, il nuovo fetch sotto ripopola
                                    // il selettore con le fasce della modalità corretta.
                                    setSelectedSlotValue("");
                                  }}
                  role="button"
                  aria-pressed={active}
                  aria-disabled={off || undefined}
                  aria-label={off ? `${option.label}, non disponibile` : option.label}
                >
                  <Icon name={option.icon} size={15} color={active ? "white" : brand.grafite70} />
                  <Text color={active ? "white" : brand.grafite70} fontWeight="600">
                    {option.label}
                  </Text>
                </XStack>
              );
            })}
          </XStack>
          {onlineOff ? (
            <Text fontSize={13} color={brand.grafite70}>
              {onlineOffText}
            </Text>
          ) : chosenOfflineText ? (
            <Text fontSize={14} fontWeight="600" color={brand.urgenza}>
              {chosenOfflineText}
            </Text>
          ) : null}
        </YStack>

        <YStack gap="2">
          <FieldLabel>Descrivi il lavoro</FieldLabel>
          {/* Primo campo, con la stessa luce del campo della home: due giri
              all'apertura, verde pieno mentre si scrive. La luce dice "qui
              lavora l'IA": con professionisti scelti (o in attesa di un
              mestiere) l'IA è spenta e il campo è semplice come gli altri
              (richiesta di Luca, docs/changelog/2026-11-18-luci-ia-solo-con-ia.md). */}
          <div className="guided-description-wrap">
            <textarea aria-label="Descrivi il lavoro"
              ref={descriptionRef}
              aria-invalid={stepOneInvalid === "descrizione" || undefined}
              aria-describedby={materialHintOn ? "guided-material-hint" : undefined}
              className={suggestionsOn ? "guided-description-input" : "guided-description-input guided-description-input--semplice"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => checkDescription()}
              placeholder={resolvedDescriptionPlaceholder}
              rows={4}
              style={{
                padding: 12,
                borderRadius: 10,
                fontSize: 16,
                fontFamily: "inherit",
                color: brand.grafite,
                resize: "vertical",
              }}
            />
          </div>
          {/* Nei mestieri con pezzi: cambia il preventivo sapere se il cliente li ha già
              (docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md). Subito sotto il campo in cui
              va scritto, non sotto "Ti serve": lì non si capiva dove scriverlo (prova del 17/12/2026). */}
          {materialHintOn ? (
            <p id="guided-material-hint" className="guided-material-hint" data-testid="suggerimento-materiale">
              {MATERIAL_HINT}
            </p>
          ) : null}
          {/* Niente più "Ti serve: Idraulico" sotto la descrizione: sembrava un doppione di
              "Chi ti serve" (prova alla cieca del 18/12, scelta di Luca del 20/12,
              docs/changelog/2026-12-20-ti-serve-doppione.md). L'attesa dell'IA e il
              "forse anche" restano nella scheda di "Chi ti serve". */}
          {showExamples ? (
            // Due esempi da toccare, come in home (scelta di Luca): riconosciuti
            // con sicurezza dal dizionario, mostrano subito la categoria.
            <div className="guided-examples" role="group" aria-label="Esempi">
              <span className="guided-examples-label">Prova:</span>
              {DESCRIPTION_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="guided-example"
                  onClick={() => {
                    setDescription(`${example} `);
                    const field = descriptionRef.current;
                    if (field) {
                      field.focus();
                      requestAnimationFrame(() => field.setSelectionRange(field.value.length, field.value.length));
                    }
                  }}
                >
                  {example}
                </button>
              ))}
            </div>
          ) : null}
        </YStack>
        {safety ? <SafetyNotice safety={safety} compact /> : null}
        {openQuestion ? (
          <div className="guided-question" role="group" aria-label={openQuestion.text}>
            <Text fontWeight="700" fontSize={16} color={brand.grafite}>
              {openQuestion.text}
            </Text>
            <Text fontSize={13} color={brand.grafite70}>
              Rispondi e scegliamo la categoria giusta.
            </Text>
            <div className="guided-examples">
              {openQuestion.answers.map((answer) => (
                <button
                  key={answer.label}
                  type="button"
                  className="guided-example"
                  aria-pressed={questionAnswer?.label === answer.label && questionAnswer.text === typedDescription}
                  onClick={() => answerQuestion(answer.label, [answer.category])}
                >
                  {answer.label}
                </button>
              ))}
              {/* "Non lo so": tutti i mestieri proposti, una richiesta ciascuno, e il cliente sceglie tra i preventivi. */}
              <button
                type="button"
                className="guided-example"
                aria-pressed={questionAnswer?.label === "" && questionAnswer.text === typedDescription}
                onClick={() => answerQuestion("", suggestedSlugs)}
              >
                Non lo so
              </button>
            </div>
          </div>
        ) : null}

        {/* Le foto per il professionista in uno spazio loro, subito dopo la
            descrizione (scelte di Luca, docs/changelog/2026-11-14-foto-per-il-professionista.md
            e 2026-11-15-foto-sotto-la-descrizione.md):
            la foto per l'IA si mette nella ricerca, queste le vede solo chi
            riceve la richiesta. La foto della ricerca entra già qui. */}
        {!photosAllowed ? (
          <YStack gap="2" data-testid="richiesta-senza-foto">
            <FieldLabel>Foto</FieldLabel>
            <Text fontSize={13} color={brand.grafite70}>
              {NO_REQUEST_PHOTOS_NOTE}
            </Text>
          </YStack>
        ) : (
        <YStack gap="2">
          <FieldLabel>{dogPhotos ? "Foto del cane (facoltative)" : "Foto per il professionista"}</FieldLabel>
          {/* Sempre scritto chi vede le foto e cosa non metterci (dati delle persone); come caricarle
              sta nella "i" (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md). */}
          <Text fontSize={13} color={brand.grafite70} data-riga-breve="">
            {/* "Le vede il professionista: niente numeri…" si leggeva anche "il professionista non vedrà i miei
                numeri", e al singolare sembrava uno solo (prova alla cieca del 17/12/2026). */}
            {dogPhotos
              ? "Non fotografare persone, documenti o numeri di telefono: le foto le vedono i dogsitter che ricevono la richiesta."
              : "Non fotografare numeri di telefono, documenti o persone: le foto le vedono i professionisti che ricevono la richiesta."}{" "}
            <InfoTip label={dogPhotos ? "come fare le foto del cane" : "come fare foto e video"} title={dogPhotos ? "Foto del cane" : "Foto e video"} testId="info-foto">
              {dogPhotos
                ? `Se vuoi, fino a ${MAX_PHOTOS} foto o video del cane, così il dogsitter capisce taglia e carattere.`
                : firstMustBePhoto
                  ? "Prima una foto del problema da vicino, poi altre foto o video. I video al massimo 1 minuto."
                  : `Fino a ${MAX_PHOTOS} foto o video del problema, anche più insieme. I video al massimo 1 minuto.`}
            </InfoTip>
          </Text>
          <div
            ref={photoReorderRef}
            className="guided-photos"
            role="group"
            aria-label={`Foto e video per il professionista (fino a ${MAX_PHOTOS})`}
          >
            {photos.map((photo, index) => {
              const kind = photo.isVideo ? "il video" : "la foto";
              const percent = Math.round(photo.progress * 100);
              return (
                <div
                  key={photo.id}
                  className={photos.length > 1 ? "guided-photo reorder-item" : "guided-photo"}
                  {...(photos.length > 1 ? photoReorderItemProps(index) : {})}
                >
                  <MediaPreview url={photo.id} forceVideo={photo.isVideo} style={{ borderRadius: 9 }} />
                  {/* Ogni riquadro dice a che punto è (docs/changelog/2026-11-18-video-che-carica-ancora.md). */}
                  {photo.status === "uploading" ? (
                    <div className="guided-photo-state" role="img" aria-label={`Carico ${kind}: ${percent}%`}>
                      {percent > 0 ? <span aria-hidden="true">{percent}%</span> : <UploadingDots dotSize={6} color="#ffffff" />}
                      <span className="guided-photo-bar" aria-hidden="true">
                        <span style={{ width: `${Math.max(4, percent)}%` }} />
                      </span>
                    </div>
                  ) : photo.status === "error" && photo.tooLong ? (
                    // Video oltre il minuto: la scelta sta sotto i riquadri, con due pulsanti veri.
                    <div className="guided-photo-state guided-photo-state-wait" aria-hidden="true">
                      <span>Troppo lungo</span>
                    </div>
                  ) : photo.status === "error" ? (
                    <button
                      type="button"
                      className="guided-photo-state guided-photo-state-error"
                      onClick={() => (photo.retryable ? media.retry(photo.id) : removePhoto(photo.id))}
                      aria-label={`${photo.isVideo ? "Video non caricato" : "Foto non caricata"}: ${photo.error ?? ""} ${photo.retryable ? "Tocca per riprovare." : "Tocca per toglierlo."}`}
                    >
                      <span aria-hidden="true">{photo.retryable ? "Riprova" : "Togli"}</span>
                    </button>
                  ) : null}
                  <button type="button" className="field-photo-remove" onClick={() => removePhoto(photo.id)} aria-label={`Togli ${kind}`}>
                    <X size={12} strokeWidth={3} color="white" />
                  </button>
                </div>
              );
            })}
            {/* Il pulsante resta montato anche mentre una foto si carica: la finestra
                "Scatta dal telefono" può ricevere più foto di fila
                (docs/changelog/2026-11-17-piu-foto-dal-telefono.md). */}
            {photos.length < MAX_PHOTOS ? (
              // Dal telefono si sceglie tra fotocamera, video e galleria (PhotoPicker).
              // La prima è per forza una foto del problema (scelta di Luca del 15/11): è
              // quella che guarda l'IA se dal testo non si capisce il mestiere. Poi anche video.
              // Senza IA (professionisti scelti) anche la prima può essere un video
              // (richiesta di Luca del 18/11, docs/changelog/2026-11-18-luci-ia-solo-con-ia.md).
              <PhotoPicker
                accept={photoFirstOnly ? "image/*" : "image/*,video/*"}
                allowVideo={!photoFirstOnly}
                videoHint="Massimo 1 minuto"
                maxPhotos={MAX_PHOTOS - photos.length}
                onFile={addPhoto}
                onFiles={addPhotos}
                className="guided-photo guided-photo-add"
                label={photoFirstOnly ? "Aggiungi una foto del problema" : "Aggiungi una foto o un video"}
              >
                <FieldCameraIcon tone={suggestionsOn ? "sfumato" : "verde"} />
                <span aria-hidden="true">{photoFirstOnly ? "Foto del problema" : photos.length === 0 ? "Foto o video" : "Aggiungi"}</span>
              </PhotoPicker>
            ) : null}
          </div>
          {photoError ? (
            <Text color={brand.urgenza} fontSize={13}>
              {photoError}
            </Text>
          ) : null}
          {/* Il motivo di un file non caricato, sotto i riquadri (uno per riga). */}
          {/* Video oltre il minuto: non si butta via, sceglie il cliente
              (richiesta di Luca, docs/changelog/2026-11-19-video-lungo-due-scelte.md). */}
          {photos
            .filter((photo) => photo.status === "error" && photo.tooLong)
            .map((photo) => (
              <VideoTooLongChoice
                key={photo.id}
                duration={photo.tooLong ?? ""}
                onKeep={() => media.keepFirstMinute(photo.id)}
                onRetake={() => {
                  removePhoto(photo.id);
                  // Tolto il video si riapre la scelta (fotocamera, video, galleria), senza cercare il pulsante.
                  setTimeout(() => document.querySelector<HTMLButtonElement>("button.guided-photo-add")?.click(), 0);
                }}
              />
            ))}
          {photos.some((photo) => photo.trimmed) ? (
            <Text color={brand.grafite70} fontSize={13}>
              Del video più lungo teniamo il primo minuto.
            </Text>
          ) : null}
          {photos
            .filter((photo) => photo.status === "error" && photo.error && !photo.tooLong)
            .map((photo) => (
              <Text key={photo.id} role="alert" color={brand.urgenza} fontSize={13}>
                {photo.isVideo ? "Video non caricato" : "Foto non caricata"}: {photo.error}
              </Text>
            ))}
          {media.uploadingCount > 0 ? (
            <Text color={brand.grafite70} fontSize={13}>
              {media.uploadingVideo ? "Il video si sta caricando: puoi andare avanti, la richiesta lo aspetta." : "La foto si sta caricando: puoi andare avanti, la richiesta la aspetta."}
            </Text>
          ) : null}
          {photos.length > 1 ? (
            <Text color={brand.grafite70} fontSize={13}>
              Per cambiare l&apos;ordine, tieni premuta una foto e spostala.
            </Text>
          ) : null}
          <span className="sr-only" aria-live="polite">
            {photoReorderAnnouncement}
          </span>
          {photoNotice ? (
            <Text color={brand.grafite70} fontSize={13} role="status">
              {photoNotice}
            </Text>
          ) : null}
          {readingFirstPhoto ? (
            <Text color={brand.grafite70} fontSize={13} role="status">
              Guardiamo la foto per capire chi ti serve…
            </Text>
          ) : categoryFromPhoto && categorySlugs.includes(categoryFromPhoto) ? (
            <Text color={brand.grafite70} fontSize={13} role="status">
              Dalla foto ti suggeriamo: {categoryLabelOf(categoryFromPhoto)}. È già scelto qui sotto, puoi cambiarlo.
            </Text>
          ) : null}
          {textNotUnderstoodByAi && firstPhotoUrl ? (
            <TurnstileWidget
              onTokenChange={(token) => {
                photoTurnstileToken.current = token;
              }}
              resetSignal={photoTurnstileReset}
            />
          ) : null}
          {photoFromSearch && photos.length > 0 ? (
            <Text color={brand.grafite70} fontSize={13}>
              Abbiamo aggiunto la foto della tua ricerca: se non serve, toglila.
            </Text>
          ) : null}
        </YStack>
        )}

        {waitingTrade ? (
          <YStack gap="2" id="guided-field-categorie" className={stepOneInvalid === "categorie" ? "field-invalid-frame" : undefined}>
            <FieldLabel>Chi ti serve</FieldLabel>
            <WaitingTradeChoice
              trade={waitingTrade}
              onChange={() => {
                setWaitingMode(false);
                setCategoriesByHand(false);
                setCategorySlugs([]);
              }}
            />
          </YStack>
        ) : suggestionsOn || !selectedCategory ? (
          <YStack gap="2" id="guided-field-categorie" className={stepOneInvalid === "categorie" ? "field-invalid-frame" : undefined}>
            <XStack justifyContent="space-between" alignItems="baseline" gap="2">
              {/* "Chi ti serve" al posto di "Categorie", più parlato (scelta di Luca,
                  docs/changelog/2026-11-15-scelta-categoria-suggerita.md). */}
              <FieldLabel>Chi ti serve</FieldLabel>
              <Text fontSize={13} color={brand.grafite70} aria-live="polite">
                {/* "Scegli fino a 3", poi "1 mestiere scelto, massimo 3" (docs/CHANGELOG.md §349;
                    prima "1 di 3", letto come un passo o una foto nella prova alla cieca,
                    docs/changelog/2026-12-18-quattro-dubbi-dei-lettori.md). Con più mestieri
                    lo dice la riga "Partono N richieste" sotto la scheda. */}
                {chosenTradesText(categorySlugs.length, MAX_REQUEST_CATEGORIES)}
              </Text>
            </XStack>
            {/* Senza una categoria scelta, una riga che dice cosa fare. Con la
                categoria suggerita lo dice la scheda stessa (`CategoryChoice`). */}
            {!waitingForAi && suggestionsOn && autoApplied && !suggestionSure && categorySlugs.length === 1 && categorySlugs[0] === autoApplied ? (
              <Text fontSize={13} color={brand.grafite70} aria-live="polite">
                {/* Al maschile, come "mestiere": "l'abbiamo già scelta" accanto a "Idraulico" suonava sbagliato (prova alla cieca del 20/12). */}
                {`Mestiere suggerito: ${categoryLabelOf(autoApplied)}. È già scelto qui sotto: controlla o scegline un altro.`}
              </Text>
            ) : null}
            {!waitingForAi && suggestionsOn && categorySlugs.length === 0 ? (
              <Text fontSize={13} color={brand.grafite70} aria-live="polite">
                {openQuestion
                  ? `Può servirti ${joinWithOr(suggestedSlugs.map((slug) => CATEGORY_WHO[slug]))}: rispondi alla domanda qui sopra o scegli tu.`
                  : notUnderstood
                    ? suggestion?.outOfService
                      ? `${OUT_OF_SERVICE_LABELS[suggestion.outOfService]}. Se pensi che serva una di queste, sceglila tu.`
                      : readingFirstPhoto
                        ? "Guardiamo la foto per capire chi ti serve…"
                        : "Non abbiamo capito chi ti serve: sceglilo tu, oppure aggiungi una foto qui sopra."
                    : "Scrivi il lavoro qui sopra e ti suggeriamo chi ti serve, oppure sceglilo tu."}
              </Text>
            ) : null}
            {/* Categoria suggerita in una scheda con "Cambia", pillole senza
                suggerimento (proposta A scelta da Luca il 15/11/2026). Più
                categorie insieme come prima (docs/CHANGELOG.md §259). */}
            <CategoryChoice
              value={categorySlugs}
              onToggle={toggleCategory}
              max={MAX_REQUEST_CATEGORIES}
              city={initialCity}
              suggested={suggestedSlugs}
              autoSlug={suggestionsOn && autoApplied && categorySlugs.includes(autoApplied) ? autoApplied : null}
              fromAi={suggestion?.source === "ia"}
              unsure={!suggestionSure}
              waiting={waitingForAi}
              also={suggestionsOn ? alsoSuggested : []}
            />
            {/* Più grande e scuro (test con 5 persone, chi legge piano non era
                sicuro: "o una sola con tutte e due?"),
                docs/changelog/2026-11-16-scelta-categoria-togli.md. */}
            {categorySlugs.length > 1 ? (
              <p className="guided-requests-count" aria-live="polite">
                <Icon name="send" size={16} color="#1E6B6E" strokeWidth={2.2} />
                {`Partono ${categorySlugs.length} richieste, una per mestiere.`}
              </p>
            ) : null}
          </YStack>
        ) : null}

        {professionalProfileId && displaySlots.length > 0 ? (
          <YStack gap="2">
            <FieldLabel>Data e orario dell&apos;appuntamento (facoltativo)</FieldLabel>
            {/* Pillole al posto del menu a tendina nativo che stonava con il
                resto del modulo (docs/CHANGELOG.md §349). L'orario scelto
                dall'agenda resta selezionato e la sua settimana in vista. */}
            {linkSlotGone && !selectedSlotValue ? (
              <Text fontSize={16} fontWeight="600" color={brand.urgenza}>
                L&apos;orario del link non è più disponibile: scegline un altro qui sotto.
              </Text>
            ) : null}
            <Text fontSize={13} color={brand.grafite70}>
              {slotListOpen
                ? "Scegli un orario libero o lascia senza preferenza: non è ancora un appuntamento."
                : "Non è ancora un appuntamento: il professionista ti risponde con il preventivo."}
            </Text>
            <RequestSlotChoice
              slots={displaySlots}
              fullSlots={fullSlots}
              value={selectedSlotValue}
              onChange={setSelectedSlotValue}
              serviceMode={serviceMode}
              open={slotListOpen}
              onOpen={() => {
                setSlotListOpen(true);
                setSlotListFromChange(true);
              }}
              animateIn={slotListFromChange}
              cardNote="scelto dall'agenda"
            />
          </YStack>
        ) : professionalProfileId && agendaLoadedFor === serviceMode ? (
          /* Nessun orario libero in questa modalità: la casella non sparisce
             in silenzio, una riga dice perché e come si fissa la data
             (docs/changelog/2026-11-24-data-richiesta-senza-orari.md). */
          <YStack gap="2">
            <FieldLabel>Data e orario dell&apos;appuntamento</FieldLabel>
            <Text fontSize={13} color={brand.grafite70}>
              {`${shownProfessionalName ?? "Il professionista"} non ha orari ${serviceMode === "ONLINE" ? "online" : "a domicilio"} liberi in agenda: dicci quando ti serve e ti proporrà una data in base alla sua disponibilità.`}
            </Text>
          </YStack>
        ) : null}

        {/* "Quando ti serve?" una volta sola (prova con persone simulate,
            docs/changelog/2026-11-08-prova-persone-simulate.md): dopo gli
            orari e solo se non se n'è scelto uno, perché il giorno scelto dice
            già quando serve; su /urgente è già "Oggi" e non si chiede. */}
        {!isUrgentInitial && !finalPreferredDate ? (
          <div className={`guided-options is-urgent-card${stepOneInvalid === "quando" ? " field-invalid-frame" : ""}`}>
            <UrgencyControl
              idPrefix="guided-urgency-1"
              timing={timing}
              onChoose={chooseTiming}
              description={urgencyDescription}
              withoutToday={Boolean(waitingTrade)}
            />
          </div>
        ) : null}


          </>
        ) : null}

        {step === 2 ? (
          <>
        {serviceMode === "HOME" ? null : cityField}

        {serviceMode === "HOME" ? (
          <YStack gap="3">
            <YStack gap="1">
              <Text fontSize={13} color={brand.grafite70}>
                Il professionista vede subito solo il tuo nome. Cognome, telefono e via li vede quando accetti un preventivo.
              </Text>
            </YStack>

            {/* Etichette sopra i campi come nel passo 1 (docs/CHANGELOG.md
                §349): col solo segnaposto, appena scritto non si sapeva più
                cos'era "04100" o "LT". L'`aria-label` resta per i lettori di
                schermo e per le prove. */}
            <XStack gap="2" flexWrap="wrap">
              <YStack flex={1} minWidth={160} gap="1">
                <FieldLabel>Nome</FieldLabel>
                <input
                  id="guided-field-nome"
                  aria-label="Nome"
                  autoComplete="given-name"
                  aria-invalid={fieldInvalid("nome")}
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Nome"
                  style={fieldInputStyle}
                />
              </YStack>
              <YStack flex={1} minWidth={160} gap="1">
                <FieldLabel>Cognome</FieldLabel>
                <input
                  aria-label="Cognome"
                  autoComplete="family-name"
                  aria-invalid={fieldInvalid("nome")}
                  value={recipientSurname}
                  onChange={(e) => setRecipientSurname(e.target.value)}
                  placeholder="Cognome"
                  style={fieldInputStyle}
                />
              </YStack>
              {fieldErrorFor("nome")}
            </XStack>

            <YStack gap="1">
              <FieldLabel>Telefono</FieldLabel>
              <div id="guided-field-telefono" className={fieldInvalid("telefono") ? "guided-invalid" : undefined}>
                <PhoneNumberInput value={recipientPhone} onChange={setRecipientPhone} style={fieldInputStyle} />
              </div>
              {fieldErrorFor("telefono")}
            </YStack>

            {chosenAddress.serviceDown ? (
              // Suggerimenti non disponibili: campi separati, già dall'apertura
              // del modulo (§324) e con la città insieme al resto dell'indirizzo.
              <>
                {chosenAddress.lostWhileTyping ? (
                  <Text fontSize={13} color={brand.grafite70} role="status">
                    I suggerimenti non sono disponibili: completa l&apos;indirizzo nei campi qui sotto.
                  </Text>
                ) : null}
                <XStack gap="2" flexWrap="wrap">
                  <YStack flex={2} flexBasis={0} minWidth={180} gap="1">
                    <FieldLabel>Via o piazza</FieldLabel>
                    <input
                      id="guided-field-indirizzo"
                      aria-label="Via o piazza"
                      aria-invalid={fieldInvalid("indirizzo")}
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Via o piazza"
                      style={fieldInputStyle}
                      ref={streetInputRef}
                    />
                  </YStack>
                  <YStack flex={1} flexBasis={0} minWidth={110} gap="1">
                    <FieldLabel>Numero civico</FieldLabel>
                    <input
                      id="guided-field-civico"
                      aria-label="Numero civico"
                      aria-invalid={fieldInvalid("civico")}
                      value={houseNumber}
                      onChange={(e) => setHouseNumber(e.target.value)}
                      placeholder="Civico"
                      style={fieldInputStyle}
                    />
                  </YStack>
                  {fieldErrorFor("indirizzo")}
                  {fieldErrorFor("civico")}
                </XStack>
                <YStack gap="1">
                  <FieldLabel>Città</FieldLabel>
                  {cityInput}
                  {fieldErrorFor("citta")}
                </YStack>
                <XStack gap="2" flexWrap="wrap">
                  <YStack flex={1} flexBasis={0} minWidth={100} gap="1">
                    <FieldLabel>CAP</FieldLabel>
                    <input
                      id="guided-field-cap"
                      aria-label="CAP"
                      aria-invalid={fieldInvalid("cap")}
                      inputMode="numeric"
                      value={postalCode}
                      onChange={(e) => {
                        setPostalCode(cleanPostalCode(e.target.value));
                        postalCodeLookup.onTyped();
                      }}
                      placeholder="CAP"
                      style={fieldInputStyle}
                    />
                  </YStack>
                  <YStack flex={1} flexBasis={0} minWidth={100} gap="1">
                    <FieldLabel>Provincia</FieldLabel>
                    <input
                      id="guided-field-provincia"
                      aria-label="Provincia"
                      aria-invalid={fieldInvalid("provincia")}
                      value={province}
                      onChange={(e) => setProvince(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))}
                      placeholder="Provincia (es. RM)"
                      style={fieldInputStyle}
                    />
                  </YStack>
                  {fieldErrorFor("cap")}
                  {fieldErrorFor("provincia")}
                </XStack>
              </>
            ) : (
              <YStack gap="1">
                <FieldLabel>Indirizzo</FieldLabel>
                {/* Via e città insieme: la scelta dall'elenco compila città,
                    civico, CAP e provincia (docs/CHANGELOG.md §141, §214, §264). */}
                <div id="guided-field-indirizzo" className={fieldInvalid("indirizzo") ? "guided-invalid" : undefined}>
                <AddressAutocompleteInput
                  value={addressText}
                  onChange={(next) => {
                    setAddressText(next);
                    setAddressVerified(false);
                    setAddressPoint(null);
                  }}
                  onSelect={(selected) => {
                    const comune = selected.locality ? comuni?.findComuneByName(selected.locality) : undefined;
                    setStreet(selected.street ?? selected.address);
                    setHouseNumber(selected.houseNumber ?? "");
                    setAskHouseNumber(!selected.houseNumber);
                    setPostalCode(selected.postalCode ?? "");
                    setAskPostalCode(!selected.postalCode);
                    postalCodeLookup.reset();
                    setProvince(selected.province ?? comune?.province ?? "");
                    setAskProvince(!selected.province && !comune?.province);
                    setCity(comune?.name ?? selected.locality ?? "");
                    setAddressVerified(true);
                    setAddressPoint(
                      Number.isFinite(selected.latitude) && Number.isFinite(selected.longitude) && (selected.latitude !== 0 || selected.longitude !== 0)
                        ? { lat: selected.latitude, lon: selected.longitude }
                        : null,
                    );
                  }}
                  biasTowards={cityComune ? { latitude: cityComune.lat, longitude: cityComune.lon } : null}
                  onServiceUnavailable={() => {
                    // Quanto già scritto non si perde: passa nel campo "Via o piazza".
                    if (!street.trim() && addressText.trim()) setStreet(addressText.trim());
                    chosenAddress.markServiceDown();
                  }}
                  ariaLabel="Indirizzo"
                  placeholder="Indirizzo, es. Via Roma 5, Bari"
                  style={fieldInputStyle}
                />
                </div>
                {chosenAddress.missing && addressText.trim() && !fieldErrorFor("indirizzo") ? (
                  <Text fontSize={13} color={brand.grafite70}>
                    Scegli l&apos;indirizzo dall&apos;elenco che compare mentre scrivi.
                  </Text>
                ) : null}
                {fieldErrorFor("indirizzo")}
                {chosenAddress.chosen && (showHouseNumber || showPostalCode || showProvince) ? (
                  // Pezzi che Google non ha dato: si chiedono qui, uno accanto all'altro.
                  <YStack gap="1" marginTop={6}>
                    <XStack gap="2" flexWrap="wrap">
                      {showHouseNumber ? (
                        <YStack flex={1} flexBasis={0} minWidth={110} maxWidth={180} gap="1">
                          <FieldLabel>Numero civico</FieldLabel>
                          <input
                            id="guided-field-civico"
                            aria-label="Numero civico"
                            aria-invalid={fieldInvalid("civico")}
                            value={houseNumber}
                            onChange={(e) => {
                              setHouseNumber(e.target.value);
                              setAskHouseNumber(true);
                            }}
                            placeholder="Numero civico"
                            style={fieldInputStyle}
                          />
                        </YStack>
                      ) : null}
                      {showPostalCode ? (
                        <YStack flex={1} flexBasis={0} minWidth={110} maxWidth={180} gap="1">
                          <FieldLabel>CAP</FieldLabel>
                          <input
                            id="guided-field-cap"
                            aria-label="CAP"
                            aria-invalid={fieldInvalid("cap")}
                            inputMode="numeric"
                            autoComplete="postal-code"
                            maxLength={5}
                            value={postalCode}
                            onChange={(e) => {
                              setPostalCode(cleanPostalCode(e.target.value));
                              setAskPostalCode(true);
                              postalCodeLookup.onTyped();
                            }}
                            placeholder="Es. 00187"
                            style={fieldInputStyle}
                          />
                        </YStack>
                      ) : null}
                      {showProvince ? (
                        <YStack flex={1} flexBasis={0} minWidth={110} maxWidth={180} gap="1">
                          <FieldLabel>Provincia</FieldLabel>
                          <input
                            id="guided-field-provincia"
                            aria-label="Provincia"
                            aria-invalid={fieldInvalid("provincia")}
                            value={province}
                            onChange={(e) => {
                              setProvince(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2));
                              setAskProvince(true);
                            }}
                            placeholder="Es. RM"
                            style={fieldInputStyle}
                          />
                        </YStack>
                      ) : null}
                    </XStack>
                    {postalCodeLookup.found && showPostalCode ? (
                      <Text fontSize={13} color={brand.grafite70} role="status">
                        CAP trovato in automatico: se non è giusto, cambialo.
                      </Text>
                    ) : null}
                    {fieldErrorFor("civico")}
                    {fieldErrorFor("cap")}
                    {fieldErrorFor("provincia")}
                  </YStack>
                ) : null}
              </YStack>
            )}

            <YStack gap="1">
              <FieldLabel>Scala, piano, interno (facoltativo)</FieldLabel>
              <input aria-label="Scala, piano, interno" value={addressExtra} onChange={(e) => setAddressExtra(e.target.value)} placeholder="Es. scala B, 2° piano" style={fieldInputStyle} />
            </YStack>
          </YStack>
        ) : null}

          </>
        ) : null}

        {step === 3 ? (
          <RequestSummary
            isUrgent={isUrgent}
            professionalName={professionalProfileId ? shownProfessionalName ?? "il professionista" : null}
            chosen={chosenMode ? { count: chosenIds.length, names: chosenNames, trades: requestSlugs.length > 1 ? requestSlugs : [] } : null}
            categoryLabels={waitingTrade ? [waitingTrade] : selectedCategories.map((c) => c.label)}
            waiting={Boolean(waitingTrade)}
            serviceMode={serviceMode}
            description={description}
            city={[postalCode, city].filter((v) => v.trim()).join(" ") + (province.trim() && city.trim() ? ` (${province.trim()})` : "")}
            address={[[street, houseNumber].filter((v) => v.trim()).join(" "), addressExtra].filter((v) => v.trim()).join(", ")}
            contact={
              serviceMode === "HOME"
                ? [[recipientName, recipientSurname].filter((v) => v.trim()).join(" "), recipientPhone].filter((v) => v.trim()).join(" · ")
                : ""
            }
            photosCount={photos.length}
            slotLabel={
              finalPreferredDate && finalPreferredTimeSlot
                ? pickableSlotLabel({ date: finalPreferredDate, startTime: finalPreferredTimeSlot.split("-")[0]!, endTime: finalPreferredTimeSlot.split("-")[1]! })
                : null
            }
            forwardIfNoReply={forwardIfNoReply}
            onToggleForward={() => setForwardIfNoReply((v) => !v)}
            boardAllowed={boardAllowed}
            onToggleBoard={() => setBoardAllowed((v) => !v)}
            fromPersonalLink={viaPersonalLink}
            signedIn={Boolean(user)}
            reach={reach}
            timing={timing}
            // Nel riepilogo non si richiede "Quando ti serve?": si legge nella riga del lavoro e si cambia con "Modifica".
            urgencyControl={null}
            onEdit={goToStep}
          />
        ) : null}
        {step === 3 && !waitingTrade ? (
          <CareRequestOptions
            showMeeting={requestSlugs.some(isCareCategory)}
            meetingMode={meetingMode}
            onMeetingMode={setMeetingMode}
            showPetDeclaration={petDeclarationRequired(requestSlugs)}
            petDeclaration={petDeclaration}
            onPetDeclaration={(checked) => {
              setPetDeclaration(checked);
              if (checked && error === PET_DECLARATION_ERROR) setError(null);
            }}
          />
        ) : null}

        {/* Annuncia al lettore di schermo cosa cambia con l'urgenza (§344). */}
        <p className="sr-only" role="status" aria-live="polite">
          {urgencyAnnouncement}
        </p>

        {error ? (
          <Text role="alert" color={brand.urgenza} fontSize={16}>
            {error}
            {/* Richiesta già mandata poco fa (collaudo I-10): un tocco per ritrovarla. */}
            {error.includes("Le mie richieste") ? (
              <>
                {" "}
                <Link href="/le-mie-richieste" style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }}>
                  Apri Le mie richieste
                </Link>
              </>
            ) : null}
            {/* Dopo l'avviso decide il cliente (Luca, 19/11): il pulsante diventa "Invia comunque". */}
            {duplicateWarned ? " Se vuoi mandarla di nuovo, premi «Invia comunque»." : null}
            {networkFailed ? (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={isSubmitting}
                  style={{ background: "none", border: "none", padding: "6px 2px", margin: 0, font: "inherit", fontWeight: 700, color: brand.cianografiaScuro, textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer" }}
                >
                  {isSubmitting ? "Riprovo…" : "Riprova"}
                </button>
              </>
            ) : null}
          </Text>
        ) : null}

        {/* Un file che si carica ancora non ferma "Invia": la richiesta lo aspetta e
            lo dice qui, con la percentuale (docs/changelog/2026-11-18-video-che-carica-ancora.md). */}
        {step === 3 && media.uploadingCount > 0 ? (
          <Text color={brand.grafite70} fontSize={14}>
            {isSubmitting
              ? `Aspettiamo che ${media.uploadingVideo ? "il video" : "la foto"} finisca di caricarsi (${Math.round(media.progress * 100)}%), poi la richiesta parte da sola. Non chiudere la pagina.`
              : `${media.uploadingVideo ? "Il video" : "La foto"} si sta ancora caricando (${Math.round(media.progress * 100)}%). Puoi già inviare: la richiesta parte appena è pronto.`}
          </Text>
        ) : null}

        <XStack gap="2" flexWrap="wrap">
          {step > 1 ? (
            <Button variant="secondary" onPress={() => goToStep((step - 1) as 1 | 2)} flexGrow={1} flexBasis={120}>
              Indietro
            </Button>
          ) : null}
          {step < 3 ? (
            <Button variant="primary" onPress={() => goToStep((step + 1) as 2 | 3)} flexGrow={2} flexBasis={200}>
              Avanti
            </Button>
          ) : (
            <MagneticButton block style={{ flexGrow: 2, flexBasis: 200 }}>
            <Button
              variant={isUrgent ? "urgent" : "primary"}
              onPress={() => handleSubmit(duplicateWarned)}
              disabled={isSubmitting}
              flexGrow={2}
              flexBasis={200}
            >
              <XStack alignItems="center" gap="2">
                <Text color="white" fontFamily="body" fontWeight="600">
                  {duplicateWarned ? "Invia comunque" : shownSubmitLabel}
                </Text>
                <ButtonArrow />
              </XStack>
              {/* Barra di attesa sopra la scritta (decisione di Luca,
                  docs/changelog/2026-11-05-barra-di-attesa.md): la frase resta
                  per il lettore di schermo. */}
              {isSubmitting ? <ButtonWaitBar label={submittingLabel} /> : null}
            </Button>
            </MagneticButton>
          )}
        </XStack>
        </>
        )}
      </YStack>
    </YStack>
    {showAuthGate ? (
      <InlineAuthGate
        onAuthenticated={() => {
          countStepOnce("ACCESSO_FATTO");
          setPendingSubmit(true);
        }}
        onClose={() => setShowAuthGate(false)}
      />
    ) : null}
    </>
  );
}

/**
 * Richieste generali chiuse (docs/CHANGELOG.md §211): per tutto il sito o
 * per questa categoria in questa città. Rimanda alla ricerca, da cui il
 * cliente sceglie un professionista e gli scrive dal suo profilo.
 */
function GeneralRequestsClosedNotice({
  scope,
  categorySlug,
  categoryLabel,
  city,
  canRemove = false,
  onRemove,
}: {
  scope: "GLOBAL" | "ZONE";
  categorySlug: string | null;
  categoryLabel: string | null;
  city: string;
  /** Con più categorie scelte si può togliere solo quella chiusa (docs/CHANGELOG.md §259). */
  canRemove?: boolean;
  onRemove?: () => void;
}) {
  const searchHref = categorySlug ? `/cerca/${categorySlug}${city.trim() ? `?citta=${encodeURIComponent(city.trim())}` : ""}` : "/cerca";
  return (
    <YStack gap="2" padding="4" backgroundColor={brand.calce} borderWidth={1} borderColor={brand.filetto} borderRadius="4">
      <Text fontWeight="700" color={brand.grafite}>
        {scope === "GLOBAL" ? "Scegli tu il professionista" : `A ${city.trim()} scegli tu il professionista`}
      </Text>
      <Text color={brand.grafite70} fontSize={16}>
        {scope === "GLOBAL"
          ? "Per ora le richieste si inviano direttamente a un professionista: cercalo, guarda profilo e recensioni e scrivigli dalla sua pagina."
          : `I professionisti${categoryLabel ? ` di ${categoryLabel}` : ""} di questa zona ricevono già molte richieste: per avere risposte più rapide scegline uno e scrivigli dalla sua pagina.`}
      </Text>
      <XStack gap="2" flexWrap="wrap">
        <Link href={searchHref}>
          <Button tabIndex={-1} variant="primary">Cerca un professionista</Button>
        </Link>
        {canRemove && categoryLabel ? (
          <Button variant="secondary" onPress={onRemove}>
            {`Togli ${categoryLabel}`}
          </Button>
        ) : null}
      </XStack>
    </YStack>
  );
}

const STEPS = ["Il lavoro", "Dove", "Riepilogo"] as const;

/** Avanzamento del modulo (docs/CHANGELOG.md §154); si torna indietro toccando un passo già fatto. */
function StepIndicator({ step, onGo }: { step: 1 | 2 | 3; onGo: (next: 1 | 2 | 3) => void }) {
  // A ogni passo nuovo il fuoco va qui e il lettore di schermo legge il
  // passo (docs/changelog/2026-10-30-tastiera.md, collaudo L-06).
  const listRef = useStepFocus<HTMLOListElement>(step);
  return (
    <ol ref={listRef} tabIndex={-1} className="guided-steps step-focus-target" aria-label={`Passo ${step} di ${STEPS.length}: ${STEPS[step - 1]}`}>
      {STEPS.map((label, index) => {
        const n = (index + 1) as 1 | 2 | 3;
        const state = n === step ? "is-current" : n < step ? "is-done" : "";
        return (
          <li key={label} className={state} aria-current={n === step ? "step" : undefined}>
            <button type="button" onClick={() => n < step && onGo(n)} disabled={n >= step}>
              <span className="guided-step-dot">{n < step ? "✓" : n}</span>
              <span>{label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Riepilogo prima dell'invio (docs/CHANGELOG.md §154): cosa si sta
 * chiedendo e, soprattutto, cosa succede dopo — a chi arriva, quanti
 * professionisti, entro quando devono rispondere.
 */
function RequestSummary({
  signedIn,
  isUrgent,
  professionalName,
  chosen,
  categoryLabels,
  waiting = false,
  serviceMode,
  description,
  city,
  address,
  contact,
  photosCount,
  slotLabel,
  forwardIfNoReply,
  onToggleForward,
  boardAllowed,
  onToggleBoard,
  fromPersonalLink = false,
  reach,
  timing,
  urgencyControl,
  onEdit,
}: {
  isUrgent: boolean;
  professionalName: string | null;
  /** Professionisti scelti nei risultati (§393): quanti e, appena arrivano, i nomi. */
  chosen: { count: number; names: string[]; trades: ProfessionalCategorySlug[] } | null;
  categoryLabels: string[];
  /** Richiesta in attesa di un mestiere che nessuno fa ancora vicino al cliente. */
  waiting?: boolean;
  serviceMode: "HOME" | "ONLINE";
  description: string;
  city: string;
  address: string;
  /** Chi riceve il professionista e il suo telefono (docs/CHANGELOG.md §214). */
  contact: string;
  photosCount: number;
  slotLabel: string | null;
  forwardIfNoReply: boolean;
  onToggleForward: () => void;
  /** "Mostra in Lavori cercati" (richieste generali) o "Poi in Lavori cercati" (dopo l'inoltro): mai per le urgenti. */
  boardAllowed: boolean;
  onToggleBoard: () => void;
  /** Dal link personale del professionista: quel cliente è suo, mai in "Lavori cercati". */
  fromPersonalLink?: boolean;
  /** Senza accesso l'email si chiede all'invio: la riga lo dice (prova alla cieca, Luca sì il 22/12). */
  signedIn: boolean;
  /** A quanti professionisti arriva (null finché non risponde l'API). */
  reach: GuidedRequestReach | null;
  timing: RequestTiming | null;
  /** Interruttore "Urgente" o scelta dei tempi, già collegati allo stato del modulo. */
  urgencyControl: ReactNode;
  onEdit: (step: 1 | 2) => void;
}) {
  // Richiesta diretta: il professionista scelto non ha scadenza, l'inoltro
  // ad altri parte dopo questo tempo (docs/CHANGELOG.md §209).
  // L'ora precisa, non "6 ore (contate dalle 8 alle 21)" (collaudo dell'8/11, E6-11).
  const forwardTime = formatClockDeadline(computeDirectForwardAt(isUrgent));
  const forwardZone = city.trim() ? "della tua zona" : `della zona di ${professionalName}`;
  const categoriesText = new Intl.ListFormat("it-IT", { type: "conjunction" }).format(categoryLabels);
  const multiple = categoryLabels.length > 1;
  // Senza accesso la richiesta parte solo dopo l'accesso (InlineAuthGate): lo dice la prima riga,
  // "Appena la invii" accanto a "accedi quando la invii" non faceva capire quando parte (prova alla cieca 22/12).
  const sendStart = signedIn ? "Appena la invii" : "Appena accedi o ti iscrivi";
  const emailLine = "Ti avvisiamo per email a ogni preventivo: li confronti e scegli tu.";
  // Tre livelli (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md): in vista la riga corta sui dati, il dettaglio nella "i" (Luca "accorcia", 22/12).
  const hiddenInfo = (
    <InfoTip label="cosa resta nascosto" title="I tuoi dati" testId="info-dati-nascosti">
      Il cognome, l'email, il telefono e l'indirizzo di casa restano nascosti. Li vede solo il professionista di cui accetti il preventivo.
    </InfoTip>
  );
  const boardInfo = (
    <InfoTip label="la pagina Lavori cercati" title="Lavori cercati" testId="info-lavori-cercati">
      Lavori cercati è una pagina del sito che vede chiunque, anche chi non è iscritto. Lì c'è solo il lavoro, riscritto in automatico senza dati personali, e la città (per i paesi piccoli solo la provincia). Mai nome, foto, indirizzo di casa, telefono o email. Sparisce quando accetti un preventivo o la richiesta si chiude.
    </InfoTip>
  );
  // "professionisti di Idraulico" suonava male alla prova alla cieca (Luca sì il 22/12,
  // docs/changelog/2026-12-22-statistiche-spostare-annullare.md).
  const categoryGroup = `${multiple ? "delle categorie" : "della categoria"} ${categoriesText}`;
  const urgentSuffix = isUrgent ? ", segnata come urgente" : "";
  // Numero vero dei destinatari (§344): per una richiesta diretta sono quelli dell'inoltro.
  const reachCount = reach ? (isUrgent ? reach.urgent : reach.standard) : null;
  const professionalsText = (n: number) => (n === 1 ? "1 professionista" : `${n} professionisti`);
  const forwardTargets =
    reachCount === null
      ? `anche ad altri professionisti simili ${forwardZone}`
      : reachCount === 0
        ? `agli altri professionisti simili ${forwardZone} appena ce ne sono`
        : reachCount === 1
          ? `anche a un altro professionista simile ${forwardZone}`
          : `anche ad altri ${reachCount} professionisti simili ${forwardZone}`;
  return (
    <YStack gap="4">
      <div className="guided-next">
        <strong>Cosa succede dopo l&apos;invio</strong>
        {chosen ? (
          <ul>
            <li>
              La richiesta arriva solo ai {chosen.count} professionisti che hai scelto
              {chosen.names.length > 0 ? `: ${new Intl.ListFormat("it-IT", { type: "conjunction" }).format(chosen.names)}` : ""}
              {isUrgent ? " (segnata come urgente)" : ""}.
            </li>
            {chosen.trades.length > 1 ? (
              <li>
                Partono {chosen.trades.length} richieste: {new Intl.ListFormat("it-IT", { type: "conjunction" }).format(chosen.trades.map((slug) => `una ${toTrade(slug)}`))}.
              </li>
            ) : null}
            <li>{emailLine}</li>
            {/* Iscritti e "Lavori cercati" vedono cose diverse: detto per nome (prova alla cieca, Luca sì il 22/12). Cognome ed email nascosti come in clientNameForProfessional e §5.9. */}
            <li>Prima che accetti un preventivo vedono solo nome, città e lavoro: mai cognome, telefono, email o indirizzo. {hiddenInfo}</li>
          </ul>
        ) : professionalName ? (
          <ul>
            <li>
              La richiesta arriva solo a {professionalName}
              {isUrgent ? " (segnata come urgente)" : ""}, che ti risponde con un preventivo.
            </li>
            <li>Prima che accetti un preventivo vede solo nome, città e lavoro: mai cognome, telefono, email o indirizzo. {hiddenInfo}</li>
          </ul>
        ) : (
          <ul>
            {waiting ? (
              <li>
                Oggi nessuno fa questo lavoro vicino a te: la teniamo aperta 60 giorni e la mandiamo da sola a chi lo fa appena si iscrive nella tua zona.
              </li>
            ) : reachCount === 0 ? (
              <li>
                Per ora nessun professionista di {categoriesText} lavora nella tua zona: la lasciamo aperta e ti avvisiamo appena ce n&apos;è uno.
              </li>
            ) : multiple ? (
              <li>
                Diventa {categoryLabels.length} richieste separate, una per categoria: arrivano subito{" "}
                {reachCount === null ? "ai professionisti" : `a ${professionalsText(reachCount)}`} della tua zona{urgentSuffix}.
              </li>
            ) : reachCount === null ? (
              <li>
                {sendStart} la mandiamo ai professionisti {categoryGroup} che lavorano nella tua zona{urgentSuffix}.
              </li>
            ) : (
              <li>
                {sendStart} arriva a {professionalsText(reachCount)} {categoryGroup} nella tua zona{urgentSuffix}.
              </li>
            )}
            <li>{emailLine}</li>
            {/* Iscritti e "Lavori cercati" vedono cose diverse: detto per nome (prova alla cieca, Luca sì il 22/12). Cognome ed email nascosti come in clientNameForProfessional e §5.9. */}
            <li>Prima che accetti un preventivo vedono solo nome, città e lavoro: mai cognome, telefono, email o indirizzo. {hiddenInfo}</li>
          </ul>
        )}
      </div>

      {/* Le scelte sull'invio insieme, subito sopra il pulsante: si cambiano
          qui senza tornare al passo 1, ed è lo stesso stato del passo 1. */}
      <div className="guided-options" role="group" aria-label="Opzioni di invio">
        {urgencyControl}
        {professionalName ? (
          <SendOptionSwitch
            id="guided-forward"
            checked={forwardIfNoReply}
            onToggle={onToggleForward}
            title="Inoltra se non risponde"
            description={`Se non risponde entro ${forwardTime}, la mandiamo ${forwardTargets}. ${professionalName} potrà comunque risponderti.`}
          />
        ) : null}
        {/* Dopo l'inoltro, se non risponde nessuno (docs/changelog/2026-11-19-inoltrate-in-lavori-cercati.md). */}
        {professionalName && forwardIfNoReply && !isUrgent && !fromPersonalLink ? (
          <SendOptionSwitch
            id="guided-board-forward"
            checked={boardAllowed}
            onToggle={onToggleBoard}
            title="Poi in Lavori cercati"
            description="Senza preventivi neanche dopo l'inoltro, dopo 2 giorni la mettiamo in una pagina che vede chiunque, senza nome né contatti."
            info={boardInfo}
          />
        ) : null}
        {!professionalName && !chosen && !isUrgent ? (
          <SendOptionSwitch
            id="guided-board"
            checked={boardAllowed}
            onToggle={onToggleBoard}
            title="Mostra in Lavori cercati"
            description={
              waiting
                ? "La mettiamo subito anche in una pagina che vede chiunque, senza nome né contatti: chi fa questo lavoro ti trova prima."
                : "Se nessuno ti manda un preventivo entro 2 giorni, la mettiamo anche in una pagina che vede chiunque, senza nome né contatti."
            }
            info={boardInfo}
          />
        ) : null}
      </div>

      <div className="guided-recap">
        <div>
          <span>Il lavoro</span>
          <button type="button" onClick={() => onEdit(1)}>
            Modifica
          </button>
        </div>
        <p>
          <strong>{categoriesText}</strong> · {serviceMode === "HOME" ? "A domicilio" : "Online"}
          {/* Con un giorno scelto il giorno basta: "In settimana" accanto confondeva (giro delle novità del 17/12/2026). */}
          {slotLabel ? ` · ${slotLabel}` : timing ? ` · ${REQUEST_TIMING_LABEL[timing]}` : ""}
        </p>
        <p className="guided-recap-text">{description}</p>
        {photosCount > 0 ? <p>{photosCount === 1 ? "1 foto o video" : `${photosCount} foto o video`}</p> : null}
        <div>
          <span>Dove</span>
          <button type="button" onClick={() => onEdit(2)}>
            Modifica
          </button>
        </div>
        <p>{[address, city].filter((v) => v.trim()).join(", ") || (serviceMode === "ONLINE" ? "Consulenza online" : "—")}</p>
        {contact ? <p>{contact}</p> : null}
      </div>
    </YStack>
  );
}

/**
 * "Quando ti serve?" (docs/CHANGELOG.md §344, scelta di Luca tra interruttore
 * e tempi): solo "Oggi" rende la richiesta urgente.
 */
function UrgencyControl({
  idPrefix,
  timing,
  onChoose,
  description,
  withoutToday = false,
}: {
  idPrefix: string;
  timing: RequestTiming | null;
  onChoose: (next: RequestTiming) => void;
  description: string | null;
  /** Richiesta in attesa di un mestiere: "Oggi" non si offre (decisione di Luca, 17/11). */
  withoutToday?: boolean;
}) {
  // Tre scelte come pillole: radio veri, così frecce e lettore di schermo funzionano da soli.
  return (
    <fieldset className="guided-timing" aria-describedby={description ? `${idPrefix}-desc` : undefined}>
      <legend>Quando ti serve?</legend>
      <div className="guided-timing-options">
        {REQUEST_TIMINGS.filter((value) => !withoutToday || value !== "TODAY").map((value) => (
          <label key={value} className={`guided-timing-option${value === "TODAY" ? " is-today" : ""}`}>
            <input type="radio" name={idPrefix} value={value} checked={timing === value} onChange={() => onChoose(value)} />
            <span>
              {value === "TODAY" ? <Icon name="zap" size={15} strokeWidth={2} color={timing === "TODAY" ? "currentColor" : brand.urgenza} fill={timing === "TODAY" ? "currentColor" : "none"} /> : null}
              {REQUEST_TIMING_LABEL[value]}
            </span>
          </label>
        ))}
      </div>
      {description ? (
        <small id={`${idPrefix}-desc`} className="guided-timing-desc">
          {description}
        </small>
      ) : null}
    </fieldset>
  );
}

/**
 * Riga con interruttore tondo (stesso disegno di quelli delle notifiche):
 * tutta la riga si tocca, comoda da telefono.
 */
function SendOptionSwitch({
  id,
  checked,
  onToggle,
  title,
  description,
  info,
}: {
  id: string;
  checked: boolean;
  onToggle: () => void;
  title: string;
  description: string | null;
  /** Spiegazione dietro la "i": l'interruttore diventa solo la levetta, perché una "i" dentro un pulsante non si può toccare. */
  info?: ReactNode;
}) {
  if (info) {
    return (
      <div className={`guided-option guided-option-split${checked ? " is-on" : ""}`}>
        <span className="guided-option-text">
          <strong id={`${id}-title`}>{title}</strong>
          {description ? (
            <small id={`${id}-desc`} data-riga-breve="">
              {description} {info}
            </small>
          ) : null}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={`${id}-title`}
          aria-describedby={description ? `${id}-desc` : undefined}
          className="guided-option-switch"
          onClick={onToggle}
        >
          <span className="guided-option-track" aria-hidden>
            <span />
          </span>
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-desc` : undefined}
      className={`guided-option${checked ? " is-on" : ""}`}
      onClick={onToggle}
    >
      <span className="guided-option-text">
        <strong id={`${id}-title`}>{title}</strong>
        {description ? <small id={`${id}-desc`}>{description}</small> : null}
      </span>
      <span className="guided-option-track" aria-hidden>
        <span />
      </span>
    </button>
  );
}


/**
 * Riquadro "Stai inviando la richiesta a" con i professionisti scelti nei
 * risultati (docs/CHANGELOG.md §393), come quello del professionista
 * singolo. Chi nel frattempo non accetta richieste è detto per nome: il
 * server rifiuterebbe l'invio.
 */
function ChosenProsHeading({
  pros,
  count,
  categorySlug,
  paused,
  offlineIds,
  onRemove,
}: {
  pros: ProfessionalDetail[];
  count: number;
  categorySlug: string;
  paused: ProfessionalDetail[];
  /** Con "Online" scelto: chi non lavora online, segnato in rosso nella lista (docs/changelog/2026-11-24-online-scelti-e-profilo.md). */
  offlineIds: string[];
  onRemove: (pro: ProfessionalDetail) => void;
}) {
  return (
    <>
      <YStack
        gap="3"
        alignSelf="stretch"
        backgroundColor={brand.calce}
        borderWidth={1}
        borderColor={brand.filetto}
        borderRadius={radiusDoc}
        paddingHorizontal="4"
        paddingVertical="3"
      >
        <Text fontSize={13} color={brand.grafite70}>
          Stai inviando la richiesta ai {count} professionisti che hai scelto
        </Text>
        {pros.map((pro) => {
          const offline = offlineIds.includes(pro.id);
          return (
          <XStack
            key={pro.id}
            alignItems="center"
            gap="3"
            // Riga su fondo rosso leggero, alla stessa altezza delle altre (richiesta di Luca).
            backgroundColor={offline ? brand.urgenzaVelo : "transparent"}
            borderRadius={10}
            paddingHorizontal={offline ? 8 : 0}
            paddingVertical={offline ? 6 : 0}
            marginHorizontal={offline ? -8 : 0}
            marginVertical={offline ? -6 : 0}
          >
            <ProfessionalAvatar imageUrl={pro.imageUrl} categorySlug={pro.categorySlug || categorySlug} size={40} />
            <YStack flex={1} minWidth={0}>
              <Text fontFamily="heading" fontWeight="800" fontSize="4" color={brand.grafite}>
                {pro.businessName}
              </Text>
              {offline ? (
                <Text fontSize={13} fontWeight="600" color={brand.grafite}>
                  Non lavora online
                </Text>
              ) : null}
              <Text fontSize={13} color={brand.grafite70}>
                {[
                  pro.categoryLabel,
                  pro.rating !== null && pro.reviewCount > 0 ? `★ ${pro.rating.toLocaleString("it-IT")} (${pro.reviewCount})` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </YStack>
            <RemoveChosenButton name={pro.businessName} onPress={() => onRemove(pro)} />
          </XStack>
          );
        })}
      </YStack>
      {paused.length > 0 ? (
        <Text color={brand.urgenza} fontWeight="700">
          {new Intl.ListFormat("it-IT", { type: "conjunction" }).format(paused.map((pro) => pro.businessName))}{" "}
          {paused.length === 1 ? "al momento non accetta" : "al momento non accettano"} nuove richieste:{" "}
          {paused.length === 1 ? "toglilo" : "toglili"} con la X.
        </Text>
      ) : (
        <Text color={brand.grafite70}>Descrivi il lavoro: la richiesta arriva solo a loro, e confronti i preventivi.</Text>
      )}
    </>
  );
}

/**
 * X per togliere un professionista dalla richiesta (docs/changelog/2026-11-10-ripeti-richiesta-scelti.md):
 * 44 px da toccare col dito, come gli altri pulsanti del modulo.
 */
function RemoveChosenButton({ name, onPress }: { name: string | undefined; onPress: () => void }) {
  return (
    <XStack
      width={44}
      height={44}
      flexShrink={0}
      borderRadius={22}
      alignItems="center"
      justifyContent="center"
      cursor="pointer"
      backgroundColor={`transparent hover:${brand.gesso} press:${brand.filetto}`}
      onPress={onPress}
      role="button"
      aria-label={name ? `Togli ${name} dalla richiesta` : "Togli il professionista dalla richiesta"}
    >
      <X size={20} strokeWidth={2} color={brand.grafite70} aria-hidden />
    </XStack>
  );
}

/** Admin e chi prova il sito: la ricerca non fa nascere proposte in Admin (docs/changelog/2026-12-16-soglie-da-approvare.md). */
function uncountedSearch(): { uncounted?: true } {
  return isCountingDisabled() ? { uncounted: true } : {};
}
