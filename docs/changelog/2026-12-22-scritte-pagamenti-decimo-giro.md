# Scritte dei pagamenti online, decimo giro: scelte 99-104

**Richiesta** (Luca, 22/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). La prova alla cieca del nono giro
(docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md) aveva lasciato sei
dubbi, proposti come scelte 99-104. Luca il 22/12 alle 18:20 ha scritto
"99-104 si".

**Decisione**, scelta per scelta:

- **99** Quando il professionista salta una visita di un lavoro ricorrente con
  l'acconto già pagato online, l'acconto torna (`refundOnCancel`), ma email e
  campanella non lo dicevano. Ora l'email aggiunge una riga: "L'acconto di
  €36 ti torna per intero sulla carta: non devi fare nulla. Le prossime visite
  le paghi una alla volta, a visita terminata, senza un altro acconto." La
  campanella: "L'acconto di 30 € ti torna sulla carta. Per le prossime visite
  non serve un altro acconto." La seconda frase viene dalla prova alla cieca
  (vedi sotto) ed è vera per il codice: le visite dopo la prima nascono senza
  acconto (`createForRecurringVisit`). Senza un rimborso la riga non c'è.
  Il modello WhatsApp `visita_saltata` non cambia (un testo nuovo va fatto
  approvare a Meta, CLAUDE.md §5.13).
- **100** Il pulsante sulla scheda si chiama "C'è un problema"
  (`CLIENT_TO_DO_WORDS.problem`), ma pagina ed email dicevano «scegli "Segnala
  un problema"». Ora usano la costante: quattro frasi di
  `/problemi-e-rimborsi` e due delle email del saldo. Una frase della pagina
  resta con "Segnala un problema": la segnalazione di un difetto dopo la
  conferma, per 2 anni, si apre solo dalla voce del menu della scheda, che si
  chiama ancora così (richiesta esplicita, §164); la pagina ora dice dov'è
  ("nel menu della scheda del lavoro"). In una delle due email la frase era
  tra apici semplici: il nome del pulsante ora entra davvero nel testo.
- **101** Scheda del lavoro con il saldo online da pagare: la barra diceva
  "Pagato · In attesa della tua conferma · Al professionista". Non c'è nulla
  da confermare, c'è da pagare. Ora: "Acconto pagato · In attesa del saldo ·
  Al professionista" (`JobPaymentStatus.tsx`). La prima etichetta cambia
  insieme alla seconda (non era nella proposta): "Pagato" accanto al titolo
  "Saldo da pagare" era il dubbio della lettrice del nono giro. Con una
  segnalazione aperta resta "Fermo per la segnalazione"; pagato il saldo
  torna la barra di sempre.
- **102** "Ti servirà di nuovo?" non compare finché resta un saldo da pagare
  con la carta (`confirmJobCardRestDue`, la stessa regola della finestra di
  conferma): sotto un conto aperto, o una segnalazione appena respinta, era
  fuori posto. Pagato il saldo torna.
- **103** "ti contatta il nostro team" diventa "ti scrive il nostro team"
  nell'email "Il resto rimane da pagare" e nella pagina. I Termini ("il nostro
  team contatta il cliente") restano: testo legale.
- **104** Termini, punto 5: scritto che il saldo si addebita "subito se
  l'importo finale non supera il prezzo più basso del preventivo, altrimenti
  non prima di 48 ore da quando l'importo finale è comunicato al cliente, che
  in quel tempo può segnalare un problema e fermare l'addebito". Il sito lo
  faceva già (`BALANCE_AUTO_CHARGE_WAIT_HOURS`): ora lo promette anche. Stessa
  data del 22 dicembre, una riga in più nella voce `2026-12-22` di
  `termsChanges.ts`, copia archiviata rigenerata.

**Motivo**. Sono i dubbi rimasti dei lettori senza contesto: soldi che tornano
senza dirlo, un pulsante chiamato con un altro nome, una barra che chiede una
conferma quando c'è da pagare.

**Lasciato fuori**. Nei Termini la condizione "nessuna voce che nel preventivo
non c'era" non è scritta (il sito fa più di quanto promette): non era nella
scelta 104, proposta a Luca a parte. La voce di menu "Segnala un problema" e
il titolo della finestra non cambiano.

**Verifica**.
- `apps/api/src/email/email-pagamenti-chiare.test.ts`: prove 99, 100 e 103
  nuove; attese delle prove 40, 43 e 92 aggiornate. Senza le correzioni
  falliscono (la 100 ha fatto trovare la frase tra apici semplici).
- `e2e/tests/scritte-pagamenti-decimo-giro.spec.ts` (nuovo, telefono e
  computer): pagina e Termini; barra e "Ti servirà di nuovo?" con il saldo da
  pagare e dopo averlo pagato; campanella con e senza rimborso.
- Attese aggiornate nelle prove del quinto, settimo e ottavo giro e in
  `pagamento-come-funziona.spec.ts`.
- shared 546 prove, API 797 prove (giro largo), tsc e lint di sito e API
  puliti, build di sito e API.

**Prova alla cieca**. Due giri, tre lettori senza contesto, solo le foto.
Primo giro (impiegata 47 anni, pensionato 68): giuste le risposte su scheda
(barra letta come "acconto pagato, aspettano il saldo, poi va al
professionista"), pagina (nome del pulsante e 48 ore), Termini (subito, non
prima di 48 ore, sopra il massimo paga il cliente, si ferma segnalando).
Sbagliata la 99: "se l'acconto torna tutto il lavoro è annullato? Lo devo
ripagare?". Corretta con la frase sulle prossime visite. Secondo giro
(commessa 55 anni), solo email e campanella: nell'email "senza un altro
acconto" è chiaro; nella campanella no, e "a lavoro terminato" poteva voler
dire "alla fine di tutte le visite". Due ritocchi dopo il secondo giro, non
riletti: campanella "Per le prossime visite non serve un altro acconto",
email "le paghi una alla volta, a visita terminata".
La 103 non ha risolto: tutti e due i lettori del primo giro leggono anche "ti
scrive il nostro team" come un sollecito. È quello che è (Termini: il cliente
resta tenuto al pagamento); proposto a Luca di dire per fare cosa, o di
togliere la frase.
Dubbi rimasti, fuori da questo giro e proposti a Luca: "Al professionista"
senza verbo nella barra; cosa succede se non paghi, non scritto sulla scheda;
"Respinta" scritto due volte; nell'email della visita saltata il riquadro
"Appuntamento:" sembra un appuntamento confermato e manca il giorno nella
campanella; "resto" e "saldo" per la stessa cosa (scelta 97, non scelta);
pagina e Termini "un muro senza a capo" (scelte 105-108).

**Non verificato**. Una visita saltata vera con un acconto rimborsato da
Stripe di prova; le pagine dietro l'accesso sul sito pubblicato.
