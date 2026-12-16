"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ChatThreadSummary } from "@professionisti/shared";
import { Button, EmptyState, Text, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { subscribeRealtimeEvents } from "@/lib/realtimeBus";
import { SkeletonThreadRow } from "@/components/Skeleton";
import { ChatThreadRow } from "@/components/ChatThreadRow";
import { mergeCounts, unreadThreadCounts } from "@/lib/notificationSections";
import { PageLoading } from "@/components/PageLoading";

// Poll di riserva (richiesta esplicita dell'utente: rete di sicurezza per
// una disconnessione SSE momentanea, non più la sola fonte — CTO:
// "socket.io vs websocket vs alternative", vedi AuthContext/RealtimeService
// per il verdetto). Allungato rispetto a prima (era 15s, l'unica fonte
// allora): un evento realtimeBus già ricarica la lista quasi istantaneo.
const CHAT_POLL_MS = 45000;

// Stesso principio già in uso altrove nel progetto (MegaMenu — 860px,
// "spazio sufficiente per un desktop reale"): sopra questa soglia le due
// colonne stanno affiancate comodamente, sotto è più leggibile mostrare
// una sola vista alla volta.
const DESKTOP_MEDIA_QUERY = "(min-width: 860px)";

// La conversazione si scarica solo quando se ne apre una: da telefono la
// pagina parte dall'elenco e non deve preparare la chat
// (docs/changelog/2026-12-10-messaggi-leggera.md).
const ConversationView = dynamic(() => import("@/components/ConversationView").then((m) => m.ConversationView), {
  ssr: false,
  loading: () => <SkeletonThreadRow zebra={false} />,
});

function threadKey(thread: ChatThreadSummary): string {
  return `${thread.guidedRequestId}:${thread.professionalProfileId}`;
}

/**
 * Pagina del preventivo/richiesta a cui questo thread si riferisce
 * (richiesta esplicita dell'utente: "dai la possibilità di andare alla
 * pagina del preventivo/informazioni di quella determinata chat") —
 * `?open=<guidedRequestId>` apre e scrolla alla card giusta su quella
 * pagina (vedi l'effetto dedicato in entrambi i file).
 */
function requestDestination(thread: ChatThreadSummary): string {
  return thread.viewerRole === "PROFESSIONAL" ? `/dashboard/richieste?open=${thread.guidedRequestId}` : `/le-mie-richieste?open=${thread.guidedRequestId}`;
}

/**
 * Inbox "Chat" — richiesta esplicita dell'utente: elenco (nome, ultimo
 * messaggio, orario) sulla colonna sinistra, click apre la conversazione
 * **inline** sul resto dello schermo (mai più un popup) e di default da
 * desktop è già aperta l'ultima conversazione. Da mobile resta una vista
 * alla volta: lista, poi la chat a schermo intero con una freccetta in
 * alto a sinistra per tornare indietro. `ConversationView` (estratto da
 * `TimelineModal`, che ora ne resta un thin wrapper solo per i popup
 * altrove nel sito) è lo stesso corpo di conversazione, qui montato senza
 * backdrop.
 */
export default function ChatPage() {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  const router = useRouter();
  const { user, token, isLoading, markNotificationsRead } = useAuth();
  const [threads, setThreads] = useState<ChatThreadSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Conteggio non letti per thread (stessa chiave composita già in uso in
  // /le-mie-richieste per la sezione "Inviata a") — poll di riserva +
  // push in tempo reale, mai sostituito ma sommato (mergeCounts), stesso
  // principio già in uso nelle altre pagine con pallini "Contatta/
  // Cronologia".
  const [threadUnreadCounts, setThreadUnreadCountsState] = useState<Map<string, number>>(new Map());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const hasAutoSelectedRef = useRef(false);

  // "Di default da desktop si andrà ad aprire già l'ultimo messaggio"
  // (richiesta esplicita dell'utente) — solo da desktop: da mobile la
  // prima cosa mostrata resta sempre la lista, mai una conversazione
  // aperta senza che l'utente l'abbia scelta. Una sola volta (il primo
  // caricamento dei thread), mai riapplicato se l'utente ha già
  // selezionato/deselezionato qualcosa.
  function autoSelectFirstThread(list: ChatThreadSummary[]) {
    if (hasAutoSelectedRef.current) return;
    if (list.length === 0) return;
    if (!window.matchMedia(DESKTOP_MEDIA_QUERY).matches) return;
    hasAutoSelectedRef.current = true;
    setSelectedKey(threadKey(list[0]!));
  }

  function reload() {
    if (!token) return;
    apiClient
      .myChatThreads(token)
      .then((list) =>
        // Elenco disegnato a piccoli pezzi, come le altre pagine dell'area (docs/changelog/2026-11-02-oggi-piu-leggera.md).
        startTransition(() => {
          setThreads(list);
          autoSelectFirstThread(list);
        }),
      )
      .catch((err) => setError(err instanceof Error ? err.message : "Errore nel caricamento delle conversazioni."));
  }
  useEffect(reload, [token]);

  function pollUnread() {
    if (!token) return;
    apiClient
      .unreadNotifications(token)
      .then((notifications) => {
        if (notifications.length === 0) return notifications;
        setThreadUnreadCountsState((prev) => mergeCounts(prev, unreadThreadCounts(notifications)));
        // Un nuovo messaggio cambia anche l'anteprima (ultimo messaggio +
        // data/ora) mostrata in elenco, non solo il pallino — ricarica
        // l'elenco quando arriva qualcosa di nuovo.
        reload();
        return notifications;
      })
      .catch(() => undefined)
      .then((notifications) => markNotificationsRead(notifications));
  }

  // Push in tempo reale (CTO — SSE): un nuovo messaggio o una nuova
  // notifica per QUALUNQUE thread di questo utente ricarica subito
  // l'elenco (anteprima + pallino aggiornati), senza aspettare il poll di
  // riserva sotto.
  useEffect(() => {
    return subscribeRealtimeEvents((event) => {
      if (event.kind === "chat_message" || event.kind === "notification") pollUnread();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!token) return;
    pollUnread();
    const interval = setInterval(pollUnread, CHAT_POLL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, markNotificationsRead]);


  if (isLoading) return <PageLoading />;

  if (!user || !token) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <YStack width="100%" maxWidth={480} gap="4" alignItems="center">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
            Accedi per vedere le tue conversazioni
          </Text>
          <Link href="/accedi?redirect=/chat" style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">Accedi</Button>
          </Link>
        </YStack>
      </YStack>
    );
  }

  const selectedThread = threads?.find((t) => threadKey(t) === selectedKey) ?? null;

  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent">
      {/* Niente titolo "Chat" sopra (docs/CHANGELOG.md §198, richiesta
          esplicita dell'utente): la voce attiva nel menu dice già dove si
          è, lo spazio va alle conversazioni. Il titolo resta per chi usa
          il lettore di schermo (E7-01 del controllo dell'8/11). */}
      <h1 className="sr-only">Messaggi</h1>
      {error ? (
        <Text color={brand.urgenza} paddingHorizontal="4" paddingTop="3" width="100%" maxWidth={1200}>
          {error}
        </Text>
      ) : null}

      <div className={`chat-shell${user.isProfessional ? " is-pro" : ""}${selectedThread ? " has-selection" : ""}`}>
        <div className="chat-list-pane">
          {threads === null ? (
            <YStack backgroundColor={brand.calce} borderRadius={20} overflow="hidden" margin="4">
              {[0, 1, 2, 3].map((i) => (
                <SkeletonThreadRow key={i} zebra={i % 2 !== 0} />
              ))}
            </YStack>
          ) : threads.length === 0 ? (
            <YStack padding="4">
              <EmptyState icon="message-circle" title="Nessuna conversazione" description="Le chat delle tue richieste e dei tuoi preventivi compariranno qui." />
            </YStack>
          ) : (
            <YStack backgroundColor={brand.calce} borderRadius={20} overflow="hidden" margin="4">
              {threads.map((thread, index) => (
                <ChatThreadRow
                  key={threadKey(thread)}
                  thread={thread}
                  unreadCount={threadUnreadCounts.get(threadKey(thread))}
                  zebra={index % 2 !== 0}
                  active={threadKey(thread) === selectedKey}
                  onOpen={() => setSelectedKey(threadKey(thread))}
                  onGoToRequest={() => router.push(requestDestination(thread))}
                />
              ))}
            </YStack>
          )}
        </div>

        <div className="chat-conversation-pane">
          {selectedThread ? (
            <ConversationView
              key={threadKey(selectedThread)}
              token={token}
              guidedRequestId={selectedThread.guidedRequestId}
              professionalProfileId={selectedThread.professionalProfileId}
              viewerRole={selectedThread.viewerRole}
              otherPartyName={selectedThread.otherPartyName}
              otherPartyImageUrl={selectedThread.otherPartyImageUrl}
              requestDescription={selectedThread.requestDescription}
              requestPhotoUrl={selectedThread.requestPhotoUrl}
              onOpenRequest={() => router.push(requestDestination(selectedThread))}
              onBack={() => {
                setSelectedKey(null);
                reload();
              }}
              backIcon="chevron-left"
            />
          ) : (
            <YStack flex={1} alignItems="center" justifyContent="center" padding="6">
              <EmptyState icon="message-circle" title="Seleziona una conversazione" description="Scegli una chat dall'elenco per vedere i messaggi." />
            </YStack>
          )}
        </div>
      </div>

      {/* Layout a due colonne solo da desktop (richiesta esplicita
          dell'utente): sotto la soglia una vista alla volta (lista, poi la
          conversazione a schermo intero con la freccetta indietro già
          dentro ConversationView) — stesso principio "CSS puro per un
          layout che Tamagui non rende bene" già in uso altrove nel
          prodotto (ResultsListWithMap, MegaMenu). */}
      <style jsx>{`
        .chat-shell {
          display: flex;
          flex-direction: column;
          width: 100%;
          max-width: 1200px;
          /* Tutta l'altezza sotto header e barra del menu (docs/CHANGELOG.md
             §198): la chat arriva in fondo allo schermo, solo lei scorre.
             100dvh segue la barra degli indirizzi del telefono; 100vh resta
             per i browser che non lo conoscono. */
          height: calc(100vh - 126px);
          height: calc(100dvh - 126px);
          min-height: 420px;
        }
        .chat-list-pane {
          width: 100%;
          overflow-y: auto;
        }
        .chat-conversation-pane {
          display: none;
          width: 100%;
          flex: 1;
          min-height: 0;
        }
        .chat-shell.has-selection .chat-list-pane {
          display: none;
        }
        .chat-shell.has-selection .chat-conversation-pane {
          display: flex;
          flex-direction: column;
        }
        @media (min-width: 860px) {
          .chat-shell {
            flex-direction: row;
            border: 1px solid ${brand.filetto};
            border-radius: 16px;
            overflow: hidden;
            background: ${brand.calce};
          }
          .chat-list-pane {
            display: block !important;
            /* Più larga sui computer grandi: nomi e lavori non si tagliano
               più a metà (docs/changelog/2026-12-16-migliorie-giro-pagine.md). */
            width: clamp(340px, 32%, 400px);
            flex-shrink: 0;
            border-right: 1px solid ${brand.filetto};
          }
          .chat-conversation-pane {
            display: flex !important;
            flex-direction: column;
            flex: 1;
          }
        }
        /* Professionista da computer: menu a colonna a sinistra, sopra
           restano solo l'header e il margine dell'area account. */
        @media (min-width: 1000px) {
          .chat-shell.is-pro {
            height: calc(100vh - 104px);
            height: calc(100dvh - 104px);
          }
        }
      `}</style>
    </YStack>
  );
}
