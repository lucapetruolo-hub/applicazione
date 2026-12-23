"use client";

import { getImageProps } from "next/image";
import Link from "next/link";
import { OnlinePaymentProNote } from "@/components/OnlinePaymentHow";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { Check } from "lucide-react";
import {
  PROFESSIONAL_CATEGORIES,
  SUBSCRIPTION_FEATURES,
  SUBSCRIPTION_TIERS,
  SAME_CLIENT_ONCE,
  formatEur,
  withVatEurCents,
  ONLINE_APP_FEE_PERCENT,
  onlineFeeWithVatPercentLabel,
  ONLINE_RELEASE_DAYS,
  faqByIds,
  faqWithMonths,
  type LaunchOffer,
  type SubscriptionTier,
} from "@professionisti/shared";
import { Button, ButtonArrow, Icon, Text, XStack, YStack, brand, radiusDoc, type IconName } from "@professionisti/ui";
import { MagneticButton } from "@/components/MagneticButton";
import { InviteWelcome } from "@/components/InviteWelcome";
import { GlowLights } from "@/components/GlowLights";
import { useAuth } from "@/lib/AuthContext";
import { useOnlinePayments } from "@/lib/onlinePayments";

/**
 * Pagina di presentazione per chi offre un servizio (docs/CHANGELOG.md §173,
 * richiesta dell'utente sul modello di Rover "Diventa un sitter" e
 * MioDottore per specialisti). La registrazione vera è in
 * /registrati?ruolo=professionista. Niente testimonianze né numeri finché
 * non ce ne sono di veri.
 *
 * Aspetto ispirato a efferd.com (docs/CHANGELOG.md §175, richiesta
 * dell'utente): pagina incorniciata da linee sottili, titolo centrato a due
 * toni, celle a mosaico separate da filetti (sfondo della griglia = colore
 * della linea, `gap={1}`), domande frequenti su due colonne e invito finale
 * semplice con due pulsanti. Colori e caratteri restano quelli del sito.
 *
 * Prezzi: abbonamento unico a livelli (CLAUDE.md §6, docs/CHANGELOG.md
 * §161). Tutte le funzioni in ogni livello; cambia solo quanti lavori
 * accettati al mese sono compresi. La scelta del livello si fa da
 * /dashboard/abbonamento, qui solo l'invito a iscriversi. Il mese gratuito
 * non viene annunciato come tale (decisione dell'utente, §162): il livello
 * Base mostra il prezzo barrato e "Gratuito", con la sola condizione in
 * piccolo. La cella evidenziata è quella che l'utente tocca, non una fissa
 * (§174).
 */

/** Colore dei filetti della griglia. */
const LINE = "rgba(27, 26, 24,0.12)";
const MAX_WIDTH = 1160;

export function PerProfessionistiContent({ founders = null }: { founders?: LaunchOffer | null }) {
  const { user } = useAuth();
  const ctaHref = user?.isProfessional ? "/dashboard/abbonamento" : "/registrati?ruolo=professionista";
  const ctaLabel = user?.isProfessional ? "Vai al tuo abbonamento" : "Prova gratis";

  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent">
      {/* Prima come si trovano i clienti, poi come si viene pagati
          (docs/changelog/2026-11-12-pagina-per-professionisti.md). */}
      <ProHero ctaHref={ctaHref} ctaLabel={ctaLabel} offerMonths={founders?.offerMonths ?? null} />
      <ProPhoto />
      <ProBenefits />
      <ProSteps />
      <ProOnlinePayment />
      <ProNoCostPerContact />
      <ProPricing isProfessional={Boolean(user?.isProfessional)} founders={founders} />
      <ProFreeSpreadsheet />
      <ProFaq offerMonths={founders?.offerMonths ?? null} />
      <ProFinalCta ctaHref={ctaHref} ctaLabel={ctaLabel} offerMonths={founders?.offerMonths ?? null} />
    </YStack>
  );
}

/**
 * Fascia a tutta larghezza con filetto in alto e, da tablet in su, cornice
 * verticale ai lati del contenuto (le linee lunghe di efferd).
 */
function Band({ children, id, last }: { children: ReactNode; id?: string; last?: boolean }) {
  return (
    <div
      id={id}
      style={{
        width: "100%",
        display: "flex",
        justifyContent: "center",
        scrollMarginTop: 80,
        borderTop: `1px solid ${LINE}`,
        borderBottom: last ? `1px solid ${LINE}` : undefined,
      }}
    >
      <YStack width="100%" maxWidth={MAX_WIDTH} borderColor={LINE} borderLeftWidth="gtSm:1px" borderRightWidth="gtSm:1px">
        {children}
      </YStack>
    </div>
  );
}

/**
 * Griglia di celle separate da filetti (`.pro-grid` in globals.css). Celle
 * trasparenti: prima lo sfondo della griglia era la linea e le celle erano
 * crema pieno, e scorrendo lo sfondo del sito sembrava interrompersi a ogni
 * sezione (richiesta di Luca, docs/changelog/2026-11-12-pagina-per-professionisti.md).
 */
function Grid({ children }: { children: ReactNode }) {
  return <div className="pro-grid">{children}</div>;
}

function Cell({ children, flex = 1 }: { children: ReactNode; flex?: number }) {
  return (
    <YStack flex={flex} flexBasis="gtSm:0px" padding="5 gtMd:6" gap="2">
      {children}
    </YStack>
  );
}

function CellTitle({ children }: { children: ReactNode }) {
  return (
    <Text fontFamily="heading" fontWeight="700" fontSize="6" color={brand.grafite}>
      {children}
    </Text>
  );
}

function CellText({ children }: { children: ReactNode }) {
  return (
    <Text color={brand.grafite70} lineHeight="22px">
      {children}
    </Text>
  );
}

function SectionTitle({ children, lead }: { children: ReactNode; lead?: string }) {
  return (
    <YStack paddingHorizontal="5 gtMd:6" paddingVertical="7 gtMd:9" gap="2">
      <Text
        render="h2"
        fontFamily="heading"
        fontWeight="700"
        fontSize="34px gtSm:46px"
        lineHeight="38px gtSm:50px"
        letterSpacing={-0.5}
        color={brand.inchiostro}
      >
        {children}
      </Text>
      {lead ? (
        <Text color={brand.grafite70} fontSize="5" lineHeight="26px" maxWidth={620}>
          {lead}
        </Text>
      ) : null}
    </YStack>
  );
}

/** Titolo centrato a due toni con alone verde, pillola sopra e due pulsanti. */
/**
 * Tre punti sotto i pulsanti, già nel primo schermo
 * (docs/changelog/2026-11-12-pagina-per-professionisti.md): niente costo per
 * contatto (i siti simili fanno pagare ogni richiesta), il prezzo vero dopo i
 * mesi gratis, nessun vincolo.
 */
const CARD_NOTE = "Serve una carta, nessun addebito nei mesi gratis";

function heroPoints(offerMonths: number | null): string[] {
  const base = SUBSCRIPTION_TIERS.find((tier) => tier.tier === "BASE");
  // Con il totale IVA inclusa (decisione di Luca del 26/11/2026, docs/changelog/2026-11-26-recesso-abbonamento.md).
  const price = base ? `${formatEur(base.priceEurCents)} + IVA al mese (${formatEur(withVatEurCents(base.priceEurCents))} IVA inclusa)` : null;
  const months = offerMonths === 1 ? "1 mese gratis" : `${offerMonths} mesi gratis`;
  return [
    "Nessun costo per contatto",
    ...(price ? [offerMonths ? `${months}, poi ${price}` : `Da ${price}`] : []),
    // Prova gratuita con carta: si dice subito, accanto a "gratis" (ispezione del 2/12/2026, docs/changelog/2026-12-02-recesso-54-bis.md).
    ...(offerMonths ? [CARD_NOTE] : []),
    "Annulli quando vuoi",
  ];
}

function ProHero({ ctaHref, ctaLabel, offerMonths }: { ctaHref: string; ctaLabel: string; offerMonths: number | null }) {
  return (
    <Band>
      <div
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {/* Sfumatura che la pagina aveva già (scelta dell'utente), ora con le
            luci che si muovono piano come nella home (docs/CHANGELOG.md §306). */}
        {/* Sfumata su tutti i lati e con i colori del velo: prima finiva netta
            ai lati, con la grana e i colori della vecchia palette
            (docs/changelog/2026-11-19-sfondo-attesa-ricerca.md). */}
        <GlowLights tone="chiaro" pressBoost className="glow-lights--sfumato glow-lights--velo" />
        <YStack position="relative" width="100%" maxWidth={760} alignItems="center" gap="4" paddingHorizontal="4" paddingVertical="10 gtMd:120px">
          <XStack borderWidth={1} borderColor={LINE} borderRadius={999} backgroundColor={brand.calce} overflow="hidden" alignItems="center">
            <Text fontSize={13} color={brand.grafite} paddingHorizontal="3" paddingVertical={6}>
              Con o senza partita IVA
            </Text>
            <Link href="#prezzi" style={{ textDecoration: "none", borderLeft: `1px solid ${LINE}` }}>
              <XStack alignItems="center" gap="1" paddingHorizontal="3" paddingVertical={6} backgroundColor={`hover:${brand.cianografiaVelo}`}>
                <Text fontSize={13} color={brand.cianografiaScuro} fontWeight="600">
                  Vedi i prezzi
                </Text>
                <Icon name="chevron-right" size={14} color={brand.cianografiaScuro} strokeWidth={2} />
              </XStack>
            </Link>
          </XStack>

          <Text
            render="h1"
            fontFamily="heading"
            fontWeight="700"
            fontSize="38px gtSm:54px"
            lineHeight="42px gtSm:56px"
            letterSpacing={-0.8}
            textAlign="center"
            color={brand.inchiostro}
            // Righe bilanciate: senza, da computer "zona." restava da sola sulla seconda riga.
            style={{ textWrap: "balance" }}
          >
            Trova nuovi clienti nella tua zona.
          </Text>

          <Text fontSize="6" lineHeight="28px" color={brand.grafite70} textAlign="center" maxWidth={560}>
            Richieste di lavoro vicino a te, preventivi chiari, agenda e recensioni. Tutto in un posto.
          </Text>

          <XStack gap="3" flexWrap="wrap" justifyContent="center" marginTop="2">
            <Link href="#come-funziona" style={{ textDecoration: "none" }}>
              <Button tabIndex={-1} variant="secondary">Come funziona</Button>
            </Link>
            <Link href={ctaHref} data-glow-boost style={{ textDecoration: "none" }}>
              <MagneticButton>
                <Button variant="primary">{ctaLabel}</Button>
              </MagneticButton>
            </Link>
          </XStack>

          <XStack render="ul" margin={0} padding={0} gap="2 gtSm:4" flexWrap="wrap" justifyContent="center" flexDirection="column gtSm:row" alignItems="flex-start gtSm:center" style={{ listStyle: "none" }}>
            {heroPoints(offerMonths).map((point) => (
              <XStack key={point} render="li" gap="2" alignItems="center">
                <Check size={16} strokeWidth={2.25} color={brand.cianografiaScuro} aria-hidden style={{ flexShrink: 0 }} />
                <Text fontSize={15} color={brand.grafite}>
                  {point}
                </Text>
              </XStack>
            ))}
          </XStack>
          <InviteWelcome />
        </YStack>
      </div>
    </Band>
  );
}

/**
 * Una schermata vera dell'agenda al posto della foto del lampadario
 * (spunti da miodottore, scelta di Luca,
 * docs/changelog/2026-11-08-trasparenza-chiara-prezzi-in-arrivo.md): chi
 * valuta l'abbonamento vede subito lo strumento che usa ogni giorno. Nomi e
 * appuntamenti sono d'esempio.
 */
const AGENDA_ALT = "L'agenda del professionista: gli appuntamenti del giorno e le ore libere";
const { props: AGENDA_DESKTOP } = getImageProps({
  src: "/page-photos/per-professionisti-agenda.webp",
  alt: AGENDA_ALT,
  width: 1600,
  height: 800,
  priority: true,
  sizes: "(max-width: 1200px) 100vw, 1100px",
});
const {
  props: { srcSet: agendaPhoneSrcSet },
} = getImageProps({
  src: "/page-photos/per-professionisti-agenda-telefono.webp",
  alt: AGENDA_ALT,
  width: 780,
  height: 975,
  sizes: "100vw",
});
const AGENDA_PHONE = { srcSet: agendaPhoneSrcSet };

function ProPhoto() {
  // Richiesta subito in testa alla pagina, prima del JavaScript: la schermata
  // giusta per telefono o computer (collaudo 08/11 E8-03).
  preload(AGENDA_DESKTOP.src, { as: "image", imageSrcSet: AGENDA_PHONE.srcSet, imageSizes: "100vw", fetchPriority: "high", media: "(max-width: 660px)" });
  preload(AGENDA_DESKTOP.src, { as: "image", imageSrcSet: AGENDA_DESKTOP.srcSet, imageSizes: AGENDA_DESKTOP.sizes, fetchPriority: "high", media: "(min-width: 661px)" });
  return (
    <Band>
      <YStack padding="3 gtSm:4">
        <div className="pro-product" style={{ borderRadius: radiusDoc, backgroundColor: brand.cianografia }}>
          {/* Due schermate: la settimana sul computer, la giornata sul telefono
              (docs/changelog/2026-11-08-trasparenza-chiara-prezzi-in-arrivo.md). */}
          <picture className="pro-product-shot">
            <source media="(max-width: 660px)" srcSet={AGENDA_PHONE.srcSet} />
            {/* È l'elemento più grande del primo schermo (LCP): `priority` di
                getImageProps non scrive fetchpriority, qui lo si chiede a mano
                (collaudo 08/11 E8-03). */}
            {/* eslint-disable-next-line jsx-a11y/alt-text -- props (alt compreso) da getImageProps */}
            <img {...AGENDA_DESKTOP} fetchPriority="high" loading="eager" />
          </picture>
        </div>
      </YStack>
    </Band>
  );
}

const PAYMENT_STEPS: { title: string; text: string }[] = [
  // "Del prezzo minimo": con un prezzo da-a l'acconto si calcola sul minimo (Termini, punto 5).
  { title: "Scegli tu l'acconto", text: "Dall'1 al 100% del prezzo del preventivo (del prezzo più basso, se scrivi un prezzo da-a)." },
  // "Con l'acconto online": senza, con il pagamento diretto, il lavoro si fissa all'accettazione (docs/changelog/2026-11-08-prova-persone-simulate.md).
  { title: "Con l'acconto, il lavoro si fissa quando paga", text: "Il cliente paga con carta quando accetta il preventivo." },
  // Mai "alla conferma" da solo: chi non conosce il sito lo leggeva "quando il cliente accetta"
  // (lettura a freddo del 17/12/2026, docs/changelog/2026-12-17-scritte-pagamenti-chiare.md).
  // "A lavoro terminato" era letto "appena finisco", come il titolo della fascia (Luca, 20/12/2026,
  // docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
  // La regola intera dei 7 giorni sta già nella nota della stessa fascia: qui era riscritta parola per parola. Resta in
  // breve, senza rimandi ("in questo riquadro" si leggeva come il riquadro del passo) (prova alla cieca e
  // Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
  { title: "Ricevi i soldi quando il cliente conferma", text: `Se non conferma, li ricevi ${ONLINE_RELEASE_DAYS} giorni dopo che hai segnato il lavoro come terminato, se non segnala problemi.` },
];

/**
 * Il pagamento online come vantaggio in cima (decisione dell'utente,
 * docs/CHANGELOG.md §361), detto in modo esatto: il cliente paga prima, ma i
 * soldi restano bloccati e il bonifico parte dopo la conferma. Mai "ricevi i
 * soldi prima". Si vede solo con i pagamenti online attivi (§170). Il titolo
 * dice anche quando arrivano: "Il cliente paga l'acconto prima. Tu lavori
 * tranquillo." faceva credere di incassare l'acconto prima di cominciare
 * (docs/changelog/2026-12-17-scritte-pagamenti-chiare.md).
 */
function ProOnlinePayment() {
  const onlinePayments = useOnlinePayments();
  if (!onlinePayments) return null;
  return (
    <Band>
      <YStack gap="6" paddingTop="7 gtMd:8" paddingRight="5 gtMd:8" paddingBottom="7 gtMd:8" paddingLeft="5 gtMd:8" flexDirection="gtSm:row" alignItems="gtSm:center">
        <YStack gap="3" flex="gtSm:1" flexBasis="gtSm:0px" minWidth="gtSm:0px">
          {/* Verde più scuro: sul pesca della banda il verde scuro di sempre si fermava a 4,3:1 (collaudo L-09). */}
          <Text fontSize={13} fontWeight="700" letterSpacing={0.6} textTransform="uppercase" color="#145555">
            Pagamento online
          </Text>
          <Text
            render="h2"
            fontFamily="heading"
            fontWeight="700"
            fontSize="30px gtSm:38px"
            lineHeight="34px gtSm:42px"
            letterSpacing={-0.5}
            color={brand.inchiostro}
          >
            {/* "A lavoro terminato" era letto "appena finisco" da due lettori su due (Luca, 20/12/2026,
                docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md). */}
            Il cliente paga l&apos;acconto quando accetta. Tu lo ricevi quando conferma che è terminato.
          </Text>
          <Text color={brand.grafite70} fontSize="5" lineHeight="26px">
            Se chiedi l&apos;acconto online, il lavoro è fissato solo dopo che il cliente ha pagato. I soldi non ti arrivano prima di cominciare e nemmeno appena finisci.
          </Text>
          {/* La regola dei 7 giorni una volta sola, nella nota qui sotto: prima era scritta due volte di fila
              (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md). */}
          {/* docs/changelog/2026-12-17-pagamento-protetto.md */}
          <OnlinePaymentProNote fontSize={16} />
          <Text color={brand.grafite70} fontSize={15} lineHeight="22px">
            {ONLINE_APP_FEE_PERCENT}% + IVA ({onlineFeeWithVatPercentLabel()} in tutto) solo sui pagamenti online, costi della carta e del bonifico compresi. Il pagamento diretto resta gratis.{" "}
            <Link href="/per-professionisti/pagamenti" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
              Scopri di più
            </Link>
          </Text>
        </YStack>
        <YStack render="ol" margin={0} padding={0} gap="3" flex="gtSm:1" flexBasis="gtSm:0px" minWidth="gtSm:0px">
          {PAYMENT_STEPS.map((step, index) => (
            <XStack
              render="li"
              key={step.title}
              gap="3"
              alignItems="flex-start"
              backgroundColor={brand.calce}
              borderWidth={1}
              borderColor={LINE}
              borderRadius={20}
              padding="4"
            >
              <XStack width={32} height={32} borderRadius={999} backgroundColor={brand.cianografiaVelo} alignItems="center" justifyContent="center" flexShrink={0}>
                <Text fontWeight="700" color={brand.cianografiaScuro}>
                  {index + 1}
                </Text>
              </XStack>
              <YStack flex={1} minWidth={0} gap={2}>
                <Text fontWeight="700" color={brand.grafite}>
                  {step.title}
                </Text>
                <Text color={brand.grafite70} lineHeight="22px">
                  {step.text}
                </Text>
              </YStack>
            </XStack>
          ))}
        </YStack>
      </YStack>
    </Band>
  );
}

/** Riquadro bianco con bordo sottile per le piccole illustrazioni delle celle. */
function Panel({ children }: { children: ReactNode }) {
  return (
    <YStack marginTop="4" backgroundColor={brand.calce} borderWidth={1} borderColor={LINE} borderRadius={20} padding="3" gap="2">
      {children}
    </YStack>
  );
}

/**
 * Mini-esempi veri al posto delle righe grigie finte (docs/CHANGELOG.md §349):
 * sembravano contenuti non caricati.
 */
const AGENDA_EXAMPLE: { time: string; job: string; note: string; strong: boolean }[] = [
  { time: "Gio 9:00", job: "Rubinetto cucina", note: "promemoria inviato", strong: true },
  { time: "Gio 14:30", job: "Scarico doccia", note: "a domicilio", strong: false },
  { time: "Ven 10:00", job: "Caldaia", note: "nuovo appuntamento", strong: false },
];

function MiniLine({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return (
    <Text fontSize={13} lineHeight="18px" color={strong ? brand.grafite : brand.grafite70} fontWeight={strong ? "600" : "400"} numberOfLines={1}>
      {children}
    </Text>
  );
}

function ProBenefits() {
  return (
    <Band>
      <SectionTitle lead="Trovi lavori, mandi preventivi e tieni l'agenda: tutto nell'abbonamento, senza programmi a parte.">
        Tutto quello che serve al tuo lavoro
      </SectionTitle>
      <Grid>
        <Cell flex={2}>
          <CellTitle>Lavori vicino a te</CellTitle>
          <CellText>Ti arrivano le richieste dei clienti della tua zona, con foto e descrizione del lavoro.</CellText>
          <XStack marginTop="4" gap="2" flexWrap="wrap">
            {PROFESSIONAL_CATEGORIES.slice(0, 8).map((category) => (
              <XStack
                key={category.slug}
                alignItems="center"
                gap="2"
                paddingHorizontal="3"
                paddingVertical={6}
                borderRadius={999}
                borderWidth={1}
                borderColor={LINE}
                backgroundColor={brand.calce}
              >
                <Icon name={category.icon as IconName} size={14} color={brand.cianografiaScuro} strokeWidth={1.75} />
                <Text fontSize={13} color={brand.grafite}>
                  {category.label}
                </Text>
              </XStack>
            ))}
          </XStack>
        </Cell>
        <Cell>
          <CellTitle>Agenda e promemoria</CellTitle>
          <CellText>Gli appuntamenti si prenotano dalla tua agenda e il cliente riceve un promemoria prima.</CellText>
          <Panel>
            {AGENDA_EXAMPLE.map((item) => (
              <XStack key={item.time} alignItems="center" gap="2">
                <Icon name="clock" size={14} color={item.strong ? brand.cianografiaScuro : brand.grafite70} strokeWidth={1.75} />
                <YStack flex={1} minWidth={0}>
                  <MiniLine strong={item.strong}>
                    {item.time} · {item.job} · {item.note}
                  </MiniLine>
                </YStack>
              </XStack>
            ))}
          </Panel>
        </Cell>
        <Cell>
          <CellTitle>Recensioni vere</CellTitle>
          <CellText>Solo chi ha fatto un lavoro con te può recensirti: la tua reputazione vale di più.</CellText>
          <Panel>
            <XStack gap="1">
              {[0, 1, 2, 3, 4].map((star) => (
                <Icon key={star} name="star" size={16} color={brand.ottone} fill={brand.ottone} strokeWidth={1.5} />
              ))}
            </XStack>
            <MiniLine strong>«Puntuale e pulito, lo richiamerò.»</MiniLine>
            {/* "Esempio": non deve sembrare una recensione vera (niente testimonianze finché non ce ne sono). */}
            <MiniLine>Esempio · Lavoro fatto tramite il sito</MiniLine>
          </Panel>
        </Cell>
      </Grid>
    </Band>
  );
}

const STEPS: { title: string; text: string; icon: IconName }[] = [
  { title: "Crea il tuo profilo", text: "Scegli il mestiere, la zona in cui lavori e le prestazioni che offri.", icon: "user-round" },
  { title: "Ricevi le richieste", text: "Ti avvisiamo quando un cliente vicino a te cerca qualcuno come te.", icon: "bell-ring" },
  { title: "Manda il preventivo", text: "Manodopera, materiali e tempi separati: il cliente sa cosa sta scegliendo.", icon: "receipt-text" },
  {
    title: "Lavora e fatti recensire",
    text: "Quando il cliente accetta vedi i suoi contatti; a lavoro finito può lasciarti una recensione.",
    icon: "star",
  },
];

function ProSteps() {
  return (
    <Band id="come-funziona">
      <SectionTitle>Come funziona</SectionTitle>
      <Grid>
        {STEPS.map((step, index) => (
          <Cell key={step.title}>
            <XStack alignItems="center" justifyContent="space-between" marginBottom="3">
              <Text fontFamily="heading" fontWeight="700" fontSize="7" color={brand.cianografiaScuro}>
                {String(index + 1).padStart(2, "0")}
              </Text>
              <XStack
                width={36}
                height={36}
                borderRadius={999}
                borderWidth={1}
                borderColor={LINE}
                backgroundColor={brand.calce}
                alignItems="center"
                justifyContent="center"
              >
                <Icon name={step.icon} size={16} color={brand.grafite} strokeWidth={1.75} />
              </XStack>
            </XStack>
            <CellTitle>{step.title}</CellTitle>
            <CellText>{step.text}</CellText>
          </Cell>
        ))}
      </Grid>
    </Band>
  );
}

/**
 * "Non paghi per rispondere", subito prima dei prezzi
 * (docs/changelog/2026-12-16-imparato-dai-siti-simili.md): è la differenza più
 * grande con i siti a contatti a pagamento, e nel primo schermo era solo una
 * voce di elenco. Nessun sito nominato; la trattenuta sui pagamenti online è
 * detta nella stessa fascia, perché "non paghi" non lasci fuori un costo vero.
 */
const NO_COST_POINTS: { title: string; text: string; icon: IconName }[] = [
  { title: "Niente crediti", text: "Non compri pacchetti di crediti e non paghi per vedere una richiesta.", icon: "coins" },
  {
    title: "Niente contatti a pagamento",
    text: "Mandare un preventivo non costa nulla. Nel tuo livello contano solo i lavori che il cliente accetta.",
    icon: "message-circle",
  },
  { title: "Disdici online", text: "Annulli dalla pagina Abbonamento quando vuoi, senza telefonate e senza durata minima.", icon: "rotate-ccw" },
];

function ProNoCostPerContact() {
  const onlinePayments = useOnlinePayments();
  return (
    <Band id="nessun-costo-per-contatto">
      <SectionTitle
        lead={
          onlinePayments
            ? `Paghi l'abbonamento e, solo se incassi online, la trattenuta del ${ONLINE_APP_FEE_PERCENT}% + IVA. Nient'altro.`
            : "Paghi l'abbonamento. Nient'altro."
        }
      >
        Non paghi per rispondere
      </SectionTitle>
      <Grid>
        {NO_COST_POINTS.map((point) => (
          <Cell key={point.title}>
            <XStack
              width={36}
              height={36}
              borderRadius={999}
              borderWidth={1}
              borderColor={LINE}
              backgroundColor={brand.calce}
              alignItems="center"
              justifyContent="center"
              marginBottom="3"
            >
              <Icon name={point.icon} size={16} color={brand.grafite} strokeWidth={1.75} />
            </XStack>
            <CellTitle>{point.title}</CellTitle>
            <CellText>{point.text}</CellText>
          </Cell>
        ))}
      </Grid>
    </Band>
  );
}

/** A chi serve ogni livello, una riga sotto il nome. */
const TIER_FOR: Record<SubscriptionTier, string> = {
  BASE: "Per iniziare",
  PLUS: "Per chi lavora tutte le settimane",
  PRO: "Tutti i clienti che arrivano",
};

/**
 * Un pulsante per livello, dentro la sua scheda (docs/CHANGELOG.md §349): prima
 * si sceglieva la scheda e sotto restava un "Scegli un livello" spento, che
 * diceva "non puoi andare avanti". Porta al pagamento del livello (§177): un
 * professionista già iscritto va dritto in Abbonamento, gli altri si
 * iscrivono e poi ci arrivano (`?livello=`).
 *
 * Prezzi + IVA con l'IVA compresa in piccolo (decisioni dell'utente del
 * 26/10/2026, §361). Per ora solo mensile e mesi gratis dell'offerta attiva
 * (decisioni di Luca del 29/10/2026, docs/changelog/2026-10-29-offerta-mesi-gratis.md).
 */
/**
 * Vantaggi di ogni livello in elenco con la spunta. Su Plus e Pro lo stesso
 * cliente conta una volta (§362): su Pro non c'è limite, quindi si dice solo
 * su Plus, con parole che spiegano cosa vuol dire (richiesta di Luca del 2/11/2026).
 */
function tierPerks(tier: (typeof SUBSCRIPTION_TIERS)[number]): string[] {
  if (tier.monthlyAcceptedJobs === null) return ["Lavori senza limite"];
  const jobs = `${tier.monthlyAcceptedJobs} lavori accettati al mese`;
  return tier.tier === "PLUS" ? [jobs, SAME_CLIENT_ONCE] : [jobs];
}

/**
 * Banda verde dell'offerta di lancio (§363, anteprima approvata da Luca):
 * "GRATIS PER 3 MESI" ben in vista, mai il conto alla rovescia. Niente più
 * "per i primi 100" né il riquadro "100 posti": i mesi gratis valgono per
 * tutti e un'offerta detta limitata quando non lo è è una pratica sempre
 * vietata (Codice del consumo, art. 23 lett. g; decisione di Luca del
 * 9/12/2026, docs/changelog/2026-12-09-offerta-per-chi-si-iscrive-ora.md).
 */
function FounderBand({ months }: { months: number }) {
  return (
    <XStack
      width="100%"
      backgroundColor={brand.cianografiaPieno}
      paddingHorizontal="5 gtMd:6"
      paddingVertical="4 gtMd:5"
      gap="4"
      alignItems="center"
      justifyContent="space-between"
    >
      <YStack flex={1} gap="1">
        {/* Righe bilanciate: sul telefono "MESI" restava da solo sotto "GRATIS PER 3". */}
        <Text render="p" margin={0} fontFamily="heading" fontWeight="800" fontSize="24px gtSm:40px" lineHeight="28px gtSm:44px" letterSpacing={-0.5} color="white" style={{ textWrap: "balance" }}>
          {months === 1 ? "GRATIS PER 1 MESE" : `GRATIS PER ${months} MESI`}
        </Text>
        <Text color="white" fontSize={15} lineHeight="21px">
          Per chi si iscrive ora. {CARD_NOTE}; poi Base a {formatEur(SUBSCRIPTION_TIERS.find((tier) => tier.tier === "BASE")?.priceEurCents ?? 0)} + IVA al mese, in
          automatico se non annulli.
        </Text>
      </YStack>
    </XStack>
  );
}

function ProPricing({ isProfessional, founders }: { isProfessional: boolean; founders: LaunchOffer | null }) {
  // Mesi gratis dell'offerta attiva, per tutti, e la banda verde finché l'offerta c'è
  // (non più legata ai "primi 100": docs/changelog/2026-12-09-offerta-per-chi-si-iscrive-ora.md).
  const offerMonths = founders?.offerMonths ?? null;
  return (
    <Band id="prezzi">
      <YStack paddingHorizontal="5 gtMd:6" paddingVertical="7 gtMd:9" gap="4">
        <YStack gap="2">
          <Text
            render="h2"
            fontFamily="heading"
            fontWeight="700"
            fontSize="34px gtSm:46px"
            lineHeight="38px gtSm:50px"
            letterSpacing={-0.5}
            color={brand.inchiostro}
          >
            Un solo abbonamento, tutte le funzioni
          </Text>
          <Text color={brand.grafite70} fontSize="5" lineHeight="26px" maxWidth={620}>
            I livelli cambiano solo per quanti lavori accettati al mese sono compresi.
          </Text>
        </YStack>
      </YStack>
      {offerMonths ? <FounderBand months={offerMonths} /> : null}
      <Grid>
        {SUBSCRIPTION_TIERS.map((tier) => {
          const welcome = tier.tier === "BASE";
          const monthlyShown = tier.priceEurCents;
          const periodPrice = tier.priceEurCents;
          const per = "al mese";
          const href = isProfessional ? `/dashboard/abbonamento?livello=${tier.tier}` : `/registrati?ruolo=professionista&livello=${tier.tier}`;
          const free = welcome && offerMonths !== null;
          const label = free && !isProfessional ? "Inizia gratis" : `Scegli ${tier.label}`;
          return (
            // Tutta la casella porta dove porta il pulsante (`.pro-tier`, link
            // allargato con ::after; docs/changelog/2026-11-12-pagina-per-professionisti.md).
            <YStack
              key={tier.tier}
              className={tier.tier === "PLUS" ? "pro-tier pro-tier--consigliato" : "pro-tier"}
              position="relative"
              flex={1}
              flexBasis="gtSm:0px"
              // Tre caselle uguali, trasparenti sullo sfondo del sito: con il fondo bianco
              // e la riga verde solo sul Base sembrava già scelto (Luca, 13/11/2026,
              // docs/changelog/2026-11-13-preventivo-esempio-colori.md). Il Base si
              // distingue già per "Gratis" e "Offerta di lancio", il Plus per "Consigliato".
              backgroundColor="transparent"
              padding="5 gtMd:6"
              gap="3"
            >
              <YStack gap={2}>
                <XStack alignItems="center" gap="2" flexWrap="wrap">
                  <Text render="h3" margin={0} fontFamily="heading" fontWeight="700" fontSize="7" color={brand.inchiostro}>
                    {tier.label}
                  </Text>
                  {free ? (
                    // Verde, non rosso: nel sito il rosso vuol dire urgenza o errore (§349).
                    <Text
                      fontSize={13}
                      fontWeight="700"
                      color={brand.cianografiaScuro}
                      backgroundColor={brand.cianografiaVelo}
                      paddingHorizontal="2"
                      paddingVertical={2}
                      borderRadius="10"
                    >
                      Offerta di lancio
                    </Text>
                  ) : null}
                  {tier.tier === "PLUS" ? (
                    // Aiuta chi non sa quale scegliere (richiesta di Luca del 2/11/2026): verde pieno, distinto dall'offerta del Base.
                    <Text
                      fontSize={13}
                      fontWeight="700"
                      color="white"
                      backgroundColor={brand.cianografiaPieno}
                      paddingHorizontal="2"
                      paddingVertical={2}
                      borderRadius="10"
                    >
                      Consigliato
                    </Text>
                  ) : null}
                </XStack>
                <Text color={brand.grafite70} fontSize={15}>
                  {TIER_FOR[tier.tier]}
                </Text>
              </YStack>
              {free ? (
                <YStack gap="1">
                  <XStack alignItems="baseline" gap="2" flexWrap="wrap">
                    <Text fontFamily="heading" fontSize="7" color={brand.grafite70} textDecorationLine="line-through">
                      {formatEur(monthlyShown)}
                    </Text>
                    <Text fontFamily="heading" fontWeight="800" fontSize="9" color={brand.cianografiaScuro}>
                      Gratis
                    </Text>
                    <Text color={brand.grafite70}>{offerMonths === 1 ? "per 1 mese" : `per ${offerMonths} mesi`}</Text>
                  </XStack>
                  <Text color={brand.grafite70} fontSize={13}>
                    poi {formatEur(periodPrice)} {per} + IVA ({formatEur(withVatEurCents(periodPrice))} IVA inclusa), in automatico. {CARD_NOTE}.
                  </Text>
                </YStack>
              ) : (
                <YStack gap="1">
                  <XStack alignItems="baseline" gap="2" flexWrap="wrap">
                    <Text fontFamily="heading" fontWeight="700" fontSize="9" color={brand.grafite}>
                      {formatEur(monthlyShown)}
                    </Text>
                    <Text color={brand.grafite70}>al mese + IVA</Text>
                  </XStack>
                  <Text color={brand.grafite70} fontSize={13}>
                    IVA inclusa: {formatEur(withVatEurCents(periodPrice))} {per}
                  </Text>
                </YStack>
              )}
              {/* Cosa dà il livello, con la spunta come "Compreso in ogni livello": su Plus si vede subito cosa c'è in più rispetto a Base. */}
              <YStack render="ul" margin={0} padding={0} gap="2" style={{ listStyle: "none" }}>
                {tierPerks(tier).map((perk) => (
                  <XStack key={perk} render="li" gap="2" alignItems="flex-start">
                    <Check size={18} strokeWidth={2.25} color={brand.cianografiaScuro} aria-hidden style={{ flexShrink: 0, marginTop: 3 }} />
                    <Text flex={1} fontWeight="700" color={brand.cianografiaScuro}>
                      {perk}
                    </Text>
                  </XStack>
                ))}
              </YStack>
              <YStack flex={1} />
              <Link href={href} className="pro-tier-link" style={{ textDecoration: "none" }} aria-label={`${label}${isProfessional ? "" : ": iscriviti come professionista"}`}>
                <Button tabIndex={-1} variant="acquisto" width="100%">
                  <XStack alignItems="center" gap="2">
                    <Text color="white" fontFamily="body" fontWeight="600">
                      {label}
                    </Text>
                    <ButtonArrow tone="red" />
                  </XStack>
                </Button>
              </Link>
            </YStack>
          );
        })}
      </Grid>
      <YStack borderTopWidth={1} borderColor={LINE} padding="5 gtMd:6" gap="3">
        <CellTitle>Compreso in ogni livello</CellTitle>
        {/* Due colonne da computer con una griglia semplice: con le classi di
            Tamagui restava una colonna sola e, da 13 righe, mezza pagina vuota
            (docs/changelog/2026-11-19-whatsapp-nelle-scritte.md). */}
        {/* In vista le prime 5, le altre a un tocco (Luca 23/12/2026, "meno parole" scelta 2,
            docs/changelog/2026-12-23-meno-parole-sul-sito.md): restano nella pagina, anche per Google. */}
        <div className="pro-features">
          {SUBSCRIPTION_FEATURES.slice(0, FEATURES_IN_VIEW).map((feature) => (
            <FeatureLine key={feature} feature={feature} />
          ))}
        </div>
        <details className="pro-features-more">
          <summary>Tutte le funzioni ({SUBSCRIPTION_FEATURES.length})</summary>
          <div className="pro-features">
            {SUBSCRIPTION_FEATURES.slice(FEATURES_IN_VIEW).map((feature) => (
              <FeatureLine key={feature} feature={feature} />
            ))}
          </div>
        </details>
      </YStack>
      <YStack borderTopWidth={1} borderColor={LINE} padding="4" alignItems="center" gap="1">
        <Text fontSize={15} color={brand.grafite70} textAlign="center">
          Nessun vincolo, annulli quando vuoi. Prezzi IVA esclusa: l&apos;IVA del 22% si aggiunge in fattura.
        </Text>
        <Text fontSize={15} color={brand.grafite70} textAlign="center">
          {isProfessional ? "Poi confermi il livello e il pagamento." : "Ti iscrivi, poi confermi il livello e il pagamento."}
        </Text>
      </YStack>
    </Band>
  );
}

const FEATURES_IN_VIEW = 5;

function FeatureLine({ feature }: { feature: string }) {
  return (
    <XStack gap="2" alignItems="flex-start">
      {/* flexShrink 0: sul telefono, nelle righe che vanno a capo, la spunta si rimpiccioliva. */}
      <Check size={16} strokeWidth={2} color={brand.cianografiaScuro} aria-hidden style={{ flexShrink: 0, marginTop: 3 }} />
      <Text color={brand.grafite70} flex={1}>
        {feature}
      </Text>
    </XStack>
  );
}

/**
 * Excel gratuito "Entrate e uscite" (docs/changelog/2026-11-19-entrate-e-uscite.md,
 * decisione di Luca del 19/11/2026: acceso già prima del lancio): per chi non
 * è ancora pronto a iscriversi. Sul sito gli stessi conti si fanno da soli.
 */
function ProFreeSpreadsheet() {
  return (
    <Band id="excel-gratuito">
      <div className="pro-grid pro-grid--senza-bordo">
        <YStack paddingTop="7 gtMd:8" paddingRight="5 gtMd:8" paddingBottom="7 gtMd:8" paddingLeft="5 gtMd:8" gap="3" flex={1}>
          <Text render="h2" fontFamily="heading" fontWeight="700" fontSize="28px gtSm:34px" lineHeight="34px gtSm:40px" letterSpacing={-0.3} color={brand.inchiostro}>
            Entrate e uscite, gratis in un Excel
          </Text>
          <Text color={brand.grafite70} fontSize="5" lineHeight="26px" maxWidth={620}>
            Scrivi entrate e spese: i totali del mese e quanto ti resta li calcola lui. Utile per il commercialista.
          </Text>
          <Text color={brand.grafite70} fontSize={15} lineHeight="22px" maxWidth={620}>
            Iscritto al sito? Lo trovi già fatto in Statistiche, con i pagamenti dei lavori dentro.
          </Text>
          <Link href="/per-professionisti/excel-gratuito" style={{ color: brand.cianografiaScuro, fontWeight: 700, fontSize: 17 }}>
            Scarica l&apos;Excel gratuito
          </Link>
        </YStack>
      </div>
    </Band>
  );
}

/**
 * Solo fatti già decisi e in funzione (CLAUDE.md §5 punto 9, §6). Le risposte
 * vengono dalla fonte unica delle domande frequenti (packages/shared/src/faq.ts,
 * docs/changelog/2026-11-16-domande-frequenti.md): qui le otto che un
 * professionista chiede prima di iscriversi, tutte le altre in /faq.
 */
const FAQ = faqByIds([
  "mesi-gratis",
  "pro-contatti",
  "limite-lavori",
  "link-personale",
  "prezzi-iva",
  "annullare-abbonamento",
  "chi-recensisce",
  "come-vengo-pagato",
]);

function ProFaq({ offerMonths }: { offerMonths: number | null }) {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  return (
    <Band>
      <div className="pro-grid pro-grid--senza-bordo">
        <YStack paddingTop="7 gtMd:8" paddingRight="5 gtMd:8" paddingBottom="7 gtMd:8" paddingLeft="5 gtMd:8" gap="3" width="gtSm:50%">
          <Text
            render="h2"
            fontFamily="heading"
            fontWeight="700"
            fontSize="34px gtSm:46px"
            lineHeight="38px gtSm:50px"
            letterSpacing={-0.5}
            color={brand.inchiostro}
          >
            Domande frequenti
          </Text>
          <Text color={brand.grafite70} fontSize="5" lineHeight="26px">
            <Link href="/faq?per=professionisti" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
              Tutte le domande
            </Link>{" "}
            oppure{" "}
            <Link href="/contatti" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
              scrivici
            </Link>
            .
          </Text>
        </YStack>
        <YStack flexGrow={1} width="gtSm:50%">
          <div className="pro-faq">
            {FAQ.filter((item) => !item.founderOffer || offerMonths).map((item) => (
              <details key={item.question} className="pro-faq-item">
                <summary>{faqWithMonths(item.question, offerMonths)}</summary>
                <p>
                  {faqWithMonths(item.answer, offerMonths)}
                  {/* Solo i link che chi non è iscritto può aprire, non quelli della sua area. */}
                  {item.more === "/per-professionisti/pagamenti" ? (
                    <>
                      {" "}
                      <Link href="/per-professionisti/pagamenti" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                        Scopri di più
                      </Link>
                    </>
                  ) : null}
                </p>
                {item.detail ? (
                  <details className="pro-faq-more">
                    <summary>Scopri di più</summary>
                    <p>{item.detail}</p>
                  </details>
                ) : null}
              </details>
            ))}
          </div>
        </YStack>
      </div>
      <style jsx>{`
        .pro-faq {
          display: flex;
          flex-direction: column;
        }
        .pro-faq-item {
          border-bottom: 1px solid ${LINE};
          padding: 0 24px;
        }
        /* Lo spazio sta nella domanda, non attorno: tutta la riga si tocca
           (prima la parte toccabile era alta 22 px sul telefono). */
        .pro-faq-item > summary {
          padding: 18px 0;
          min-height: 44px;
          cursor: pointer;
          list-style: none;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          font-weight: 600;
          color: ${brand.grafite};
        }
        .pro-faq-item summary::-webkit-details-marker {
          display: none;
        }
        .pro-faq-item > summary::after {
          content: "+";
          font-size: 22px;
          line-height: 1;
          color: ${brand.grafite70};
        }
        .pro-faq-item[open] > summary::after {
          content: "−";
        }
        .pro-faq-item p {
          margin: 0 0 20px;
          color: ${brand.grafite70};
          line-height: 1.6;
        }
        .pro-faq-more {
          margin: -12px 0 8px;
        }
        .pro-faq-more summary {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          cursor: pointer;
          list-style: none;
          font-weight: 700;
          color: ${brand.cianografiaScuro};
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .pro-faq-more[open] summary {
          display: none;
        }
        .pro-faq-more p {
          margin: 0;
        }
      `}</style>
    </Band>
  );
}

/**
 * Invito finale semplice come quello di efferd: titolo e due pulsanti, i
 * pagamenti (§174) e l'iscrizione (prima riportava alla scelta del livello,
 * §177; docs/changelog/2026-11-12-pagina-per-professionisti.md).
 */
/**
 * "Cosa ti serve per iscriverti" (scelta di Luca del 17/12/2026 dal confronto
 * dei moduli di iscrizione, docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md):
 * le quattro cose che prima si scoprivano un passo alla volta, dette subito
 * prima del pulsante. Ogni riga dice anche quando serve, perché nessuna blocca
 * la creazione dell'account.
 */
/** Prezzo del livello di partenza, per dire subito quanto costa dove si chiede la carta (prova con chi non conosce il sito, 17/12/2026). */
const BASE_PRICE = formatEur(SUBSCRIPTION_TIERS.find((tier) => tier.tier === "BASE")?.priceEurCents ?? 0);

function signupNeeds(offerMonths: number | null): { title: string; text: string; icon: IconName }[] {
  return [
    { title: "Un documento d'identità", text: "Lo fotografi con il telefono, circa 2 minuti. Serve prima di mandare il primo preventivo.", icon: "id-card" },
    { title: "Codice fiscale o partita IVA", text: "La partita IVA non è obbligatoria se lavori in modo occasionale.", icon: "file-text" },
    { title: "Una carta", text: offerMonths ? `Per l'abbonamento: nessun addebito nei ${offerMonths} mesi gratis, poi Base a ${BASE_PRICE} + IVA al mese.` : `Per l'abbonamento, da ${BASE_PRICE} + IVA al mese.`, icon: "credit-card" },
    { title: "Un conto corrente", text: "Il tuo, in banca o alle Poste: solo se vuoi farti pagare online.", icon: "landmark" },
  ];
}

function SignupNeeds({ offerMonths }: { offerMonths: number | null }) {
  return (
    <YStack
      width="100%"
      maxWidth={520}
      backgroundColor={brand.calce}
      borderWidth={1}
      borderColor={LINE}
      borderRadius={20}
      padding="4"
      gap="3"
      data-testid="cosa-ti-serve"
    >
      <Text render="h3" fontFamily="heading" fontWeight="700" fontSize={18} color={brand.inchiostro}>
        Cosa ti serve per iscriverti
      </Text>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
        {signupNeeds(offerMonths).map((need) => (
          <li key={need.title} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <span style={{ display: "inline-flex", marginTop: 2, flexShrink: 0 }} aria-hidden="true">
              <Icon name={need.icon} size={18} color={brand.cianografiaScuro} strokeWidth={1.75} />
            </span>
            <span style={{ display: "grid", gap: 2 }}>
              <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                {need.title}
              </Text>
              <Text fontSize={14} color={brand.grafite70}>
                {need.text}
              </Text>
            </span>
          </li>
        ))}
      </ul>
    </YStack>
  );
}

function ProFinalCta({ ctaHref, ctaLabel, offerMonths }: { ctaHref: string; ctaLabel: string; offerMonths: number | null }) {
  return (
    <YStack width="100%" alignItems="center" paddingBottom="9">
      <Band last>
        <YStack alignItems="center" gap="4" paddingHorizontal="4" paddingVertical="9 gtMd:10">
          <Text
            render="h2"
            fontFamily="heading"
            fontWeight="700"
            fontSize="32px gtSm:44px"
            lineHeight="38px gtSm:50px"
            letterSpacing={-0.5}
            textAlign="center"
            color={brand.inchiostro}
          >
            Inizia a ricevere richieste
          </Text>
          <Text fontSize="5" color={brand.grafite70} textAlign="center" maxWidth={520}>
            Crei l&apos;account in un minuto, poi completi il profilo con calma.
          </Text>
          <SignupNeeds offerMonths={offerMonths} />
          <XStack gap="3" flexWrap="wrap" justifyContent="center">
            {/* Il pulsante principale porta all'iscrizione, non di nuovo ai prezzi
                (docs/changelog/2026-11-12-pagina-per-professionisti.md). */}
            <Link href="/per-professionisti/pagamenti" style={{ textDecoration: "none" }}>
              <Button tabIndex={-1} variant="secondary">Come funzionano i pagamenti</Button>
            </Link>
            <Link href={ctaHref} style={{ textDecoration: "none" }}>
              <Button tabIndex={-1} variant="primary">{ctaLabel}</Button>
            </Link>
          </XStack>
          {/* Per chi non è a suo agio col computer: un operatore crea il
              profilo al telefono (CLAUDE.md §8). Porta al modulo Contatti già
              avviato, la stessa strada di sempre (docs/changelog/2026-11-08-trasparenza-chiara-prezzi-in-arrivo.md). */}
          <Text fontSize={16} color={brand.grafite70} textAlign="center">
            Preferisci farti aiutare al telefono?{" "}
            <Link href="/contatti?motivo=aiuto-profilo" style={{ color: brand.cianografiaScuro, fontWeight: 600 }}>
              Lasciaci il numero, ti richiamiamo
            </Link>
          </Text>
          {/* Una pagina per lavoro, per chi cerca "lavoro pulizie" su Google (docs/CHANGELOG.md §296). */}
          {/* I mestieri a un tocco (Luca 23/12/2026, "meno parole" scelta 2): i link restano nella pagina, anche per Google. */}
          <details className="work-links-more">
            <summary>Guarda i lavori cercati nella tua zona, anche prima di iscriverti</summary>
            <nav className="work-links" aria-label="Lavora con noi">
              {/* Porta alla bacheca "Lavori cercati" del mestiere (collaudo del 19/11, voce N4). */}
              {PROFESSIONAL_CATEGORIES.map((category) => (
                <Link key={category.slug} href={`/lavora-con-noi/${category.slug}`}>
                  {category.label}
                </Link>
              ))}
              {/* Tutti i mestieri, anche quelli che il sito non ha ancora (docs/changelog/2026-11-19-pagina-lavori-cercati.md). */}
              <Link href="/lavora-con-noi">Altri lavori cercati</Link>
            </nav>
          </details>
        </YStack>
      </Band>
    </YStack>
  );
}
