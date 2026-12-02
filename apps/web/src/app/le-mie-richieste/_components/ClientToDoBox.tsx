"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, ChevronRight } from "lucide-react";
import { clientToDoKey, type ClientToDo, type ClientToDoKind } from "@professionisti/shared";
import { Text, XStack, YStack, brand } from "@professionisti/ui";
import { SkeletonBlock } from "@/components/Skeleton";
import { apiClient } from "@/lib/apiClient";
import { countClientToDo } from "@/lib/siteCounts";
import { PAYMENT_PAGE_LABEL, startExternalRedirectProgress, stopProgress } from "@/lib/navigationProgress";

/** Come "Ti stanno aspettando" in Oggi del professionista: da telefono le prime 3, dal computer 5. */
const SHOWN_PHONE = 3;
const SHOWN_COMPUTER = 5;

/** Stessa soglia di `.today-item.is-phone-hidden` in globals.css. */
const PHONE_QUERY = "(max-width: 759px)";
/** Voci toccate in questa visita: quando spariscono dall'elenco contano come fatte. */
const TAPPED_STORAGE = "tocca-a-te-toccate";

function readTapped(): Record<string, ClientToDoKind> {
  try {
    const raw = window.sessionStorage.getItem(TAPPED_STORAGE);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, ClientToDoKind>) : {};
  } catch {
    return {};
  }
}

function writeTapped(tapped: Record<string, ClientToDoKind>): void {
  try {
    window.sessionStorage.setItem(TAPPED_STORAGE, JSON.stringify(tapped));
  } catch {
    // Navigazione privata o spazio pieno: si perde solo il conteggio "fatta".
  }
}

function moreText(hidden: number): string {
  return hidden === 1 ? "Mostra l'altra" : `Mostra le altre ${hidden}`;
}

/** Indirizzo che apre la scheda giusta e, se serve, la finestra o la chat. `problem`: la segnalazione di "Com'è andata?". */
export function clientToDoHref(todo: ClientToDo, problem = false): string {
  const params = new URLSearchParams({ open: todo.guidedRequestId });
  if (problem && todo.bookingId) {
    params.set("problema", todo.bookingId);
    return `/le-mie-richieste?${params.toString()}`;
  }
  if (todo.action === "complete" && todo.bookingId) params.set("terminato", todo.bookingId);
  if (todo.action === "review" && todo.bookingId) params.set("recensione", todo.bookingId);
  if (todo.action === "chat" && todo.professionalProfileId) params.set("chat", todo.professionalProfileId);
  return `/le-mie-richieste?${params.toString()}`;
}

/**
 * "Tocca a te" in cima a Le mie richieste
 * (docs/changelog/2026-12-01-tocca-a-te-cliente.md, scelta A di Luca): le
 * cose da fare (una per richiesta, più una per ogni professionista che aspetta
 * una risposta), con le stesse righe di "Ti stanno
 * aspettando" in Oggi del professionista; sotto il prossimo appuntamento.
 * Senza niente da fare una riga verde. Il pulsante fa l'azione: apre la
 * scheda con la finestra già aperta, o il pagamento di Stripe.
 */
export function ClientToDoBox({
  todos,
  next,
  token,
  onNavigate,
  onDismissChat,
}: {
  todos: ClientToDo[];
  next: { guidedRequestId: string; when: string; who: string } | null;
  token: string;
  /** Prima di seguire un link: la pagina azzera ricerca e link già seguito, così la scheda si apre. */
  onNavigate: () => void;
  onDismissChat: (todo: ClientToDo) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = useRef(new Set<string>());

  // Contatori anonimi (docs/changelog/2026-12-02-tocca-a-te-piu-professionisti.md):
  // solo il tipo di voce, mai chi è il cliente. "Mostrata" una volta per voce
  // finché la pagina resta aperta, e solo se la riga si vede davvero.
  useEffect(() => {
    const phone = window.matchMedia(PHONE_QUERY).matches;
    const visible = expanded ? todos.length : phone ? SHOWN_PHONE : SHOWN_COMPUTER;
    todos.slice(0, visible).forEach((todo) => {
      const key = clientToDoKey(todo);
      if (shown.current.has(key)) return;
      shown.current.add(key);
      countClientToDo(todo.kind, "MOSTRATA");
    });
    // "Fatta": una voce toccata in questa visita che non è più nell'elenco.
    const tapped = readTapped();
    const keys = new Set(todos.map(clientToDoKey));
    const gone = Object.keys(tapped).filter((key) => !keys.has(key));
    if (gone.length === 0) return;
    gone.forEach((key) => {
      countClientToDo(tapped[key]!, "FATTA");
      delete tapped[key];
    });
    writeTapped(tapped);
  }, [todos, expanded]);

  function tap(todo: ClientToDo) {
    countClientToDo(todo.kind, "TOCCATA");
    writeTapped({ ...readTapped(), [clientToDoKey(todo)]: todo.kind });
  }

  function follow(todo: ClientToDo) {
    tap(todo);
    onNavigate();
  }

  async function pay(todo: ClientToDo) {
    if (!todo.bookingId) return;
    tap(todo);
    setError(null);
    setBusy(clientToDoKey(todo));
    startExternalRedirectProgress(PAYMENT_PAGE_LABEL);
    try {
      const { url } = await apiClient.jobPaymentCheckout(token, todo.bookingId, todo.action === "pay-deposit" ? "deposit" : "balance");
      if (url) window.location.assign(url);
      else stopProgress();
    } catch (err) {
      stopProgress();
      setError(err instanceof Error ? err.message : "Il pagamento non è partito: riprova tra poco.");
    } finally {
      setBusy(null);
    }
  }

  async function dismiss(todo: ClientToDo) {
    tap(todo);
    setError(null);
    setBusy(clientToDoKey(todo));
    try {
      await onDismissChat(todo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Non è stato possibile, riprova.");
    } finally {
      setBusy(null);
    }
  }

  const nextRow = next ? (
    <Link href={`/le-mie-richieste?open=${next.guidedRequestId}`} className="today-row client-todo-next" onClick={onNavigate}>
      <CalendarDays size={22} color={brand.cianografiaScuro} aria-hidden style={{ flexShrink: 0 }} />
      <span className="today-row-main">
        <span className="today-row-when">Prossimo appuntamento</span>
        <strong>{next.when}</strong>
        <span className="today-row-sub">{next.who}</span>
      </span>
      <ChevronRight size={20} color={brand.grafite70} aria-hidden style={{ flexShrink: 0 }} />
    </Link>
  ) : null;

  if (todos.length === 0) {
    return (
      <div className="today-list" aria-label="Tocca a te">
        <div className="today-alldone" role="status">
          <Check size={20} aria-hidden />
          <span>Niente da fare per ora: ti avvisiamo quando serve una tua risposta.</span>
        </div>
        {nextRow}
      </div>
    );
  }

  return (
    <YStack gap="3" render="section" aria-labelledby="tocca-a-te-titolo">
      <XStack alignItems="center" gap="2">
        <Text id="tocca-a-te-titolo" render="h2" margin={0} fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
          Tocca a te
        </Text>
        <span className="today-count" aria-label={`${todos.length} da fare`}>
          {todos.length}
        </span>
      </XStack>
      <div className="today-list">
        {todos.map((todo, index) => {
          const hidden = !expanded && index >= SHOWN_COMPUTER ? " is-hidden" : !expanded && index >= SHOWN_PHONE ? " is-phone-hidden" : "";
          const kind = <span className={`today-row-kind${todo.tone === "plain" ? "" : " is-issue"}`}>{todo.tag}</span>;
          const main = (
            <span className="today-row-main">
              {kind}
              <strong>{todo.title}</strong>
              <span className="today-row-sub">{todo.text}</span>
            </span>
          );
          const paying = todo.action === "pay-balance" || todo.action === "pay-deposit";
          return (
            <div key={clientToDoKey(todo)} className={`today-item${hidden}`}>
              {paying ? (
                <button type="button" className="today-row client-todo-button" disabled={busy === clientToDoKey(todo)} onClick={() => void pay(todo)}>
                  {main}
                  <span className="today-row-cta">{busy === clientToDoKey(todo) ? "Apertura..." : todo.actionLabel}</span>
                </button>
              ) : todo.action === "chat" ? (
                <div className="today-appt">
                  <Link href={clientToDoHref(todo)} className="today-row" onClick={() => follow(todo)}>
                    {main}
                    <span className="today-row-cta">{todo.actionLabel}</span>
                  </Link>
                  {/* Per un "Grazie, a domani": la riga sparisce finché il professionista non riscrive. */}
                  <div className="today-appt-actions">
                    <button type="button" className="today-quiet" disabled={busy === clientToDoKey(todo)} onClick={() => void dismiss(todo)}>
                      Non serve risposta
                    </button>
                  </div>
                </div>
              ) : todo.problemLabel ? (
                // "Com'è andata?": "Tutto bene" conferma il lavoro, sotto la strada per segnalare un problema.
                <div className="today-appt">
                  <Link href={clientToDoHref(todo)} className="today-row" onClick={() => follow(todo)}>
                    {main}
                    <span className="today-row-cta">{todo.actionLabel}</span>
                  </Link>
                  <div className="today-appt-actions">
                    <Link href={clientToDoHref(todo, true)} className="today-quiet" onClick={() => follow(todo)}>
                      {todo.problemLabel}
                    </Link>
                  </div>
                </div>
              ) : (
                <Link href={clientToDoHref(todo)} className="today-row" onClick={() => follow(todo)}>
                  {main}
                  <span className="today-row-cta">{todo.actionLabel}</span>
                </Link>
              )}
            </div>
          );
        })}
        {error ? (
          <span className="today-nav-error" role="alert">
            {error}
          </span>
        ) : null}
        {!expanded && todos.length > SHOWN_PHONE ? (
          <button type="button" className="today-more is-phone-only" onClick={() => setExpanded(true)}>
            {moreText(todos.length - SHOWN_PHONE)}
          </button>
        ) : null}
        {!expanded && todos.length > SHOWN_COMPUTER ? (
          <button type="button" className="today-more client-todo-more-computer" onClick={() => setExpanded(true)}>
            {moreText(todos.length - SHOWN_COMPUTER)}
          </button>
        ) : null}
        {nextRow}
      </div>
    </YStack>
  );
}

/**
 * Sagoma di "Tocca a te" mentre la pagina carica: titolo e tre righe allo
 * stesso posto, così all'arrivo dei dati le schede di stato sotto non
 * vengono spinte giù (CLS, Lighthouse in CI).
 */
export function ClientToDoBoxSkeleton() {
  return (
    <YStack gap="3" aria-hidden>
      <SkeletonBlock width={150} height={30} />
      <div className="today-list">
        {[0, 1, 2].map((i) => (
          <div key={i} className="today-item">
            <div className="today-row">
              <span className="today-row-main">
                <SkeletonBlock width={110} height={21} radius={999} />
                <SkeletonBlock width="55%" height={22} />
                <SkeletonBlock width="80%" height={22} />
              </span>
              <SkeletonBlock width={96} height={38} radius={999} />
            </div>
          </div>
        ))}
      </div>
    </YStack>
  );
}
