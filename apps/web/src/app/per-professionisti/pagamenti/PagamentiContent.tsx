"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  formatEurCents,
  ONLINE_APP_FEE_PERCENT,
  ONLINE_RELEASE_DAYS,
  PAYOUT_BANK_DAYS,
  onlineFeeExample,
  onlineFeeWithVatPercentLabel,
  faqByIds,
} from "@professionisti/shared";
import { Button, Icon, Text, XStack, YStack, brand } from "@professionisti/ui";
import { useAuth } from "@/lib/AuthContext";
import { useOnlinePayments } from "@/lib/onlinePayments";

const EXAMPLE = onlineFeeExample();

/**
 * "Scopri di più" sui pagamenti da /per-professionisti (docs/CHANGELOG.md
 * §174, richiesta dell'utente): spiega al professionista come viene pagato.
 * Stesse regole dei Termini (punto 5) e di /dashboard/fiscale (§168):
 * acconto 20% del minimo (prima del massimo, docs/changelog/2026-11-18-importo-acconto.md), saldo a lavoro chiuso, soldi bloccati fino alla
 * conferma o 7 giorni, accredito meno la trattenuta unica del 7% + IVA, con
 * commissioni Stripe comprese (§378), con un esempio in euro; pagamento diretto
 * senza commissione. Finché Stripe non è attivo la pagina
 * dice "in arrivo" invece di promettere un pagamento che non c'è.
 */

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    // Più spazio tra i punti: prima i blocchi di testo si toccavano.
    <YStack gap="4">
      <Text render="h2" fontFamily="heading" fontWeight="700" fontSize="6" color={brand.inchiostro}>
        {title}
      </Text>
      {children}
    </YStack>
  );
}

function P({ children }: { children: ReactNode }) {
  return (
    <Text fontSize={16} color={brand.grafite70} lineHeight="24px">
      {children}
    </Text>
  );
}

function Point({ n, title, children, list, id }: { n: number; title: string; children: ReactNode; list?: string[]; id?: string }) {
  return (
    <YStack id={id} gap="1" paddingLeft="3" borderLeftWidth={3} borderLeftColor={brand.filetto} style={id ? { scrollMarginTop: 96 } : undefined}>
      <Text fontWeight="700" color={brand.grafite}>
        {n}. {title}
      </Text>
      <P>{children}</P>
      {list ? (
        <YStack render="ul" margin={0} padding={0} gap="1">
          {list.map((item) => (
            <XStack key={item} render="li" gap="2" alignItems="flex-start">
              <YStack paddingTop={3} flexShrink={0}>
                <Icon name="check" size={16} color={brand.cianografiaScuro} strokeWidth={2} />
              </YStack>
              <Text fontSize={16} color={brand.grafite70} lineHeight="24px" flex={1}>
                {item}
              </Text>
            </XStack>
          ))}
        </YStack>
      ) : null}
    </YStack>
  );
}

/**
 * Le commissioni Stripe una per una, già dentro la trattenuta (richiesta di Luca, docs/CHANGELOG.md §378).
 * "La paghiamo noi" accanto a "tratteniamo il 7%" sembrava un secondo costo o un regalo: ora dice che è
 * dentro il 7% (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
 */
const STRIPE_FEES = [
  `Commissione Stripe per il pagamento: compresa nel ${ONLINE_APP_FEE_PERCENT}%, non la paghi a parte`,
  `Commissione Stripe per i bonifici verso la tua banca: compresa nel ${ONLINE_APP_FEE_PERCENT}%, non la paghi a parte`,
];

// La prima riga di prima ("scegli tu i modi") è ora nell'introduzione, che
// diceva il contrario: "il cliente sceglie come pagarti"
// (docs/changelog/2026-11-12-pagina-per-professionisti.md).
// Stripe spiegato la prima volta che compare: chi non lo conosce non capiva di chi fosse il conto
// (prova alla cieca e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
const SUMMARY = [
  "Online il cliente paga un acconto quando accetta e il saldo a lavoro terminato, su un conto a tuo nome presso Stripe, la società che gestisce i pagamenti con carta.",
  `Online tratteniamo il ${ONLINE_APP_FEE_PERCENT}% + IVA (${onlineFeeWithVatPercentLabel()} in tutto), costi della carta e del bonifico compresi.`,
  // Senza "né limiti": dal 3/12 nemmeno il pagamento online ha un limite, e la riga faceva pensare di sì.
  "Il pagamento diretto non ha commissioni.",
];

/** Il conto di un lavoro d'esempio in tre righe, al posto dei numeri dentro il testo. */
function FeeExample() {
  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: "Il cliente paga online", value: formatEurCents(EXAMPLE.amountEurCents) },
    { label: `Trattenuta ${ONLINE_APP_FEE_PERCENT}% + IVA`, value: `− ${formatEurCents(EXAMPLE.feeEurCents)}` },
    { label: "Ti arrivano", value: formatEurCents(EXAMPLE.netEurCents), strong: true },
  ];
  return (
    <YStack render="dl" margin={0} marginTop="2" padding="4" gap="2" borderRadius={20} backgroundColor={brand.calce} borderWidth={1} borderColor={brand.filetto}>
      {rows.map((row) => (
        <XStack key={row.label} justifyContent="space-between" alignItems="baseline" gap="3" paddingTop={row.strong ? "2" : 0} borderTopWidth={row.strong ? 1 : 0} borderColor={brand.filetto}>
          <Text render="dt" fontSize={16} color={row.strong ? brand.grafite : brand.grafite70} fontWeight={row.strong ? "700" : "400"}>
            {row.label}
          </Text>
          <Text render="dd" margin={0} fontSize={16} color={row.strong ? brand.cianografiaScuro : brand.grafite} fontWeight="700" style={{ fontVariantNumeric: "tabular-nums" }}>
            {row.value}
          </Text>
        </XStack>
      ))}
    </YStack>
  );
}

/**
 * Due domande che un professionista fa prima di attivare i pagamenti online
 * (richiesta di Luca, docs/changelog/2026-11-12-pagina-per-professionisti.md),
 * con le stesse regole dei Termini (punti 5 e 6) e dei tempi mostrati nella
 * scheda del lavoro (`JobPaymentStatus`). Testi dalla fonte unica delle
 * domande frequenti (packages/shared/src/faq.ts).
 */
const PAYMENT_FAQ = faqByIds(["quando-arriva-bonifico", "cliente-contesta"]);

export function PagamentiContent() {
  const onlinePayments = useOnlinePayments();
  const { user } = useAuth();
  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
      <YStack width="100%" maxWidth={720} gap="6">
        <YStack gap="3">
          <Text render="h1" fontFamily="heading" fontWeight="800" fontSize="9" color={brand.inchiostro}>
            Come vieni pagato
          </Text>
          {/* I tre modi con i nomi del modulo del preventivo: prima "online con carta, direttamente a te, o tutti e due"
              sembravano due modi con altri nomi (prova alla cieca, docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md). */}
          <P>
            Nel preventivo scegli tu come farti pagare: con la carta sul sito, con un acconto con la carta e il resto direttamente a
            te, oppure direttamente a te. Puoi offrirne più di uno: il cliente sceglie tra quelli quando accetta.
          </P>
          {!onlinePayments ? (
            <XStack gap="3" padding="4" borderRadius="4" backgroundColor={brand.cianografiaVelo} alignItems="flex-start">
              <YStack flexShrink={0}>
                <Icon name="credit-card" size={20} color={brand.cianografiaScuro} strokeWidth={1.75} />
              </YStack>
              <Text fontSize={16} color={brand.grafite} flex={1} lineHeight="24px">
                Il pagamento online è in arrivo: per ora i clienti ti pagano direttamente. Qui sotto trovi come funzionerà.
              </Text>
            </XStack>
          ) : null}
        </YStack>

        {/* Tre righe in cima e i dettagli sotto (docs/CHANGELOG.md §349): la
            regola dell'utente è il minimo indispensabile prima. */}
        <YStack render="ul" margin={0} padding="4" gap="2" borderRadius={20} backgroundColor={brand.calce} borderWidth={1} borderColor={brand.filetto}>
          {SUMMARY.map((line) => (
            <XStack key={line} render="li" gap="2" alignItems="flex-start">
              <YStack paddingTop={3} flexShrink={0}>
                <Icon name="check" size={16} color={brand.cianografiaScuro} strokeWidth={2} />
              </YStack>
              <Text fontSize={16} color={brand.grafite} lineHeight="24px" flex={1}>
                {line}
              </Text>
            </XStack>
          ))}
        </YStack>

        <Block title="Pagamento online">
          <Point n={1} title="Acconto">
            Decidi tu quanto: da 1 a 100% del prezzo più basso del preventivo (20% se non lo cambi). Il cliente lo paga con carta
            quando accetta. Il saldo può essere online o diretto.
          </Point>
          <Point n={2} title="Saldo">
            Quando segni il lavoro come terminato indichi l&apos;importo finale e il cliente paga la differenza, online o direttamente a te secondo il
            modo scelto. Se l&apos;acconto supera l&apos;importo finale, la parte in più torna al cliente.
          </Point>
          {/* "Arriva subito" sembrava smentire "ricevi i soldi solo quando conferma", e "non lo teniamo noi. Lo
              sblocchiamo" si contraddiceva (lettura a freddo, docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md). */}
          <Point n={3} title="In attesa, poi il bonifico">
            Quello che il cliente paga online, anche l&apos;acconto, va sul conto Stripe a tuo nome, non lo teniamo noi, ma resta in attesa:
            non puoi ancora spostarlo sulla tua banca. Si sblocca quando il cliente conferma che il lavoro è terminato, oppure{" "}
            {ONLINE_RELEASE_DAYS} giorni dopo che l&apos;hai segnato come terminato, se non segnala problemi: allora parte il bonifico, che
            arriva sulla tua banca in {PAYOUT_BANK_DAYS}. Il cliente lo legge prima di pagare. Con una segnalazione aperta resta in attesa
            finché non si chiude.
          </Point>
          {/* La regola dei 7 giorni una volta sola: prima qui sotto c'era anche la nota della fascia di /per-professionisti,
              con le stesse parole (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md). */}
          <Point n={4} title="Costi" list={STRIPE_FEES}>
            Da quanto il cliente paga online tratteniamo il {ONLINE_APP_FEE_PERCENT}% più l&apos;IVA, cioè {onlineFeeWithVatPercentLabel()} in tutto: dentro ci sono anche i costi della carta e del bonifico. Ogni mese ti mandiamo la
            fattura delle trattenute: sono già tolte da quello che ricevi, non devi pagare nulla. Il cliente non paga costi in più.
          </Point>
          <FeeExample />
          {/* Il limite per i primi lavori non c'è più (docs/changelog/2026-12-03-perdite-a-stripe-senza-tetto.md). */}
          <Point n={5} id="limite" title="Nessun limite di importo">
            Online puoi chiedere qualsiasi importo, anche dai primi lavori, come con il pagamento diretto. Stripe controlla i
            pagamenti e il tuo conto e, se serve, ti chiede direttamente qualche documento in più.
          </Point>
          {/* Cosa succede all'acconto se il lavoro salta: prima la pagina non lo diceva (Luca, 20/12/2026). Stesse regole di
              `refundOnCancel` e `keepDepositOnLateCancel` (apps/api/src/job-payments/job-payments.service.ts). */}
          <Point n={6} id="annullato" title="Se il lavoro viene annullato">
            Se annulla il cliente, quello che ha pagato online gli torna per intero. L&apos;acconto resta a te solo se nel preventivo hai
            scelto di tenerlo e il cliente annulla tardi, con meno preavviso di quello scritto lì. Puoi tenere al massimo il 30% del
            prezzo. Se annulli tu, gli torna sempre tutto.
          </Point>
          <Point n={7} id="ripensamento" title="Il cliente può ripensarci per 14 giorni">
            Se hai la partita IVA, per legge il cliente ha 14 giorni da quando accetta per ripensarci. Prima dell&apos;inizio
            l&apos;acconto gli torna tutto. A lavoro iniziato ti paga la parte già fatta: scrivi tu quanto vale. Non vale per babysitter e trasporti con una data fissata.
          </Point>
          <P>
            Per offrire l&apos;acconto online attiva i pagamenti in Fisco e pagamenti, nella tua area: Stripe ti chiede i dati e
            il conto bancario su cui ricevere i bonifici.
          </P>
        </Block>

        <Block title="Pagamento diretto">
          <P>
            Il cliente ti paga in contanti, con bonifico o come vi accordate. Nessuna commissione.
          </P>
        </Block>

        <Block title="Domande frequenti">
          <YStack>
            {PAYMENT_FAQ.map((item) => (
              // "+" e "−" come nelle domande di /per-professionisti (`.pay-faq-item` in globals.css).
              <details key={item.question} className="pay-faq-item">
                <summary>{item.question}</summary>
                <Text render="p" margin={0} marginBottom="3" fontSize={16} color={brand.grafite70} lineHeight="24px">
                  {item.answer}
                </Text>
              </details>
            ))}
          </YStack>
        </Block>

        <Text fontSize={13} color={brand.grafite70}>
          Le regole complete sono nei{" "}
          <Link href="/termini" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
            Termini di servizio
          </Link>
          , al punto 5.
        </Text>

        {/* Chi ha letto fin qui può iscriversi senza tornare indietro
            (docs/changelog/2026-11-12-pagina-per-professionisti.md). */}
        <XStack gap="3" flexWrap="wrap" alignItems="center">
          <Link href={user?.isProfessional ? "/dashboard/fiscale" : "/registrati?ruolo=professionista"} style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">
              {user?.isProfessional ? "Vai a Fisco e pagamenti" : "Prova gratis"}
            </Button>
          </Link>
          <Link href="/per-professionisti" style={{ color: brand.cianografiaScuro, fontWeight: 700, textDecoration: "none", minHeight: 44, display: "inline-flex", alignItems: "center" }}>
            ← Torna alla pagina per i professionisti
          </Link>
        </XStack>
      </YStack>
    </YStack>
  );
}
