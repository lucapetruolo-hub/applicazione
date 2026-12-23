"use client";

import { startTransition, useEffect, useState } from "react";
import Link from "@/components/IntentLink";
import { subscriptionPriceLabel, subscriptionTierInfo, taxIdCheckMessage, type MySubscription, type MyVerificationStatus } from "@professionisti/shared";
import { Button, Icon, Surface, Text, XStack, YStack, brand, type IconName } from "@professionisti/ui";
import { loadMyProfessionalProfile, loadMySubscription, loadMyVerificationStatus } from "@/lib/myProfessionalProfile";
import { useAuth } from "@/lib/AuthContext";
import { CardButton } from "@/components/CardButton";
import { OPTIONAL_JOURNEY_MENU_HREF, publishJourneyHrefs } from "@/lib/journeyMenu";

export type JourneyStepKey = "profile" | "fiscal" | "plan" | "clauses" | "identity" | "payments";
export type JourneyStepState = "done" | "waiting" | "current" | "locked";

export type JourneyStep = {
  key: JourneyStepKey;
  icon: IconName;
  title: string;
  /** Etichetta corta per la barra in cima alle pagine dei passi. */
  short: string;
  state: JourneyStepState;
  text: string;
  optional?: boolean;
  /** Solo sul passo da fare adesso: una cosa alla volta. */
  action?: { href: string; label: string };
  /** Pagina che spiega il passo, accanto al pulsante (pagamenti online: costi e tempi, Luca 20/12/2026). */
  more?: { href: string; label: string; ariaLabel: string };
  /** Riga piccola sotto il pulsante: cosa viene chiesto dopo averlo premuto. */
  after?: string;
};

// "Come funziona" accanto ad "Attiva": costo e tempi stanno nella pagina "Come vieni pagato", non nella riga di Oggi
// (docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
const PAYMENTS_MORE = { href: "/per-professionisti/pagamenti", label: "Come funziona", ariaLabel: "Come funzionano i pagamenti online" };

// Cosa chiede il passo dopo "Attiva": prima si premeva senza sapere che servono i dati e il conto bancario
// (prova alla cieca e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
// Mai il costo qui accanto: sta dietro "Come funziona" (scelta di Luca del 20/12).
// Comincia con il nome del pulsante: nel riquadro corto di Oggi, da telefono, la riga sta sopra il pulsante.
export const PAYMENTS_AFTER = 'Con "Attiva", Stripe (la società dei pagamenti con carta) ti chiede i tuoi dati e il conto bancario su cui ricevere i bonifici.';

// Scheda "Pagamenti online" dell'area Fisco e pagamenti (docs/changelog/2026-10-28-fisco-e-pagamenti-schede.md):
// prima un'ancora in fondo a Dati fiscali, che resta e rimanda qui.
export const PAYMENTS_ANCHOR = "/dashboard/fiscale/pagamenti";

/** Clausole pesanti dei Termini, approvate a parte (docs/changelog/2026-12-23-clausole-da-approvare.md). */
export const CLAUSES_HREF = "/dashboard/clausole";

// Livelli della pagina Abbonamento: su Base "Attiva i mesi gratis" apre il Checkout di Stripe.
const PLAN_HREF = "/dashboard/abbonamento#livelli";

/**
 * Il passo "Piano e carta" (docs/changelog/2026-10-29-piano-in-registrazione.md):
 * la carta per i mesi gratis passa dallo stesso Checkout della pagina
 * Abbonamento. Il passo non compare senza abbonamento leggibile né finché la
 * carta non si può dare (senza Stripe, o prima del lancio senza `LAUNCH_DATE`):
 * altrimenti "Completa il profilo" resterebbe aperto per tutti fino al lancio.
 */
function planStep(sub: MySubscription): JourneyStep | null {
  const base = { key: "plan" as const, icon: "tag" as const, title: "Piano e carta", short: "Piano" };
  const baseInfo = subscriptionTierInfo("BASE");
  if (sub.state === "ACTIVE" || sub.state === "PAST_DUE") {
    const free = sub.freeMonths?.currentMonth != null;
    return { ...base, state: "done", text: free ? `Mesi gratis attivi, poi Base a ${subscriptionPriceLabel(baseInfo.priceEurCents, Boolean(sub.pricesWithVat))} al mese.` : `Livello ${subscriptionTierInfo(sub.tier ?? "BASE").label} attivo.` };
  }
  // Prima del lancio senza data, o senza Stripe: la carta non si può ancora dare.
  const available = sub.checkoutAvailable && (sub.state !== "TRIAL" || sub.trialEndsAt !== null);
  if (!available) return null;
  if (sub.state === "TRIAL" && sub.freeMonths) {
    const months = sub.freeMonths.months === 1 ? "1 mese" : `${sub.freeMonths.months} mesi`;
    return {
      ...base,
      state: "current",
      text: `${months} Base gratis, oggi 0 €. Poi Base a ${subscriptionPriceLabel(baseInfo.priceEurCents, Boolean(sub.pricesWithVat))} al mese, annulli quando vuoi.`,
      action: { href: PLAN_HREF, label: "Attiva i mesi gratis" },
    };
  }
  return { ...base, state: "current", text: "Scegli il livello: senza abbonamento il profilo resta in pausa.", action: { href: PLAN_HREF, label: "Scegli il piano" } };
}

/** Abbonamento letto per il percorso: null se non leggibile (il passo "Piano e carta" non compare). */
export function useJourneySubscription(token: string | null, reloadKey: unknown = 0): MySubscription | null | undefined {
  const [sub, setSub] = useState<MySubscription | null | undefined>(undefined);
  useEffect(() => {
    if (!token) return;
    loadMySubscription(token)
      .then(setSub)
      .catch(() => setSub(null));
  }, [token, reloadKey]);
  return sub;
}

/**
 * Il percorso per completare il profilo, sempre nello stesso ordine
 * (richiesta dell'utente, docs/CHANGELOG.md §262): piano e carta (subito
 * dopo il profilo, docs/changelog/2026-10-29-piano-in-registrazione.md) →
 * dati fiscali → identità → pagamenti online. Un passo si sblocca solo quando il
 * precedente è fatto (o in verifica), così c'è sempre una sola cosa da fare.
 * La verifica dell'identità sparisce dove non è attiva.
 */
export function setupJourney(status: MyVerificationStatus, stripeVerified: boolean, subscription?: MySubscription | null): JourneyStep[] {
  const fiscalHref = "/dashboard/fiscale";
  const invalid = status.taxIdChecks.filter((check) => check.status === "INVALID");
  const plan = subscription ? planStep(subscription) : null;
  const planReady = !plan || plan.state === "done";
  const fiscalTodo: JourneyStep = !status.fiscalDataComplete
    ? { key: "fiscal", icon: "file-text", title: "Dati fiscali", short: "Dati fiscali", state: "current", text: "Servono per comparire nelle ricerche. Circa 2 minuti.", action: { href: fiscalHref, label: "Compila i dati fiscali" } }
    : status.taxIdState === "TO_FIX"
      ? {
          key: "fiscal",
          icon: "file-text",
          title: "Dati fiscali",
          short: "Dati fiscali",
          state: "current",
          text: invalid.map(taxIdCheckMessage).join(" ") || "Alcuni dati non risultano corretti.",
          action: { href: fiscalHref, label: "Correggi i dati fiscali" },
        }
      : status.taxIdState === "CHECKING"
        ? { key: "fiscal", icon: "file-text", title: "Dati fiscali", short: "Dati fiscali", state: "waiting", text: "Li stiamo verificando. Intanto puoi andare avanti." }
        : { key: "fiscal", icon: "file-text", title: "Dati fiscali", short: "Dati fiscali", state: "done", text: status.publicVisible ? "Compari nelle ricerche." : "Compilati." };

  // Una cosa alla volta: i dati fiscali da fare aspettano il piano.
  const fiscal: JourneyStep = fiscalTodo.state === "current" && !planReady ? { ...fiscalTodo, state: "locked", text: "Dopo il piano.", action: undefined } : fiscalTodo;
  const fiscalReady = planReady && (fiscal.state === "done" || fiscal.state === "waiting");
  // Il profilo pubblico resta in testa come passo fatto: prima il riquadro
  // passava da "0 di 3 fatti" a "0 di 2" appena salvato il profilo, ora si
  // legge "1 di 3" (docs/changelog/2026-11-19-completa-profilo-migliorie.md).
  const profile: JourneyStep = { key: "profile", icon: "user-round", title: "Profilo pubblico", short: "Profilo", state: "done", text: "Salvato. Puoi cambiarlo quando vuoi." };
  const steps: JourneyStep[] = plan ? [profile, plan, fiscal] : [profile, fiscal];

  // Clausole pesanti dei Termini, solo con partita IVA o azienda
  // (docs/changelog/2026-12-23-clausole-da-approvare.md): prima dell'identità,
  // così si leggono prima di dare documento e selfie.
  const clauses = status.clauses;
  const clausesReady = !clauses?.needed;
  if (clauses && (clauses.needed || clauses.approvedAt)) {
    const base = { key: "clauses" as const, icon: "file-text" as const, title: "Clausole da approvare", short: "Clausole" };
    if (clausesReady) steps.push({ ...base, state: "done", text: "Approvate." });
    else if (!fiscalReady) steps.push({ ...base, state: "locked", text: planReady ? "Dopo i dati fiscali." : "Dopo il piano." });
    else steps.push({ ...base, state: "current", text: "Sei punti dei Termini da leggere, circa 2 minuti. Servono per mandare preventivi nuovi.", action: { href: CLAUSES_HREF, label: "Leggi le clausole" } });
  }

  const identity = status.identity;
  let identityStep: JourneyStep | null = null;
  if (status.verified) identityStep = { key: "identity", icon: "id-card", title: "Verifica identità", short: "Identità", state: "done", text: "Puoi rispondere alle richieste di preventivo." };
  else if (identity.available) {
    const base = { key: "identity" as const, icon: "id-card" as const, title: "Verifica identità", short: "Identità" };
    const href = "/dashboard/verifica-identita";
    if (!fiscalReady) identityStep = { ...base, state: "locked", text: planReady ? "Dopo i dati fiscali. Serve per rispondere ai preventivi." : "Dopo il piano. Serve per rispondere ai preventivi." };
    else if (!clausesReady) identityStep = { ...base, state: "locked", text: "Dopo le clausole. Serve per rispondere ai preventivi." };
    else if (identity.standby) identityStep = { ...base, state: "waiting", text: "Il servizio di verifica non risponde: ti avvisiamo noi appena puoi continuare." };
    else if (identity.renewal && identity.status !== "PROCESSING" && identity.status !== "STARTED")
      identityStep = { ...base, state: "current", text: "Il documento è scaduto: rifai la verifica per riavere il bollino.", action: { href, label: "Rinnova la verifica" } };
    else if (identity.status === "PROCESSING") identityStep = { ...base, state: "waiting", text: "Stiamo controllando documento e selfie: di solito bastano pochi minuti." };
    else if (identity.status === "DECLINED" || identity.status === "EXPIRED")
      identityStep = { ...base, state: "current", text: identity.reason ?? "Non è andata a buon fine: puoi riprovare.", action: { href, label: "Rifai la verifica" } };
    else
      identityStep = {
        ...base,
        state: "current",
        text: identity.status === "STARTED" ? "L'hai iniziata ma non finita." : "Documento e selfie, circa 2 minuti. Serve per rispondere ai preventivi.",
        action: { href, label: identity.status === "STARTED" ? "Finisci la verifica" : "Verifica la tua identità" },
      };
  }
  if (identityStep) steps.push(identityStep);

  const base = { key: "payments" as const, icon: "credit-card" as const, title: "Pagamenti online", short: "Pagamenti", optional: true };
  const before = identityStep ?? fiscal;
  if (stripeVerified) steps.push({ ...base, state: "done", text: "Puoi ricevere acconti e saldi online." });
  else if (before.state !== "done" || !fiscalReady || !clausesReady)
    steps.push({ ...base, state: "locked", text: !planReady ? "Dopo il piano." : identityStep ? "Dopo la verifica dell'identità." : clausesReady ? "Dopo i dati fiscali." : "Dopo le clausole." });
  else steps.push({ ...base, state: "current", // Mai "acconto prima del lavoro": si leggeva "lo incassi prima" (docs/changelog/2026-12-17-percentuali-e-sette-giorni.md).
    // "A lavoro terminato" da solo si leggeva "appena finisco" (docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
    text: "Il cliente paga l'acconto con la carta quando accetta. Tu lo ricevi quando conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.", action: { href: PAYMENTS_ANCHOR, label: "Attiva i pagamenti online" }, more: PAYMENTS_MORE, after: PAYMENTS_AFTER });

  return steps;
}

/**
 * Il percorso per chi non ha ancora un profilo (Oggi, richiesta di Luca,
 * docs/changelog/2026-11-19-completa-profilo-migliorie.md): prima c'era solo
 * "Completa profilo" e non si capiva cosa veniva dopo. Primo passo il profilo
 * pubblico (senza nome, mestiere e città i dati fiscali non si salvano), poi
 * gli stessi passi che Oggi mostra dopo il primo salvataggio.
 */
export const FIRST_PROFILE_JOURNEY: JourneyStep[] = [
  {
    key: "profile",
    icon: "user-round",
    title: "Profilo pubblico",
    short: "Profilo",
    state: "current",
    text: "Nome, mestiere e città, circa 2 minuti. È quello che vedono i clienti.",
    action: { href: "/dashboard/profilo", label: "Crea il profilo pubblico" },
  },
  { key: "fiscal", icon: "file-text", title: "Dati fiscali", short: "Dati fiscali", state: "locked", text: "Dopo il profilo. Servono per comparire nelle ricerche." },
  { key: "identity", icon: "id-card", title: "Verifica identità", short: "Identità", state: "locked", text: "Dopo i dati fiscali. Serve per rispondere ai preventivi." },
  { key: "payments", icon: "credit-card", title: "Pagamenti online", short: "Pagamenti", state: "locked", optional: true, text: "Dopo la verifica dell'identità." },
];

export const journeyDone = (steps: JourneyStep[]) => steps.every((step) => step.state === "done");
export const journeyCurrent = (steps: JourneyStep[]) => steps.find((step) => step.state === "current") ?? null;

const STATE_STYLE: Record<JourneyStepState, { color: string; background: string }> = {
  done: { color: brand.verificato, background: brand.cianografiaVelo },
  current: { color: "#FFFFFF", background: brand.cianografiaPieno },
  waiting: { color: brand.ottoneScuro, background: brand.ottoneVelo },
  locked: { color: brand.grafite70, background: brand.gesso },
};

function StepMarker({ step, index, size = 36 }: { step: JourneyStep; index: number; size?: number }) {
  const style = STATE_STYLE[step.state];
  const iconSize = Math.round(size / 2.1);
  return (
    <YStack width={size} height={size} borderRadius={999} alignItems="center" justifyContent="center" flexShrink={0} backgroundColor={style.background} aria-hidden>
      {step.state === "done" ? (
        <Icon name="check" size={iconSize} strokeWidth={2.6} color={style.color} />
      ) : step.state === "waiting" ? (
        <Icon name="clock" size={iconSize} strokeWidth={2.2} color={style.color} />
      ) : step.state === "locked" ? (
        <Icon name="lock" size={iconSize - 1} strokeWidth={2.2} color={style.color} />
      ) : (
        <Text fontWeight="800" fontSize={size > 30 ? 15 : 13} color={style.color}>
          {index + 1}
        </Text>
      )}
    </YStack>
  );
}

function StepMoreLink({ more }: { more: NonNullable<JourneyStep["more"]> }) {
  return (
    // Comincia con la scritta che si vede (axe label-content-name-mismatch).
    <Link href={more.href} aria-label={more.ariaLabel} data-testid="passo-come-funziona" style={{ color: brand.cianografiaScuro, fontWeight: 700, whiteSpace: "nowrap" }}>
      {more.label}
    </Link>
  );
}

const STATE_LABEL: Record<JourneyStepState, string> = { done: "Fatto", waiting: "In verifica", current: "Da fare", locked: "Dopo" };

/** Il percorso completo, con l'unico pulsante sul passo da fare adesso (Oggi). */
export function SetupJourneyView({ steps, title = "Completa il profilo" }: { steps: JourneyStep[]; title?: string }) {
  usePublishJourney(steps);
  return (
    <Surface gap="4" role="status" aria-label={title}>
      <YStack gap="2">
        <XStack alignItems="baseline" justifyContent="space-between" gap="3" flexWrap="wrap">
          <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
            {title}
          </Text>
          <Text fontSize={16} fontWeight="700" color={brand.grafite70}>
            {requiredDoneCount(steps)} di {requiredCount(steps)} fatti
          </Text>
        </XStack>
        <div className="readiness-bar" aria-hidden="true">
          <span style={{ transform: `translateX(${(requiredDoneCount(steps) / Math.max(1, requiredCount(steps)) - 1) * 100}%)` }} />
        </div>
      </YStack>

      <ol className="journey">
        {steps.map((step, index) => {
          const active = step.state === "current";
          return (
            <li key={step.key} className={`journey-step is-${step.state}`} aria-current={active ? "step" : undefined}>
              <StepMarker step={step} index={index} />
              <YStack flex={1} minWidth={0} gap="1" paddingTop={6} paddingBottom={index < steps.length - 1 ? "3" : 0}>
                <XStack gap="2" alignItems="center" flexWrap="wrap">
                  <Text fontWeight="800" color={step.state === "locked" ? brand.grafite70 : brand.grafite}>
                    {step.title}
                  </Text>
                  <span className="journey-sr">{STATE_LABEL[step.state]}</span>
                  {step.optional ? (
                    <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                      Facoltativo
                    </Text>
                  ) : null}
                </XStack>
                <Text fontSize={16} color={step.state === "current" && step.action?.label.startsWith("Rifai") ? brand.urgenza : brand.grafite70}>
                  {step.text}
                </Text>
                {active && step.action ? (
                  <XStack gap="4" alignItems="center" flexWrap="wrap" marginTop={8}>
                    <Link href={step.action.href} style={{ textDecoration: "none" }}>
                      <Button tabIndex={-1} variant="primary">{step.action.label}</Button>
                    </Link>
                    {step.more ? <StepMoreLink more={step.more} /> : null}
                  </XStack>
                ) : null}
                {active && step.action && step.after ? (
                  <Text fontSize={13} color={brand.grafite70} data-testid="passo-dopo">
                    {step.after}
                  </Text>
                ) : null}
              </YStack>
            </li>
          );
        })}
      </ol>
    </Surface>
  );
}

/**
 * Barra "Passo N di 3" in cima alla pagina di un passo (Dati fiscali,
 * Verifica identità): dove sei nel percorso, senza ripetere i dettagli.
 */
export function JourneyProgress({ steps, here }: { steps: JourneyStep[]; here: JourneyStepKey }) {
  usePublishJourney(steps);
  const pageIndex = steps.findIndex((step) => step.key === here);
  if (pageIndex < 0) return null;
  // Il passo di questa pagina è fatto: si conta quello da fare adesso. Prima,
  // salvati i dati fiscali, restava "Passo 1 di 3" con l'Identità già da fare
  // (docs/changelog/2026-11-08-prova-persone-simulate.md).
  const nowIndex = steps[pageIndex]!.state === "done" ? steps.findIndex((step) => step.state === "current") : -1;
  const index = nowIndex >= 0 ? nowIndex : pageIndex;
  // Restano solo passi facoltativi: "Passo 4 di 4" su Dati fiscali già fatti
  // sembrava un errore alla prova alla cieca (docs/changelog/2026-12-17-prova-alla-cieca.md).
  const onlyOptionalLeft = steps.every((step) => step.optional || step.state === "done");
  return (
    <nav aria-label="Percorso per completare il profilo">
      <Text fontSize={16} fontWeight="700" color={brand.grafite70} marginBottom="2">
        {/* Da telefono i nomi delle tappe non si vedono: il pallino pieno del
            passo facoltativo sembrava ancora da fare (seconda prova alla cieca). */}
        {onlyOptionalLeft
          ? `Passi obbligatori fatti${steps.some((step) => step.optional && step.state !== "done") ? `. ${steps.filter((step) => step.optional && step.state !== "done").map((step) => step.title).join(", ")}: facoltativo` : ""}`
          : `Passo ${index + 1} di ${steps.length}`}
      </Text>
      <ol className={steps.length > 3 ? "journey-bar is-many" : "journey-bar"}>
        {steps.map((step, i) => (
          <li key={step.key} className={`journey-bar-step is-${step.state}${step.key === here ? " is-here" : ""}`} aria-current={step.key === here ? "step" : undefined}>
            <StepMarker step={step} index={i} size={26} />
            {/* "facoltativo" sotto il nome, come nella versione a elenco: senza,
                quattro tappe accanto a "1 di 3 fatti" sembravano un errore
                (docs/changelog/2026-12-15-profilo-rifiniture.md). */}
            <span className="journey-bar-label">
              {step.short}
              {step.optional ? <small className="journey-bar-optional">facoltativo</small> : null}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Carica stato e pagamenti e restituisce il percorso (null finché non è pronto). */
export function useSetupJourney(
  token: string | null,
  reloadKey: unknown = 0,
): { steps: JourneyStep[] | null; status: MyVerificationStatus | null; settled: boolean } {
  const [status, setStatus] = useState<MyVerificationStatus | null>(null);
  const [stripeVerified, setStripeVerified] = useState<boolean | null>(null);
  const [subscription, setSubscription] = useState<MySubscription | null | undefined>(undefined);
  // Risposte arrivate (anche con errore): Oggi aspetta questo per non far
  // saltare la colonna di destra quando compare il riquadro (§334).
  const [settled, setSettled] = useState(false);

  // Le tre risposte arrivano insieme, in un solo ridisegno dentro
  // `startTransition` (docs/CHANGELOG.md §345): prima erano quattro
  // ridisegni completi della pagina, che in Oggi su un telefono lento la
  // fermavano (docs/changelog/2026-11-02-oggi-piu-leggera.md). Il riquadro
  // compariva comunque solo con tutte e tre.
  useEffect(() => {
    if (!token) return;
    void Promise.all([
      loadMyVerificationStatus(token).catch(() => null),
      loadMyProfessionalProfile(token)
        .then((profile) => profile?.stripeVerified ?? false)
        .catch(() => false),
      loadMySubscription(token).catch(() => null),
    ]).then(([nextStatus, nextStripeVerified, nextSubscription]) =>
      startTransition(() => {
        setStatus(nextStatus);
        setStripeVerified(nextStripeVerified);
        setSubscription(nextSubscription);
        setSettled(true);
      }),
    );
  }, [token, reloadKey]);

  return { steps: status && stripeVerified !== null && subscription !== undefined ? setupJourney(status, stripeVerified, subscription) : null, status, settled };
}

/**
 * Il conteggio "N di M fatti" conta solo i passi obbligatori, come "Ancora N
 * passi": prima "Ancora 2 passi" stava accanto a "0 di 3 fatti" (i pagamenti
 * online sono facoltativi; docs/changelog/2026-11-08-prova-persone-simulate.md).
 */
const requiredCount = (steps: JourneyStep[]) => steps.filter((step) => !step.optional).length;
const requiredDoneCount = (steps: JourneyStep[]) => steps.filter((step) => !step.optional && step.state === "done").length;

/** Restano passi obbligatori: in Oggi il percorso va in cima, a tutta larghezza (hero). */
export const journeyNeedsHero = (steps: JourneyStep[] | null): steps is JourneyStep[] =>
  Boolean(steps?.some((step) => step.state !== "done" && !step.optional));

/**
 * "Completa il profilo" in cima a Oggi finché manca un passo obbligatorio
 * (docs/changelog/2026-11-05-completa-profilo-in-evidenza.md): prima era un
 * riquadro nella colonna di destra, sotto sezioni vuote, e un professionista
 * appena iscritto non lo notava. Stessa barra dei passi delle pagine del
 * percorso, poi il passo da fare con il suo unico pulsante.
 */
/**
 * Passi fatti dall'ultima visita a Oggi, per animarli una volta sola
 * (docs/changelog/2026-11-05-completa-profilo-in-evidenza.md). Solo una
 * comodità di questo browser: senza memoria del browser nessuna animazione.
 */
function useJustDone(steps: JourneyStep[]): Set<JourneyStepKey> {
  const { user } = useAuth();
  const [justDone, setJustDone] = useState<Set<JourneyStepKey>>(() => new Set());
  const doneKeys = steps
    .filter((step) => step.state === "done")
    .map((step) => step.key)
    .join(",");
  useEffect(() => {
    if (!user?.id) return;
    const storageKey = `percorso-fatti:${user.id}`;
    let previous: string | null;
    try {
      previous = window.localStorage.getItem(storageKey);
      window.localStorage.setItem(storageKey, doneKeys);
    } catch {
      return;
    }
    if (previous === null) return;
    const before = new Set(previous.split(",").filter(Boolean));
    const fresh = doneKeys.split(",").filter((key): key is JourneyStepKey => Boolean(key) && !before.has(key));
    if (fresh.length > 0) startTransition(() => setJustDone(new Set(fresh)));
  }, [user?.id, doneKeys]);
  return justDone;
}

export function SetupJourneyHero({ steps }: { steps: JourneyStep[] }) {
  usePublishJourney(steps);
  const required = steps.filter((step) => step.state !== "done" && !step.optional).length;
  const current = steps.find((step) => step.state === "current") ?? null;
  const waiting = steps.find((step) => step.state === "waiting") ?? null;
  const focus = current ?? waiting;
  const justDone = useJustDone(steps);
  return (
    <section className="journey-hero" aria-labelledby="journey-hero-title">
      <div className="journey-hero-head">
        <div>
          <h2 id="journey-hero-title" className="journey-hero-title">
            Completa il profilo
          </h2>
          <p className="journey-hero-sub">
            {required === 1 ? "Ancora 1 passo" : `Ancora ${required} passi`} per ricevere i primi lavori.
          </p>
        </div>
        <span className="journey-hero-count">
          {requiredDoneCount(steps)} di {requiredCount(steps)} fatti
        </span>
      </div>
      <ol className={steps.length > 3 ? "journey-bar is-many" : "journey-bar"} aria-label="Passi per completare il profilo">
        {steps.map((step, i) => (
          <li key={step.key} className={`journey-bar-step is-${step.state}${step === focus ? " is-here" : ""}${justDone.has(step.key) ? " is-just-done" : ""}`} aria-current={step === focus ? "step" : undefined}>
            <StepMarker step={step} index={i} size={28} />
            {/* "facoltativo" sotto il nome, come nella versione a elenco: senza,
                quattro tappe accanto a "1 di 3 fatti" sembravano un errore
                (docs/changelog/2026-12-15-profilo-rifiniture.md). */}
            <span className="journey-bar-label">
              {step.short}
              {step.optional ? <small className="journey-bar-optional">facoltativo</small> : null}
            </span>
            <span className="journey-sr">{STATE_LABEL[step.state]}</span>
          </li>
        ))}
      </ol>
      {focus ? (
        <div className={`journey-hero-now is-${focus.state}`}>
          <span className="journey-hero-icon" aria-hidden>
            <Icon name={focus.icon} size={26} color={focus.state === "current" ? "#FFFFFF" : brand.ottoneScuro} />
          </span>
          <div className="journey-hero-now-text">
            <span className="journey-hero-eyebrow">
              {focus.state === "current" ? "Da fare adesso" : "In verifica"}
            </span>
            <strong>{focus.title}</strong>
            <span className={focus.action?.label.startsWith("Rifai") ? "journey-hero-text is-error" : "journey-hero-text"}>{focus.text}</span>
          </div>
          {focus.state === "current" && focus.action ? (
            <Link href={focus.action.href} className="journey-hero-cta">
              <Button tabIndex={-1} variant="primary" size="4">
                {focus.action.label}
              </Button>
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** "Completa il profilo" in Oggi: sparisce quando è tutto fatto. */
export function SetupJourneyCard({ steps }: { steps: JourneyStep[] | null }) {
  if (!steps || journeyDone(steps)) return null;
  // Manca solo un passo facoltativo (pagamenti online): una riga, non il
  // riquadro intero (richiesta dell'utente, docs/CHANGELOG.md §334).
  const left = steps.filter((step) => step.state !== "done");
  const onlyOptional = left.length === 1 ? left[0] : undefined;
  if (onlyOptional?.optional) return <SetupJourneyCompact steps={steps} step={onlyOptional} />;
  return <SetupJourneyView steps={steps} />;
}

function SetupJourneyCompact({ steps, step }: { steps: JourneyStep[]; step: JourneyStep }) {
  usePublishJourney(steps);
  return (
    <XStack gap="3" alignItems="center" padding="4" borderRadius={16} backgroundColor="#FFFFFF" flexWrap="wrap" role="status" aria-label="Completa il profilo">
      {/* Come l'avviso dell'agenda: icona e testo sulla stessa riga, su telefono va a capo solo il pulsante. */}
      <XStack flex={1} minWidth={240} gap="3" alignItems="center">
        <YStack width={40} height={40} borderRadius={999} alignItems="center" justifyContent="center" backgroundColor={brand.gesso} flexShrink={0} aria-hidden>
          <Icon name={step.icon} size={20} color={brand.grafite70} />
        </YStack>
        <YStack flex={1} minWidth={0} gap={2}>
          <XStack gap="2" alignItems="center" flexWrap="wrap">
            <Text fontWeight="800" color={brand.grafite}>
              {step.title}
            </Text>
            <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
              Facoltativo
            </Text>
          </XStack>
          <Text fontSize={16} color={brand.grafite70}>
            {step.text}
            {step.more ? (
              <>
                {" "}
                <StepMoreLink more={step.more} />
              </>
            ) : null}
          </Text>
          {step.action && step.after ? (
            <Text fontSize={13} color={brand.grafite70} data-testid="passo-dopo">
              {step.after}
            </Text>
          ) : null}
        </YStack>
      </XStack>
      {step.action ? (
        <Link href={step.action.href} style={{ textDecoration: "none" }}>
          <CardButton>Attiva</CardButton>
        </Link>
      ) : null}
    </XStack>
  );
}

/**
 * Pallino sulle voci di menu del passo da fare adesso (docs/CHANGELOG.md
 * §275, richiesta dell'utente): "Dati fiscali e pagamenti" per i dati fiscali
 * e i pagamenti online, "Verifica identità" per documento e selfie. Il menu
 * legge il percorso una volta e lo tiene aggiornato con quello mostrato dalle
 * pagine dei passi (Oggi, Profilo pubblico, Dati fiscali, Verifica identità),
 * così il pallino sparisce appena il passo è fatto.
 */
const STEP_MENU_HREF: Record<JourneyStepKey, string> = {
  profile: "/dashboard/profilo",
  fiscal: "/dashboard/fiscale",
  plan: "/dashboard/abbonamento",
  clauses: CLAUSES_HREF,
  identity: "/dashboard/verifica-identita",
  // La scheda dei pagamenti: il menu "Fisco e pagamenti" lo riconosce come sua sottopagina (`hasNavAttention`).
  payments: OPTIONAL_JOURNEY_MENU_HREF,
};
function publishJourney(token: string, steps: JourneyStep[]) {
  publishJourneyHrefs(token, [...new Set(steps.filter((step) => step.state === "current").map((step) => STEP_MENU_HREF[step.key]))]);
}

function usePublishJourney(steps: JourneyStep[]) {
  const { token } = useAuth();
  useEffect(() => {
    if (token) publishJourney(token, steps);
  }, [token, steps]);
}

/** Il percorso per i pallini del menu (`lib/journeyMenu.ts`), che scarica questo file solo quando serve. */
export async function loadJourneyMenuHrefs(token: string): Promise<string[]> {
  const [status, profile, subscription] = await Promise.all([
    loadMyVerificationStatus(token),
    loadMyProfessionalProfile(token),
    loadMySubscription(token).catch(() => null),
  ]);
  const steps = setupJourney(status, profile?.stripeVerified ?? false, subscription);
  return [...new Set(steps.filter((step) => step.state === "current").map((step) => STEP_MENU_HREF[step.key]))];
}
