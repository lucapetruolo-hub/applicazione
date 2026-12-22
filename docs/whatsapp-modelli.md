# Modelli WhatsApp da far approvare a Meta

Promemoria su WhatsApp (docs/changelog/2026-10-28-promemoria-whatsapp.md).
I testi vengono da `apps/api/src/whatsapp/whatsapp-templates.ts`: nome,
categoria, testo e pulsanti devono restare identici, altrimenti Meta
rifiuta l'invio. Cambiare un testo vuol dire farlo approvare di nuovo.

## Prima di inviarli (al lancio, con la società)

1. Business Manager di Meta verificato con i dati della società.
2. Numero aziendale (SIM della società, mai un numero personale già su
   WhatsApp) aggiunto in WhatsApp Manager, nome visualizzato con il
   marchio definitivo.
3. Carta nel Billing Hub (si paga a consumo, Meta Platforms Ireland).
4. In WhatsApp Manager → Modelli di messaggio → Crea modello, uno per
   sezione qui sotto, con `<dominio>` = il dominio definitivo del sito
   (oggi `applicazione-web.vercel.app`).
5. Token di sistema permanente (Business Manager → Utenti di sistema) con
   i permessi `whatsapp_business_messaging` e `whatsapp_business_management`.
6. Variabili su Render: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_APP_SECRET` (App → Impostazioni → Di base),
   `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (una stringa a caso scelta da noi).
7. Webhook nell'app di Meta: URL `https://professionisti-api-eu.onrender.com/whatsapp/webhook`
   (o il dominio vero dell'API), stesso token del punto 6, campo
   `messages` sottoscritto.
8. Prova: in Notifiche "Mandami il codice" con un numero vero, poi
   Admin → WhatsApp per vedere consegna e costo.

Regole di Meta già rispettate (le controlla `meta-whatsapp.provider.test.ts`):
niente variabili all'inizio o alla fine del testo, piè di pagina entro 60
caratteri, pulsanti entro 25, nessuna promozione.

## promemoria_appuntamento_cliente

- Tipo nel codice: `BOOKING_REMINDER_CLIENT`
- Categoria: **Utility**, lingua: Italiano (it)
- Testo (gli asterischi sono il grassetto di WhatsApp):

  > \*Promemoria: {{1}}\*
  >
  > Hai l'appuntamento con {{2}}. Indirizzo e dettagli sono nella tua richiesta.
  >
  > Ci sarai? Rispondi con un pulsante qui sotto: «Non posso più» avvisa il professionista ma non annulla: l'appuntamento resta finché non proponi un'altra data o lo annulli dalla richiesta. «Non ricevere più» ferma tutti i nostri messaggi WhatsApp, non le email.

- Esempio delle variabili: {{1}} = "giovedì 5 novembre alle 10:30", {{2}} = "Rossi Idraulica"
- Piè di pagina: "Messaggio automatico: rispondi con i pulsanti"
- Pulsanti 1, 2 e 3, risposta rapida, in quest'ordine: "Ci sarò", "Non posso più", "Non ricevere più" (con quattro pulsanti WhatsApp mostra i primi due e gli altri sotto "Vedi tutte le opzioni")
- Pulsante 4, "Visita il sito web", URL dinamico: testo "Apri la richiesta", indirizzo `https://<dominio>/{{1}}`, esempio `https://<dominio>/le-mie-richieste?open=esempio`

## promemoria_appuntamento_acconto

Stesso tipo nel codice, al cliente con un acconto che resta al
professionista se annulla dentro il preavviso: parte 6 ore prima che il
preavviso inizi (mai di notte, al massimo le 20 della sera prima).

- Categoria: **Utility**, lingua: Italiano (it)
- Testo:

  > \*Promemoria: {{1}}\*
  >
  > Hai l'appuntamento con {{2}}. Se non puoi più esserci, annulla dalla tua richiesta entro {{3}}: così l'acconto ti torna indietro.
  >
  > Ci sarai? Rispondi con un pulsante qui sotto: «Non posso più» avvisa il professionista ma non annulla: l'appuntamento resta finché non proponi un'altra data o lo annulli dalla richiesta. «Non ricevere più» ferma tutti i nostri messaggi WhatsApp, non le email.

- Esempio delle variabili: {{1}} = "giovedì 5 novembre alle 10:30", {{2}} = "Rossi Idraulica", {{3}} = "martedì 3 novembre alle 10:30"
- Piè di pagina e pulsanti: come `promemoria_appuntamento_cliente`

Alla risposta "Ci sarò" o "Non posso più" il sito risponde con un testo
libero con il pulsante "Ho sbagliato" (non un modello: entro 24 ore da un
messaggio del cliente Meta non lo fa pagare). Dopo "Non posso più" il link
apre subito "Proponi un'altra data" nella richiesta.

## riepilogo_lavori_1, riepilogo_lavori_2, riepilogo_lavori_3, riepilogo_lavori_piu

Il riepilogo della sera al professionista: un solo messaggio con tutti i
lavori del giorno dopo, all'ora che sceglie in Notifiche (18, 19, 20 o 21).
Quattro modelli perché Meta non accetta variabili vuote né a capo dentro
una variabile: uno per 1, 2 e 3 lavori, uno per 4 o più (i primi tre e "e
altri N"). Ogni riga: ora in grassetto, la prima riga della descrizione
senza contatti (o il mestiere) e "a domicilio a <comune>" o "online", mai nome o via del
cliente. Dice "domani": parte solo la sera prima e dopo mezzanotte no.

- Tipo nel codice: `BOOKING_REMINDER_PROFESSIONAL` (`PROFESSIONAL_DAY_TEMPLATES`)
- Categoria: **Utility**, lingua: Italiano (it), per tutti e quattro
- Testi (gli asterischi fanno il grassetto, gli a capo vanno lasciati):

  `riepilogo_lavori_1`
  > \*Il tuo lavoro di {{1}}\*
  >
  > • \*{{2}}\* · {{3}}
  >
  > Indirizzo e contatti del cliente sono nella tua agenda. Buon lavoro!

  `riepilogo_lavori_2`
  > \*I tuoi 2 lavori di {{1}}\*
  >
  > • \*{{2}}\* · {{3}}
  > • \*{{4}}\* · {{5}}
  >
  > Indirizzi e contatti dei clienti sono nella tua agenda. Buon lavoro!

  `riepilogo_lavori_3`
  > \*I tuoi 3 lavori di {{1}}\*
  >
  > • \*{{2}}\* · {{3}}
  > • \*{{4}}\* · {{5}}
  > • \*{{6}}\* · {{7}}
  >
  > Indirizzi e contatti dei clienti sono nella tua agenda. Buon lavoro!

  `riepilogo_lavori_piu`
  > \*I tuoi {{1}} lavori di {{2}}\*
  >
  > • \*{{3}}\* · {{4}}
  > • \*{{5}}\* · {{6}}
  > • \*{{7}}\* · {{8}}
  > …e {{9}}.
  >
  > Indirizzi e contatti dei clienti sono nella tua agenda. Buon lavoro!

- Esempio delle variabili: il giorno = "giovedì 5 novembre"; per ogni lavoro l'ora = "08:30" e il resto = "Perdita sotto il lavandino · a domicilio a Latina"; nel quarto modello {{1}} = "5" e {{9}} = "altri 2 lavori"
- Piè di pagina: "Messaggio automatico, le risposte non vengono lette"
- Pulsante 1, "Visita il sito web", URL dinamico: testo "Apri l'agenda", indirizzo `https://<dominio>/{{1}}`, esempio `https://<dominio>/dashboard/agenda`
- Pulsante 2, risposta rapida: "Non ricevere più"

## professionista_in_arrivo

- Tipo nel codice: `PROFESSIONAL_ON_THE_WAY`
- Categoria: **Utility**, lingua: Italiano (it)
- Testo:

  > Sta arrivando {{1}} per l'appuntamento di oggi alle {{2}}. A tra poco.

- Esempio delle variabili: {{1}} = "Rossi Idraulica", {{2}} = "10:30"
- Piè di pagina: "Messaggio automatico, le risposte non vengono lette"
- Pulsante 1, "Visita il sito web", URL dinamico: testo "Apri la richiesta", indirizzo `https://<dominio>/{{1}}`, esempio `https://<dominio>/le-mie-richieste?open=esempio`
- Pulsante 2, risposta rapida: "Non ricevere più"

## appuntamento_annullato

- Tipo nel codice: `BOOKING_CANCELED`
- Categoria: **Utility**, lingua: Italiano (it)
- Testo:

  > Il lavoro di {{1}} con {{2}} è stato annullato. Trovi i dettagli sul sito.

- Esempio delle variabili: {{1}} = "giovedì 5 novembre alle 10:30", {{2}} = "Rossi Idraulica"
- Piè di pagina: "Messaggio automatico, le risposte non vengono lette"
- Pulsante 1, "Visita il sito web", URL dinamico: testo "Vedi i dettagli", indirizzo `https://<dominio>/{{1}}`, esempio `https://<dominio>/le-mie-richieste?open=esempio`
- Pulsante 2, risposta rapida: "Non ricevere più"

## appuntamento_annullato_acconto

Stesso tipo nel codice (`BOOKING_CANCELED_TEMPLATES.refund`), al cliente che
aveva pagato online quando ad annullare è il professionista: dice subito che i
soldi tornano. Aggiunto il 22/12/2026
(docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).

- Categoria: **Utility**, lingua: Italiano (it)
- Testo:

  > Il lavoro di {{1}} è stato annullato da {{2}}. I {{3}} che avevi pagato online ti tornano per intero sulla carta: non devi fare nulla. Trovi i dettagli sul sito.

- Esempio delle variabili: {{1}} = "giovedì 5 novembre alle 10:30", {{2}} = "Rossi Idraulica", {{3}} = "24 €"
- Piè di pagina: "Messaggio automatico, le risposte non vengono lette"
- Pulsante 1, "Visita il sito web", URL dinamico: testo "Vedi i dettagli", indirizzo `https://<dominio>/{{1}}`, esempio `https://<dominio>/le-mie-richieste?open=esempio`
- Pulsante 2, risposta rapida: "Non ricevere più"

## visita_saltata

Stesso tipo nel codice (`BOOKING_CANCELED_TEMPLATES.skip`), per la visita
saltata di un lavoro ricorrente: le altre visite restano, e con "il lavoro è
stato annullato" sembravano annullate tutte. Aggiunto il 22/12/2026
(docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md). Vale per chi
riceve l'avviso, cliente o professionista: {{2}} è sempre chi l'ha saltata,
come nell'email "Questa volta la visita salta";
per una visita saltata non parte mai `appuntamento_annullato_acconto`.

- Categoria: **Utility**, lingua: Italiano (it)
- Testo:

  > Questa volta la visita di {{1}} non si fa: {{2}} ha avvisato che la salta. Le altre visite restano in programma, non devi fare nulla. Trovi i dettagli sul sito.

- Esempio delle variabili: {{1}} = "giovedì 5 novembre alle 10:30", {{2}} = "Rossi Idraulica"
- Piè di pagina: "Messaggio automatico, le risposte non vengono lette"
- Pulsante 1, "Visita il sito web", URL dinamico: testo "Vedi i dettagli", indirizzo `https://<dominio>/{{1}}`, esempio `https://<dominio>/le-mie-richieste?open=esempio`
- Pulsante 2, risposta rapida: "Non ricevere più"

## codice_verifica_numero

- Tipo nel codice: `PHONE_VERIFICATION_CODE`
- Categoria: **Authentication**, lingua: Italiano (it)
- Testo: quello fisso di Meta, con "Aggiungi avviso di sicurezza" e "Scadenza del codice: 10 minuti" accesi
- Pulsante: "Copia codice"

