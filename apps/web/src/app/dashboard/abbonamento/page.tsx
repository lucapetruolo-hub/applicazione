"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, CreditCard } from "lucide-react";
import {
  FREE_MONTHS_END_NOTICE_DAYS,
  INVOICE_SOURCE_LABEL,
  accountingDateLabel,
  formatEurCents,
  type PlatformInvoiceSummary,
  freePeriodSummary,
  SUBSCRIPTION_FEATURES,
  SUBSCRIPTION_TIERS,
  SAME_CLIENT_ONCE,
  parseSubscriptionTier,
  subscriptionTierInfo,
  tierPeriodPriceEurCents,
  withVatEurCents,
  subscriptionPriceLabel,
  type BillingInterval,
  type MySubscription,
  type SubscriptionTier,
  formatEur as formatEurShared,
  PRO_CHURN_REASONS,
  type ChurnReason,
  ilGiorno,
  baseTierShownFree,
} from "@professionisti/shared";
import { BankConfirmStep } from "@/components/BankConfirmStep";
import { ChurnReasonPicker } from "@/components/ChurnReasonPicker";
import { Button, ButtonArrow, Surface, Text, XStack, YStack, brand, radiusDoc } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { ProfileMissingNotice, isProfileMissingError } from "@/components/ProfileMissingNotice";
import { SubscriptionPauseBanner, upgradeQuoteOf } from "@/components/SubscriptionPauseBanner";
import { PlusSuggestionCard } from "@/components/PlusSuggestionCard";
import { SkeletonBlock } from "@/components/Skeleton";
import { JourneyProgress, useSetupJourney } from "@/components/verification/SetupJourney";
import { downloadBlobFile } from "@/components/admin/adminUi";
import { PAYMENT_PAGE_LABEL, startExternalRedirectProgress, stopProgress } from "@/lib/navigationProgress";
import { PageLoading } from "@/components/PageLoading";
import { SubscriptionWithdrawalCard } from "@/components/SubscriptionWithdrawalCard";

/**
 * "Abbonamento" del professionista (docs/CHANGELOG.md §161-§162): stato del
 * mese gratuito o del livello, lavori accettati nel mese rispetto al limite,
 * banner fisso se l'account è in pausa, scelta o passaggio di livello,
 * rinnovo automatico e annullamento. Il mese regalato compare solo dopo che
 * è stato dato, mai prima (è una sorpresa).
 *
 * Più leggibile a colpo d'occhio (decisione dell'utente, docs/CHANGELOG.md
 * §361): ogni livello con prezzo + IVA, lavori, il riquadro "Se passi ora"
 * con una sola cifra e un pulsante; rinnovo, cambio di livello e
 * annullamento in tre schede da una frase.
 *
 * Mesi gratis dell'offerta (decisione di Luca del 29/10/2026,
 * docs/changelog/2026-10-29-offerta-mesi-gratis.md): si attivano dando la
 * carta, poi Base mensile; Plus e Pro nei mesi gratis costano il mese meno
 * Base, e i mesi rimasti aspettano il ritorno a Base. Per ora solo mensile.
 */

function perLabel(interval: BillingInterval): string {
  return interval === "YEAR" ? "all'anno" : "al mese";
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" });
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" });
}

/**
 * "Lavori dal 18 ottobre al 17 novembre": i lavori ripartono al rinnovo, non
 * il 1° del mese (decisione dell'utente, docs/CHANGELOG.md §362).
 */
function usagePeriodLabel(sub: MySubscription): string {
  // Il rinnovo cade di giorno: l'ultimo giorno intero del periodo è quello prima.
  const lastDay = new Date(new Date(sub.usage.periodEnd).getTime() - 24 * 60 * 60 * 1000).toISOString();
  return `Lavori dal ${dayMonth(sub.usage.periodStart)} al ${dayMonth(lastDay)}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
}

function formatEur(cents: number): string {
  return formatEurShared(cents);
}

function tierRank(tier: SubscriptionTier): number {
  return SUBSCRIPTION_TIERS.findIndex((t) => t.tier === tier);
}

function monthsWord(months: number): string {
  return months === 1 ? "1 mese" : `${months} mesi`;
}

/**
 * Le tre caselle sotto i livelli cambiano con lo stato (collaudo O-01, C-10,
 * O-13): prima dicevano "ogni mese in automatico" e "fine del mese già
 * pagato" anche a chi aveva annullato o non aveva mai pagato.
 */
function rulesText(sub: MySubscription | null, freeWithCard: boolean): { renewal: string; change: string; cancel: string | null } {
  const withVat = Boolean(sub?.pricesWithVat);
  const base = `${subscriptionPriceLabel(subscriptionTierInfo("BASE").priceEurCents, withVat)} al mese`;
  const paidChange = "Paghi oggi il nuovo livello intero e il mese riparte da oggi, con i lavori da zero.";
  const freeChange = `Nei mesi gratis paghi il primo mese del livello meno i ${formatEur(withVat ? withVatEurCents(subscriptionTierInfo("BASE").priceEurCents) : subscriptionTierInfo("BASE").priceEurCents)} di Base.`;
  if (sub?.state === "TRIAL") {
    return {
      renewal: `Nei mesi gratis non paghi nulla. Con la carta data, dopo parte Base a ${base}, ogni mese in automatico.`,
      change: freeChange,
      cancel: "Annulli dal sito quando vuoi, anche nei mesi gratis: non paghi nulla.",
    };
  }
  if (freeWithCard && sub?.trialEndsAt) {
    return {
      renewal: `Dal ${formatDate(sub.trialEndsAt)} Base a ${base}, ogni mese in automatico. Ti avvisiamo ${FREE_MONTHS_END_NOTICE_DAYS} giorni prima.`,
      change: freeChange,
      cancel: `Se annulli prima del ${formatDate(sub.trialEndsAt)} non paghi nulla.`,
    };
  }
  if ((sub?.state === "ACTIVE" || sub?.state === "PAST_DUE") && sub.cancelAtPeriodEnd) {
    return {
      renewal: sub.currentPeriodEnd ? `Spento: ${ilGiorno(formatDate(sub.currentPeriodEnd))} non paghi nulla. Puoi riaccenderlo qui sotto.` : "Spento: puoi riaccenderlo qui sotto.",
      change: paidChange,
      cancel: null,
    };
  }
  if (sub?.state === "ACTIVE" || sub?.state === "PAST_DUE") {
    return {
      renewal: "Ogni mese in automatico. Ti avvisiamo qualche giorno prima di ogni addebito.",
      change: paidChange,
      cancel: sub.currentPeriodEnd ? `Resta attivo fino al ${formatDate(sub.currentPeriodEnd)}, già pagato, poi non paghi più.` : "Resta attivo fino alla fine del mese già pagato.",
    };
  }
  return {
    renewal: "Ogni mese in automatico dal giorno in cui scegli il livello. Ti avvisiamo prima di ogni addebito.",
    change: paidChange,
    cancel: "Resta attivo fino alla fine del mese già pagato, poi non paghi più.",
  };
}

function statusText(sub: MySubscription): { title: string; detail: string } {
  const tierLabel = sub.tier ? subscriptionTierInfo(sub.tier).label : null;
  const trialFuture = sub.trialEndsAt && new Date(sub.trialEndsAt).getTime() > Date.now();
  const months = sub.freeMonths?.months ?? 0;
  const basePrice = `${subscriptionPriceLabel(subscriptionTierInfo("BASE").priceEurCents, Boolean(sub.pricesWithVat))} al mese`;
  switch (sub.state) {
    case "TRIAL":
      if (!months) {
        return { title: "Livello Base fino al lancio", detail: "Fino al lancio del sito non paghi nulla. Dal lancio scegli il livello che fa per te." };
      }
      return {
        title: `${monthsWord(months)} gratis · livello Base`,
        detail: sub.trialEndsAt
          ? `Usi tutte le funzioni del livello Base gratis fino al ${formatDate(sub.trialEndsAt)}. Per attivarli aggiungi la carta: oggi non paghi nulla, poi Base a ${basePrice}.`
          : `Usi tutte le funzioni del livello Base gratis. I mesi partono il giorno del lancio del sito.`,
      };
    case "TRIAL_ENDED":
      return { title: months ? "Mesi gratis terminati" : "Scegli il tuo livello", detail: "Scegli il livello che fa per te qui sotto." };
    case "ACTIVE":
      if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd) {
        // Una sola storia, con il rinnovo spento (collaudo O-01): fino a quando vale e cosa succede dopo.
        return {
          title: `Livello ${tierLabel} fino al ${formatDate(sub.currentPeriodEnd)}`,
          detail: `Rinnovo spento: dopo quella data non paghi più nulla e il profilo esce dalle ricerche.${sub.freeMonthsWaiting ? ` I tuoi ${monthsWord(sub.freeMonthsWaiting)} gratis restano: li riprendi scegliendo Base.` : ""}`,
        };
      }
      if (trialFuture && sub.trialEndsAt) {
        return {
          title: `${monthsWord(months || 1)} gratis attivi · livello Base`,
          detail: `Gratis fino al ${formatDate(sub.trialEndsAt)}, poi Base a ${basePrice}, in automatico. Ti avvisiamo ${FREE_MONTHS_END_NOTICE_DAYS} giorni prima e annulli quando vuoi.`,
        };
      }
      return {
        title: `Livello ${tierLabel}`,
        detail: sub.currentPeriodEnd
          ? sub.returnToBase
            ? `Fino al ${formatDate(sub.currentPeriodEnd)}, poi torni a Base${sub.freeMonthsWaiting ? ` con ${monthsWord(sub.freeMonthsWaiting)} gratis` : ""}.`
            : `Si rinnova in automatico ${ilGiorno(formatDate(sub.currentPeriodEnd))}. Ti avvisiamo qualche giorno prima.`
          : "Si rinnova in automatico ogni mese.",
      };
    case "PAST_DUE":
      return { title: `Livello ${tierLabel}: pagamento non riuscito`, detail: "Riproveremo nei prossimi giorni: controlla il metodo di pagamento." };
    case "CANCELED":
      return {
        title: "Abbonamento concluso",
        detail: sub.freeMonthsWaiting
          ? `Hai ancora ${monthsWord(sub.freeMonthsWaiting)} gratis: li riprendi scegliendo Base.`
          : "Scegli di nuovo un livello quando vuoi.",
      };
  }
}

/**
 * Caselle dei mesi gratis (docs/CHANGELOG.md §363, offerta del 29/10/2026):
 * usato, in corso, da fare.
 */
function FreeMonths({ freeMonths, trialEndsAt }: { freeMonths: NonNullable<MySubscription["freeMonths"]>; trialEndsAt: string | null }) {
  const current = freeMonths.currentMonth ?? 0;
  const start = trialEndsAt ? new Date(trialEndsAt).getTime() - freeMonths.months * 30 * DAY_MS : null;
  return (
    <YStack gap="2">
      <Text fontWeight="700" color={brand.grafite}>
        {current > 0 ? `Sei nel ${current}° mese gratis su ${freeMonths.months}` : `I tuoi ${monthsWord(freeMonths.months)} gratis partono al lancio`}
      </Text>
      <XStack gap="2">
        {Array.from({ length: freeMonths.months }, (_, index) => {
          const month = index + 1;
          const state = month < current ? "Usato" : month === current ? "In corso" : "Da fare";
          const active = month === current;
          return (
            <YStack
              key={month}
              flex={1}
              flexBasis={0}
              minWidth={0}
              borderRadius={10}
              padding="2-5"
              gap={2}
              borderWidth={active ? 2 : 1}
              borderColor={active ? brand.cianografia : brand.filetto}
              backgroundColor={month < current ? brand.cianografiaVelo : active ? brand.calce : brand.gesso}
            >
              <Text fontSize={13} color={brand.grafite70}>
                {month}° mese
              </Text>
              <XStack alignItems="center" gap={4}>
                {month < current ? <Check size={14} strokeWidth={2.5} color={brand.cianografiaScuro} /> : null}
                <Text fontWeight="700" color={month <= current ? brand.cianografiaScuro : brand.grafite70}>
                  {state}
                </Text>
              </XStack>
              {start !== null ? (
                <Text fontSize={13} color={brand.grafite70}>
                  dal {shortDate(new Date(start + index * 30 * DAY_MS).toISOString())}
                </Text>
              ) : null}
            </YStack>
          );
        })}
      </XStack>
    </YStack>
  );
}

type SavedCardView = { brand: string; last4: string; expMonth: number; expYear: number; wallet: string | null };

/** Ultime fatture dell'abbonamento mostrate qui: le altre in Fatture e documenti. */
const RECENT_PAYMENTS = 5;

const CARD_BRAND_LABEL: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  diners: "Diners",
  discover: "Discover",
  jcb: "JCB",
  unionpay: "UnionPay",
  cartes_bancaires: "Cartes Bancaires",
};
const CARD_WALLET_LABEL: Record<string, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link" };

/** Carta dell'abbonamento con "Cambia la carta" (portale di Stripe solo per la carta, §238). */
function PaymentCard({ showCard, card, portalPending, onChangeCard }: { showCard: boolean; card: SavedCardView | null; portalPending: boolean; onChangeCard: () => void }) {
  // Solo a chi ha dato la carta (collaudo C-10: "Cambia la carta" senza carta).
  if (!showCard) return null;
  const wallet = card?.wallet ? CARD_WALLET_LABEL[card.wallet] : undefined;
  return (
    <Surface borderRadius={radiusDoc} padding="5" gap="3">
      <Text render="h2" fontFamily="heading" fontWeight="700" fontSize="6" color={brand.inchiostro}>
        Pagamento
      </Text>
      <XStack gap="3" alignItems="center" justifyContent="space-between" flexWrap="wrap">
        <XStack gap="3" alignItems="center" flex={1} minWidth={220}>
          <YStack width={44} height={44} borderRadius={10} backgroundColor={brand.cianografiaVelo} alignItems="center" justifyContent="center" flexShrink={0}>
            <CreditCard size={22} strokeWidth={2} color={brand.cianografiaScuro} aria-hidden />
          </YStack>
          <YStack flex={1} minWidth={0} gap={2}>
            <Text fontWeight="700" color={brand.grafite}>
              {card ? `${CARD_BRAND_LABEL[card.brand] ?? "Carta"} •••• ${card.last4}` : "Carta salvata"}
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              {card ? `Scade ${String(card.expMonth).padStart(2, "0")}/${card.expYear}${wallet ? ` · con ${wallet}` : ""}` : "L'abbonamento si paga con questa carta."}
            </Text>
          </YStack>
        </XStack>
        <Button variant="secondary" disabled={portalPending} opacity={portalPending ? 0.6 : 1} onPress={onChangeCard}>
          {portalPending ? "Apertura..." : "Cambia la carta"}
        </Button>
      </XStack>
    </Surface>
  );
}

/** Ultimi pagamenti dell'abbonamento con il PDF della fattura (le nostre fatture ABB, §378). */
function RecentPayments({ token, invoices, freeMonths }: { token: string | null; invoices: PlatformInvoiceSummary[]; freeMonths: boolean }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function download(invoice: PlatformInvoiceSummary) {
    if (!token) return;
    setBusyId(invoice.id);
    setError(null);
    try {
      downloadBlobFile(`fattura-${invoice.number}.pdf`, await apiClient.documentsInvoicePdf(token, invoice.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Non riusciamo a preparare il PDF: riprova tra poco.");
    } finally {
      setBusyId(null);
    }
  }
  const allLink = (
    <Link href="/dashboard/documenti" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
      Fatture e documenti
    </Link>
  );
  return (
    <Surface borderRadius={radiusDoc} padding="5" gap="3">
      <Text render="h2" fontFamily="heading" fontWeight="700" fontSize="6" color={brand.inchiostro}>
        Fatture
      </Text>
      {invoices.length === 0 ? (
        <Text color={brand.grafite70}>
          {freeMonths ? "Nei mesi gratis non paghi nulla. La fattura di ogni pagamento te la facciamo noi e la trovi qui e in " : "La fattura di ogni pagamento te la facciamo noi: la trovi qui e in "}
          {allLink}.
        </Text>
      ) : (
        <>
          <YStack>
            {invoices.map((invoice, index) => (
              <XStack key={invoice.id} gap="3" paddingVertical="3" alignItems="center" justifyContent="space-between" flexWrap="wrap" borderTopWidth={index === 0 ? 0 : 1} borderColor={brand.filetto}>
                <YStack flex={1} minWidth={160} gap={2}>
                  <Text fontWeight="700" color={brand.grafite}>
                    {accountingDateLabel(invoice.issuedAt)}
                  </Text>
                  <Text fontSize={16} color={brand.grafite70}>
                    {INVOICE_SOURCE_LABEL[invoice.source]} · Pagata
                  </Text>
                </YStack>
                <XStack gap="4" alignItems="center">
                  <Text fontWeight="800" color={brand.grafite} fontVariant={["tabular-nums"]}>
                    {formatEurCents(invoice.totalEurCents)}
                  </Text>
                  <button
                    type="button"
                    style={{ background: "none", border: 0, padding: "4px 0", cursor: "pointer", font: "inherit", fontSize: 16, fontWeight: 700, color: brand.cianografiaScuro, textDecoration: "underline" }}
                    disabled={busyId === invoice.id} onClick={() => void download(invoice)} aria-label={`Scarica il PDF della fattura ${invoice.number}`}>
                    {busyId === invoice.id ? "Preparo…" : "Scarica PDF"}
                  </button>
                </XStack>
              </XStack>
            ))}
          </YStack>
          {error ? (
            <Text fontSize={16} color={brand.urgenza} role="alert">
              {error}
            </Text>
          ) : null}
          <Text color={brand.grafite70}>Le trovi tutte, con l&apos;estratto del mese, in {allLink}.</Text>
        </>
      )}
    </Surface>
  );
}

export default function AbbonamentoPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <AbbonamentoContent />
    </Suspense>
  );
}

function AbbonamentoContent() {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  const { user, token, isLoading } = useAuth();
  const searchParams = useSearchParams();
  const [sub, setSub] = useState<MySubscription | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profileMissing, setProfileMissing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [pendingTier, setPendingTier] = useState<SubscriptionTier | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  // Quota o primo mese in attesa della conferma della banca (3D Secure).
  const [bankConfirm, setBankConfirm] = useState<{ url: string; tier: SubscriptionTier } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState<ChurnReason | null>(null);
  const [renewalPending, setRenewalPending] = useState(false);
  // Livello toccato su /per-professionisti (docs/CHANGELOG.md §177): la
  // sua card viene evidenziata e la pagina scorre fino alla scelta.
  const chosenTier = parseSubscriptionTier(searchParams.get("livello"));
  // Passo "Piano e carta" di Completa il profilo: la barra dei passi in cima finché va fatto.
  const { steps: journey } = useSetupJourney(user?.isProfessional ? token : null, searchParams.get("attivato"));
  const planCurrent = journey?.find((step) => step.key === "plan")?.state === "current";
  const [feeDetailsOpen, setFeeDetailsOpen] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    apiClient
      .getMySubscription(token)
      .then(setSub)
      .catch((err) => {
        if (isProfileMissingError(err)) setProfileMissing(true);
        else setLoadError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      });
  }, [token]);

  useEffect(() => {
    if (user?.isProfessional) load();
  }, [user, load]);
  // Pagamento confermato da Stripe, pausa, mesi gratis: la pagina si rilegge da sola (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md).
  useLiveRefresh(load, Boolean(token && user?.isProfessional));

  // Carta salvata e ultime fatture dell'abbonamento (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md):
  // se non arrivano la pagina resta com'era, con "Cambia la carta" e il link a Fatture e documenti.
  const [savedCard, setSavedCard] = useState<SavedCardView | null>(null);
  const [recentInvoices, setRecentInvoices] = useState<PlatformInvoiceSummary[]>([]);
  useEffect(() => {
    if (!token || !user?.isProfessional) return;
    let active = true;
    apiClient
      .getSavedCard(token)
      .then((result) => active && setSavedCard(result.card))
      .catch(() => undefined);
    apiClient
      .documentsOverview(token)
      .then((overview) => active && setRecentInvoices(overview.invoices.filter((invoice) => invoice.source !== "JOB_FEES").slice(0, RECENT_PAYMENTS)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token, user?.isProfessional]);

  const subLoaded = sub !== null;
  useEffect(() => {
    if (chosenTier && subLoaded) document.getElementById("livelli")?.scrollIntoView({ behavior: "smooth" });
  }, [chosenTier, subLoaded]);

  async function chooseTier(tier: SubscriptionTier) {
    if (!token) return;
    setCheckoutError(null);
    setNotice(null);
    setPendingTier(tier);
    startExternalRedirectProgress(PAYMENT_PAGE_LABEL);
    try {
      // Per ora solo mensile (docs/changelog/2026-10-29-offerta-mesi-gratis.md).
      const { url, bankConfirmUrl } = await apiClient.createSubscriptionCheckout(token, tier, "MONTH");
      if (url) {
        window.location.assign(url);
        return;
      }
      stopProgress();
      if (bankConfirmUrl) {
        // La banca chiede la conferma: la pagina di Stripe in una scheda nuova, qui si aspetta il livello.
        setBankConfirm({ url: bankConfirmUrl, tier });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      // Passaggio fatto subito, con la quota addebitata sulla carta salvata.
      setNotice(`Fatto: ora sei al livello ${subscriptionTierInfo(tier).label}.`);
      load();
    } catch (err) {
      stopProgress();
      setCheckoutError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setPendingTier(null);
    }
  }

  // Carta e fatture nel Customer Portal di Stripe (docs/CHANGELOG.md §238).
  const [portalPending, setPortalPending] = useState(false);
  async function openPortal() {
    if (!token) return;
    setCheckoutError(null);
    setPortalPending(true);
    startExternalRedirectProgress();
    try {
      const { url } = await apiClient.createBillingPortal(token);
      window.location.href = url;
    } catch (err) {
      stopProgress();
      setCheckoutError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      setPortalPending(false);
    }
  }

  // "Torna a Base" da Plus o Pro, con i mesi gratis in attesa.
  const [returnPending, setReturnPending] = useState(false);
  async function setReturnToBase(on: boolean) {
    if (!token) return;
    setCheckoutError(null);
    setReturnPending(true);
    try {
      await apiClient.setSubscriptionReturnToBase(token, on);
      setNotice(on ? "Fatto: alla scadenza torni a Base." : "Resti al tuo livello anche dopo la scadenza.");
      load();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setReturnPending(false);
    }
  }

  async function setRenewal(renew: boolean) {
    if (!token) return;
    setCheckoutError(null);
    setRenewalPending(true);
    try {
      await apiClient.setSubscriptionRenewal(token, renew, renew ? undefined : (cancelReason ?? undefined));
      setConfirmCancel(false);
      setNotice(renew ? "Rinnovo automatico riattivato." : "Abbonamento annullato: resta attivo fino alla scadenza.");
      load();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setRenewalPending(false);
    }
  }

  if (isLoading) return <PageLoading />;

  if (!user || !token) {
    return (
      <YStack width="100%" alignItems="center" paddingVertical="9" paddingHorizontal="4" gap="4">
        <Text fontFamily="heading" fontWeight="800" fontSize="7" color={brand.grafite} textAlign="center">
          Accedi come professionista
        </Text>
        <Link href="/accedi?redirect=/dashboard/abbonamento" style={{ textDecoration: "none" }}>
          <Button tabIndex={-1} variant="primary">Accedi</Button>
        </Link>
      </YStack>
    );
  }

  if (!user.isProfessional) {
    return (
      <YStack width="100%" alignItems="center" paddingVertical="9" paddingHorizontal="4">
        <Text fontFamily="heading" fontWeight="800" fontSize="7" color={brand.grafite} textAlign="center">
          Questa sezione è per i professionisti
        </Text>
      </YStack>
    );
  }

  if (profileMissing) {
    return <ProfileMissingNotice text="Serve un profilo completo (nome attività, categoria, città) prima di scegliere l'abbonamento." />;
  }

  const status = sub ? statusText(sub) : null;
  const used = sub?.usage.used ?? 0;
  const limit = sub?.usage.limit ?? null;
  const ratio = limit ? Math.min(1, used / limit) : 0;
  const barColor = limit && used >= limit ? brand.urgenza : ratio >= 0.8 ? brand.ottone : brand.cianografia;
  const paidActive = sub?.state === "ACTIVE" || sub?.state === "PAST_DUE";
  const inTrial = sub?.state === "TRIAL";
  // Mesi gratis con la carta già data: Base di Stripe ancora in prova.
  const freeWithCard = paidActive && sub?.freeMonths?.currentMonth != null;
  // Solo mensile per ora; chi aveva già l'annuale lo vede com'è.
  const interval: BillingInterval = paidActive ? (sub?.billingInterval ?? "MONTH") : "MONTH";
  const rules = rulesText(sub, freeWithCard);
  const withVat = Boolean(sub?.pricesWithVat);

  const heading = (
    <YStack gap="1">
      <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize={30} color={brand.inchiostro}>
        Abbonamento
      </Text>
      <Text color={brand.grafite70}>Tutte le funzioni in ogni livello: cambia solo quanti lavori accettati al mese sono compresi.</Text>
    </YStack>
  );

  // Finché non arriva l'abbonamento solo il titolo: prima i livelli
  // comparivano subito e poi scendevano sotto lo stato (CLS, docs/CHANGELOG.md §334).
  if (!sub && !loadError) {
    return (
      <YStack width="100%" alignItems="center" paddingVertical="8" paddingHorizontal="4">
        <YStack width="100%" maxWidth={1000} gap="5">
          {heading}
          <SkeletonBlock height={160} radius={16} />
        </YStack>
      </YStack>
    );
  }

  return (
    <YStack width="100%" alignItems="center" paddingVertical="8" paddingHorizontal="4">
      <YStack width="100%" maxWidth={1000} gap="5">
        {journey && planCurrent ? <JourneyProgress steps={journey} here="plan" /> : null}
        {heading}

        {searchParams.get("attivato") ? (
          <Surface borderRadius={radiusDoc} padding="4" backgroundColor={brand.cianografiaVelo}>
            <Text color={brand.grafite}>
              {searchParams.get("attivato") === "carta"
                ? "Fatto: carta salvata e mesi gratis attivi. Oggi non hai pagato nulla; ti avvisiamo una settimana prima del primo addebito."
                : "Grazie! Il pagamento è andato a buon fine: l'abbonamento si aggiorna qui tra pochi istanti."}
            </Text>
          </Surface>
        ) : null}
        {/* Finestra di Stripe chiusa prima della fine (docs/changelog/2026-10-30-iscrizione-carta-solida.md). */}
        {searchParams.get("annullato") && !paidActive ? (
          <Surface borderRadius={radiusDoc} padding="4" backgroundColor={brand.ottoneVelo}>
            <Text color={brand.grafite}>Non hai finito di aggiungere la carta, quindi non è stato salvato nulla. Puoi riprovare qui sotto quando vuoi.</Text>
          </Surface>
        ) : null}

        {loadError ? (
          <LoadErrorNotice
            title="Non riusciamo a caricare il tuo abbonamento"
            onRetry={() => {
              setLoadError(null);
              load();
            }}
          />
        ) : null}
        {bankConfirm && token ? (
          <Surface borderRadius={radiusDoc} padding="4" backgroundColor={brand.cianografiaVelo}>
            <BankConfirmStep
              url={bankConfirm.url}
              tier={bankConfirm.tier}
              token={token}
              onDone={() => {
                setBankConfirm(null);
                setNotice(`Fatto: ora sei al livello ${subscriptionTierInfo(bankConfirm.tier).label}.`);
                load();
              }}
            />
          </Surface>
        ) : null}
        {notice ? (
          <Surface borderRadius={radiusDoc} padding="4" backgroundColor={brand.cianografiaVelo}>
            <Text color={brand.grafite}>{notice}</Text>
          </Surface>
        ) : null}

        {sub ? <SubscriptionPauseBanner sub={sub} showAction={false} /> : null}
        {sub ? <PlusSuggestionCard sub={sub} showAction={false} /> : null}

        {sub && status ? (
          <Surface borderRadius={radiusDoc} padding="5" gap="4">
            <YStack gap="1">
              <Text fontFamily="heading" fontWeight="700" fontSize="7" color={brand.grafite}>
                {status.title}
              </Text>
              <Text color={brand.grafite70}>{status.detail}</Text>
            </YStack>
            {sub.freeMonths && sub.freeMonths.currentMonth !== null ? <FreeMonths freeMonths={sub.freeMonths} trialEndsAt={sub.trialEndsAt} /> : null}
            {/* Riepilogo a 0 € del mese gratuito (docs/CHANGELOG.md §378): non è una fattura. */}
            {freePeriodSummary(sub, new Date()) ? (
              <Link href="/dashboard/documenti/mese-gratuito" style={{ color: brand.cianografiaScuro, fontWeight: 700, fontSize: 16 }}>
                Riepilogo del mese: 0 € →
              </Link>
            ) : null}
            {!sub.limitsActive ? (
              // Prima del lancio non c'è limite (collaudo C-09: "4 su 3" senza spiegazione).
              <YStack gap="1">
                <XStack justifyContent="space-between" flexWrap="wrap" gap="2">
                  <Text fontWeight="700" color={brand.grafite}>
                    Lavori accettati finora
                  </Text>
                  <Text color={brand.grafite70}>{used}</Text>
                </XStack>
                <Text color={brand.grafite70} fontSize={16}>
                  Fino al lancio non c&apos;è limite. Dal lancio Base comprende {subscriptionTierInfo("BASE").monthlyAcceptedJobs} lavori al mese.
                </Text>
              </YStack>
            ) : (
            <YStack gap="2">
              <XStack justifyContent="space-between" flexWrap="wrap" gap="2">
                <Text fontWeight="700" color={brand.grafite}>
                  {usagePeriodLabel(sub)}
                </Text>
                <Text color={brand.grafite70}>{limit === null ? `${used} · senza limite` : `${used} su ${limit}`}</Text>
              </XStack>
              {limit !== null ? (
                <div className="usage-track" role="progressbar" aria-label="Lavori accettati in questo periodo" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
                  <div className="usage-fill" style={{ width: `${ratio * 100}%`, background: barColor }} />
                </div>
              ) : null}
              {limit !== null && used < limit && used >= Math.ceil(limit * 0.8) ? (
                <Text color={brand.grafite70} fontSize={16}>
                  Ti {limit - used === 1 ? "resta 1 lavoro" : `restano ${limit - used} lavori`}, poi ripartono il {dayMonth(sub.usage.periodEnd)}. Finiti i lavori resti nelle ricerche, ma per mandare preventivi nuovi serve il livello superiore.
                </Text>
              ) : null}
              {sub.usage.countsClientsOnce ? (
                <Text color={brand.grafite70} fontSize={16}>
                  Più lavori allo stesso cliente in questo periodo contano come uno.
                </Text>
              ) : null}
              {/* Canale del professionista (docs/changelog/2026-11-08-canale-del-professionista.md). */}
              <Text color={brand.grafite70} fontSize={16}>
                {/* Stessa parte in verde di "Il tuo link" (docs/changelog/2026-11-18-link-fuori-abbonamento.md). */}
                {sub.usage.ownClientJobs > 0
                  ? `In più ${sub.usage.ownClientJobs === 1 ? "1 lavoro" : `${sub.usage.ownClientJobs} lavori`} dal tuo link, che `
                  : "I lavori dal tuo link "}
                <Text render="span" fontSize={16} fontWeight="700" color={brand.verificato}>
                  {sub.usage.ownClientJobs === 1 ? "non conta" : "non contano"} nel tuo abbonamento
                </Text>
                {". "}
                <Link href="/dashboard/il-tuo-link" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                  Il tuo link
                </Link>
              </Text>
            </YStack>
            )}
          </Surface>
        ) : null}

        <div id="livelli" style={{ scrollMarginTop: 96 }} />
        <YStack gap="3">
          <XStack alignItems="center" justifyContent="space-between" flexWrap="wrap" gap="3">
            <Text fontFamily="heading" fontWeight="700" fontSize="6" color={brand.grafite}>
              {paidActive ? "Livelli" : "Scegli il tuo livello"}
            </Text>
          </XStack>
          {chosenTier ? (
            <Surface borderRadius={radiusDoc} padding="4" gap="1" backgroundColor={brand.cianografiaVelo}>
              <Text color={brand.grafite} fontWeight="700">
                Hai scelto il livello {subscriptionTierInfo(chosenTier).label}: confermalo qui sotto.
              </Text>
            </Surface>
          ) : null}
          {sub && !sub.checkoutAvailable ? (
            <Text color={brand.grafite70}>I pagamenti online non sono ancora attivi su questo ambiente.</Text>
          ) : null}
          {checkoutError ? <Text color={brand.urgenza}>{checkoutError}</Text> : null}
          <YStack gap="3" flexDirection="gtSm:row">
            {SUBSCRIPTION_TIERS.map((tier) => {
              // Senza la carta Base non è ancora "il tuo livello": il pulsante attiva i mesi gratis.
              const current = paidActive && sub?.tier === tier.tier;
              const lower = paidActive && sub?.tier ? tierRank(tier.tier) < tierRank(sub.tier) : false;
              // Nei mesi gratis Base è gratis: il prezzo barrato mostra quanto vale. Anche
              // quando il pulsante dice "Riprendi N mesi gratis": prima "19 €" in grande
              // contraddiceva il pulsante (scelta 4 di Luca, docs/changelog/2026-12-17-scelte-pagine-chiare.md).
              const freeNow = Boolean(sub && baseTierShownFree(sub)) && tier.tier === "BASE";
              // Plus e Pro nei mesi gratis solo dal lancio (prima non c'è limite di lavori).
              const fromLaunch = !current && !lower && (inTrial || freeWithCard) && !upgradeQuoteOf(sub!, tier.tier) && tier.tier !== "BASE";
              const disabled = current || lower || pendingTier !== null || !sub?.checkoutAvailable;
              const periodPrice = tierPeriodPriceEurCents(tier.tier, interval);
              const shownMonthly = interval === "YEAR" ? tier.annualMonthlyEurCents : tier.priceEurCents;
              const quote = sub && !current && !lower ? upgradeQuoteOf(sub, tier.tier) : null;
              let label: string;
              if (current) label = "Il tuo livello";
              else if (pendingTier === tier.tier) label = "Attendi...";
              else if (inTrial && tier.tier === "BASE" && sub?.freeMonths) label = "Attiva i mesi gratis";
              else if (!paidActive && tier.tier === "BASE" && sub?.freeMonthsWaiting) label = `Riprendi ${monthsWord(sub.freeMonthsWaiting)} gratis`;
              else if (paidActive || inTrial) label = tier.tier === "BASE" ? "Conferma Base" : `Passa a ${tier.label}`;
              else label = `Scegli ${tier.label}`;
              return (
                <Surface
                  key={tier.tier}
                  flex="gtSm:1"
                  flexBasis="gtSm:0px"
                  minWidth="gtSm:0px"
                  borderRadius={radiusDoc}
                  padding="4"
                  gap="3"
                  borderWidth={current || chosenTier === tier.tier ? 2 : 0}
                  borderColor={current ? brand.cianografia : chosenTier === tier.tier ? brand.cianografiaScuro : "transparent"}
                >
                  <XStack alignItems="center" justifyContent="space-between" gap="2">
                    <Text fontFamily="heading" fontWeight="700" fontSize="6" color={brand.grafite}>
                      {tier.label}
                    </Text>
                    {current ? (
                      <Text
                        fontSize={13}
                        fontWeight="700"
                        color={brand.cianografiaScuro}
                        backgroundColor={brand.cianografiaVelo}
                        paddingHorizontal="2"
                        paddingVertical={2}
                        borderRadius="10"
                      >
                        Il tuo livello
                      </Text>
                    ) : null}
                  </XStack>
                  <YStack gap="1">
                    <XStack alignItems="baseline" gap="2" flexWrap="wrap">
                      {freeNow ? (
                        <>
                          <Text fontFamily="heading" fontSize="6" color={brand.grafite70} textDecorationLine="line-through">
                            {formatEur(withVat ? withVatEurCents(shownMonthly) : shownMonthly)}
                          </Text>
                          <Text fontFamily="heading" fontWeight="800" fontSize="9" color={brand.cianografiaScuro}>
                            Gratis
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text fontFamily="heading" fontWeight="800" fontSize="9" color={brand.grafite}>
                            {formatEur(withVat ? withVatEurCents(shownMonthly) : shownMonthly)}
                          </Text>
                          <Text color={brand.grafite70}>{withVat ? "al mese IVA inclusa" : "al mese + IVA"}</Text>
                        </>
                      )}
                    </XStack>
                    <Text color={brand.grafite70} fontSize={15}>
                      {freeNow
                        ? `${sub?.trialEndsAt ? `fino al ${formatDate(sub.trialEndsAt)}, ` : "per i mesi gratis, "}poi ${formatEur(withVat ? withVatEurCents(periodPrice) : periodPrice)} ${perLabel(interval)}${withVat ? " IVA inclusa" : ` + IVA · IVA inclusa ${formatEur(withVatEurCents(periodPrice))}`}`
                        : withVat
                          ? `${formatEur(periodPrice)} + IVA ${perLabel(interval)}`
                          : `${interval === "YEAR" ? `${formatEur(periodPrice)} all'anno + IVA · ` : ""}IVA inclusa ${formatEur(withVatEurCents(periodPrice))}`}
                    </Text>
                  </YStack>
                  <XStack alignItems="center" gap="2">
                    <Check size={18} strokeWidth={2.25} color={brand.cianografiaScuro} />
                    <Text color={brand.cianografiaScuro} fontWeight="700">
                      {tier.monthlyAcceptedJobs === null ? "Lavori senza limite" : `${tier.monthlyAcceptedJobs} lavori al mese`}
                    </Text>
                  </XStack>
                  {tier.tier === "PLUS" ? (
                    // Su Plus e Pro lo stesso cliente conta una volta (§362); su Pro non c'è limite, quindi si dice solo su Plus.
                    <XStack alignItems="flex-start" gap="2">
                      <Check size={18} strokeWidth={2.25} color={brand.cianografiaScuro} style={{ flexShrink: 0, marginTop: 3 }} />
                      <Text flex={1} color={brand.cianografiaScuro} fontWeight="700">
                        {SAME_CLIENT_ONCE}
                      </Text>
                    </XStack>
                  ) : null}
                  {quote && tier.tier !== "BASE" ? (
                    // Una sola cifra (decisione dell'utente): il calcolo sta in "Cambio di livello" qui sotto.
                    // Una cifra da pagare una volta, poi il prezzo pieno (collaudo O-13: "fino al 27 gen" sembrava un canone).
                    <YStack backgroundColor={brand.gesso} borderRadius={10} padding="3" gap={2}>
                      <Text fontSize={13} fontWeight="700" letterSpacing={0.6} textTransform="uppercase" color={brand.grafite70}>
                        Se passi oggi
                      </Text>
                      <Text color={brand.grafite}>
                        {quote.amountEurCents === 0 ? (
                          <Text fontWeight="800" color={brand.grafite}>
                            Nessun costo oggi
                          </Text>
                        ) : (
                          <>
                            Paghi oggi{" "}
                            <Text fontWeight="800" color={brand.grafite}>
                              {subscriptionPriceLabel(quote.amountEurCents, withVat)}
                            </Text>
                            {withVat ? "" : ` (${formatEur(withVatEurCents(quote.amountEurCents))} IVA inclusa)`}
                            {quote.until ? "" : " per il primo mese"}.
                          </>
                        )}
                      </Text>
                      {/* Mese nuovo da oggi con i lavori da 0 (decisione di Luca del 25/11/2026,
                          docs/changelog/2026-11-25-passaggio-di-livello.md): detto prima del pulsante,
                          così chi ha appena rinnovato sa che paga il mese intero. */}
                      <Text color={brand.grafite70} fontSize={15}>
                        {quote.until
                          ? `Dal ${shortDate(quote.until)} ${subscriptionPriceLabel(periodPrice, withVat)} ${perLabel(interval)}.`
                          : `Il mese riparte da oggi con ${tier.monthlyAcceptedJobs === null ? "lavori senza limite" : `${tier.monthlyAcceptedJobs} lavori`}, poi ${subscriptionPriceLabel(periodPrice, withVat)} ${perLabel(interval)}.`}
                      </Text>
                    </YStack>
                  ) : null}
                  {lower ? (
                    <Text color={brand.grafite70} fontSize={15}>
                      Per scendere di livello annulla e sceglilo alla scadenza.
                    </Text>
                  ) : null}
                  {!current && inTrial && tier.tier === "BASE" && sub?.freeMonths ? (
                    // Va detto quando si attivano i mesi gratis (decisione di Luca del 29/10/2026).
                    <Text color={brand.grafite70} fontSize={15}>
                      Aggiungi la carta: oggi 0 €. Dopo i mesi gratis parte Base a {subscriptionPriceLabel(periodPrice, withVat)} al mese, in automatico. Annulli quando vuoi.
                    </Text>
                  ) : null}
                  <YStack flex={1} />
                  {lower ? null : fromLaunch ? (
                    <Text color={brand.grafite70} fontSize={16} paddingVertical="2">
                      Disponibile dal lancio
                    </Text>
                  ) : !current && sub && !sub.checkoutAvailable ? (
                    // Senza Stripe nessun livello si può scegliere: una riga chiara
                    // al posto di un pulsante spento che sembra attivo (§349).
                    <Text color={brand.grafite70} fontSize={16} paddingVertical="2">
                      Disponibile dal lancio
                    </Text>
                  ) : (
                    <Button
                      variant={current || disabled ? "secondary" : "acquisto"}
                      disabled={disabled}
                      opacity={disabled && !current ? 0.55 : 1}
                      onPress={() => chooseTier(tier.tier)}
                    >
                      {current || disabled ? (
                        label
                      ) : (
                        <XStack alignItems="center" gap="2">
                          <Text color="white" fontFamily="body" fontWeight="600">
                            {label}
                          </Text>
                          <ButtonArrow tone="red" />
                        </XStack>
                      )}
                    </Button>
                  )}
                </Surface>
              );
            })}
          </YStack>
          {/* Termini a un tocco prima di scegliere (decisione di Luca del 30/11/2026,
              docs/changelog/2026-11-26-recesso-abbonamento.md): rinnovo, cambio e recesso al punto 4. */}
          <Text color={brand.grafite70} fontSize={15}>
            Si applicano i{" "}
            <Link href="/termini#abbonamento" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
              Termini di servizio
            </Link>
            .
          </Text>
          <YStack gap="3" flexDirection="gtSm:row">
            <Surface flex="gtSm:1" flexBasis="gtSm:0px" minWidth="gtSm:0px" borderRadius={radiusDoc} padding="4" gap="1">
              <Text fontWeight="700" color={brand.grafite}>
                Rinnovo
              </Text>
              <Text color={brand.grafite70} fontSize={15} lineHeight="22px">
                {rules.renewal}
              </Text>
            </Surface>
            <Surface flex="gtSm:1" flexBasis="gtSm:0px" minWidth="gtSm:0px" borderRadius={radiusDoc} padding="4" gap="1">
              <Text fontWeight="700" color={brand.grafite}>
                Cambio di livello
              </Text>
              <Text color={brand.grafite70} fontSize={15} lineHeight="22px">
                {rules.change}{" "}
                <button
                  type="button"
                  className="fee-more"
                  aria-expanded={feeDetailsOpen}
                  onClick={() => setFeeDetailsOpen((open) => !open)}
                  // Esc richiude il dettaglio aperto (E7-16 del controllo dell'8/11).
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && feeDetailsOpen) setFeeDetailsOpen(false);
                  }}
                >
                  {feeDetailsOpen ? "Chiudi" : "Scopri di più"}
                </button>
              </Text>
              {feeDetailsOpen ? (
                <Text color={brand.grafite70} fontSize={15} lineHeight="22px" marginTop="1">
                  Con un livello già pagato paghi oggi il prezzo intero del nuovo livello (Plus {subscriptionPriceLabel(subscriptionTierInfo("PLUS").priceEurCents, withVat)}, Pro{" "}
                  {subscriptionPriceLabel(subscriptionTierInfo("PRO").priceEurCents, withVat)}): da quel giorno parte un
                  mese nuovo con i lavori da zero, e il rinnovo si sposta a quella data. I giorni che restavano del livello di prima non si scalano. Nei
                  mesi gratis paghi il primo mese meno il mese Base regalato (Plus{" "}
                  {subscriptionPriceLabel(subscriptionTierInfo("PLUS").priceEurCents - subscriptionTierInfo("BASE").priceEurCents, withVat)}): anche lì parte un mese nuovo con 0 lavori, e i mesi
                  gratis che restano ti aspettano. Li riprendi tornando a Base.
                </Text>
              ) : null}
            </Surface>
            {rules.cancel ? (
              <Surface flex="gtSm:1" flexBasis="gtSm:0px" minWidth="gtSm:0px" borderRadius={radiusDoc} padding="4" gap="1">
                <Text fontWeight="700" color={brand.grafite}>
                  Annulli quando vuoi
                </Text>
                <Text color={brand.grafite70} fontSize={15} lineHeight="22px">
                  {rules.cancel}
                </Text>
              </Surface>
            ) : null}
          </YStack>
        </YStack>

        <Surface borderRadius={radiusDoc} padding="5" gap="2">
          <Text fontFamily="heading" fontWeight="700" fontSize="6" color={brand.grafite}>
            Compreso in ogni livello
          </Text>
          {SUBSCRIPTION_FEATURES.map((feature) => (
            <XStack key={feature} gap="2" alignItems="flex-start">
              <Check size={16} strokeWidth={2} color={brand.cianografiaScuro} style={{ marginTop: 4, flexShrink: 0 }} />
              <Text color={brand.grafite70} flex={1}>
                {feature}
              </Text>
            </XStack>
          ))}
        </Surface>

        {/* Carta e ultimi pagamenti, come nelle pagine di fatturazione degli abbonamenti online
            (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md). Le fatture sono le nostre,
            le stesse di "Fatture e documenti" (§378); da Stripe solo la carta. */}
        <PaymentCard
          showCard={Boolean(sub?.checkoutAvailable && paidActive)}
          card={savedCard}
          portalPending={portalPending}
          onChangeCard={openPortal}
        />
        <RecentPayments token={token} invoices={recentInvoices} freeMonths={Boolean(inTrial || freeWithCard)} />

        {paidActive && sub ? (
          <Surface borderRadius={radiusDoc} padding="5" gap="3">
            <Text fontFamily="heading" fontWeight="700" fontSize="6" color={brand.grafite}>
              Rinnovo automatico
            </Text>
            {sub.cancelAtPeriodEnd ? (
              <>
                <Text color={brand.grafite70}>
                  Hai annullato l&apos;abbonamento: resta attivo
                  {sub.currentPeriodEnd ? ` fino al ${formatDate(sub.currentPeriodEnd)}` : " fino alla scadenza"}, poi il profilo va in pausa.
                </Text>
                <Button variant="primary" alignSelf="flex-start" disabled={renewalPending} opacity={renewalPending ? 0.6 : 1} onPress={() => setRenewal(true)}>
                  {renewalPending ? "Attendi..." : "Riattiva il rinnovo"}
                </Button>
              </>
            ) : confirmCancel ? (
              <>
                <Text color={brand.grafite}>
                  Vuoi davvero annullare? L&apos;abbonamento resta attivo
                  {sub.currentPeriodEnd ? ` fino al ${formatDate(sub.currentPeriodEnd)}` : " fino alla scadenza"}, poi non si rinnova e il tuo profilo esce dalle ricerche.
                  {sub.freeMonthsWaiting ? ` I tuoi ${monthsWord(sub.freeMonthsWaiting)} gratis restano: li riprendi scegliendo Base.` : ""}
                </Text>
                <ChurnReasonPicker reasons={PRO_CHURN_REASONS} value={cancelReason} onChange={setCancelReason} />
                <XStack gap="2" flexWrap="wrap">
                  <Button variant="urgent" disabled={renewalPending} opacity={renewalPending ? 0.6 : 1} onPress={() => setRenewal(false)}>
                    {renewalPending ? "Attendi..." : "Sì, annulla l'abbonamento"}
                  </Button>
                  <Button variant="secondary" onPress={() => setConfirmCancel(false)}>
                    No, tienilo
                  </Button>
                </XStack>
              </>
            ) : (
              <>
                <Text color={brand.grafite70}>
                  {sub.currentPeriodEnd && sub.tier
                    ? sub.returnToBase
                      ? `Il ${formatDate(sub.currentPeriodEnd)} torni a Base${sub.freeMonthsWaiting ? `: ${monthsWord(sub.freeMonthsWaiting)} gratis, poi ${subscriptionPriceLabel(tierPeriodPriceEurCents("BASE", "MONTH"), withVat)} al mese` : ` a ${subscriptionPriceLabel(tierPeriodPriceEurCents("BASE", "MONTH"), withVat)} al mese`}.`
                      : `Prossimo rinnovo ${ilGiorno(formatDate(sub.currentPeriodEnd))}: ${subscriptionPriceLabel(tierPeriodPriceEurCents(freeWithCard ? "BASE" : sub.tier, interval), withVat)}.`
                    : interval === "YEAR"
                      ? "Si rinnova ogni anno."
                      : "Si rinnova ogni mese."}{" "}
                  Se annulli, resta attivo fino alla scadenza.
                </Text>
                <XStack gap="2" flexWrap="wrap">
                  {sub.tier && sub.tier !== "BASE" && !sub.returnToBase ? (
                    <Button variant="secondary" disabled={returnPending} opacity={returnPending ? 0.6 : 1} onPress={() => setReturnToBase(true)}>
                      {returnPending ? "Attendi..." : sub.freeMonthsWaiting ? `Torna a Base con ${monthsWord(sub.freeMonthsWaiting)} gratis` : "Torna a Base alla scadenza"}
                    </Button>
                  ) : null}
                  {sub.returnToBase ? (
                    <Button variant="secondary" disabled={returnPending} opacity={returnPending ? 0.6 : 1} onPress={() => setReturnToBase(false)}>
                      {returnPending ? "Attendi..." : `Resta a ${subscriptionTierInfo(sub.tier ?? "BASE").label}`}
                    </Button>
                  ) : null}
                  <Button variant="secondary" onPress={() => setConfirmCancel(true)}>
                    Annulla abbonamento
                  </Button>
                </XStack>
              </>
            )}
          </Surface>
        ) : null}

        {/* Senza aspettare lo stato "pagato": dopo il recesso l'abbonamento è chiuso e la
            ricevuta con data e ora deve restare in vista (prova del recesso del 9/12/2026,
            docs/changelog/2026-12-09-offerta-per-chi-si-iscrive-ora.md). Decide il server. */}
        {sub?.pricesWithVat ? <SubscriptionWithdrawalCard token={token} onRequested={load} /> : null}
      </YStack>
      <style jsx>{`
        .usage-track {
          width: 100%;
          height: 10px;
          border-radius: 999px;
          background: ${brand.filetto};
          overflow: hidden;
        }
        .fee-more {
          all: unset;
          cursor: pointer;
          color: ${brand.cianografiaScuro};
          font-weight: 700;
          text-decoration: underline;
        }
        .fee-more:focus-visible {
          outline: 2px solid ${brand.cianografiaScuro};
          outline-offset: 2px;
        }
        .usage-fill {
          height: 100%;
          border-radius: 999px;
        }
      `}</style>
    </YStack>
  );
}
