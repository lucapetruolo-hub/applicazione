"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BRAND,
  CLIENT_TO_DO_WORDS,
  ONLINE_APP_FEE_PERCENT,
  ONLINE_RELEASE_DAYS,
  PAYOUT_BANK_DAYS,
  type JobPaymentSummary,
  formatEurCents,
  formatServicePriceRange,
  formatAutoChargeDay,
} from "@professionisti/shared";
import { Icon, InfoTip, Text, XStack, YStack, brand, type IconName } from "@professionisti/ui";
import { CardButton } from "@/components/CardButton";
import { formatIssueDeadline } from "@/lib/leadDeadline";

/** Importo esatto di un pagamento, stesso formato di tutto il sito (§349). */
function eur(cents: number): string {
  return formatEurCents(cents);
}

/** Dopo lo sblocco: i giorni del bonifico, con le parole delle email "Acconto pagato" e "Saldo pagato". */
const BANK_AFTER = `Poi il bonifico arriva sulla tua banca in ${PAYOUT_BANK_DAYS}.`;

/** Dietro la "i" del cliente: la regola dei 7 giorni, con le parole di tutto il sito. */
const CLIENT_RELEASE_INFO = `Se non confermi, i soldi passano al professionista ${ONLINE_RELEASE_DAYS} giorni dopo che ha segnato il lavoro come terminato, se non segnali problemi.`;

type Tone = "action" | "blocked" | "done" | "danger" | "neutral";

/** Colore dell'icona e del titolo per ogni tono: verde solo a soldi arrivati, ottone quando serve un'azione, rosso solo sugli errori. */
const TONE: Record<Tone, { bg: string; fg: string }> = {
  action: { bg: brand.ottoneVelo, fg: "#8A6418" },
  blocked: { bg: brand.cianografiaVelo, fg: brand.cianografiaScuro },
  done: { bg: "#E8F2F2", fg: brand.verificato },
  danger: { bg: brand.urgenzaVelo, fg: brand.urgenza },
  neutral: { bg: brand.gesso, fg: brand.grafite70 },
};

type View = {
  tone: Tone;
  icon: IconName;
  title: string;
  /** Riga in vista: al massimo 20 parole (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md). */
  body: string;
  /** Seconda riga in vista, solo quando dice cosa fare se non si è d'accordo. */
  body2?: string;
  /** Il resto, dietro la "i". */
  info?: string;
  /** Passo attuale nella barra (0 = nessuno completato), null per nasconderla. */
  step: number | null;
  /** Il passo attuale è in errore (bonifico non riuscito). */
  stepError?: boolean;
};

// "In attesa della tua conferma", non "Bloccato": il cliente pensava che fossero bloccati la carta o i suoi soldi (docs/changelog/2026-11-08-prova-persone-simulate.md).
const CLIENT_STEPS = ["Pagato", "In attesa della tua conferma", "Al professionista"];
// "In attesa" anche per il professionista, come nell'estratto: "Bloccato" sembrava un problema (docs/changelog/2026-12-01-estratto-chiaro.md).
const PROFESSIONAL_STEPS = ["Pagato", "In attesa", "Sbloccato", "In banca"];

function clientView(payment: JobPaymentSummary): View {
  // Acconto e saldo online: la carta dell'acconto basta, il saldo arriva da solo a lavoro finito (§267).
  const savedCard = payment.autoChargeCard ? ` Il saldo lo prendiamo dalla stessa carta a lavoro finito.` : "";
  const stage = payment.stage;
  // Rimborso in attesa di fondi sul conto del professionista (§270): è la cosa che il cliente aspetta.
  if (payment.refundWaitingEurCents > 0) {
    return { tone: "blocked", icon: "clock", title: "Rimborso in arrivo", body: "Ti avvisiamo appena parte verso la tua carta.", step: null };
  }
  const until = payment.releaseDueAt ? formatIssueDeadline(payment.releaseDueAt) : null;
  if (stage === "AWAITING_DEPOSIT") {
    return { tone: "action", icon: "credit-card", title: "Acconto da pagare", body: "Paga l'acconto per confermare il lavoro.", step: 0 };
  }
  if (stage === "DEPOSIT_PAID") {
    return {
      tone: "blocked",
      icon: "lock",
      title: "Acconto pagato",
      // Col saldo diretto il saldo ha il suo riquadro accanto: qui solo l'acconto.
      body: payment.balanceDirect ? "Arriva al professionista quando confermi che il lavoro è terminato." : `Arriva al professionista quando confermi che il lavoro è terminato.${savedCard}`,
      info: CLIENT_RELEASE_INFO,
      step: 1,
    };
  }
  // Prezzo finale sopra il minimo: 48 ore per dire di no prima della carta (docs/changelog/2026-11-13-tutto-online-forbice.md).
  if (stage === "AWAITING_BALANCE" && payment.balanceAutoChargeAt) {
    return {
      tone: "action",
      icon: "credit-card",
      title: "Controlla il prezzo finale",
      body: `Se va bene non devi fare nulla: ${formatAutoChargeDay(payment.balanceAutoChargeAt)} prendiamo ${eur(payment.balanceDueEurCents)} dalla carta dell'acconto.`,
      // "Prima di allora": senza, un lettore non trovava entro quando (prova alla cieca del 22/12/2026).
      body2: `Se non sei d'accordo, prima di allora tocca "${CLIENT_TO_DO_WORDS.problem}": non prendiamo nulla.`,
      // "Sopra il prezzo più basso" si leggeva come un rimprovero o un prezzo troppo alto, e mancava il dopo
      // (stessa prova). Niente ore: dopo una segnalazione chiusa l'attesa è più corta.
      info: `${payment.autoChargeCard ? `La carta è ${payment.autoChargeCard}. ` : ""}Il prezzo finale è dentro il preventivo che hai accettato: prima di prendere il resto ti lasciamo il tempo di controllarlo. Se segnali un problema non prendiamo nulla finché la segnalazione è aperta: quando si chiude ti scriviamo com'è finita e cosa succede al resto.`,
      step: 1,
    };
  }
  if (stage === "AWAITING_BALANCE") {
    return payment.balanceUnpaid
      ? { tone: "danger", icon: "credit-card", title: "Saldo da pagare", body: "Pagalo ora per chiudere il lavoro.", step: 1 }
      : { tone: "action", icon: "credit-card", title: "Saldo da pagare", body: until ? `Pagalo entro ${until}.` : "Pagalo per chiudere il lavoro.", step: 1 };
  }
  if (stage === "PAID" && payment.depositKept) {
    return { tone: "neutral", icon: "lock", title: "Acconto trattenuto", body: `Hai annullato dentro il preavviso: ${formatEurCents(payment.paidEurCents - payment.refundedEurCents)} restano al professionista, come diceva il preventivo.`, step: null };
  }
  if (stage === "PAID") {
    return {
      tone: "blocked",
      icon: "lock",
      title: "Pagato",
      body: `Arriva al professionista quando confermi che il lavoro è terminato${until ? `, o da solo il ${until}` : ""}.`,
      info: CLIENT_RELEASE_INFO,
      step: 1,
    };
  }
  if (stage === "RELEASED") {
    return payment.balanceUnpaid
      ? { tone: "danger", icon: "credit-card", title: "Saldo da pagare", body: "Pagalo ora per chiudere il lavoro.", step: 2 }
      : { tone: "done", icon: "check", title: "Pagamento concluso", body: "Il professionista ha ricevuto il pagamento.", step: 3 };
  }
  return {
    tone: "neutral",
    icon: "rotate-ccw",
    title: "Rimborsato",
    body: `${eur(payment.refundedEurCents)} tornano sulla tua carta in 5-10 giorni lavorativi.`,
    step: null,
  };
}

function professionalView(payment: JobPaymentSummary): View {
  const stage = payment.stage;
  if (payment.refundWaitingEurCents > 0) {
    return {
      tone: "action",
      icon: "clock",
      title: "Rimborso in attesa",
      body: "Il saldo del tuo conto Stripe non basta: il rimborso al cliente parte da solo appena arrivano fondi.",
      step: null,
    };
  }
  const until = payment.releaseDueAt ? formatIssueDeadline(payment.releaseDueAt) : null;
  if (stage === "AWAITING_DEPOSIT") {
    return { tone: "neutral", icon: "clock", title: "In attesa dell'acconto", body: "Il cliente deve ancora pagare l'acconto.", step: 0 };
  }
  if (stage === "REFUNDED") {
    return { tone: "neutral", icon: "rotate-ccw", title: "Rimborsato al cliente", body: "Il pagamento è tornato al cliente.", step: null };
  }
  if (stage === "DEPOSIT_PAID") {
    return {
      tone: "blocked",
      icon: "lock",
      // "Acconto ricevuto" si leggeva "già incassato" (tre lettori alla prova alla cieca; Luca, 22/12/2026,
      // docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
      title: "Acconto pagato dal cliente",
      // "Lo ricevi in banca quando conferma" non era esatto: alla conferma si sblocca, poi il bonifico ci mette
      // `PAYOUT_BANK_DAYS`, come nelle email (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
      // Con la regola dei 7 giorni, come nell'email "Acconto pagato": senza, alla prova alla cieca sembrava
      // bloccato per sempre se il cliente non conferma, e "col saldo" sembrava una condizione in più.
      // In vista che si sblocca anche da solo (senza, sembrava bloccato per sempre); da quando si contano i
      // giorni e il bonifico stanno nella "i" (scelta 105 di Luca del 22/12/2026).
      body: `Si sblocca quando il cliente conferma che il lavoro è terminato, o da solo dopo ${ONLINE_RELEASE_DAYS} giorni.`,
      info: `I ${ONLINE_RELEASE_DAYS} giorni si contano da quando segni il lavoro come terminato, e valgono se il cliente non segnala problemi. ${BANK_AFTER}`,
      step: 1,
    };
  }
  if (stage === "AWAITING_BALANCE" && payment.balanceAutoChargeAt) {
    return {
      tone: "blocked",
      icon: "clock",
      title: "In attesa del saldo",
      body: `Il cliente può controllare il prezzo fino a ${formatAutoChargeDay(payment.balanceAutoChargeAt)}: poi prendiamo il saldo dalla sua carta.`,
      info: `Il prezzo finale è dentro il preventivo accettato: prima di prendere il saldo lasciamo al cliente il tempo di controllarlo. Se segnala un problema non prendiamo nulla finché la segnalazione è aperta: quando si chiude scriviamo a tutti e due com'è finita. Dopo lo sblocco il bonifico arriva sulla tua banca in ${PAYOUT_BANK_DAYS}.`,
      step: 1,
    };
  }
  if (stage === "AWAITING_BALANCE") {
    return { tone: "blocked", icon: "clock", title: "In attesa del saldo", body: "Il cliente deve pagare il saldo.", step: 1 };
  }
  if (stage === "PAID" && payment.depositKept) {
    return {
      tone: "blocked",
      icon: "lock",
      title: "Acconto trattenuto",
      body: `Il cliente ha annullato dentro il preavviso: ${formatEurCents(payment.paidEurCents - payment.refundedEurCents)} restano a te. Si sbloccano${until ? ` il ${until}` : " dopo i giorni di blocco"}.`,
      info: BANK_AFTER,
      step: 1,
    };
  }
  if (stage === "PAID") {
    return {
      tone: "blocked",
      icon: "lock",
      title: "Pagato dal cliente",
      body: `Si sblocca quando il cliente conferma che il lavoro è terminato${until ? `, o da solo il ${until}` : ""}.`,
      info: `Da solo si sblocca se il cliente non segnala problemi. ${BANK_AFTER}`,
      step: 1,
    };
  }
  // Sbloccato: dov'è il bonifico verso la banca (docs/CHANGELOG.md §249).
  const unpaid = payment.balanceUnpaid ? " Del saldo mancante ci occupiamo noi." : "";
  switch (payment.payoutStatus) {
    case "FAILED":
      return {
        tone: "danger",
        icon: "landmark",
        title: "Bonifico non riuscito",
        body: "La banca non l'ha accettato. Controlla il conto bancario: il bonifico riparte da solo.",
        step: 3,
        stepError: true,
      };
    case "WAITING_FUNDS":
      return { tone: "blocked", icon: "lock-open", title: "Bonifico in preparazione", body: `Parte appena Stripe rende disponibili i soldi.${unpaid}`, step: 3 };
    case "PAID":
      return { tone: "done", icon: "check", title: "Bonifico arrivato", body: `È sul tuo conto bancario.${unpaid}`, step: 4 };
    default:
      return { tone: "done", icon: "landmark", title: "Bonifico partito", body: `Arriva in banca in ${PAYOUT_BANK_DAYS}.${unpaid}`, step: 3 };
  }
}

/** Barra dei passaggi del pagamento: pagato → bloccato → sbloccato (→ in banca). */
function Steps({ labels, step, error }: { labels: string[]; step: number; error?: boolean }) {
  return (
    <XStack gap={4} width="100%">
      {labels.map((label, index) => {
        const done = index < step;
        const current = index === step;
        const color = current && error ? brand.urgenza : done ? brand.cianografia : current ? brand.cianografiaScuro : brand.filetto;
        return (
          <YStack key={label} flex={1} gap={4} style={{ minWidth: "min-content" }}>
            <YStack height={4} borderRadius={2} backgroundColor={done || current ? color : brand.filetto} opacity={current && !error ? 0.45 : 1} />
            {/* Mai a capo a metà parola ("Paga-to", "professionist-a" da telefono): si va a capo solo tra le parole. */}
            <Text
              fontSize={13}
              lineHeight="16px"
              fontWeight={current ? "700" : "500"}
              color={done || current ? brand.grafite : brand.grafite70}
              style={{ overflowWrap: "normal", wordBreak: "normal", hyphens: "manual" }}
            >
              {label}
            </Text>
          </YStack>
        );
      })}
    </XStack>
  );
}

type AmountRowProps = { label: string; value: string; strong?: boolean; muted?: boolean; card?: boolean; divider?: boolean };

function AmountRow({ label, value, strong, muted, card, divider }: AmountRowProps) {
  // Riga della carta: va a capo la carta, non l'etichetta corta (da telefono "Apple Pay (Mastercard •••• 5100)").
  return (
    // `divider`: riga sottile sopra, stacca quello che deve ancora arrivare dai soldi già presi.
    <XStack justifyContent="space-between" gap="3" paddingVertical={2} {...(divider ? { borderTopWidth: 1, borderTopColor: brand.filetto, marginTop: 6, paddingTop: 8 } : {})}>
      <Text fontSize={16} color={muted ? brand.grafite70 : brand.grafite} flexShrink={card ? 0 : 1}>
        {label}
      </Text>
      <Text
        fontSize={16}
        fontWeight={strong ? "700" : "500"}
        color={muted ? brand.grafite70 : brand.grafite}
        flexShrink={card ? 1 : undefined}
        textAlign="right"
        style={{ fontVariantNumeric: "tabular-nums", whiteSpace: card ? undefined : "nowrap" }}
      >
        {card ? value.replace(/ •••• /g, "\u00a0••••\u00a0") : value}
      </Text>
    </XStack>
  );
}

/** Uno dei due riquadri col saldo diretto: quello che passa dal sito (bordo azzurro) o quello in mano (fondo crema). */
function PaymentPart({ title, tag, site, children }: { title: string; tag: string; site?: boolean; children: ReactNode }) {
  return (
    <YStack
      // Affiancati da computer (base 0, stessa larghezza), uno sotto l'altro da telefono (altezza naturale).
      flexGrow={1}
      flexShrink={1}
      flexBasis="auto gtSm:0px"
      minWidth={0}
      gap="2"
      padding="3"
      borderRadius={14}
      borderWidth={1}
      borderColor={site ? "#CFE5E5" : brand.filetto}
      backgroundColor={site ? brand.calce : brand.gesso}
    >
      <XStack justifyContent="space-between" alignItems="center" gap="2" flexWrap="wrap">
        <Text fontSize={16} fontWeight="700" color={brand.grafite}>
          {title}
        </Text>
        <Text
          fontSize={12}
          fontWeight="700"
          paddingHorizontal={9}
          paddingVertical={3}
          borderRadius={999}
          backgroundColor={site ? brand.cianografiaVelo : "#EFE8DE"}
          color={site ? brand.cianografiaScuro : brand.grafite70}
        >
          {tag}
        </Text>
      </XStack>
      {children}
    </YStack>
  );
}

/**
 * Pagamento di un lavoro (docs/CHANGELOG.md §168, §249). Online: stato in
 * evidenza (cosa succede ai soldi adesso), passaggi pagato → bloccato →
 * sbloccato, importi e una sola azione quando serve (pagare, o sistemare i
 * dati bancari se il bonifico non riesce). Col pagamento diretto solo il
 * metodo, in una riga.
 */
/**
 * Stato del pagamento in poche parole, per la riga della vista Elenco di
 * Richieste e lavori (docs/changelog/2026-11-30-vista-elenco-richieste.md):
 * lo stesso titolo della scheda, "Diretto" per il pagamento diretto.
 */
export function professionalPaymentLabel(payment: JobPaymentSummary | null | undefined): string | null {
  if (!payment) return null;
  if (payment.method === "DIRECT") return "Diretto";
  return professionalView(payment).title;
}

export function JobPaymentStatus({
  payment,
  audience,
  issueOpen = false,
  onPay,
  priceRange,
}: {
  payment: JobPaymentSummary;
  /** Prezzo del preventivo accettato: il totale e quanto resta a fine lavoro, prima dell'importo finale. */
  priceRange?: { minEurCents: number; maxEurCents: number };
  audience: "client" | "professional";
  /** Segnalazione di un problema aperta sul lavoro (collaudo F-09). */
  issueOpen?: boolean;
  /** Solo cliente: apre il checkout Stripe dell'acconto o del saldo. */
  onPay?: (part: "deposit" | "balance") => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(part: "deposit" | "balance") {
    if (!onPay) return;
    setError(null);
    setBusy(true);
    try {
      await onPay(part);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Il pagamento non è partito: riprova tra poco.");
    } finally {
      setBusy(false);
    }
  }

  // Pagamento diretto: una riga sola (richiesta esplicita dell'utente, al
  // posto della spiegazione lunga su accordi e contestazioni), con le
  // stesse parole del preventivo (docs/CHANGELOG.md §339).
  if (payment.method === "DIRECT") {
    return (
      <Text fontSize={16} color={brand.grafite70}>
        Pagamento:{" "}
        <Text fontSize={16} fontWeight="700" color={brand.grafite}>
          {audience === "client" ? "direttamente al professionista" : "direttamente dal cliente"}
        </Text>
      </Text>
    );
  }

  const baseView = audience === "client" ? clientView(payment) : professionalView(payment);
  // Con una segnalazione o una contestazione in banca aperta i soldi non
  // partono: la scheda non li promette in arrivo (collaudo F-09).
  const disputed = audience === "professional" && !!payment.bankDispute?.open;
  const held = (issueOpen || disputed) && !payment.releasedAt && payment.stage !== "REFUNDED" && payment.stage !== "AWAITING_DEPOSIT";
  const view: View = held
    ? {
        ...baseView,
        tone: "blocked",
        icon: "lock",
        // Al cliente il titolo dice perché è fermo, non "In attesa della tua conferma"
        // (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
        ...(audience === "client" ? { title: "Fermo per la segnalazione" } : {}),
        body: disputed
          ? "Contestazione in banca aperta: i soldi restano fermi finché la banca non decide."
          : audience === "client"
            ? "Finché la segnalazione è aperta i soldi non arrivano al professionista e non prendiamo il saldo dalla carta."
            : "C'è un problema aperto su questo lavoro: i soldi restano fermi finché non si chiude.",
      }
    : baseView;
  const tone = TONE[view.tone];
  const stage = payment.stage;
  const collected = payment.paidEurCents - payment.refundedEurCents;

  // Acconto online e saldo diretto in due riquadri (docs/changelog/2026-12-01-riquadro-pagamenti.md):
  // a sinistra quello che passa dal sito (acconto, trattenuta, cosa arriva in banca),
  // a destra quello che il cliente dà direttamente al professionista. L'importo finale
  // e il prezzo del preventivo stanno già nel riquadro del preventivo sopra.
  const onlineCents = payment.paidEurCents > 0 ? payment.paidEurCents : (payment.depositEurCents ?? 0);
  const directValue =
    payment.directBalanceEurCents !== null
      ? eur(payment.directBalanceEurCents)
      : priceRange && priceRange.maxEurCents - onlineCents > 0
        ? formatServicePriceRange(Math.max(0, priceRange.minEurCents - onlineCents), priceRange.maxEurCents - onlineCents)
        : null;
  const split = payment.balanceDirect && stage !== "REFUNDED" && !payment.depositKept && directValue !== null;

  const rows: AmountRowProps[] = [];
  if (audience === "client") {
    if (payment.depositEurCents !== null) rows.push({ label: payment.paidEurCents > 0 ? "Acconto pagato" : "Acconto", value: eur(payment.depositEurCents) });
    // Saldo online ancora da pagare, prima che il professionista dica l'importo finale: "da… a…" del preventivo meno l'acconto.
    if (stage === "DEPOSIT_PAID" && !payment.balanceDirect && payment.finalAmountEurCents === null && priceRange) {
      const min = Math.max(0, priceRange.minEurCents - payment.paidEurCents);
      const max = Math.max(0, priceRange.maxEurCents - payment.paidEurCents);
      if (max > 0) rows.push({ label: "Saldo a lavoro finito", value: formatServicePriceRange(min, max) });
    }
    if (payment.paidEurCents > 0 && payment.paidEurCents !== payment.depositEurCents) rows.push({ label: "Pagato online", value: eur(payment.paidEurCents) });
    if (payment.balanceDirect && !split && payment.directBalanceEurCents !== null) rows.push({ label: "Saldo diretto al professionista", value: eur(payment.directBalanceEurCents) });
    if (payment.balanceDueEurCents > 0) rows.push({ label: "Da pagare", value: eur(payment.balanceDueEurCents), strong: true });
    if (payment.refundWaitingEurCents > 0) rows.push({ label: "Rimborso in arrivo", value: eur(payment.refundWaitingEurCents), strong: true });
    if (payment.refundedEurCents > payment.refundWaitingEurCents) rows.push({ label: "Rimborsato", value: eur(payment.refundedEurCents - payment.refundWaitingEurCents) });
    // Carta usata, per riconoscere l'addebito in banca: una riga sola se acconto e saldo sono sulla stessa.
    if (payment.depositCard && payment.balanceCard && payment.depositCard !== payment.balanceCard) {
      rows.push({ label: "Carta dell'acconto", value: payment.depositCard, muted: true, card: true });
      rows.push({ label: "Carta del saldo", value: payment.balanceCard, muted: true, card: true });
    } else if (payment.depositCard || payment.balanceCard) {
      rows.push({ label: "Carta", value: (payment.depositCard ?? payment.balanceCard) as string, muted: true, card: true });
    }
  } else {
    if (stage === "AWAITING_DEPOSIT" && payment.depositEurCents !== null) rows.push({ label: split ? "Da pagare dal cliente" : "Acconto online da pagare", value: eur(payment.depositEurCents) });
    if (stage !== "AWAITING_DEPOSIT") {
      if (collected > 0 || stage === "REFUNDED") rows.push({ label: split ? "Pagato dal cliente" : "Pagato dal cliente online", value: eur(payment.paidEurCents) });
      if (payment.refundedEurCents > 0) rows.push({ label: "Rimborsato al cliente", value: `−${eur(payment.refundedEurCents)}` });
      if (payment.refundWaitingEurCents > 0) rows.push({ label: "Di cui in attesa di fondi", value: eur(payment.refundWaitingEurCents), muted: true });
      // Presa da Stripe dal suo saldo, vinta o persa (docs/changelog/2026-11-03-commissione-contestazioni.md).
      const disputeFeeRow = { label: "Commissione di Stripe per la contestazione", value: `−${eur(payment.disputeFeeEurCents ?? 0)}`, muted: true };
      if (stage === "REFUNDED" && (payment.disputeFeeEurCents ?? 0) > 0) rows.push(disputeFeeRow);
      if (stage !== "REFUNDED" && payment.payoutEurCents !== undefined) {
        // Trattenuta unica con l'IVA, commissioni Stripe comprese (§378); a parte solo sui pagamenti di prima.
        // Nella parte "Acconto online" il nome del sito è già detto da "Passa dal sito": più corta, da telefono sta su una riga.
        rows.push({ label: split ? `Trattenuta ${ONLINE_APP_FEE_PERCENT}% + IVA` : `Trattenuta ${BRAND.name} ${ONLINE_APP_FEE_PERCENT}% + IVA`, value: `−${eur(payment.appFeeEurCents ?? 0)}`, muted: true });
        if ((payment.stripeFeeEurCents ?? 0) > 0) rows.push({ label: "Commissione Stripe per il pagamento", value: `−${eur(payment.stripeFeeEurCents ?? 0)}`, muted: true });
        if ((payment.disputeFeeEurCents ?? 0) > 0) rows.push(disputeFeeRow);
        // Ogni differenza con la sua riga, così le cifre tornano (collaudo F-21).
        if ((payment.debtRecoveredEurCents ?? 0) > 0) rows.push({ label: "Ripreso per un rimborso di un lavoro precedente", value: `−${eur(payment.debtRecoveredEurCents ?? 0)}`, muted: true });
        if ((payment.takenByStripeEurCents ?? 0) > 0) rows.push({ label: "Già preso da Stripe per un altro lavoro (rimborso o contestazione)", value: `−${eur(payment.takenByStripeEurCents ?? 0)}`, muted: true });
        rows.push({
          label: stage === "RELEASED" ? "Ti arriva in banca" : held ? "Ti arriverà in banca se si chiude bene" : "Ti arriverà in banca",
          value: eur(payment.payoutEurCents),
          strong: true,
          divider: split,
        });
      }
    }
    // Quello che deve ancora arrivare sta in fondo, dopo il conto dei soldi già presi: la trattenuta qui sopra riguarda solo quelli.
    if (!payment.balanceDirect && stage === "DEPOSIT_PAID" && payment.finalAmountEurCents === null && priceRange && priceRange.maxEurCents - payment.paidEurCents > 0) {
      rows.push({
        label: "Resta a fine lavoro",
        divider: true,
        value: formatServicePriceRange(Math.max(0, priceRange.minEurCents - payment.paidEurCents), priceRange.maxEurCents - payment.paidEurCents),
      });
    }
    if (payment.balanceDueEurCents > 0 && !payment.balanceDirect) rows.push({ label: "Resta da pagare online", value: eur(payment.balanceDueEurCents), divider: true });
  }
  // In tutto, solo quando le due cifre sono esatte e i soldi non sono fermi.
  const total =
    split && audience === "professional" && !held && payment.payoutEurCents !== undefined && payment.directBalanceEurCents !== null
      ? payment.payoutEurCents + payment.directBalanceEurCents
      : null;

  // Saldo in attesa delle 48 ore: niente "Paga il saldo", la carta dell'acconto basta.
  const canPay = audience === "client" && onPay && (stage === "AWAITING_DEPOSIT" || (payment.balanceDueEurCents > 0 && !payment.balanceAutoChargeAt));

  // Con il saldo ancora da pagare "In attesa della tua conferma" era falso (non c'è nulla da confermare, c'è da
  // pagare) e "Pagato" accanto a "Saldo da pagare" confondeva: si dice cosa è pagato e cosa si aspetta
  // (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md).
  const balanceDue = stage === "AWAITING_BALANCE" && payment.balanceDueEurCents > 0;
  const clientSteps = held
    ? CLIENT_STEPS.map((label, i) => (i === 1 ? "Fermo per la segnalazione" : label))
    : balanceDue
      ? [payment.paidEurCents > 0 ? "Acconto pagato" : CLIENT_STEPS[0]!, "In attesa del saldo", CLIENT_STEPS[2]!]
      : CLIENT_STEPS;
  const steps = view.step !== null ? <Steps labels={audience === "client" ? clientSteps : PROFESSIONAL_STEPS} step={view.step} error={view.stepError} /> : null;
  const moreHref = audience === "client" ? "/termini#pagamenti" : "/per-professionisti/pagamenti";
  // Una riga corta in vista; il resto dietro la "i", che porta anche a "Scopri di più" (scelta 105 di Luca del
  // 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md). Senza altro da dire resta il link.
  const tip = view.info ? (
    <InfoTip label={view.title.toLowerCase()} title={view.title} moreHref={moreHref} testId="info-pagamento">
      {view.info}
    </InfoTip>
  ) : null;
  // La "i" resta attaccata all'ultima parola: da sola a capo sembrava un pulsante di un'altra riga
  // (foto da telefono del 22/12/2026). Il fumetto esce dalla pagina con un portale, il "nowrap" non lo tocca.
  const withTip = (text: string) => {
    const at = text.lastIndexOf(" ");
    return (
      <>
        {text.slice(0, at + 1)}
        <span style={{ whiteSpace: "nowrap" }}>
          {text.slice(at + 1)} {tip}
        </span>
      </>
    );
  };
  const body = (
    <YStack gap={4}>
      <Text fontSize={13} color={brand.grafite70} lineHeight="20px" data-riga-breve>
        {tip && !view.body2 ? (
          withTip(view.body)
        ) : (
          <>
            {view.body}{" "}
            {!tip ? (
              <Link href={moreHref} style={{ color: brand.cianografiaScuro, fontWeight: 600, whiteSpace: "nowrap" }}>
                Scopri di più
              </Link>
            ) : null}
          </>
        )}
      </Text>
      {view.body2 ? (
        <Text fontSize={13} color={brand.grafite70} lineHeight="20px" data-riga-breve>
          {tip ? withTip(view.body2) : view.body2}
        </Text>
      ) : null}
    </YStack>
  );

  return (
    <YStack gap="3" padding="3" borderRadius="3" backgroundColor={brand.calce} borderWidth={1} borderColor={brand.filetto}>
      <XStack gap="3" alignItems="flex-start">
        <YStack width={36} height={36} borderRadius={18} backgroundColor={tone.bg} alignItems="center" justifyContent="center" flexShrink={0}>
          <Icon name={view.icon} size={18} strokeWidth={2.2} color={tone.fg} />
        </YStack>
        <YStack flex={1} gap={2}>
          <Text fontSize={13} color={brand.grafite70}>
            {split ? "Pagamento del lavoro" : payment.balanceDirect ? "Acconto online con Stripe, saldo diretto" : "Pagamento online con Stripe"}
          </Text>
          <Text fontSize={16} fontWeight="700" color={view.tone === "danger" ? brand.urgenza : brand.grafite} lineHeight="22px">
            {view.title}
          </Text>
        </YStack>
      </XStack>

      {split ? (
        <>
          {/* Da telefono uno sotto l'altro, da computer affiancati. */}
          <XStack flexDirection="column gtSm:row" gap="3" alignItems="stretch">
            <PaymentPart title="Acconto online" tag="Passa dal sito" site>
              {rows.map((row) => (
                <AmountRow key={row.label} {...row} />
              ))}
              {steps}
              {body}
            </PaymentPart>
            <PaymentPart title="Saldo" tag={audience === "client" ? "Direttamente al professionista" : "Direttamente dal cliente"}>
              <AmountRow label={audience === "client" ? "Lo paghi al professionista" : "Te lo dà il cliente"} value={directValue ?? ""} />
              {audience === "professional" ? <AmountRow label="Trattenuta" value="nessuna" muted /> : null}
              <Text fontSize={13} color={brand.grafite70} lineHeight="20px">
                In contanti, con un bonifico o come vi accordate: non passa dal sito.
              </Text>
            </PaymentPart>
          </XStack>
          {total !== null ? (
            <YStack borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="2">
              <AmountRow label="In tutto ricevi" value={eur(total)} strong />
            </YStack>
          ) : null}
        </>
      ) : (
        <>
          {steps}
          {body}
          {rows.length > 0 ? (
            <YStack borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="2">
              {rows.map((row) => (
                <AmountRow key={row.label} {...row} />
              ))}
            </YStack>
          ) : null}
        </>
      )}

      {/* La ricevuta di Stripe non è un documento fiscale (docs/CHANGELOG.md §378): lo dice
          la casella "Ti serve la fattura?" sotto, in una frase sola (collaudo dell'8/11, E6-12). */}

      {canPay ? (
        <CardButton tone="primary" alignSelf="stretch gtXs:flex-start" disabled={busy} onPress={() => pay(stage === "AWAITING_DEPOSIT" ? "deposit" : "balance")}>
          {busy
            ? "Apertura del pagamento..."
            : stage === "AWAITING_DEPOSIT"
              ? `Paga l'acconto (${eur(payment.depositEurCents ?? 0)})`
              : `Paga il saldo (${eur(payment.balanceDueEurCents)})`}
        </CardButton>
      ) : null}
      {audience === "professional" && payment.payoutStatus === "FAILED" ? (
        <CardButton tone="primary" alignSelf="stretch gtXs:flex-start" onPress={() => router.push("/dashboard/fiscale")}>
          Controlla i dati bancari
        </CardButton>
      ) : null}
      {error ? (
        <Text fontSize={13} color={brand.urgenza} role="alert">
          {error}
        </Text>
      ) : null}
    </YStack>
  );
}
