"use client";

import { ONLINE_PAYMENT_HOW_HREF, ONLINE_PAYMENT_HOW_LABEL, ONLINE_PAYMENT_PRO_HOW, ONLINE_PAYMENT_PRO_NOTE } from "@professionisti/shared";
import { Icon, InfoTip, Text, brand } from "@professionisti/ui";

/**
 * Simbolo con "Come funziona" accanto ai modi di pagare con la carta dei
 * preventivi: toccandolo si apre la spiegazione completa in
 * /problemi-e-rimborsi, in una nuova scheda per non perdere il preventivo
 * aperto. Sta sempre accanto al modo a cui si riferisce, mai sotto l'elenco
 * dei modi (docs/changelog/2026-12-17-pagamento-protetto-limiti.md). Fino al
 * 17/12/2026 diceva "Pagamento protetto": Luca ha tolto il nome da tutto il
 * sito, restano due parole di solo fatto
 * (docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). Il simbolo è la
 * "i" di informazioni: lo scudo faceva pensare a una protezione senza dirla
 * (lettura a freddo e Luca, 17/12/2026,
 * docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
 */
export function OnlinePaymentHowLink({ className }: { className?: string }) {
  return (
    <a
      href={ONLINE_PAYMENT_HOW_HREF}
      target="_blank"
      rel="noopener"
      className={className ?? "online-payment-how-link"}
      data-testid="pagamento-come-funziona"
      // Comincia con la scritta che si vede (axe label-content-name-mismatch).
      aria-label={`${ONLINE_PAYMENT_HOW_LABEL} il pagamento online, si apre in una nuova scheda`}
    >
      <Icon name="info" size={14} color={brand.verificato} strokeWidth={2.4} />
      <span>{ONLINE_PAYMENT_HOW_LABEL}</span>
    </a>
  );
}

/**
 * La stessa cosa detta al professionista, dove attiva i pagamenti online, dove
 * sceglie come farsi pagare nel preventivo e in "Per i professionisti": un
 * fatto (quando riceve i soldi, acconto compreso), senza promettere più lavori.
 * La "i" in fondo si tocca come tutte le altre del sito (prima era un disegno
 * fermo, mentre accanto ai modi di pagare apriva "Come funziona"): dice dove
 * stanno i soldi nel frattempo e in quanto arriva il bonifico, e porta a "Come
 * vieni pagato" (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
 * `more={false}` dove quella pagina è già aperta o il link è lì accanto (nel
 * modulo del preventivo si apre in un'altra scheda, per non perdere la bozza).
 */
export function OnlinePaymentProNote({ fontSize = 14, more = true }: { fontSize?: number; more?: boolean }) {
  return (
    <Text fontSize={fontSize} color={brand.grafite70} data-testid="pagamento-online-pro">
      {ONLINE_PAYMENT_PRO_NOTE}{" "}
      <InfoTip
        label="come arrivano i soldi sulla tua banca"
        title="Dal pagamento alla tua banca"
        testId="info-pagamento-pro"
        moreHref={more ? "/per-professionisti/pagamenti" : undefined}
        moreLabel="Come vieni pagato"
      >
        {ONLINE_PAYMENT_PRO_HOW}
      </InfoTip>
    </Text>
  );
}
