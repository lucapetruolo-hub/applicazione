# Cosa abbiamo preso dai siti simili: "Non paghi per rispondere", tre frasi nei Termini, due righe per il cliente

**Richiesta** (Luca, 16/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"): dopo il confronto con TaskRabbit, Thumbtack, ProntoPro, Instapro,
Checkatrade, Bark e altri (studio nei file del progetto,
`analisi/concorrenti/confronto-concorrenti.md`), alle 12 proposte ha risposto
"1 sì, 2 sì, 3 sì, 4 sì, 5 sì, 7 sì". Le altre restano fuori da questa voce:
la 6 (da 7 a 14 giorni per segnalare) non si fa, la 8 e la 11 aspettano una
sua scelta, la 9 (mediatori) e la 10 (garanzia) erano già "no".

## 1. Fascia "Non paghi per rispondere" in /per-professionisti

**Prima**: "Nessun costo per contatto" era una voce di elenco sotto i pulsanti
del primo schermo. È la differenza più grande con i siti a contatti a
pagamento (da 3 a 75 € a contatto, crediti che scadono, disdetta per
telefono) e non aveva uno spazio suo.
**Decisione**: fascia `ProNoCostPerContact` subito prima dei prezzi
(`PerProfessionistiContent.tsx`, àncora `#nessun-costo-per-contatto`), tre
caselle: "Niente crediti", "Niente contatti a pagamento", "Disdici online".
Nessun sito nominato (pubblicità comparativa, D.Lgs. 145/2007). Sotto il
titolo si dice cosa si paga davvero: l'abbonamento e, con il pagamento online
acceso, la trattenuta del 7% + IVA: "non paghi" non deve lasciare fuori un
costo vero.

## 2-4. Tre frasi nei Termini (versione 2026-12-16)

- **Punto 7, recensioni**: "È vietato offrire o chiedere soldi, sconti o
  regali in cambio di una recensione o per farla cambiare o togliere, e
  impedire o scoraggiare un cliente dal lasciarla." Prima erano vietate solo
  le recensioni "non basate su un'esperienza reale"; le linee guida
  dell'AGCM sulle recensioni (ottobre 2026) e il caso Trustpilot guardano
  proprio agli incentivi.
- **Punto 9, bollino "Verificato"**: indica solo che l'identità è stata
  controllata con un documento, non è un giudizio né una garanzia sul lavoro.
  Luca aveva approvato la frase "al punto 10" (che parla ai professionisti):
  sta al punto 9, la limitazione di responsabilità, perché serve soprattutto
  verso il cliente. Stesso senso della risposta "Cosa vuol dire Verificato"
  nelle domande frequenti.
- **Punto 4, autonomia**: il professionista decide prezzi, richieste, orari e
  modo di lavorare; l'uso della piattaforma non crea un rapporto di lavoro, di
  agenzia o di collaborazione. È la frase che hanno tutti i siti letti;
  l'avvocato la rilegge con le domande E3 e A48.

Voce `2026-12-16` in `TERMS_CHANGES` (`notify: false`, prima del lancio), data
della pagina "16 dicembre 2026", copia in
`docs/legale/versioni/termini-2026-12-16.md`.

## 5. "Nessun costo in più per te" quando il cliente accetta

**Prima**: i Termini dicono che il cliente non paga costi aggiuntivi, ma nella
finestra "Accetta il preventivo" non lo diceva nessuno. Su altri siti al
prezzo si aggiunge una commissione di servizio per il cliente: il dubbio
nasce proprio lì.
**Decisione**: riga `CLIENT_NO_EXTRA_COST_NOTE`
(`packages/shared/src/onlinePayments.ts`) nel riquadro delle cifre di
`QuoteAcceptSummary`, sotto il prezzo, con ogni modo di pagamento.

## 7. Riga sugli accordi scritti in chat, dopo l'accettazione

**Prima**: dopo l'accettazione telefono e contatti sono visibili e gli
accordi (un lavoro in più, un cambio di prezzo) passano al telefono, dove non
resta nulla; in una segnalazione il nostro team non ha niente da leggere.
**Decisione**: sotto il passo automatico "Il cliente ha accettato il
preventivo" la chat mostra una volta, a tutti e due, `CHAT_AGREEMENTS_NOTE`:
"Scrivete qui ogni accordo (prezzo, data, lavori in più): resta salvato e fa
da prova se nasce un problema." È un consiglio, non blocca nulla. Il passo si
riconosce con `isQuoteAcceptedEvent` (`packages/shared/src/chatAgreementsNote.ts`):
solo l'evento scritto dal sistema, non la stessa frase scritta a mano; l'API
compone il testo dalla stessa costante (`QUOTE_ACCEPTED_EVENT_START`).

**Dati nuovi**: nessuno. Nessun servizio nuovo, nessun costo.

**Verifica**:
- `packages/shared/src/chatAgreementsNote.test.ts`: la riga solo sul passo
  automatico dell'accettazione (tre testi veri), mai su un messaggio scritto a
  mano o nascosto.
- `e2e/tests/imparato-dai-siti-simili.spec.ts`, da telefono e da computer: la
  fascia c'è, sta prima dei prezzi, non sporge e con il pagamento online
  acceso dice la trattenuta; la riga accanto al prezzo; la riga in chat non
  c'è prima dell'accettazione (nemmeno scrivendo a mano la stessa frase), c'è
  una volta dopo, per cliente e professionista; le tre frasi e la versione
  nuova in /termini; axe senza errori gravi su fascia e chat. Le 7 prove
  cercano righe e frasi che prima non esistevano: senza le modifiche non
  passano.
- Peso: /per-professionisti aggiunge tre caselle di testo, nessuna immagine e
  nessuno script nuovo.
- Non verificato: che le tre frasi dei Termini reggano così come sono
  scritte: le rilegge l'avvocato con il resto dei Termini.
