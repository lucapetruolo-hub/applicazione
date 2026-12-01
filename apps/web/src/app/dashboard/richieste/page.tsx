"use client";

import { ModalDialog } from "@/components/ModalDialog";
import { Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { jobByRequest, lastLaborPrice, lastSimilarQuote, type MyProfessionalProfile, type MySubscription, type ProfessionalAvailableSlot, type ProfessionalBooking, type ProfessionalLead } from "@professionisti/shared";
import { RequestSearchField } from "@/components/RequestSearchField";
import { SearchHighlightProvider, matchesSearch, searchQuery } from "@/lib/requestSearch";
import { Button, EmptyState, Icon, Surface, Text, XStack, YStack, brand, radiusDoc } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { loadMyProfessionalProfile, loadMySubscription } from "@/lib/myProfessionalProfile";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { ProfileMissingNotice, isProfileMissingError } from "@/components/ProfileMissingNotice";
import { SkeletonRequestList } from "@/components/Skeleton";
import { classifyLeadStage, leadTabBucket, type RequestStage } from "@/lib/requestStage";
import { professionalNews } from "@/lib/requestNewsLabel";
import { mergeCounts, mergeTypes, unreadGuidedRequestCounts, unreadGuidedRequestTypes } from "@/lib/notificationSections";
import { highlightDeepLinkTarget } from "@/lib/deepLinkHighlight";
import { ArchivedCountRow, ArchivedNotice, RestoreAllArchivedBar, RestoredNotice, scrollToListTop } from "@/components/RequestCardPersonalActions";
import { RequestCard } from "./_components/RequestCard";
import { HistoryRow, RequestListView, ShowingRow, StatusTiles, TILE_KEYS, ViewSwitch, tileDetails, type RequestsView } from "./_components/RequestOverview";
import { filterInputStyle, filterLabelStyle, leadSearchText } from "./_components/requestHelpers";
import { PageLoading } from "@/components/PageLoading";
import { useLeaveEmptyArchive } from "@/lib/useLeaveEmptyArchive";

// Stesso intervallo/motivo già documentato in apps/web/src/app/dashboard/page.tsx.
const UNREAD_BADGE_POLL_MS = 15000;

/**
 * Pagina `/dashboard/richieste` — vista alternativa e più ricca delle
 * "Richieste ricevute" già presenti su `/dashboard` (non le sostituisce,
 * puramente additiva): card collassate di default, filtri per stadio di
 * pipeline (Da quotare/In attesa/Modifiche/Accettate/Scadute), timeline
 * mini, note private per richiesta. Segue il sistema "Vicinato" (CLAUDE.md
 * §19) — nessun colore/font fuori dal set esistente, zero emoji (Fase 2 del
 * redesign, sostituite con `Icon`).
 *
 * I 6 stati non sono un concetto nuovo nel dominio: sono derivati
 * puramente da `Lead.status`/`Quote.status`/`Quote.bookingStatus` già
 * esistenti (vedi `classifyLeadStage`, `lib/requestStage.ts`) — nessun
 * campo nuovo per gli stati stessi. Le uniche aggiunte reali sono la nota
 * privata per-richiesta (`Lead.professionalNote`, prima esisteva solo su
 * `Booking`, quindi non copriva le richieste ancora senza prenotazione) e
 * questa stessa pagina.
 */

// "archiviate" non è uno stadio: le richieste archiviate dal professionista
// (menu hamburger, docs/CHANGELOG.md §130), escluse da tutti gli altri tab.
type ProTabKey = "tutte" | RequestStage | "archiviate";

// Sei schede in vista e le altre nei Filtri, con le stesse parole del
// cliente (collaudo dell'8/11, E6-17). "Da rispondere" raccoglie anche le
// modifiche chieste dal cliente: in tutte e due tocca al professionista.
// "Archiviate" è tornata in vista: dentro Filtri nessuno la trovava
// (docs/changelog/2026-11-10-richieste-archiviate.md).
const TABS: { key: ProTabKey; label: string }[] = [
  { key: "tutte", label: "Tutte" },
  { key: "da_quotare", label: "Da rispondere" },
  { key: "in_attesa", label: "In attesa" },
  { key: "accettata", label: "Fissati" },
  { key: "completata", label: "Terminati" },
  { key: "archiviate", label: "Archiviate" },
];
const MORE_TABS: { key: ProTabKey; label: string }[] = [
  { key: "annullata", label: "Annullate" },
  // Scadute e chiuse per un rifiuto o un preventivo ritirato (collaudo F-10).
  { key: "scaduta", label: "Chiuse" },
];
function proTabOf(lead: ProfessionalLead, stage: RequestStage): ProTabKey {
  const bucket = leadTabBucket(lead, stage);
  return bucket === "modifica_richiesta" ? "da_quotare" : bucket;
}
/** Schede raggiungibili da "Filtri" → "Mostra" (i quattro stati principali sono i riquadri in cima). */
const SHOW_TABS: { key: ProTabKey; label: string }[] = [{ key: "archiviate", label: "Archiviate" }, ...MORE_TABS];

// Vista scelta (Schede o Elenco), ricordata su questo dispositivo
// (docs/changelog/2026-11-30-vista-elenco-richieste.md).
const VIEW_STORAGE_KEY = "richieste-vista";
function initialView(param: string | null): RequestsView {
  if (param === "elenco" || param === "schede") return param;
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(VIEW_STORAGE_KEY) === "elenco" ? "elenco" : "schede";
  } catch {
    return "schede";
  }
}

type SortMode = "recenti" | "vecchie" | "aggiornamento";

export default function RichiestePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <RichiesteContent />
    </Suspense>
  );
}

function RichiesteContent() {
  const { token, isLoading, markNotificationsRead } = useAuth();
  const searchParams = useSearchParams();
  const [recentLeads, setLeads] = useState<ProfessionalLead[] | null>(null);
  // Storico (lavori finiti e fermi da più di 3 mesi) caricato a pezzi solo a
  // richiesta (docs/changelog/2026-11-30-storico-a-pezzi.md): resta a parte
  // perché il ricaricamento dopo ogni azione riguarda le recenti.
  const [historyLeads, setHistoryLeads] = useState<ProfessionalLead[]>([]);
  const [history, setHistory] = useState<{ total: number; nextCursor: string | null; loading: boolean }>({ total: 0, nextCursor: null, loading: false });
  const leads = useMemo(() => (recentLeads === null ? null : mergeHistory(recentLeads, historyLeads)), [recentLeads, historyLeads]);
  const [bookings, setBookings] = useState<ProfessionalBooking[] | null>(null);
  const [availableSlots, setAvailableSlots] = useState<ProfessionalAvailableSlot[]>([]);
  const [myProfileId, setMyProfileId] = useState<string | null>(null);
  const [myServices, setMyServices] = useState<MyProfessionalProfile["services"]>([]);
  // Modi di pagamento proposti di serie nei nuovi preventivi (docs/CHANGELOG.md §239).
  const [defaultPaymentOffer, setDefaultPaymentOffer] = useState<MyProfessionalProfile["defaultPaymentOffer"] | null>(null);
  const [defaultCancellationNoticeHours, setDefaultCancellationNoticeHours] = useState<number | null>(null);
  const [defaultLateCancelKeepsDeposit, setDefaultLateCancelKeepsDeposit] = useState(false);
  const [stripeVerified, setStripeVerified] = useState(true);
  const [onlineLimitEurCents, setOnlineLimitEurCents] = useState<number | null>(null);
  const [onlineLimitProgress, setOnlineLimitProgress] = useState<MyProfessionalProfile["onlineLimitProgress"] | null>(null);
  const [identityVerificationNeeded, setIdentityVerificationNeeded] = useState(false);
  const [subscription, setSubscription] = useState<MySubscription | null>(null);
  const [profileMissing, setProfileMissing] = useState(false);
  // API in errore ≠ profilo mancante (prima diceva "Crea prima il tuo
  // profilo", docs/CHANGELOG.md §285).
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Pallino rosso su "Contatta" (stesso significato già in uso su
  // /dashboard e /le-mie-richieste) — questa pagina è ora la destinazione
  // canonica per il dettaglio di una richiesta (link dal menu account e dal
  // riepilogo compatto di /dashboard), deve azzerare le notifiche in
  // arrivo esattamente come faceva prima la vecchia scheda in /dashboard.
  const [leadUnreadCounts, setLeadUnreadCounts] = useState<Map<string, number>>(new Map());
  // Cosa è arrivato, per l'etichetta della scheda (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md).
  const [leadUnreadTypes, setLeadUnreadTypes] = useState<Map<string, string[]>>(new Map());

  // Deep link "stage" (richiesta esplicita dell'utente, deduplicazione
  // /dashboard "Lavori accettati" → CTA "Apri tutti i lavori accettati",
  // CLAUDE.md §56): preseleziona il tab quando si arriva da un link
  // esterno con `?stage=<chiave>` — già come valore iniziale, a differenza
  // di `?open=` sotto non serve aspettare i lead (il tab è impostabile
  // subito, nessun dato da cui dipende).
  const [activeTab, setActiveTab] = useState<ProTabKey>(() => {
    const stageParam = searchParams.get("stage") === "modifica_richiesta" ? "da_quotare" : searchParams.get("stage");
    return stageParam && [...TABS, ...MORE_TABS].some((t) => t.key === stageParam) ? (stageParam as ProTabKey) : "tutte";
  });
  const [search, setSearch] = useState("");
  const [view, setView] = useState<RequestsView>(() => initialView(searchParams.get("vista")));
  function chooseView(next: RequestsView) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Senza memoria del browser la scelta vale solo finché la pagina resta aperta.
    }
  }
  const [sortMode, setSortMode] = useState<SortMode>("recenti");
  const [zoneFilter, setZoneFilter] = useState("tutte");
  // Toggle "A domicilio"/"Online" esterno al pop-up Filtri — richiesta
  // esplicita dell'utente: gli altri filtri (ricerca/ordina/zona) vanno
  // raggruppati dentro un pulsante "Filtri", ma questo resta fuori,
  // sempre visibile, stesso principio dei tab "A domicilio"/"Online" già
  // in uso in `SearchBar`/`ProfessionalCard` per la stessa distinzione.
  const [serviceModeFilter, setServiceModeFilter] = useState<"tutte" | "HOME" | "ONLINE">("tutte");
  const [showFiltersModal, setShowFiltersModal] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // Deep link da /chat (richiesta esplicita dell'utente: "dai la
  // possibilità di andare alla pagina del preventivo/informazioni di
  // quella determinata chat") — `?open=<guidedRequestId>` apre e scrolla
  // alla card giusta appena i lead sono caricati, a prescindere dal filtro
  // per stadio corrente (passato a "tutte" per non nascondere la card).
  // Bug reale segnalato dall'utente (stesso in `/le-mie-richieste`, corretto
  // nello stesso giro): `leads` è tra le dipendenze e cambia riferimento ad
  // ogni poll da 15s (§46) — senza un ref "già consumato", questo effetto
  // riforzava `setActiveTab("tutte")` e riapriva/ri-scrollava la stessa
  // card ad ogni tick, sovrascrivendo qualunque tab/scroll l'utente avesse
  // scelto nel frattempo.
  const consumedRequestOpenRef = useRef<string | null>(null);
  const listTopRef = useRef<HTMLDivElement>(null);
  /** "Vedi archiviate" dal messaggio o dalla riga in fondo: apre la scheda e torna in cima all'elenco. */
  function showArchived() {
    setActiveTab("archiviate");
    scrollToListTop(listTopRef.current);
  }
  // Bug reale segnalato dall'utente: cliccando una notifica di nuovo
  // messaggio (che porta `&chat=<professionalProfileId>` oltre a `?open=`)
  // la chat si apriva correttamente, ma cambiare filtro e tornare a "Tutte"
  // la riapriva da sola — come se fosse rimasta "incantata". Causa: la prop
  // `autoOpenChat` di RequestCard era calcolata ad ogni render direttamente
  // da `searchParams` (mai ripulito dall'URL), e il guard "già aperta" viveva
  // in un `useRef` DENTRO RequestCard — un cambio di filtro può smontare e
  // rimontare quella card (esce/rientra dalla lista filtrata), azzerando quel
  // ref e riaprendo la chat perché la prop restava `true`. Stesso principio
  // di `consumedRequestOpenRef` sopra, ma qui il guard deve vivere QUI (il
  // genitore non viene mai smontato dal cambio di filtro): `pendingChatOpenLeadId`
  // è impostato una sola volta e azzerato non appena la card lo consuma
  // davvero (`onChatAutoOpenHandled`), così un rimontaggio successivo vede
  // sempre `autoOpenChat=false`, a prescindere da quante volte la card
  // esce/rientra dalla lista filtrata.
  const [pendingChatOpenLeadId, setPendingChatOpenLeadId] = useState<string | null>(null);
  // "Apri i documenti" dall'email del pagamento online (`?documenti=1`, docs/changelog/2026-11-26-avviso-trattenuta.md).
  const [pendingDocumentsLeadId, setPendingDocumentsLeadId] = useState<string | null>(null);
  useEffect(() => {
    if (!leads) return;
    const targetGuidedRequestId = searchParams.get("open");
    if (!targetGuidedRequestId) return;
    if (consumedRequestOpenRef.current === targetGuidedRequestId) return;
    const match = leads.find((l) => l.guidedRequest.id === targetGuidedRequestId);
    if (!match) {
      // Un link verso un lavoro vecchio: lo si prende dallo storico, una volta sola.
      if (token && history.total > 0 && historyLookupRef.current !== targetGuidedRequestId) {
        historyLookupRef.current = targetGuidedRequestId;
        apiClient
          .myLeadHistory(token, { guidedRequestId: targetGuidedRequestId, take: 1 })
          .then((page) => startTransition(() => setHistoryLeads((current) => mergeHistory(current, page.items))))
          .catch(() => {});
      }
      return;
    }
    consumedRequestOpenRef.current = targetGuidedRequestId;
    // Il link si segue una volta sola (ref sopra) e serve anche lo scroll
    // alla card, che solo un effetto può fare.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveTab(match.myState.archivedAt ? "archiviate" : "tutte");
    setOpenId(match.id);
    if (searchParams.get("chat")) setPendingChatOpenLeadId(match.id);
    if (searchParams.get("documenti") === "1") setPendingDocumentsLeadId(match.id);
    // Il DOM della card esiste solo dopo che React ha renderizzato lo stato
    // appena impostato — un breve timeout invece di un secondo effetto
    // dedicato, stesso compromesso pragmatico già in uso altrove nel
    // progetto per attese di rendering minime.
    setTimeout(() => {
      const elementId = `request-${match.id}`;
      document.getElementById(elementId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      // Richiesta esplicita dell'utente: non solo scrollare, evidenziare
      // brevemente la card raggiunta (transizione di luce, si spegne da
      // sola dopo qualche secondo).
      highlightDeepLinkTarget(elementId);
    }, 100);
  }, [leads, searchParams, token, history.total]);
  const historyLookupRef = useRef<string | null>(null);

  // Bug reale corretto: ricaricava solo i Lead, mai le Booking — dopo
  // "Lavoro terminato" (che porta booking.status a COMPLETED) la card
  // continuava a leggere lo stato locale non aggiornato e mostrava di
  // nuovo il bottone "Lavoro terminato" come se il lavoro non fosse mai
  // stato segnato completato, permettendo un secondo click. Entrambe le
  // liste alimentano la stessa card (booking risolto da bookingByRequestId
  // sopra), quindi vanno ricaricate insieme ad ogni azione.
  // useCallback: cambia solo col token, così il poll qui sotto può
  // dichiararla tra le dipendenze senza ripartire a ogni render.
  const historyLeadsRef = useRef<ProfessionalLead[]>([]);
  useEffect(() => {
    historyLeadsRef.current = historyLeads;
  }, [historyLeads]);
  const reloadLeads = useCallback(() => {
    if (!token) return;
    // Lo storico già aperto si rilegge insieme (un lavoro eliminato o riaperto non resta com'era).
    const loaded = Math.min(historyLeadsRef.current.length, HISTORY_MAX_RELOAD);
    Promise.all([apiClient.myLeads(token, { recent: true }), apiClient.myProfessionalBookings(token), apiClient.myLeadHistory(token, { take: loaded })]).then(([l, b, h]) =>
      startTransition(() => {
        setLeads(l);
        setBookings(b);
        if (loaded > 0) setHistoryLeads(h.items);
        setHistory((current) => ({ ...current, total: h.total, nextCursor: loaded > 0 ? h.nextCursor : current.nextCursor }));
      }),
    );
  }, [token]);

  /** Il pezzo dopo dello storico; `all` per una ricerca che deve guardare anche lì. */
  const loadHistory = useCallback(
    async (all = false) => {
      if (!token) return;
      setHistory((current) => ({ ...current, loading: true }));
      try {
        let cursor = history.nextCursor;
        const added: ProfessionalLead[] = [];
        do {
          const page = await apiClient.myLeadHistory(token, { before: cursor });
          added.push(...page.items);
          cursor = page.nextCursor;
          startTransition(() => setHistory((current) => ({ ...current, total: page.total })));
        } while (all && cursor);
        startTransition(() => {
          setHistoryLeads((current) => mergeHistory(current, added));
          setHistory((current) => ({ ...current, nextCursor: cursor, loading: false }));
        });
      } catch {
        startTransition(() => setHistory((current) => ({ ...current, loading: false })));
      }
    },
    [token, history.nextCursor],
  );

  // Abbonamento a parte: se non arriva le richieste si vedono lo stesso, e il
  // server ferma comunque un preventivo oltre il limite (docs/CHANGELOG.md §362).
  const reloadSubscription = useCallback(() => {
    if (!token) return;
    loadMySubscription(token)
      .then((sub) => startTransition(() => setSubscription(sub)))
      .catch(() => startTransition(() => setSubscription(null)));
  }, [token]);
  useEffect(() => {
    reloadSubscription();
  }, [reloadSubscription, loadAttempt]);

  // Le risposte dell'API aggiornano la pagina con `startTransition`, come
  // l'agenda e Oggi (docs/CHANGELOG.md §345,
  // docs/changelog/2026-11-02-oggi-piu-leggera.md): React disegna a piccoli
  // pezzi invece che in un blocco unico che su un telefono lento fermava la
  // pagina. Gli stati che vanno insieme restano nella stessa transizione.
  useEffect(() => {
    if (!token) return;
    Promise.all([
      apiClient.myLeads(token, { recent: true }),
      apiClient.myProfessionalBookings(token),
      apiClient.myAvailableSlots(token),
      loadMyProfessionalProfile(token),
      // Solo il numero: lo storico si apre dalla riga in fondo.
      apiClient.myLeadHistory(token, { take: 0 }).catch(() => null),
    ])
      .then(([l, b, slots, profile, h]) => startTransition(() => {
        setLeads(l);
        if (h) setHistory((current) => ({ ...current, total: h.total }));
        setBookings(b);
        setAvailableSlots(slots);
        setMyProfileId(profile?.id ?? null);
        setMyServices(profile?.services ?? []);
        setDefaultPaymentOffer(profile?.defaultPaymentOffer ?? null);
        setDefaultCancellationNoticeHours(profile?.cancellationNoticeHours ?? null);
        setDefaultLateCancelKeepsDeposit(profile?.lateCancelKeepsDeposit ?? false);
        setStripeVerified(profile?.stripeVerified ?? true);
        setOnlineLimitEurCents(profile?.onlineLimitEurCents ?? null);
        setOnlineLimitProgress(profile?.onlineLimitProgress ?? null);
        setIdentityVerificationNeeded(profile?.identityVerificationNeeded ?? false);
        if (!profile) setProfileMissing(true);
      }))
      .catch((err) =>
        startTransition(() => {
          if (isProfileMissingError(err)) setProfileMissing(true);
          else setLoadFailed(true);
        }),
      );
  }, [token, loadAttempt]);

  // Ripetuto ogni UNREAD_BADGE_POLL_MS finché la pagina resta aperta
  // (richiesta esplicita dell'utente: "al professionista ancora non si
  // capisce che è arrivato un nuovo messaggio da quella particolare
  // richiesta") — ogni tick trova solo le notifiche arrivate dopo il
  // markNotificationsRead del tick precedente, quindi i conteggi si sommano
  // (mergeCounts) invece di sostituire lo stato, stesso principio già in
  // uso su /dashboard e /le-mie-richieste.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    function poll() {
      apiClient
        .unreadNotifications(token!)
        .then((notifications) => {
          if (cancelled || notifications.length === 0) return notifications;
          startTransition(() => {
            setLeadUnreadCounts((prev) => mergeCounts(prev, unreadGuidedRequestCounts(notifications)));
            setLeadUnreadTypes((prev) => mergeTypes(prev, unreadGuidedRequestTypes(notifications)));
          });
          // Stesso bug/fix già applicato in /le-mie-richieste: un evento
          // generato dal cliente (accettazione, proposta data, conferma
          // "lavoro terminato", ecc.) mentre questa pagina resta aperta
          // lasciava leads/bookings non aggiornati fino a un ricaricamento
          // manuale — il poll dei pallini ora ricarica anche le due liste.
          reloadLeads();
          return notifications;
        })
        .catch(() => undefined)
        .then((notifications) => markNotificationsRead(notifications));
    }
    poll();
    const interval = setInterval(poll, UNREAD_BADGE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [token, markNotificationsRead, reloadLeads]);

  // Le liste si aggiornano subito all'arrivo di una notifica (stesso canale
  // del popup), senza aspettare il poll qui sopra; i pallini restano al poll.
  useLiveRefresh(reloadLeads, Boolean(token), null);

  // Lavoro ricorrente: la visita da segnare terminata, o la prossima (docs/changelog/2026-11-09-lavori-ricorrenti.md).
  const bookingByRequestId = useMemo(() => jobByRequest(bookings ?? [], "PROFESSIONAL"), [bookings]);

  const zones = useMemo(() => {
    const set = new Set((leads ?? []).map((l) => l.guidedRequest.city).filter(Boolean));
    return [...set].sort();
  }, [leads]);

  // Conteggio dei filtri del pop-up "Filtri" (ordina/zona) — la ricerca è
  // ora esterna al pop-up, con il proprio campo sempre visibile (il testo
  // digitato è già la propria indicazione di stato), e il toggle "A
  // domicilio/Online" resta anch'esso fuori: nessuno dei due contribuisce
  // al conteggio qui.
  const filtersActiveCount = (zoneFilter !== "tutte" ? 1 : 0) + (sortMode !== "recenti" ? 1 : 0);

  const stageByLeadId = useMemo(() => {
    const map = new Map<string, RequestStage>();
    (leads ?? []).forEach((l) => map.set(l.id, classifyLeadStage(l)));
    return map;
  }, [leads]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = { tutte: 0, archiviate: 0 };
    (leads ?? []).forEach((l) => {
      if (l.myState.archivedAt) {
        counts.archiviate = (counts.archiviate ?? 0) + 1;
        return;
      }
      counts.tutte = (counts.tutte ?? 0) + 1;
      const stage = stageByLeadId.get(l.id)!;
      const bucket = proTabOf(l, stage);
      counts[bucket] = (counts[bucket] ?? 0) + 1;
    });
    return counts;
  }, [leads, stageByLeadId]);

  // Ripristinata l'ultima archiviata, si torna a "Tutte" invece di restare
  // su una scheda vuota (docs/changelog/2026-11-10-ripristino-pagina-bloccata.md).
  useLeaveEmptyArchive(leads === null ? null : (tabCounts.archiviate ?? 0), activeTab, setActiveTab, "tutte");

  const visibleLeads = useMemo(() => {
    let list = leads ?? [];
    if (activeTab === "archiviate") list = list.filter((l) => l.myState.archivedAt);
    else list = list.filter((l) => !l.myState.archivedAt);
    if (activeTab !== "tutte" && activeTab !== "archiviate") {
      list = list.filter((l) => {
        const stage = stageByLeadId.get(l.id);
        return stage !== undefined && proTabOf(l, stage) === activeTab;
      });
    }
    if (zoneFilter !== "tutte") list = list.filter((l) => l.guidedRequest.city === zoneFilter);
    if (serviceModeFilter !== "tutte") list = list.filter((l) => l.guidedRequest.serviceMode === serviceModeFilter);
    const q = searchQuery(search);
    if (q) list = list.filter((l) => matchesSearch(leadSearchText(l, stageByLeadId.get(l.id), bookingByRequestId.get(l.guidedRequest.id)), q));
    list = [...list];
    if (sortMode === "vecchie") list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    else if (sortMode === "recenti") list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else if (sortMode === "aggiornamento") list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }, [leads, activeTab, zoneFilter, serviceModeFilter, search, sortMode, stageByLeadId, bookingByRequestId]);

  if (token && loadFailed) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
        <YStack width="100%" maxWidth={800}>
          <LoadErrorNotice
            title="Non riusciamo a caricare le richieste"
            onRetry={() => {
              setLoadFailed(false);
              setLoadAttempt((n) => n + 1);
            }}
          />
        </YStack>
      </YStack>
    );
  }

  if (isLoading || (token && leads === null && !profileMissing)) {
    // Stessi margini, larghezza e titolo della pagina caricata: niente salto
    // quando arrivano le richieste (CLS, docs/CHANGELOG.md §334).
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
        <YStack width="100%" maxWidth={1180} gap="5">
          <RequestsHeading />
          <SkeletonRequestList count={3} />
        </YStack>
      </YStack>
    );
  }

  if (!token) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <YStack width="100%" maxWidth={480} gap="4" alignItems="center">
          <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite} textAlign="center">
            Accedi come professionista
          </Text>
          <Link href="/accedi?redirect=/dashboard/richieste">
            <Button tabIndex={-1} variant="primary">Accedi</Button>
          </Link>
        </YStack>
      </YStack>
    );
  }

  if (profileMissing) {
    return <ProfileMissingNotice text="Serve un profilo completo (nome attività, categoria, città) per ricevere richieste dai clienti." />;
  }

  // Qui il token c'è (senza, la pagina chiede di accedere più sopra).
  const authToken: string = token;

  function toggleCard(lead: ProfessionalLead) {
    const opening = openId !== lead.id;
    setOpenId(opening ? lead.id : null);
    // Aprire una scheda segnata "da leggere" la considera letta.
    if (opening && lead.myState.markedUnreadAt) {
      apiClient.updateGuidedRequestMyState(authToken, lead.guidedRequest.id, { markedUnread: false }).then(reloadLeads).catch(() => {});
    }
  }

  // La stessa scheda nelle due viste: in Elenco si apre sotto la riga.
  function renderCard(lead: ProfessionalLead) {
    return (
      <RequestCard
        lead={lead}
        stage={stageByLeadId.get(lead.id)!}
        booking={bookingByRequestId.get(lead.guidedRequest.id) ?? null}
        token={authToken}
        availableSlots={availableSlots}
        bookings={bookings ?? undefined}
        myProfileId={myProfileId}
        defaultPaymentOffer={defaultPaymentOffer}
        defaultCancellationNoticeHours={defaultCancellationNoticeHours}
        defaultLateCancelKeepsDeposit={defaultLateCancelKeepsDeposit}
        stripeVerified={stripeVerified}
        onlineLimitEurCents={onlineLimitEurCents}
        onlineLimitProgress={onlineLimitProgress}
        identityVerificationNeeded={identityVerificationNeeded}
        subscription={subscription}
        onSubscriptionChanged={reloadSubscription}
        isOpen={openId === lead.id}
        onToggle={() => toggleCard(lead)}
        onChanged={reloadLeads}
        myServices={myServices}
        similarQuote={leads ? lastSimilarQuote(leads, lead) : null}
        laborPrice={leads ? lastLaborPrice(leads) : null}
        unreadCount={leadUnreadCounts.get(lead.guidedRequest.id)}
        unreadTypes={leadUnreadTypes.get(lead.guidedRequest.id)}
        onMarkedRead={() => {
          setLeadUnreadCounts((prev) => {
            const next = new Map(prev);
            next.delete(lead.guidedRequest.id);
            return next;
          });
          setLeadUnreadTypes((prev) => {
            const next = new Map(prev);
            next.delete(lead.guidedRequest.id);
            return next;
          });
        }}
        autoOpenChat={pendingChatOpenLeadId === lead.id}
        onChatAutoOpenHandled={() => setPendingChatOpenLeadId((prev) => (prev === lead.id ? null : prev))}
        autoOpenDocuments={pendingDocumentsLeadId === lead.id}
        onAutoDocumentsHandled={() => setPendingDocumentsLeadId((prev) => (prev === lead.id ? null : prev))}
      />
    );
  }

  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
      {/* In Elenco la tabella usa più spazio sugli schermi larghi (Luca, 01/12/2026): tanti dati, righe più leggibili. */}
      <YStack width="100%" maxWidth={view === "elenco" ? 1600 : 1180} gap="5">
        <RequestsHeading />

        {/* Riquadri con i numeri per stato al posto della riga di pillole
            (scelta di Luca del 30/11/2026, docs/changelog/2026-11-30-vista-elenco-richieste.md):
            tutti e quattro in vista anche da telefono, dove le pillole
            scorrevano fuori schermo. Toccare un riquadro filtra come la
            pillola di prima, ritoccarlo torna a tutte. */}
        <StatusTiles
          counts={tabCounts}
          summary={tileDetails(leads ?? [], (lead) => stageByLeadId.get(lead.id)!, (lead) => bookingByRequestId.get(lead.guidedRequest.id) ?? null)}
          active={activeTab}
          onSelect={(key) => setActiveTab(key)}
        />
        {activeTab !== "tutte" && !TILE_KEYS.has(activeTab) ? (
          <ShowingRow label={SHOW_TABS.find((tab) => tab.key === activeTab)?.label ?? ""} count={tabCounts[activeTab] ?? 0} onClear={() => setActiveTab("tutte")} />
        ) : null}

        {/* Barra filtri — richiesta esplicita dell'utente: la ricerca resta
            esterna, sempre visibile (non dentro il pop-up "Filtri"), mentre
            ordina/zona restano raggruppati nel pulsante "Filtri" (pop-up,
            stesso pattern overlay già in uso altrove nel prodotto —
            role="dialog", chiusura su Escape/click sul backdrop). Il toggle
            "A domicilio/Online" resta anch'esso fuori, sempre visibile. */}
        {/* Da telefono la ricerca sta nella riga di "Filtri" e la modalità
            dentro "Filtri", come nelle richieste del cliente
            (docs/changelog/2026-11-11-ricerca-fuori-dai-filtri.md). */}
        <YStack display="xs:none">
          <RequestSearchField value={search} onChange={setSearch} placeholder="Cerca in ogni campo della richiesta..." inputStyle={filterInputStyle} />
        </YStack>

        <XStack gap="2" alignItems="center" flexWrap="wrap">
          <XStack display="gtXs:none" flex={1} flexBasis={0} minWidth={0}>
            <RequestSearchField value={search} onChange={setSearch} placeholder="Cerca..." inputStyle={{ ...filterInputStyle, paddingTop: 12, paddingBottom: 12 }} />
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
                { key: "tutte", label: "Tutte", icon: null },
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
                  onPress={() => setServiceModeFilter(opt.key)}
                  role="button"
                  aria-pressed={active}
                >
                  {/* Stesse icone già usate su ServiceBadge (house/video) per
                      la stessa distinzione — richiesta esplicita dell'utente
                      di coerenza tra il filtro e le richieste mostrate. */}
                  {opt.icon ? <Icon name={opt.icon} size={14} strokeWidth={2} color={active ? "white" : brand.grafite} /> : null}
                  <Text fontSize={16} fontWeight="700" color={active ? "white" : brand.grafite}>
                    {opt.label}
                  </Text>
                </XStack>
              );
            })}
          </XStack>
          {/* Schede (la vista di sempre) o Elenco; da telefono solo le icone. */}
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
                <YStack display="gtXs:none">
                  <select
                    aria-label="Modalità"
                    value={serviceModeFilter}
                    onChange={(e) => setServiceModeFilter(e.target.value as typeof serviceModeFilter)}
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
                    value={SHOW_TABS.some((tab) => tab.key === activeTab) ? activeTab : ""}
                    onChange={(e) => setActiveTab((e.target.value || "tutte") as ProTabKey)}
                    style={{ ...filterInputStyle, width: "100%" }}
                  >
                    <option value="">In corso e terminate</option>
                    {SHOW_TABS.map((tab) => (
                      <option key={tab.key} value={tab.key}>
                        {`${tab.label} (${tabCounts[tab.key] ?? 0})`}
                      </option>
                    ))}
                  </select>
                </label>
                <select aria-label="Ordina per" value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)} style={{ ...filterInputStyle, width: "100%" }}>
                  <option value="recenti">Data di ricezione più recente</option>
                  <option value="vecchie">Data di ricezione più vecchie</option>
                  <option value="aggiornamento">Ultimo aggiornamento</option>
                </select>
                <select aria-label="Zona" value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} style={{ ...filterInputStyle, width: "100%" }}>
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
                  }}
                  role="button"
                >
                  <Text fontSize={16} fontWeight="700" color={brand.grafite70} textDecorationLine="underline">
                    Reimposta filtri
                  </Text>
                </XStack>
              ) : null}

              <Button variant="primary" onPress={() => setShowFiltersModal(false)}>
                {`Mostra ${visibleLeads.length} ${visibleLeads.length === 1 ? "richiesta" : "richieste"}`}
              </Button>
            </YStack>
          </ModalDialog>
        ) : null}

        <div ref={listTopRef} />
        {/* Quante richieste si vedono, detto al lettore di schermo quando cambia scheda o filtro. */}
        <p className="sr-only" role="status">
          {leads ? `${visibleLeads.length} ${visibleLeads.length === 1 ? "richiesta mostrata" : "richieste mostrate"}` : ""}
        </p>
        <RestoredNotice />
        <ArchivedNotice token={token} onChanged={reloadLeads} onShowArchived={showArchived} />
        {activeTab === "archiviate" ? (
          <RestoreAllArchivedBar
            token={token}
            guidedRequestIds={(leads ?? []).filter((l) => l.myState.archivedAt).map((l) => l.guidedRequest.id)}
            onChanged={reloadLeads}
          />
        ) : null}

        {/* Elenco */}
        {visibleLeads.length === 0 ? (
          <YStack gap="3">
            <Surface>
              {/* "Archiviate" vuota dice cosa ci finisce e quando ne esce, invece di
                  "Cambia filtro" (docs/changelog/2026-11-10-archiviate-tornano-con-novita.md). */}
              {activeTab === "archiviate" && (tabCounts.archiviate ?? 0) === 0 ? (
                <EmptyState icon="archive" title="Nessuna richiesta archiviata" description="Le richieste che archivi finiscono qui. Tornano in Tutte quando hanno novità, se non le hai silenziate." />
              ) : search.trim() ? (
                <EmptyState
                  icon="search"
                  title="Nessuna richiesta trovata"
                  description={`Nessuna richiesta contiene “${search.trim()}”. Prova con un'altra parola.`}
                  action={
                    <Button variant="secondary" onPress={() => setSearch("")}>
                      Cancella ricerca
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon="search" title="Nessuna richiesta in questa sezione" description="Cambia filtro o attendi nuove richieste dai clienti." />
              )}
            </Surface>
            {/* Mini-guida per i professionisti appena iscritti (tour
                pre-lancio): senza richieste la pagina non spiegava cosa
                succede "dopo" — i tre passi sotto danno aspettative
                concrete invece di lasciare un vuoto muto. */}
            <Surface gap="3">
              <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite}>
                Come funziona quando arriva una richiesta
              </Text>
              <XStack gap="3" flexWrap="wrap">
                <YStack flex={1} minWidth={180} gap="1">
                  <XStack alignItems="center" gap="2">
                    <Icon name="bell-ring" size={16} color={brand.cianografiaScuro} strokeWidth={1.5} />
                    <Text fontWeight="700" fontSize={16} color={brand.grafite}>
                      1. Ricevi la richiesta
                    </Text>
                  </XStack>
                  <Text fontSize={13} color={brand.grafite70}>
                    Un cliente della tua zona descrive il lavoro con foto: ti arriva qui e ti avvisiamo.
                  </Text>
                </YStack>
                <YStack flex={1} minWidth={180} gap="1">
                  <XStack alignItems="center" gap="2">
                    <Icon name="file-text" size={16} color={brand.cianografiaScuro} strokeWidth={1.5} />
                    <Text fontWeight="700" fontSize={16} color={brand.grafite}>
                      2. Invii il preventivo
                    </Text>
                  </XStack>
                  <Text fontSize={13} color={brand.grafite70}>
                    Prezzo e data scelti dalla tua agenda. Solo allora il cliente vede chi sei.
                  </Text>
                </YStack>
                <YStack flex={1} minWidth={180} gap="1">
                  <XStack alignItems="center" gap="2">
                    <Icon name="calendar" size={16} color={brand.cianografiaScuro} strokeWidth={1.5} />
                    <Text fontWeight="700" fontSize={16} color={brand.grafite}>
                      3. Il lavoro entra in agenda
                    </Text>
                  </XStack>
                  <Text fontSize={13} color={brand.grafite70}>
                    Se il cliente accetta, l'appuntamento compare nella tua agenda con contatti e indirizzo.
                  </Text>
                </YStack>
              </XStack>
            </Surface>
          </YStack>
        ) : (
          <SearchHighlightProvider query={searchQuery(search)}>
            {view === "elenco" ? (
              <RequestListView
                leads={visibleLeads}
                stageOf={(lead) => stageByLeadId.get(lead.id)!}
                bookingOf={(lead) => bookingByRequestId.get(lead.guidedRequest.id) ?? null}
                newsOf={(lead) =>
                  professionalNews({
                    stage: stageByLeadId.get(lead.id)!,
                    types: leadUnreadTypes.get(lead.guidedRequest.id) ?? Array.from({ length: leadUnreadCounts.get(lead.guidedRequest.id) ?? 0 }, () => ""),
                    markedUnread: Boolean(lead.myState.markedUnreadAt),
                    isOpen: openId === lead.id,
                    chatSeen: false,
                  })
                }
                openId={openId}
                onToggle={toggleCard}
                renderCard={renderCard}
                expandAll={activeTab !== "tutte" || Boolean(searchQuery(search)) || zoneFilter !== "tutte" || serviceModeFilter !== "tutte"}
              />
            ) : (
              <YStack gap="3">
                {visibleLeads.map((lead) => (
                  <div key={lead.id} id={`request-${lead.id}`}>
                    {renderCard(lead)}
                  </div>
                ))}
              </YStack>
            )}
          </SearchHighlightProvider>
        )}

        {leads ? (
          <HistoryRow
            remaining={Math.max(0, history.total - historyLeads.length)}
            pageSize={HISTORY_PAGE}
            searching={Boolean(searchQuery(search))}
            loading={history.loading}
            onLoad={(all) => void loadHistory(all)}
          />
        ) : null}
        {leads && activeTab !== "archiviate" ? <ArchivedCountRow count={tabCounts.archiviate ?? 0} onShow={showArchived} /> : null}
      </YStack>
    </YStack>
  );
}

function RequestsHeading() {
  return (
    <YStack gap="1">
      {/* Stesso nome della voce di menu (richiesta dell'utente, docs/CHANGELOG.md §334). */}
      <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro}>
        Richieste e lavori
      </Text>
      <Text fontFamily="body" fontSize={16} color={brand.grafite70}>
        Gestisci preventivi, rispondi ai clienti e tieni traccia di ogni lavoro
      </Text>
    </YStack>
  );
}

/** Pezzo dello storico (uguale a LEAD_HISTORY_PAGE dell'API) e quanti se ne rileggono dopo un'azione. */
const HISTORY_PAGE = 50;
const HISTORY_MAX_RELOAD = 200;

/** Unisce senza doppioni: vince la copia già presente (le recenti sono più fresche). */
function mergeHistory(first: ProfessionalLead[], second: ProfessionalLead[]): ProfessionalLead[] {
  if (second.length === 0) return first;
  const ids = new Set(first.map((lead) => lead.id));
  return [...first, ...second.filter((lead) => !ids.has(lead.id))];
}
