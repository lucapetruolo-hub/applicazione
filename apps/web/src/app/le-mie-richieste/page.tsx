"use client";

import { ModalDialog } from "@/components/ModalDialog";
import { Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CLIENT_TODO_FROM_PARAM, CLIENT_TODO_KIND_PARAM, clientToDoEmailTap, clientToDos, jobByRequest, nextClientAppointment, type ClientChatToDo, type ClientToDo, type ClientInvoiceRequestInput, type SeenCancellationTerms, type JobPaymentChoice, type SameTimeBookingCandidate, type GuidedRequestStatusSummary } from "@professionisti/shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ClientBooking, ClientGuidedRequest } from "@professionisti/api-client";
import { isNetworkError } from "@professionisti/api-client";
import { Button, EmptyState, Icon, Surface, Text, XStack, YStack, brand, radiusDoc } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { SkeletonRequestList } from "@/components/Skeleton";
import { EmptyRequestsIllustration } from "@/components/icons/EmptyStateIllustrations";
import { CategoryCarousel } from "@/components/CategoryCarousel";
import { RequestSearchField } from "@/components/RequestSearchField";
import { SearchHighlightProvider, matchesSearch, searchQuery } from "@/lib/requestSearch";
import { mergeCounts, mergeIds, mergeTypes, unreadBookingCounts, unreadBookingIds, unreadGuidedRequestIds, unreadGuidedRequestTypes, unreadQuoteCounts, unreadQuoteIds, unreadThreadCounts } from "@/lib/notificationSections";
import { ArchivedCountRow, ArchivedNotice, RestoreAllArchivedBar, RestoredNotice, scrollToListTop } from "@/components/RequestCardPersonalActions";
import { highlightDeepLinkTarget } from "@/lib/deepLinkHighlight";
import { classifyClientRequestStage, type RequestStage } from "@/lib/requestStage";
import { RequestDeletedNotice } from "./_components/RequestDeletedNotice";
import { StableGuidedRequestCard } from "./_components/StableGuidedRequestCard";
import { ClientRequestList } from "./_components/ClientRequestList";
import { ViewSwitch, type RequestsView } from "@/app/dashboard/richieste/_components/RequestOverview";
import { clientRequestSearchText, filterInputStyle, filterLabelStyle, requestJobAddress } from "./_components/clientRequestHelpers";
import { BookingConfirmed } from "./_components/BookingConfirmed";
import { PAYMENT_PAGE_LABEL, startExternalRedirectProgress } from "@/lib/navigationProgress";
import { PageLoading } from "@/components/PageLoading";
import { useLeaveEmptyArchive } from "@/lib/useLeaveEmptyArchive";
import { useMinuteClock } from "@/lib/useMinuteClock";
import { setClientToDoCount } from "@/lib/clientToDoCount";
import { countClientToDo } from "@/lib/siteCounts";
import { subscribeRealtimeEvents } from "@/lib/realtimeBus";
import { ClientToDoBox, ClientToDoBoxSkeleton } from "./_components/ClientToDoBox";
import { PhoneConfirmInvite } from "@/components/PhoneConfirmInvite";

// Stesso intervallo/motivo già documentato in apps/web/src/app/dashboard/page.tsx.
const UNREAD_BADGE_POLL_MS = 15000;

/**
 * Pagina `/le-mie-richieste` — richiesta esplicita dell'utente: "rendi la
 * pagina le mie richieste simile a quella delle richieste ricevute
 * adattandola però al contesto quindi queste sono visualizzate dalla parte
 * del cliente". Stesso pattern di `/dashboard/richieste` (CLAUDE.md §41):
 * un'unica lista, card collassate di default con una pillola di stadio
 * colorata, tab a scorrimento per stadio, ricerca in ogni campo, filtri in
 * un pop-up + toggle domicilio/online esterno — non più due tab separate
 * ("Le mie richieste"/"Lavori accettati") su due liste indipendenti: una
 * `ClientGuidedRequest` e l'eventuale `ClientBooking` nata dal suo
 * preventivo accettato sono ora LA STESSA card (booking risolta per
 * `guidedRequestId`, stesso principio già in uso lato professionista per
 * `bookingByRequestId`/`RequestCard`).
 *
 * Gli 8 stadi non sono un concetto nuovo: `classifyClientRequestStage`
 * (`lib/requestStage.ts`) è l'equivalente lato cliente di `classifyLeadStage`
 * già in uso lato professionista — stessi nomi di stadio e stessi colori
 * (`REQUEST_STAGE_STYLE`), solo il testo della pillola cambia
 * (`CLIENT_STAGE_LABEL`): lo stesso stadio letto da un professionista ("Da
 * quotare" = tocca a te) e da un cliente ("In attesa di preventivo" = sto
 * aspettando) non può condividere la stessa frase. A differenza di un
 * `Lead` (al più un preventivo), una richiesta generica può averne più di
 * uno (fan-out, CLAUDE.md §14): lo stadio riflette il preventivo più
 * "attivo" tra quelli ricevuti, la lista completa resta comunque visibile
 * nella scheda espansa.
 */

// "archiviate" non è uno stadio: raccoglie le schede archiviate dal
// cliente (menu hamburger, docs/CHANGELOG.md §130), escluse da tutti gli
// altri tab.
type ClientTabKey = "tutte" | RequestStage | "archiviate";

// Sei schede in vista, con le parole del glossario, e le altre nei Filtri
// (collaudo dell'8/11, E6-17: nove schede in una riga, sul telefono se ne
// vedevano due e mezza). "In attesa" raccoglie anche le date che hai proposto tu:
// tocca al professionista rispondere (docs/changelog/2026-12-17-pagine-che-si-capiscono.md).
// "Archiviate" è tornata in vista: dentro Filtri nessuno la trovava
// (docs/changelog/2026-11-10-richieste-archiviate.md).
const CLIENT_TABS: { key: ClientTabKey; label: string }[] = [
  { key: "tutte", label: "Tutte" },
  { key: "in_attesa", label: "Da rispondere" },
  { key: "da_quotare", label: "In attesa" },
  { key: "accettata", label: "Fissati" },
  { key: "completata", label: "Terminati" },
  { key: "archiviate", label: "Archiviate" },
];
const MORE_CLIENT_TABS: { key: ClientTabKey; label: string }[] = [
  { key: "annullata", label: "Annullate" },
  // "Chiuse" come dal lato del professionista (collaudo dell'8/11, E6-17).
  { key: "scaduta", label: "Chiuse" },
];
/** Stadi raccolti da una scheda, quando non è uno solo. */
const TAB_STAGES: Partial<Record<ClientTabKey, readonly RequestStage[]>> = { da_quotare: ["da_quotare", "modifica_richiesta"] };
function tabOfStage(stage: RequestStage): ClientTabKey {
  return stage === "modifica_richiesta" ? "da_quotare" : stage;
}

type SortMode = "recenti" | "vecchie" | "aggiornamento";

/** Schede o Elenco, ricordata nel browser come in Richieste e lavori (docs/changelog/2026-11-30-elenco-le-mie-richieste.md). */
const VIEW_STORAGE_KEY = "le-mie-richieste-vista";
function initialView(param: string | null): RequestsView {
  if (param === "elenco" || param === "schede") return param;
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(VIEW_STORAGE_KEY) === "elenco" ? "elenco" : "schede";
  } catch {
    return "schede";
  }
}

export default function LeMieRichiestePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <LeMieRichiesteContent />
    </Suspense>
  );
}

function LeMieRichiesteContent() {
  const { user, token, isLoading, markNotificationsRead } = useAuth();
  const searchParams = useSearchParams();
  const [requests, setRequests] = useState<ClientGuidedRequest[] | null>(null);
  const [statuses, setStatuses] = useState<Record<string, GuidedRequestStatusSummary>>({});
  const [bookings, setBookings] = useState<ClientBooking[] | null>(null);
  // Chat in cui il professionista aspetta una risposta, per "Tocca a te"
  // (docs/changelog/2026-12-01-tocca-a-te-cliente.md): se non arrivano, nessuna riga.
  const [chatsWaiting, setChatsWaiting] = useState<ClientChatToDo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [activeStageTab, setActiveStageTab] = useState<ClientTabKey>("tutte");
  const [view, setView] = useState<RequestsView>(() => initialView(searchParams.get("vista")));
  function chooseView(next: RequestsView) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Senza memoria del browser la scelta vale solo finché la pagina resta aperta.
    }
  }
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recenti");
  const [zoneFilter, setZoneFilter] = useState("tutte");
  const [serviceModeFilter, setServiceModeFilter] = useState<"tutte" | "HOME" | "ONLINE">("tutte");
  const [showFiltersModal, setShowFiltersModal] = useState(false);
  // Niente pagine fino a 10 richieste, poi "Mostra altre" (docs/CHANGELOG.md
  // §349): `page` conta i gruppi da 10 già mostrati.
  const pageSize = 10;
  const [page, setPage] = useState(1);
  const updateSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);
  const [openId, setOpenId] = useState<string | null>(null);
  const [justBookedId, setJustBookedId] = useState<string | null>(null);

  // Simbolo "Nuovo" sulla singola card (richiesta esplicita dell'utente:
  // "rendilo evidente anche nella lista") — un aggiornamento può arrivare
  // sia sulla ClientGuidedRequest sia sulla ClientBooking nata da lei,
  // entrambi riportati sulla stessa card unificata.
  const [newRequestIds, setNewRequestIds] = useState<Set<string>>(new Set());
  // Cosa è arrivato, per l'etichetta della scheda (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md).
  const [newRequestTypes, setNewRequestTypes] = useState<Map<string, string[]>>(new Map());
  const [newClientBookingIds, setNewClientBookingIds] = useState<Set<string>>(new Set());
  const [newQuoteIds, setNewQuoteIds] = useState<Set<string>>(new Set());
  const [threadUnreadCounts, setThreadUnreadCounts] = useState<Map<string, number>>(new Map());
  const [quoteUnreadCounts, setQuoteUnreadCounts] = useState<Map<string, number>>(new Map());
  const [bookingUnreadCounts, setBookingUnreadCounts] = useState<Map<string, number>>(new Map());
  // Schede segnate come lette dal menu hamburger: il "Nuovo" nato dalle
  // notifiche già viste in questa pagina (stato locale sopra) va spento
  // subito, senza aspettare un ricaricamento.
  const [dismissedNewIds, setDismissedNewIds] = useState<Set<string>>(new Set());

  // Bug reale segnalato dall'utente (stesso in /dashboard/richieste,
  // corretto nello stesso giro): un `useRef` "già consumato" tenuto QUI (mai
  // smontato da un cambio di filtro/tab, a differenza della card) evita che
  // un deep link da notifica si riattivi ad ogni cambio successivo di
  // filtro — vedi lo stesso identico commento nel file gemello lato
  // professionista.
  const consumedRequestOpenRef = useRef<string | null>(null);

  // Arrivo dal pulsante di un'email di promemoria: si conta il tocco (solo il tipo di voce,
  // mai chi) e si tolgono i due parametri, così ricaricando non si conta di nuovo
  // (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
  const emailTapCountedRef = useRef(false);
  useEffect(() => {
    if (emailTapCountedRef.current) return;
    const tap = clientToDoEmailTap(searchParams);
    if (!tap) return;
    emailTapCountedRef.current = true;
    countClientToDo(tap.kind, tap.event);
    const url = new URL(window.location.href);
    url.searchParams.delete(CLIENT_TODO_FROM_PARAM);
    url.searchParams.delete(CLIENT_TODO_KIND_PARAM);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [searchParams]);
  const [pendingChatOpen, setPendingChatOpen] = useState<{ requestId: string; professionalProfileId: string } | null>(null);
  // "Modifica richiesta" dall'email di conferma (`&modifica=1`, docs/CHANGELOG.md §355).
  const [pendingEditId, setPendingEditId] = useState<string | null>(null);
  // "Apri i documenti" dall'avviso della copia pronta (`?documenti=1`, docs/CHANGELOG.md §387).
  const [pendingDocumentsId, setPendingDocumentsId] = useState<string | null>(null);
  // "Non posso più" dal promemoria (`&cambiaData=1`): apre subito "Proponi un'altra data".
  const [pendingRescheduleId, setPendingRescheduleId] = useState<string | null>(null);

  const listTopRef = useRef<HTMLDivElement>(null);
  // Scelta una scheda di stato con una sola richiesta dentro, quella si
  // apre da sola (richiesta dell'utente, docs/CHANGELOG.md §336): vedi
  // l'effetto più sotto, che legge la lista già filtrata.
  const autoOpenAfterTabRef = useRef(false);
  function updateStageTab(key: ClientTabKey) {
    setActiveStageTab(key);
    setPage(1);
    if (key !== activeStageTab) autoOpenAfterTabRef.current = true;
  }
  /** "Vedi archiviate" dal messaggio o dalla riga in fondo: apre la scheda e torna in cima all'elenco. */
  function showArchived() {
    updateStageTab("archiviate");
    scrollToListTop(listTopRef.current);
  }

  // useCallback: cambia solo col token, così il poll qui sotto può
  // dichiararla tra le dipendenze senza ripartire a ogni render.
  // Le risposte dell'API aggiornano la pagina con `startTransition`, come
  // agenda, Oggi e Richieste del professionista (docs/CHANGELOG.md §345,
  // docs/changelog/2026-11-02-oggi-piu-leggera.md): React disegna a piccoli
  // pezzi invece che in un blocco unico che su un telefono lento fermava la pagina.
  const reload = useCallback(() => {
    if (!token) return;
    // Richieste e lavori arrivano insieme in un solo ridisegno: una lista
    // mostrata prima dell'altra spostava le schede già sullo schermo (CLS).
    // Lo stato di ogni scheda arriva nello stesso giro, con una sola chiamata
    // (docs/changelog/2026-12-09-le-mie-richieste-leggera.md).
    void Promise.allSettled([
      apiClient.myGuidedRequests(token),
      apiClient.myClientBookings(token),
      apiClient.myChatsAwaitingMyReply(token),
      apiClient.myGuidedRequestStatuses(token),
    ]).then(([loadedRequests, loadedBookings, loadedChats, loadedStatuses]) =>
      startTransition(() => {
        if (loadedStatuses.status === "fulfilled") setStatuses(loadedStatuses.value);
        if (loadedRequests.status === "fulfilled") setRequests(loadedRequests.value);
        else setError(loadedRequests.reason instanceof Error ? loadedRequests.reason.message : "Errore nel caricamento delle richieste.");
        // In errore restano le prenotazioni già caricate (il prossimo giro le
        // riprova), non una lista vuota che sposterebbe le richieste di fase.
        if (loadedBookings.status === "fulfilled") setBookings(loadedBookings.value);
        else setBookings((prev) => prev ?? []);
        if (loadedChats.status === "fulfilled") setChatsWaiting(loadedChats.value);
      }),
    );
  }, [token]);

  useEffect(reload, [reload]);

  // Un appuntamento annullato non copre quello nato dopo da un altro preventivo
  // (§346); per un lavoro ricorrente la visita che chiede ancora qualcosa
  // (docs/changelog/2026-11-09-lavori-ricorrenti.md).
  const bookingByRequestId = useMemo(() => jobByRequest(bookings ?? [], "CLIENT"), [bookings]);
  // Tutte le visite di ogni lavoro ricorrente, per l'elenco nella scheda.
  const visitsBySeries = useMemo(() => {
    const map = new Map<string, ClientBooking[]>();
    for (const b of bookings ?? []) {
      if (b.recurring) map.set(b.recurring.seriesId, [...(map.get(b.recurring.seriesId) ?? []), b]);
    }
    return map;
  }, [bookings]);

  // Appuntamenti confermati per mestiere (collaudo I-11): avviso se un altro
  // preventivo dello stesso mestiere cade alla stessa ora.
  const confirmedByCategory = useMemo(() => {
    const categoryOf = new Map((requests ?? []).map((r) => [r.id, r.categorySlug]));
    const map = new Map<string, (SameTimeBookingCandidate & { guidedRequestId: string })[]>();
    (bookings ?? []).forEach((b) => {
      const category = b.guidedRequestId ? categoryOf.get(b.guidedRequestId) : undefined;
      if (b.status !== "CONFIRMED" || !category || !b.guidedRequestId) return;
      map.set(category, [...(map.get(category) ?? []), { businessName: b.businessName, scheduledAt: b.scheduledAt, scheduledEndAt: b.scheduledEndAt, guidedRequestId: b.guidedRequestId }]);
    });
    return map;
  }, [requests, bookings]);

  const stageByRequestId = useMemo(() => {
    const map = new Map<string, RequestStage>();
    (requests ?? []).forEach((r) => map.set(r.id, classifyClientRequestStage(r, bookingByRequestId.get(r.id) ?? null)));
    return map;
  }, [requests, bookingByRequestId]);

  // "Tocca a te" e il prossimo appuntamento (docs/changelog/2026-12-01-tocca-a-te-cliente.md):
  // un solo calcolo in packages/shared, lo stesso del pallino nel menu.
  const now = useMinuteClock();
  const todos = useMemo<ClientToDo[] | null>(
    () => (requests && bookings ? clientToDos({ requests, jobs: bookingByRequestId, chats: chatsWaiting, now }) : null),
    [requests, bookings, bookingByRequestId, chatsWaiting, now],
  );
  const nextAppointment = useMemo(() => (requests && bookings ? nextClientAppointment({ requests, jobs: bookingByRequestId }, now) : null), [requests, bookings, bookingByRequestId, now]);
  useEffect(() => {
    if (todos) setClientToDoCount(todos.length);
  }, [todos]);
  // Un messaggio nuovo in chat fa comparire o sparire la riga subito, come in Oggi del professionista.
  useEffect(() => {
    if (!token) return;
    return subscribeRealtimeEvents((event) => {
      if (event.kind === "chat_message") apiClient.myChatsAwaitingMyReply(token).then(setChatsWaiting).catch(() => {});
    });
  }, [token]);
  async function dismissChat(todo: ClientToDo) {
    if (!token || !todo.professionalProfileId) return;
    await apiClient.dismissChatAwaitingMyReply(token, todo.guidedRequestId, todo.professionalProfileId);
    setChatsWaiting((prev) => prev.filter((chat) => !(chat.guidedRequestId === todo.guidedRequestId && chat.professionalProfileId === todo.professionalProfileId)));
  }
  /** Prima di un link di "Tocca a te": la scheda si apre anche se era già stata aperta da un link, e la ricerca non la nasconde. */
  function beforeToDoLink() {
    consumedRequestOpenRef.current = null;
    if (search) updateSearch("");
  }

  const zones = useMemo(() => {
    const set = new Set((requests ?? []).map((r) => r.city).filter(Boolean));
    return [...set].sort();
  }, [requests]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = { tutte: 0, archiviate: 0 };
    (requests ?? []).forEach((r) => {
      if (r.myState.archivedAt) {
        counts.archiviate = (counts.archiviate ?? 0) + 1;
        return;
      }
      counts.tutte = (counts.tutte ?? 0) + 1;
      const tab = tabOfStage(stageByRequestId.get(r.id)!);
      counts[tab] = (counts[tab] ?? 0) + 1;
    });
    return counts;
  }, [requests, stageByRequestId]);

  const filtersActiveCount = (zoneFilter !== "tutte" ? 1 : 0) + (sortMode !== "recenti" ? 1 : 0);

  // Ripristinata l'ultima archiviata, si torna a "Tutte" invece di restare
  // su una scheda vuota (docs/changelog/2026-11-10-ripristino-pagina-bloccata.md).
  useLeaveEmptyArchive(requests === null ? null : (tabCounts.archiviate ?? 0), activeStageTab, setActiveStageTab, "tutte");

  // Una sola richiesta in tutto: schede di stato, ricerca e filtri non
  // servono e da telefono spingerebbero la scheda sotto la prima schermata
  // (docs/CHANGELOG.md §336). Con altre richieste archiviate restano, per
  // poterle raggiungere.
  const singleRequest = requests !== null && requests.length === 1 && !requests[0]!.myState.archivedAt;

  const filteredSortedRequests = useMemo(() => {
    // Con le schede e i filtri nascosti non deve restare attivo nessun filtro
    // scelto prima: la scheda "Archiviate" rimasta selezionata dopo il
    // ripristino dell'unica richiesta lasciava "Nessuna richiesta in questa
    // sezione" senza niente da toccare per uscirne
    // (docs/changelog/2026-11-10-ripristino-pagina-bloccata.md).
    if (singleRequest && requests) return requests;
    let list = requests ?? [];
    if (activeStageTab === "archiviate") list = list.filter((r) => r.myState.archivedAt);
    else {
      list = list.filter((r) => !r.myState.archivedAt);
      if (activeStageTab !== "tutte") {
        const stages = TAB_STAGES[activeStageTab] ?? [activeStageTab];
        list = list.filter((r) => (stages as readonly string[]).includes(stageByRequestId.get(r.id) ?? ""));
      }
    }
    if (zoneFilter !== "tutte") list = list.filter((r) => r.city === zoneFilter);
    if (serviceModeFilter !== "tutte") list = list.filter((r) => r.serviceMode === serviceModeFilter);
    const q = searchQuery(search);
    if (q) list = list.filter((r) => matchesSearch(clientRequestSearchText(r, stageByRequestId.get(r.id), bookingByRequestId.get(r.id)), q));
    list = [...list];
    if (sortMode === "vecchie") list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    else if (sortMode === "recenti") list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else if (sortMode === "aggiornamento") list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }, [requests, singleRequest, activeStageTab, zoneFilter, serviceModeFilter, search, sortMode, stageByRequestId, bookingByRequestId]);

  useEffect(() => {
    if (!autoOpenAfterTabRef.current) return;
    autoOpenAfterTabRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (filteredSortedRequests.length === 1) setOpenId(filteredSortedRequests[0]!.id);
  }, [filteredSortedRequests]);

  const visibleRequests = filteredSortedRequests.slice(0, page * pageSize);
  const hiddenCount = filteredSortedRequests.length - visibleRequests.length;

  // Deep link da una notifica/da /chat (richiesta esplicita dell'utente) —
  // `?open=<guidedRequestId>` apre/scrolla alla card giusta, a prescindere
  // da quale `?tab=` storico l'accompagni (la pagina non ne ha più bisogno,
  // un'unica lista unificata copre sia le richieste che i lavori accettati:
  // il valore, se presente, viene semplicemente ignorato). `&chat=` apre
  // subito la conversazione col professionista giusto.
  useEffect(() => {
    if (!requests) return;
    const targetId = searchParams.get("open");
    if (!targetId) return;
    if (consumedRequestOpenRef.current === targetId) return;
    const target = requests.find((r) => r.id === targetId);
    if (!target) return;
    // Una scheda archiviata vive solo nel tab "Archiviate".
    const targetTab: ClientTabKey = target.myState.archivedAt ? "archiviate" : "tutte";
    if (activeStageTab !== targetTab) {
      // Si porta la lista sulla scheda giusta un filtro alla volta, poi si
      // scorre fino alla scheda: serve un effetto (link seguito una volta sola).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveStageTab(targetTab);
      return;
    }
    if (zoneFilter !== "tutte") {
      setZoneFilter("tutte");
      return;
    }
    if (serviceModeFilter !== "tutte") {
      setServiceModeFilter("tutte");
      return;
    }
    const index = filteredSortedRequests.findIndex((r) => r.id === targetId);
    if (index === -1) return;
    consumedRequestOpenRef.current = targetId;
    setOpenId(targetId);
    const chatParam = searchParams.get("chat");
    if (chatParam) setPendingChatOpen({ requestId: targetId, professionalProfileId: chatParam });
    if (searchParams.get("modifica") === "1") setPendingEditId(targetId);
    if (searchParams.get("documenti") === "1") setPendingDocumentsId(targetId);
    if (searchParams.get("cambiaData") === "1") setPendingRescheduleId(targetId);
    setPage(Math.floor(index / pageSize) + 1);
    setTimeout(() => {
      const elementId = `request-${targetId}`;
      document.getElementById(elementId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      highlightDeepLinkTarget(elementId);
    }, 100);
  }, [requests, activeStageTab, zoneFilter, serviceModeFilter, filteredSortedRequests, pageSize, searchParams]);

  // Una sola richiesta (richiesta dell'utente, docs/CHANGELOG.md §336): la
  // scheda si apre già al primo caricamento, invece di un elenco con una
  // voce da toccare. Una volta sola: se il cliente la richiude resta chiusa.
  // Un link da notifica (`?open=`) ha la precedenza.
  const autoOpenedSingleRef = useRef(false);
  useEffect(() => {
    if (!requests || autoOpenedSingleRef.current) return;
    autoOpenedSingleRef.current = true;
    if (searchParams.get("open")) return;
    const active = requests.filter((r) => !r.myState.archivedAt);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (active.length === 1) setOpenId(active[0]!.id);
  }, [requests, searchParams]);

  // Stesso principio della dashboard professionista: aprire questa pagina
  // segna come lette le notifiche in attesa, ripetuto ogni
  // UNREAD_BADGE_POLL_MS finché la pagina resta aperta. Ogni tick trova solo
  // le notifiche arrivate dopo il markNotificationsRead del tick
  // precedente, quindi i conteggi si sommano (mergeCounts/mergeIds) invece
  // di sostituire lo stato — e ricarica anche le due liste (bug reale
  // corretto in un giro precedente: un evento generato dal professionista
  // mentre questa pagina resta aperta deve riflettersi senza un
  // ricaricamento manuale).
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    // `first`: all'apertura le liste stanno già arrivando (effetto sopra),
    // quindi il primo giro non le richiede una seconda volta.
    function poll(first = false) {
      apiClient
        .unreadNotifications(token!)
        .then((notifications) => {
          if (cancelled || notifications.length === 0) return notifications;
          const freshRequestIds = unreadGuidedRequestIds(notifications);
          startTransition(() => {
            setNewRequestIds((prev) => mergeIds(prev, freshRequestIds));
            setNewRequestTypes((prev) => mergeTypes(prev, unreadGuidedRequestTypes(notifications)));
            // Un aggiornamento arrivato dopo "Segna come letta" riaccende il "Nuovo".
            setDismissedNewIds((prev) => (prev.size === 0 ? prev : new Set([...prev].filter((id) => !freshRequestIds.has(id)))));
            setNewClientBookingIds((prev) => mergeIds(prev, unreadBookingIds(notifications)));
            setNewQuoteIds((prev) => mergeIds(prev, unreadQuoteIds(notifications)));
            setThreadUnreadCounts((prev) => mergeCounts(prev, unreadThreadCounts(notifications)));
            setQuoteUnreadCounts((prev) => mergeCounts(prev, unreadQuoteCounts(notifications)));
            setBookingUnreadCounts((prev) => mergeCounts(prev, unreadBookingCounts(notifications)));
          });
          if (!first) reload();
          return notifications;
        })
        .catch(() => undefined)
        .then((notifications) => markNotificationsRead(notifications));
    }
    poll(true);
    const interval = setInterval(poll, UNREAD_BADGE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [token, markNotificationsRead, reload]);

  // Le liste si aggiornano subito all'arrivo di una notifica (stesso canale
  // del popup), senza aspettare il poll qui sopra; i pallini restano al poll.
  useLiveRefresh(reload, Boolean(token), null);

  // Ritorno dal pagamento dell'acconto (docs/CHANGELOG.md §240): il lavoro
  // nasce quando arriva la conferma di Stripe, di solito pochi secondi dopo.
  // Col preventivo nell'indirizzo si chiede subito a Stripe se è pagato
  // (collaudo 08/11, E3-06): il lavoro nasce anche se il webhook non arriva.
  const depositPaid = searchParams.get("pagamento") === "completato";
  const depositQuoteId = searchParams.get("preventivo");
  useEffect(() => {
    if (!depositPaid) return;
    let active = true;
    const check = () => {
      if (!active) return;
      if (token && depositQuoteId) {
        apiClient
          .verifyQuoteDeposit(token, depositQuoteId)
          .catch(() => undefined)
          .finally(() => active && reload());
      } else {
        reload();
      }
    };
    check();
    const timers = [3000, 8000].map((ms) => window.setTimeout(check, ms));
    return () => {
      active = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [depositPaid, depositQuoteId, token, reload]);

  // "Nuovo" su una card raggiunta solo tramite la propria Booking (un
  // aggiornamento sul lavoro, non sulla richiesta in sé) — tradotto nella
  // stessa chiave `request.id` usata dalla card unificata.
  const newRequestIdsFromBookings = useMemo(() => {
    const set = new Set<string>();
    (bookings ?? []).forEach((b) => {
      if (b.guidedRequestId && newClientBookingIds.has(b.id)) set.add(b.guidedRequestId);
    });
    return set;
  }, [bookings, newClientBookingIds]);

  // L'indirizzo di lavoro è già stato raccolto all'invio della richiesta
  // (GuidedRequestForm) — accettare un preventivo non chiede più nulla,
  // crea subito la prenotazione. QuoteCard gestisce da sé stato di
  // caricamento ed errore; qui basta propagare la chiamata reale e
  // ricaricare l'elenco al successo.
  // Con l'acconto online si va al checkout Stripe: il lavoro si conferma
  // solo a pagamento riuscito (docs/CHANGELOG.md §240), fino ad allora il
  // preventivo resta da accettare.
  async function handleAcceptQuote(quoteId: string, paymentMethod: JobPaymentChoice, invoiceRequest?: ClientInvoiceRequestInput, seen?: SeenCancellationTerms, earlyStartRequested?: boolean) {
    if (!token) throw new Error("Devi accedere per accettare un preventivo.");
    let accepted: Awaited<ReturnType<typeof apiClient.acceptQuote>>;
    try {
      accepted = await apiClient.acceptQuote(token, quoteId, paymentMethod, invoiceRequest, seen, earlyStartRequested);
    } catch (err) {
      // Rete caduta: l'accettazione può essere arrivata. Si ricarica subito e
      // dopo 3 secondi, così il lavoro compare se c'è
      // (docs/changelog/2026-11-19-errore-di-rete-in-italiano.md).
      if (isNetworkError(err)) {
        reload();
        window.setTimeout(reload, 3000);
      }
      throw err;
    }
    const { checkoutUrl, bookingId } = accepted;
    if (checkoutUrl) {
      startExternalRedirectProgress(PAYMENT_PAGE_LABEL);
      window.location.href = checkoutUrl;
      return;
    }
    if (bookingId) setJustBookedId(bookingId);
    reload();
  }

  // "Appuntamento prenotato" subito dopo l'accettazione (docs/CHANGELOG.md
  // §346): col pagamento diretto dalla risposta, con l'acconto online al
  // ritorno da Stripe, appena il lavoro compare.
  const [confirmDismissed, setConfirmDismissed] = useState(false);
  const paidRequestId = depositPaid && !confirmDismissed ? searchParams.get("open") : null;
  const confirmedBooking =
    (justBookedId ? bookings?.find((b) => b.id === justBookedId) : undefined) ??
    (paidRequestId ? bookings?.find((b) => b.guidedRequestId === paidRequestId && b.status !== "CANCELED") : undefined);
  const confirmedRequest = confirmedBooking ? requests?.find((r) => r.id === confirmedBooking.guidedRequestId) : undefined;
  function closeConfirmation() {
    setJustBookedId(null);
    setConfirmDismissed(true);
    if (confirmedRequest) {
      setOpenId(confirmedRequest.id);
      window.setTimeout(() => document.getElementById(`request-${confirmedRequest.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  if (isLoading) return <PageLoading />;

  if (!user || !token) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <YStack width="100%" maxWidth={480} gap="4" alignItems="center">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
            Accedi per vedere le tue richieste
          </Text>
          <Link href="/accedi?redirect=/le-mie-richieste" style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">Accedi</Button>
          </Link>
        </YStack>
      </YStack>
    );
  }

  if (confirmedBooking && confirmedRequest) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
        <BookingConfirmed booking={confirmedBooking} address={requestJobAddress(confirmedRequest)} token={token} onDone={closeConfirmation} />
      </YStack>
    );
  }


  const authToken: string = token;
  /** Apre o chiude una scheda; aprirne una segnata "da leggere" la considera letta. */
  function toggleRequest(request: ClientGuidedRequest) {
    const opening = openId !== request.id;
    setOpenId(opening ? request.id : null);
    if (opening && request.myState.markedUnreadAt) {
      apiClient.updateGuidedRequestMyState(authToken, request.id, { markedUnread: false }).then(reload).catch(() => {});
    }
  }
  function isNewRequest(request: ClientGuidedRequest): boolean {
    return (
      Boolean(request.myState.markedUnreadAt) ||
      (!dismissedNewIds.has(request.id) && (newRequestIds.has(request.id) || newRequestIdsFromBookings.has(request.id)))
    );
  }
  /** La scheda di sempre, in Schede e sotto la riga dell'Elenco. */
  function renderCard(request: ClientGuidedRequest) {
    return (
      <StableGuidedRequestCard
        clock={now.getTime()}
        request={request}
        statusSummary={statuses[request.id] ?? null}
        booking={bookingByRequestId.get(request.id) ?? null}
        recurringVisits={(() => {
          const seriesId = bookingByRequestId.get(request.id)?.recurring?.seriesId;
          return seriesId ? (visitsBySeries.get(seriesId) ?? []) : [];
        })()}
        sameTradeBookings={(confirmedByCategory.get(request.categorySlug) ?? []).filter((b) => b.guidedRequestId !== request.id)}
        stage={stageByRequestId.get(request.id)!}
        token={authToken}
        onChanged={reload}
        onAcceptQuote={handleAcceptQuote}
        isOpen={openId === request.id}
        onToggle={() => toggleRequest(request)}
        isNew={isNewRequest(request)}
        onMarkedRead={() => {
          setDismissedNewIds((prev) => new Set(prev).add(request.id));
          setNewRequestTypes((prev) => {
            const next = new Map(prev);
            next.delete(request.id);
            return next;
          });
        }}
        newTypes={newRequestTypes.get(request.id)}
        newQuoteIds={newQuoteIds}
        threadUnreadCounts={threadUnreadCounts}
        quoteUnreadCounts={quoteUnreadCounts}
        bookingUnreadCounts={bookingUnreadCounts}
        autoOpenChatProfessionalId={pendingChatOpen && pendingChatOpen.requestId === request.id ? pendingChatOpen.professionalProfileId : null}
        onChatAutoOpenHandled={() => setPendingChatOpen((prev) => (prev && prev.requestId === request.id ? null : prev))}
        autoStartEditing={pendingEditId === request.id}
        onAutoEditHandled={() => setPendingEditId((prev) => (prev === request.id ? null : prev))}
        autoOpenDocuments={pendingDocumentsId === request.id}
        onAutoDocumentsHandled={() => setPendingDocumentsId((prev) => (prev === request.id ? null : prev))}
        autoOpenReschedule={pendingRescheduleId === request.id}
        onAutoRescheduleHandled={() => setPendingRescheduleId((prev) => (prev === request.id ? null : prev))}
      />
    );
  }

  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
      {/* Come "Richieste e lavori" del professionista (richiesta dell'utente,
          docs/CHANGELOG.md §334): stessa larghezza, titolo e riga sotto. */}
      {/* In Elenco la tabella usa più spazio sugli schermi larghi (Luca, 01/12/2026). */}
      <YStack width="100%" maxWidth={view === "elenco" ? 1600 : 1180} gap="5">
        <YStack gap="1">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro}>
            Le mie richieste
          </Text>
          <Text fontFamily="body" fontSize={16} color={brand.grafite70}>
            Preventivi, appuntamenti e pagamenti di ogni tua richiesta
          </Text>
        </YStack>

        {error ? <Text color={brand.urgenza}>{error}</Text> : null}

        {/* Solo sulla propria richiesta e senza dire "ricevuto" prima che Stripe lo confermi: l'indirizzo
            con "pagamento=completato" lo può scrivere chiunque (collaudo I-08, docs/changelog/2026-10-30-admin-persone.md).
            A pagamento confermato si apre "Appuntamento prenotato". */}
        {paidRequestId && requests?.some((r) => r.id === paidRequestId) ? (
          <Text color={brand.grafite} fontSize={16} role="status">
            Stiamo controllando il pagamento: il lavoro si conferma appena Stripe ce lo comunica, di solito in pochi secondi.
          </Text>
        ) : null}

        {/* "Tocca a te" sopra le schede di stato (scelta A di Luca,
            docs/changelog/2026-12-01-tocca-a-te-cliente.md). Con una sola
            richiesta no: la sua scheda è già aperta qui sotto con l'azione. */}
        {todos && token && !singleRequest && (requests ?? []).some((r) => !r.myState.archivedAt) ? (
          <ClientToDoBox todos={todos} next={nextAppointment} token={token} onNavigate={beforeToDoLink} onDismissChat={dismissChat} />
        ) : requests === null ? (
          <ClientToDoBoxSkeleton />
        ) : null}

        {/* Con una richiesta ancora aperta: confermare il telefono si vede dai professionisti
            (docs/changelog/2026-12-16-telefono-confermato.md). Una riga sola per tutta la pagina. */}
        {token && (requests ?? []).some((r) => !r.myState.archivedAt && r.status === "OPEN") ? <PhoneConfirmInvite token={token} /> : null}

        {/* Anche durante il caricamento: le schede arrivano sotto le schede di
            stadio già al loro posto, invece di essere spinte giù (CLS). */}
        {requests === null || (requests.length > 0 && !singleRequest) ? (
          <>
            {/* Tab per stadio — stessa riga scorrevole di /dashboard/richieste
                (frecce riusate da CategoryCarousel), etichette adattate al
                punto di vista del cliente. */}
            <CategoryCarousel>
              {[...CLIENT_TABS, ...MORE_CLIENT_TABS.filter((tab) => tab.key === activeStageTab)].map((tab) => {
                const active = activeStageTab === tab.key;
                const count = tabCounts[tab.key] ?? 0;
                return (
                  <XStack key={tab.key} flexShrink={0} position="relative">
                    <XStack
                      alignItems="center"
                      paddingHorizontal="3"
                      paddingVertical={9}
                      borderRadius={999}
                      backgroundColor={active ? brand.cianografiaPieno : brand.calce}
                      borderWidth={1}
                      borderColor={active ? brand.cianografia : brand.filetto}
                      cursor="pointer"
                      onPress={() => updateStageTab(tab.key)}
                      role="button"
                      aria-pressed={active}
                    >
                      <Text fontFamily="body" fontSize={16} fontWeight="800" color={active ? "white" : brand.grafite}>
                        {tab.label}
                      </Text>
                      {/* Niente più numero rosso su "Da rispondere": le cose da fare le conta
                          "Tocca a te" qui sopra, un solo numero rosso (docs/changelog/2026-12-01-tocca-a-te-cliente.md). */}
                      {count > 0 ? (
                        <Text fontFamily="body" fontSize={14} fontWeight="600" color={active ? "white" : brand.grafite70} marginLeft={6}>
                          {count}
                        </Text>
                      ) : null}
                    </XStack>
                  </XStack>
                );
              })}
            </CategoryCarousel>

            {/* Da computer la ricerca sta in una riga sua. Da telefono sta
                nella stessa riga di "Filtri" (richiesta di Luca dell'11/11/2026,
                docs/changelog/2026-11-11-ricerca-fuori-dai-filtri.md): resta
                sempre a vista senza aggiungere una fila di controlli
                (docs/CHANGELOG.md §349); la modalità resta dentro "Filtri". */}
            <YStack display="xs:none">
              <RequestSearchField value={search} onChange={updateSearch} placeholder="Cerca in ogni campo della richiesta..." inputStyle={filterInputStyle} />
            </YStack>

            <XStack gap="2" alignItems="center" flexWrap="wrap">
              <XStack display="gtXs:none" flex={1} flexBasis={0} minWidth={0}>
                <RequestSearchField value={search} onChange={updateSearch} placeholder="Cerca nelle richieste..." inputStyle={{ ...filterInputStyle, paddingTop: 12, paddingBottom: 12 }} />
              </XStack>
              <XStack
                alignItems="center"
                gap={6}
                paddingHorizontal="4"
                paddingVertical={12}
                borderRadius={radiusDoc}
                backgroundColor={brand.calce}
                borderWidth={1}
                borderColor={brand.filetto}
                cursor="pointer"
                onPress={() => setShowFiltersModal(true)}
                role="button"
              >
                <Icon name="sliders-horizontal" size={16} color={brand.grafite} />
                <Text fontWeight="700" fontSize={16} color={brand.grafite}>
                  Filtri{filtersActiveCount > 0 ? ` (${filtersActiveCount})` : ""}
                </Text>
              </XStack>

              <XStack display="xs:none" borderRadius={999} borderWidth={1} borderColor={brand.filetto} overflow="hidden">
                {(
                  [
                    { key: "tutte", label: "A domicilio e online", icon: null },
                    { key: "HOME", label: "A domicilio", icon: "house" },
                    { key: "ONLINE", label: "Online", icon: "video" },
                  ] as const
                ).map((opt) => {
                  const active = serviceModeFilter === opt.key;
                  return (
                    <XStack
                      key={opt.key}
                      alignItems="center"
                      gap={6}
                      paddingHorizontal="3"
                      paddingVertical={12}
                      backgroundColor={active ? brand.cianografiaPieno : brand.calce}
                      cursor="pointer"
                      onPress={() => {
                                            setServiceModeFilter(opt.key);
                                            setPage(1);
                                          }}
                      role="button"
                      aria-pressed={active}
                    >
                      {opt.icon ? <Icon name={opt.icon} size={14} strokeWidth={2} color={active ? "white" : brand.grafite} /> : null}
                      <Text fontSize={16} fontWeight="700" color={active ? "white" : brand.grafite}>
                        {opt.label}
                      </Text>
                    </XStack>
                  );
                })}
              </XStack>
              {/* Schede o Elenco, come in Richieste e lavori del professionista. */}
              <XStack marginLeft="auto">
                <ViewSwitch value={view} onChange={chooseView} />
              </XStack>
            </XStack>

            {showFiltersModal ? (
              <ModalDialog label="Filtri" onClose={() => setShowFiltersModal(false)}>
                <YStack
                  width="100%"
                  backgroundColor={brand.calce}
                  borderRadius="3"
                  padding="5"
                  gap="4"
                  marginVertical="6"
                >
                  <XStack justifyContent="space-between" alignItems="center">
                    <Text fontFamily="heading" fontWeight="800" fontSize="5" color={brand.grafite}>
                      Filtri
                    </Text>
                    <XStack cursor="pointer" onPress={() => setShowFiltersModal(false)} role="button" aria-label="Chiudi" data-dialog-close>
                      <Icon name="x" size={20} color={brand.grafite70} />
                    </XStack>
                  </XStack>

                  <YStack gap="3">
                    <YStack gap="3" display="gtXs:none">
                      <select
                        aria-label="Modalità"
                        value={serviceModeFilter}
                        onChange={(e) => {
                          setServiceModeFilter(e.target.value as "tutte" | "HOME" | "ONLINE");
                          setPage(1);
                        }}
                        style={{ ...filterInputStyle, width: "100%" }}
                      >
                        <option value="tutte">A domicilio e online</option>
                        <option value="HOME">Solo a domicilio</option>
                        <option value="ONLINE">Solo online</option>
                      </select>
                    </YStack>
                    <label style={filterLabelStyle}>
                      Mostra
                      <select
                        value={MORE_CLIENT_TABS.some((tab) => tab.key === activeStageTab) ? activeStageTab : ""}
                        onChange={(e) => updateStageTab((e.target.value || "tutte") as ClientTabKey)}
                        style={{ ...filterInputStyle, width: "100%" }}
                      >
                        <option value="">In corso e terminate</option>
                        {MORE_CLIENT_TABS.map((tab) => (
                          <option key={tab.key} value={tab.key}>
                            {`${tab.label} (${tabCounts[tab.key] ?? 0})`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <select aria-label="Ordina per"
                      value={sortMode}
                      onChange={(e) => {
                        setSortMode(e.target.value as SortMode);
                        setPage(1);
                      }}
                      style={{ ...filterInputStyle, width: "100%" }}
                    >
                      <option value="recenti">Data di invio più recente</option>
                      <option value="vecchie">Data di invio più vecchia</option>
                      <option value="aggiornamento">Ultimo aggiornamento</option>
                    </select>
                    <select aria-label="Zona"
                      value={zoneFilter}
                      onChange={(e) => {
                        setZoneFilter(e.target.value);
                        setPage(1);
                      }}
                      style={{ ...filterInputStyle, width: "100%" }}
                    >
                      <option value="tutte">Tutte le zone</option>
                      {zones.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </YStack>

                  {filtersActiveCount > 0 ? (
                    <XStack
                      justifyContent="center"
                      cursor="pointer"
                      onPress={() => {
                        setSortMode("recenti");
                        setZoneFilter("tutte");
                        setPage(1);
                      }}
                      role="button"
                    >
                      <Text fontSize={16} fontWeight="700" color={brand.grafite70} textDecorationLine="underline">
                        Reimposta filtri
                      </Text>
                    </XStack>
                  ) : null}

                  <Button variant="primary" onPress={() => setShowFiltersModal(false)}>
                    {`Mostra ${filteredSortedRequests.length} ${filteredSortedRequests.length === 1 ? "richiesta" : "richieste"}`}
                  </Button>
                </YStack>
              </ModalDialog>
            ) : null}
          </>
        ) : null}

        <YStack ref={listTopRef as never} gap="4">
          {/* Quante richieste si vedono, detto al lettore di schermo quando cambia scheda o filtro. */}
          <p className="sr-only" role="status">
            {requests ? `${filteredSortedRequests.length} ${filteredSortedRequests.length === 1 ? "richiesta mostrata" : "richieste mostrate"}` : ""}
          </p>
          <RestoredNotice />
          <ArchivedNotice token={token} onChanged={reload} onShowArchived={showArchived} />
          <RequestDeletedNotice
            onUndo={async (guidedRequestId) => {
              await apiClient.restoreGuidedRequest(token, guidedRequestId);
              reload();
            }}
          />
          {activeStageTab === "archiviate" ? (
            <RestoreAllArchivedBar token={token} guidedRequestIds={(requests ?? []).filter((r) => r.myState.archivedAt).map((r) => r.id)} onChanged={reload} />
          ) : null}
          {requests === null ? (
            <SkeletonRequestList count={3} />
          ) : requests.length === 0 ? (
            // Nel riquadro bianco come in "Richieste e lavori" (docs/CHANGELOG.md §334).
            <Surface>
              <EmptyState
                icon="file-text"
                illustration={<EmptyRequestsIllustration size={28} style={{ color: brand.cianografiaScuro }} />}
                title="Nessuna richiesta inviata"
                description="Non hai ancora inviato nessuna richiesta di preventivo."
                action={
                  <Link href="/preventivo" style={{ textDecoration: "none" }}>
                    <Text color={brand.cianografiaScuro} fontWeight="600">
                      Richiedi il tuo primo preventivo
                    </Text>
                  </Link>
                }
              />
            </Surface>
          ) : visibleRequests.length === 0 ? (
            <Surface>
              {/* "Archiviate" vuota dice cosa ci finisce e quando ne esce, invece di
                  "Cambia filtro" (docs/changelog/2026-11-10-archiviate-tornano-con-novita.md). */}
              {activeStageTab === "archiviate" && (tabCounts.archiviate ?? 0) === 0 ? (
                <EmptyState icon="archive" title="Nessuna richiesta archiviata" description="Le richieste che archivi finiscono qui. Tornano in Tutte quando hanno novità, se non le hai silenziate." />
              ) : search.trim() ? (
                // Ricerca senza risultati: lo dice e offre di cancellarla
                // (docs/changelog/2026-11-11-ricerca-fuori-dai-filtri.md).
                <EmptyState
                  icon="search"
                  title="Nessuna richiesta trovata"
                  description={`Nessuna richiesta contiene “${search.trim()}”. Prova con un'altra parola.`}
                  action={
                    <Button variant="secondary" onPress={() => updateSearch("")}>
                      Cancella ricerca
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon="search" title="Nessuna richiesta in questa sezione" description="Cambia filtro per vedere le altre richieste." />
              )}
            </Surface>
          ) : (
            <SearchHighlightProvider query={searchQuery(search)}>
              {view === "elenco" ? (
                <ClientRequestList
                  requests={filteredSortedRequests}
                  stageOf={(request) => stageByRequestId.get(request.id)!}
                  bookingOf={(request) => bookingByRequestId.get(request.id) ?? null}
                  isNewOf={isNewRequest}
                  openId={openId}
                  onToggle={toggleRequest}
                  renderCard={renderCard}
                  expandAll={activeStageTab !== "tutte" || Boolean(searchQuery(search)) || zoneFilter !== "tutte" || serviceModeFilter !== "tutte"}
                />
              ) : (
                visibleRequests.map((request) => (
                  <div key={request.id} id={`request-${request.id}`}>
                    {renderCard(request)}
                  </div>
                ))
              )}
            </SearchHighlightProvider>
          )}

          {hiddenCount > 0 && view === "schede" ? (
            <XStack justifyContent="center">
              <Button variant="secondary" onPress={() => setPage((current) => current + 1)}>
                {`Mostra altre ${Math.min(hiddenCount, pageSize)}`}
              </Button>
            </XStack>
          ) : null}

          {requests && activeStageTab !== "archiviate" ? <ArchivedCountRow count={tabCounts.archiviate ?? 0} onShow={showArchived} /> : null}
        </YStack>
      </YStack>
    </YStack>
  );
}
