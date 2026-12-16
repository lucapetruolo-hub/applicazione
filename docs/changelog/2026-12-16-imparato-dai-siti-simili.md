# Cosa abbiamo preso dai siti simili: "Non paghi per rispondere", tre frasi nei Termini, due righe per il cliente, abilitazioni solo alle imprese

**Richiesta** (Luca, 16/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"): dopo il confronto con TaskRabbit, Thumbtack, ProntoPro, Instapro,
Checkatrade, Bark e altri (studio nei file del progetto,
`analisi/concorrenti/confronto-concorrenti.md`), alle 12 proposte ha risposto
"1 sì, 2 sì, 3 sì, 4 sì, 5 sì, 7 sì". Le altre restano fuori da questa voce:
la 6 (da 7 a 14 giorni per segnalare) non si fa, la 8 è al punto 8 qui sotto,
la 9 (mediatori), la 10 (garanzia) e la 11 (telefono del cliente) si stanno
ancora valutando.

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

## 8. "Lavoro occasionale": niente abilitazioni del DM 37/2008, e una riga per il cliente

**Richiesta** (Luca, 16/12/2026, stessa sera): "sì" a tutte e due le scelte
della proposta 8.
**Prima**: chi era iscritto come privato senza partita IVA poteva spuntare le
lettere del DM 37/2008 (nessun controllo né sul sito né nell'API) e il profilo
pubblico le mostrava. Quelle abilitazioni l'art. 3 del decreto le dà solo alle
imprese iscritte al registro delle imprese o all'albo degli artigiani: un
privato non può averle, quindi il sito lasciava scrivere un'informazione
falsa.
**Decisione**:
- `validInstallerQualifications(…, isPrivate)` non salva le lettere a un
  privato (sito e `ProfessionalsService.upsertMyProfile`, che guarda il tipo
  di attività dei dati fiscali o, se mancano, quello scelto all'iscrizione).
- Il profilo pubblico le toglie con `qualificationsAllowedFor` anche se erano
  state salvate prima di passare a "Lavoro occasionale"; tornano se il
  professionista apre la partita IVA.
- In "Il mio profilo" al posto delle caselle c'è una riga
  (`PRIVATE_NO_QUALIFICATIONS_NOTE`). Restano la certificazione di posa UNI
  11673 e il numero F-gas, che sono della persona.
- Sul profilo pubblico di un privato con un mestiere di impianti
  (elettricista, antennista, idraulico, climatizzazione) una riga per il
  cliente, sotto "Lavora da privato": "Piccole riparazioni e manutenzione. Per
  impianti nuovi o modifiche serve un'impresa abilitata."
  (`privateInstallerClientNote`). Non è un obbligo di legge per il sito:
  l'art. 8 del decreto obbliga il cliente e l'impresa. La domanda A44 per
  l'avvocato resta aperta, e la frase si corregge se serve.
- Non si vieta a un privato di iscriversi a quei mestieri: la manutenzione
  ordinaria non chiede l'abilitazione.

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
- Proposta 8: `packages/shared/src/installerQualifications.test.ts` (lettere
  tolte a un privato, certificazioni della persona tenute, riga solo nei
  mestieri di impianti) e, nella stessa prova nel browser, profilo pubblico di
  un privato elettricista (riga presente, abilitazione salvata non mostrata),
  di una partita IVA (abilitazione mostrata, nessuna riga), di un privato
  imbianchino (nessuna riga), "Il mio profilo" senza caselle, e salvataggio
  dall'API con le lettere inviate a mano: al privato non restano.
- Peso: /per-professionisti aggiunge tre caselle di testo, nessuna immagine e
  nessuno script nuovo.
- Non verificato: che le tre frasi dei Termini reggano così come sono
  scritte: le rilegge l'avvocato con il resto dei Termini.
