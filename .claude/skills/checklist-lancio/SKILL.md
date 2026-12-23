---
name: checklist-lancio
description: >-
  Checklist di ciò che resta da fare prima del lancio di Manovia (dati legali/societari, chiavi Google Maps,
  Stripe, Cloudinary, Resend, fiscale, avvocato, claim da correggere, giorno del lancio). Usala quando si
  chiede cosa manca per lanciare, quando si chiude o si aggiunge un punto aperto, o prima di andare live.
---

Spostata da `CLAUDE.md` §10 (stesso testo). Aggiornala qui quando un punto
si chiude o se ne aggiunge uno.

### Checklist — da fare prima del lancio

Elenco consolidato (deduplicato) di tutto ciò che risulta ancora aperto,
raccolto da tutte le sezioni del changelog che lo segnalavano — dettagli e
motivazione estesa di ogni punto in `docs/CHANGELOG.md` (cerca il testo tra
virgolette per trovare la sezione di origine).

**Dati legali/societari reali** (oggi segnaposto `[DA COMPILARE]` in
produzione):
1. Compilare `COMPANY` in `packages/shared/src/brand.ts` (ragione sociale,
   sede legale, P.IVA e codice fiscale, REA e capitale sociale, PEC, email
   privacy): un solo punto, li leggono `/privacy`, `/note-legali`,
   `/contatti` e il piede del sito, che mostra ragione sociale e P.IVA solo
   quando sono tutti compilati (`companyDataReady`, collaudo del 29/10/2026,
   M-01; docs/changelog/2026-10-30-termini-privacy-obblighi.md).
2. Togliere da Termini, Privacy e Cookie le frasi "Bozza da far verificare a
   un legale" dopo la revisione dell'avvocato (domande A2, A7-A9, A16, A18, A26 e A35, prima 72-80, e le bozze
   della PR del gruppo 7: recesso, regole per i professionisti, tempi di
   conservazione).
3. L'email di `/accessibilita` e `/note-legali` è `BRAND.supportEmail`
   (punto 21bis).

**Credenziali/configurazione**:
4. **Chiavi Google Maps** (docs/CHANGELOG.md §133) — senza, la mappa mostra
   "Mappa non disponibile" e gli indirizzi restano al centro del comune.
   Serve un progetto Google Cloud con fatturazione attiva (carta) e le API
   *Maps JavaScript API* + *Geocoding API* abilitate:
   - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` su Vercel — chiave limitata ai siti
     web del progetto (HTTP referrer) e con **Maps JavaScript API** e
     **Places API (New)** tra le API consentite (senza Maps JavaScript API
     Google risponde `ApiTargetBlockedMapError`: è successo davvero, §138;
     senza Places API (New) il campo indirizzo non mostra suggerimenti, §141);
   - account di fatturazione Google Cloud **attivo** (non "periodo di prova
     terminato"): senza, Google può bloccare le API;
   - `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` su Vercel — Map ID creato in Google
     Cloud → Gestione mappe (tipo JavaScript, vettoriale), per i segnaposto
     avanzati; senza, si usa `DEMO_MAP_ID`, che è solo di prova (§140);
   - `GOOGLE_MAPS_API_KEY` su Render — seconda chiave, con Geocoding API,
     Places API (New) (suggerimenti degli indirizzi, §264) e Maps Static API
     (immagine fissa della mappa senza consenso, §265) e Routes API (tempi
     di strada del "Giro intelligente" dell'agenda, §288: senza, i tempi
     sono una stima "circa");
   - Client ID OAuth di Google: tra gli "URI di reindirizzamento
     autorizzati" l'indirizzo `/accesso-google` del dominio definitivo
     (accesso con Google, §265);
   - impostare un budget/avviso di spesa su Google Cloud.
   Le variabili `NEXT_PUBLIC_*` richiedono un nuovo deploy su Vercel.
4bis. ~~**Postgres free (Render) scade ogni 30 giorni**~~ **Fatto il
   05/11/2026** (docs/changelog/2026-11-05-render-francoforte.md): il
   database gratuito è scaduto quel giorno e Luca ha spostato tutto a
   Francoforte, a pagamento (punto 4ter). Il nuovo database
   `professionisti-db-eu` è partito vuoto: account
   di prova e accesso admin vanno rifatti (bootstrap e verifica in due
   passaggi). Dal 16/11 il database è sul piano **Free** (decisione di Luca):
   scade ogni 30 giorni, rifatto il 09/12/2026, prossima scadenza 08/01/2027
   (docs/ops/protezione-account.md). Prima del lancio: Basic (punto 28).
4ter. ~~**Spostare API e database a Francoforte**~~ **Fatto il 05/11/2026**:
   API `professionisti-api-eu` (Starter, `https://professionisti-api-eu.onrender.com`)
   e Postgres a Frankfurt, `NEXT_PUBLIC_API_URL` e Function
   Region `fra1` su Vercel, webhook Stripe di prova e Didit di prova
   spostati, `API_HEALTH_URL` di GitHub aggiornata, `render.yaml`
   aggiornato. Da finire: sospendere il vecchio `professionisti-api`
   (Oregon) ed eliminare il vecchio endpoint Didit; il webhook di Meta
   (WhatsApp) andrà messo sul nuovo indirizzo quando si accende. Al
   lancio, sul nuovo indirizzo: i webhook Stripe live (pagamenti e
   Connect, con `STRIPE_WEBHOOK_SECRET` e `STRIPE_CONNECT_WEBHOOK_SECRET`
   nuovi su Render) e l'endpoint Didit live (oggi non ce n'è nessuno, con
   `DIDIT_WEBHOOK_SECRET` nuovo e `DIDIT_SANDBOX` tolto). Controllare in
   Render che il database sia davvero sul piano a pagamento: un Postgres
   Free scade dopo 30 giorni e viene cancellato. `NEXT_PUBLIC_API_URL` si
   scrive senza barra finale (il sito la toglie comunque, `lib/apiUrl.ts`).
4quater. **Piani a pagamento di Render** (decisione di Luca del 16/11/2026,
   docs/changelog/2026-11-16-ricerca-leggera.md): fino alla società (srl, da
   gennaio 2027) database ed API restano sui piani gratuiti o minimi, e il
   database Free si rifà quando scade (ogni 30 giorni: senza dati veri non
   si perde nulla, ma vanno rifatti accesso admin e account di prova). Prima
   del lancio: database `professionisti-db-eu` su **Basic-1gb** e API
   `professionisti-api-eu` su **Standard** (1 CPU, 2 GB), il piano che ha
   retto le prove di carico (docs/changelog/2026-11-16-traffico-elevato.md).
   Per più traffico basta alzare il numero di istanze dell'API.
5bis. ~~**Dati fiscali solo dopo la carta**~~ — fatto l'11/12/2026
   (docs/changelog/2026-12-11-dati-fiscali-dopo-la-carta.md): con Stripe acceso
   e `LAUNCH_DATE` fissata il server rifiuta i dati fiscali finché manca la
   carta (`cardStepPending`), e la pagina Dati fiscali mostra "Prima la carta,
   poi i dati fiscali" con il pulsante "Attiva i mesi gratis". Chi ha già i
   dati completi può sempre correggerli. Da guardare il giorno in cui si
   fissa `LAUNCH_DATE`: da lì i professionisti senza carta non possono più
   compilare i dati fiscali.
5ter. **Dashboard Stripe dell'abbonamento** (controllo dell'8/11/2026,
   docs/changelog/2026-11-08-abbonamento-chiusure-e-rinnovi.md):
   Impostazioni → Fatturazione → Abbonamenti ed email → "Gestisci pagamenti
   non riusciti": Smart Retries accesi, entro 2 settimane, e alla fine
   "Annulla l'abbonamento"; email di Stripe per il pagamento non riuscito
   accese. Il sito chiude comunque l'abbonamento dopo 14 giorni di rinnovo
   non pagato, ma è meglio che lo faccia Stripe. Metodi di pagamento: solo
   carta (il Checkout dell'abbonamento chiede già solo la carta). Webhook
   creati con la versione API più recente. Sul primo endpoint anche
   l'evento `customer.updated`: con una carta cambiata il rinnovo non pagato
   si riprova subito (chi non paga è in pausa dal giorno dopo, decisione di
   Luca del 9/11/2026).
5. Chiavi Stripe Checkout reali (già segnalate in §9 sopra:
   `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET`/`STRIPE_PRICE_BASE`/
   `STRIPE_PRICE_PLUS`/`STRIPE_PRICE_PRO`, con gli eventi webhook
   `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, più `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `charge.dispute.created`,
   `charge.dispute.updated`, `charge.dispute.closed`,
   `charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated`:
   cifra contestata ripresa subito dal professionista e restituita se si
   vince, `payment_intent.succeeded`: saldo addebitato da solo sulla carta
   dell'acconto, docs/CHANGELOG.md §267) e un **secondo
   endpoint "Connect"** sullo stesso URL `/billing/webhook` con gli eventi
   `account.updated`, `payout.paid`, `payout.failed`, `payout.canceled`
   (bonifici dal conto Stripe del professionista, docs/CHANGELOG.md §249) e
   `balance.available` (bonifico appena i soldi sono disponibili, §249),
   `account.external_account.created` e `account.external_account.updated`
   (conto bancario aggiunto o cambiato su Stripe) e, perché i pagamenti dei
   lavori nascono sul conto del professionista (addebito diretto, §268),
   anche `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `payment_intent.succeeded` e tutti
   i `charge.dispute.*` elencati sopra, più `refund.updated` e
   `refund.failed` (rimborso rimasto in attesa di fondi sul conto del
   professionista, poi arrivato o non riuscito, §269) e `charge.refunded`
   su **entrambi** gli endpoint (rimborso fatto dalla Dashboard di Stripe,
   registrato sul lavoro, docs/changelog/2026-11-05-pagamenti-di-prova.md),
   la cui chiave va in `STRIPE_CONNECT_WEBHOOK_SECRET` (docs/CHANGELOG.md §236).
   Se la chiave è limitata (`rk_`) deve avere anche i permessi su
   application fee, bonifici (payouts), saldo e impostazioni del saldo
   degli account collegati, Checkout, pagamenti, rimborsi e addebiti
   (charges, per i prelievi dal conto del professionista) sugli account
   collegati (§268), e scrittura su contestazioni (disputes) e file degli
   account collegati, per mandare le prove da Admin → Pagamenti
   (docs/changelog/2026-10-28-stripe-prova.md). Dal 3/12/2026 i conti nuovi
   nascono con le perdite a carico di Stripe (`losses_collector: "stripe"`,
   docs/changelog/2026-12-03-perdite-a-stripe-senza-tetto.md): non serve più
   accettare noi la responsabilità delle perdite. In Dashboard Stripe prima
   del primo professionista: in Impostazioni → Radar → "Controlli della
   piattaforma per gli addebiti diretti" lasciare "Solo account connessi"
   ("Solo la mia piattaforma" applica le tariffe di Radar Pro) e scegliere
   Radar Lite per i conti collegati, gratis: con le perdite a carico di
   Stripe serve Radar acceso, e Radar Standard per le piattaforme costa
   0,05 € a pagamento più 1 € al mese per conto attivo. Chiedere al supporto
   di Stripe se Lite basta per la protezione dalle perdite
   (docs/changelog/2026-11-26-conti-cose-tralasciate.md). Webhook (prova e
   Live) sulla versione API `2026-11-18.endive`, quella di stripe 23.2.0. In
   Impostazioni Connect → Dashboard Express → Funzionalità spegnere la
   modifica della pianificazione dei bonifici e i bonifici manuali/istantanei
   da parte dei professionisti: altrimenti potrebbero mandarsi in banca i
   soldi ancora bloccati (§267). Nella stessa pagina lasciare spenti
   "Rimborsi" e "Gestione contestazioni": rimborsi e contestazioni li
   gestisce il sito, altrimenti i conti del sito non tornerebbero (§268).
   Attenzione: con le perdite a carico di Stripe la documentazione dice che
   dalla Dashboard Express non si può togliere la gestione delle
   contestazioni; se Stripe non la lascia spegnere, controllare che una
   prova mandata dal professionista su Stripe non si scontri con quella
   mandata da Admin → Pagamenti.
   Dal 28/10/2026 su Render ci sono le chiavi **di prova** della sandbox
   (docs/changelog/2026-10-28-stripe-prova.md, guida in
   `/mnt/project-files/analisi/stripe-prova/guida-chiavi-prova.md`). Al
   passaggio alle chiavi vere: rifare fuori dalla sandbox IVA, i 6 prezzi,
   i due webhook e tutte le variabili `STRIPE_*`; azzerare nel database gli
   ID Stripe di prova (`professional_fiscal_profiles.stripe_connect_account_id`
   con `stripe_charges_enabled`/`stripe_payouts_enabled`/
   `stripe_manual_payouts_at`/`stripe_negative_debit_at`, clienti e
   abbonamenti Stripe, pagamenti dei lavori di prova): con le chiavi vere
   non esistono e bloccherebbero i pagamenti; nel profilo della piattaforma
   Connect correggere la motivazione scritta durante le prove ("addebiti
   indiretti": sono addebiti diretti sul conto del professionista).
   Subito dopo aver creato i due webhook veri: dalla Dashboard mandare un
   evento di prova `checkout.session.completed` **dall'endpoint Connect** e
   controllare che compaia una riga in `stripe_webhook_events` (decisione di
   Luca del 09/11, collaudo E3-06): l'acconto nasce sul conto del
   professionista e il suo avviso arriva solo lì. Creare i webhook con la
   versione API più recente (`invoiceSubscriptionId` legge il formato
   nuovo delle fatture). Se l'avviso manca, il lavoro nasce lo stesso al
   ritorno del cliente o nel giro orario, con un avviso su Sentry
   (docs/changelog/2026-11-08-lavori-e-pagamenti-api.md).
   Il prelievo dal conto del professionista (account debit, 1,4%) richiede
   il suo consenso esplicito: è nei Termini, da far confermare all'avvocato. Attivare Smart Disputes (Impostazioni →
   Contestazioni): Stripe risponde da solo alle contestazioni con le prove,
   costa il 30% delle contestazioni vinte (deciso da Luca il 19/10/2026: lo
   attiva lui prima del lancio). Salvare la
   configurazione del Customer Portal (Impostazioni → Fatturazione → Portale
   clienti: metodi di pagamento e fatture sì, cambio piano e annullamento no,
   li gestisce il sito) e impostare un descrittore abbreviato corto (max 10
   caratteri, es. il marchio) per il nome del professionista sull'estratto
   conto (docs/CHANGELOG.md §238). Spegnere l'Adaptive Pricing
   (Impostazioni → Pagamenti → Adaptive Pricing): il codice lo spegne già in
   ogni Checkout (`EUR_ONLY`), questa è la seconda sicurezza perché clienti
   e contestazioni restino sempre in euro (docs/changelog/2026-10-28-stripe-prova.md).
   Usare una chiave limitata (`rk_`) al posto di quella segreta. Dopo il
   primo pagamento vero, controllare nel listino dell'account la commissione
   per contestazione: il codice la legge da Stripe e ripiega su 20 €
   (`STRIPE_DISPUTE_FEE_EUR_CENTS`), i testi non la citano in cifra (E3-12,
   docs/changelog/2026-11-08-legale-nel-codice.md). Nel pannello di Didit
   impostare la conservazione delle immagini del workflow e scriverne i
   giorni nella Privacy, punto 8 (domanda A16 per l'avvocato, prima L7). E Cloudinary reali (`CLOUDINARY_CLOUD_NAME`/
   `CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET`). **Piano di Cloudinary**: il
   gratuito vale circa 25 crediti al mese (circa 25 GB tra spazio e banda);
   con i video delle richieste (480p, al massimo 1 minuto, circa 5-8 MB l'uno)
   oltre un migliaio di video al mese serve il piano a pagamento (Plus, circa
   90 $ al mese). Controllare l'uso nel pannello di Cloudinary il primo mese
   (docs/changelog/2026-11-18-video-che-carica-ancora.md).
   **Da chiedere a Luca prima del lancio: filigrana sulle foto ingrandite?**
   Foto e video degli utenti non si scaricano più dal sito (PR #411), ma una
   foto dello schermo resta possibile. Una filigrana col nome del sito sulle
   foto ingrandite (trasformazione Cloudinary `l_text` solo nella vista
   grande, non sul file salvato) scoraggerebbe chi la ripubblica altrove, ma
   copre un po' la foto e il professionista vede peggio il problema. Consiglio
   del 18/11: non farla; decide Luca, con il nome del sito già scelto
   (docs/changelog/2026-11-18-video-massimo-un-minuto.md).
5bis. **Resend reali** (`RESEND_API_KEY`, dominio verificato su Resend +
   `RESEND_FROM_EMAIL` corrispondente) — senza queste variabili i
   promemoria anti no-show (§9/`EmailService`, già implementati e
   funzionanti) non vanno in crash ma semplicemente non partono: nessuna
   email reale finché queste due variabili non sono impostate su Render,
   stesso pattern già usato per Stripe/Cloudinary/Google.
   ⚠️ **Senza un dominio proprio le email arrivano solo al titolare
   dell'account Resend** (richiesta esplicita dell'utente di tenerlo in
   checklist): finché non si verifica un dominio, Resend consegna solo
   all'indirizzo con cui è stato creato l'account — va bene per provare,
   non per i professionisti veri. Per usarlo davvero:
   1. Comprare un dominio (~€10/anno, es. `manovia.it`): `vercel.app` non
      è nostro e non si può verificare.
   2. Resend → Domains → Add Domain, poi copiare i record DNS mostrati nel
      pannello del registrar del dominio.
   3. Su Render impostare `RESEND_FROM_EMAIL` =
      `Manovia <notifiche@tuodominio.it>`.
   Verificato dall'utente: con il mittente di prova `onboarding@resend.dev`
   l'email del nuovo lead arriva, ma **in spam**. Il dominio proprio risolve
   anche questo: oltre ai record SPF/DKIM chiesti da Resend, aggiungere un
   record DMARC (`_dmarc`, es. `v=DMARC1; p=none;`) e provare l'invio su
   Gmail/Outlook prima di reclutare i professionisti.
5ter. **Dominio vero prima di stampare i QR** (docs/changelog/2026-11-08-canale-del-professionista.md):
   il QR del link personale `/p/<codice>` prende l'indirizzo da
   `FRONTEND_URL` (Render), il link mostrato, il messaggio di invito e il
   pulsante per il sito da `SITE_URL` (`apps/web/src/lib/siteUrl.ts`).
   Cambiarli insieme sul dominio definitivo **prima** di dare ai
   professionisti la pagina "Il tuo link": un QR stampato con
   `applicazione-web.vercel.app` non si aggiorna. Al cambio di dominio il
   vecchio indirizzo deve rimandare al nuovo. Lo stesso vale per il bollino
   con le stelle (`/p/<codice>/bollino.svg`, incollato sui siti dei
   professionisti), l'invito "Porta un collega" e i link dei partner
   (docs/changelog/2026-11-09-passaparola.md).
6. Credenziali Stripe **Connect** reali per i pagamenti MANOVIA (distinte
   dalle chiavi Stripe Checkout del punto 5 — abilitano i pagamenti
   professionista↔piattaforma, non solo abbonamenti/boost/lead).
6bis. **Dati societari reali sull'account Stripe di Manovia** (ragione
   sociale, P.IVA, sede legale) prima del lancio: `invoice_creation:
   { enabled: true }` è già attivo su `createLeadCheckout`/
   `createBoostCheckout` (`apps/api/src/billing/billing.service.ts`,
   CEO — consiglio esperti, richiesta esplicita dell'utente) e genera già
   una ricevuta Stripe scaricabile dal professionista, ma finché
   l'account Stripe stesso porta dati provvisori/di test quella ricevuta
   non è un documento fiscale valido — è plumbing tecnico pronto, non
   fatturazione risolta. Da verificare (dashboard Stripe → Impostazioni
   azienda) prima di andare live, insieme al punto 7 sotto (ruolo fiscale
   esatto), che resta comunque la decisione a monte: non basta
   aggiornare l'account Stripe se il ruolo fiscale di Manovia
   nell'intermediazione non è ancora stato chiarito con un
   commercialista.
6ter. **Openapi e Didit intestati all'azienda** (decisione dell'utente del
   14/10/2026, docs/CHANGELOG.md §243): gli account Openapi (controllo di
   codice fiscale e P.IVA) e Didit (documento e selfie) sono aperti da Luca a
   nome personale **solo per le prove**. Prima del lancio: aprirli o
   intestarli all'azienda (fatture all'azienda, accordo DPA con Didit per i
   dati biometrici), generare chiavi nuove e sostituirle su Render; poi
   revocare quelle di prova. Con le chiavi vere **togliere `DIDIT_SANDBOX`**
   da Render (con `true` il confronto tra documento e dati fiscali viene
   saltato, docs/CHANGELOG.md §272) e mettere `OPENAPI_SANDBOX=false`.
6quinquies. **Controllo a mano dell'identità** (docs/changelog/2026-12-10-verifica-a-mano.md):
   nella console Didit (anche quella dell'azienda) creare il secondo flusso
   "Controllo a mano" (ID Verification senza Liveness, Face Match, NFC e Face
   Search, più un Questionnaire con una foto "tu con il documento in mano",
   tutte le risposte In Review) e mettere il suo id in
   `DIDIT_MANUAL_WORKFLOW_ID` su Render. Provarlo una volta: Approve e Decline
   dalla console devono arrivare al sito. Stato 16/12/2026: la chiave su
   Render è dell'account Didit 2 (app "Professionisti"); lì il flusso
   "Verifica manuale documento" (questionario "Foto con documento", Revisione
   manuale) è pubblicato in Sandbox e provato dal vivo (Rifiuta e Approva da
   Admin). Al lancio va rifatto uguale nell'app di produzione (con crediti
   Didit, lo fa Claude, ok di Luca 16/12) e l'id nuovo va su Render, insieme a
   `DIDIT_ORG_ID` e `DIDIT_APP_ID` dell'app di produzione (i due codici
   dell'indirizzo della console: servono al link diretto alle foto in Admin). Con
   Decline scrivere sempre il motivo nel commento: lo legge il professionista
   (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md).
   Il passo **ID Verification** (solo documento) serve davvero: senza, in
   /admin/verifiche "Confronta i dati del documento" dice che i dati non sono
   stati letti, e niente avvisi né impronta del numero
   (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md). Prova: un
   controllo a mano in Sandbox, poi "Confronta i dati del documento" deve
   mostrare nome e cognome letti.
   Conservazione nella console Didit: 1 anno (piano gratuito, scelta di Luca
   del 15/12/2026); il codice cancella dopo 3 anni, vedi "Da fare dopo il lancio".
6quater. **Bonifici manuali dei professionisti sull'account Stripe vero**
   (scelta dell'utente del 14/10/2026: soldi bloccati sul conto Stripe del
   professionista fino alla conferma del cliente, al massimo 90 giorni):
   sull'account Stripe definitivo impostare i bonifici dei conti collegati in
   manuale (Impostazioni Connect → bonifici), come sull'account di prova, e
   verificare con un pagamento di prova che il bonifico parta solo alla
   conferma.

**Fiscale — richiede la firma di un vero commercialista/avvocato
tributario, non solo lavoro tecnico** (le 5 domande del CFO, dettagliate in
`docs/CHANGELOG.md` §88/§113):
7. Ruolo fiscale esatto di Manovia nell'intermediazione del pagamento
   (mandato con/senza rappresentanza vs. commissione).
8. Chi emette fattura al cliente finale per il lavoro svolto.
9. Trattamento IVA corretto della commissione trattenuta da Manovia.
10. Se la "consideration" DAC7 deve includere anche i pagamenti `DIRECT`
    fuori piattaforma (`Dac7Rule.includeDirectPayments`, oggi `true` di
    default, un'ipotesi di lavoro non confermata).
11. Verifica delle condizioni contrattuali B2B/B2C quando Stripe verrà
    attivato (diritto di recesso abbonamenti SaaS, fatturazione
    elettronica) — dipende da come sarà strutturata l'offerta commerciale
    reale.

**Legale — richiede un avvocato** (richiesta esplicita dell'utente, consiglio
CEO sulle segnalazioni, `docs/CHANGELOG.md` §144):
11bis. **Aggiornare `/termini`** con: le misure che possiamo prendere su una
    segnalazione (nascondere un contenuto, togliere un profilo dalla
    ricerca, sospendere un account), come si contesta una decisione (pagina
    `/segnalazioni`, reclamo interno DSA art. 20), il punto di contatto
    unico per utenti e autorità (DSA art. 11-12) e le regole sui contenuti
    (art. 14). Oggi `/termini` dice solo "possiamo sospendere/rimuovere" e
    non parla né di reclamo né di segnalazioni. Il testo va scritto o
    verificato da un avvocato, non solo riformulato nel codice. Aggiungere
    anche il regolamento delle segnalazioni sui lavori (bozza pronta in
    `docs/legale/regolamento-controversie.md`, con i punti da verificare,
    tra cui la clausola "non rispondiamo di danni").
11ter. **Far verificare la dicitura di registrazione dei clienti** (docs/CHANGELOG.md
    §176): al posto delle caselle, "Continuando accetti i nostri Termini di
    Servizio, confermi di aver letto e compreso la nostra Privacy Policy e
    di avere almeno 18 anni". Il professionista ha ancora le caselle.

**Fiscale — solo lavoro tecnico**:
12. Integrazione reale con il tracciato ufficiale DPI23 dell'Agenzia delle
    Entrate (Desktop Telematico) — l'export DAC7 attuale è una bozza
    JSON/XML interna, non il formato ufficiale validato.
13. ~~Percentuale di commissione MANOVIA~~ — dal 27/10/2026 trattenuta
    unica del 7% + IVA tutto compreso sui pagamenti online (docs/CHANGELOG.md
    §378, prima 5% più i costi di Stripe, §168). Se Luca sceglie un'altra
    percentuale: `ONLINE_APP_FEE_PERCENT` e la regola in Admin → Finanza.
14. **Fatture della piattaforma** (fatto il codice, docs/CHANGELOG.md §378):
    prima del lancio (a) compilare i dati della società e "Fatture da" in
    Admin → Finanza → "Le nostre fatture", PEC compresa (Openapi la usa per
    la conservazione); "Fatture da" = giorno del lancio, mai prima
    dell'ultima prova (gli account di prova sono comunque esclusi, e la riga
    sotto i dati dice quanti movimenti di prova ci sono,
    docs/changelog/2026-11-08-fatture-e-fisco-collaudo.md); (b) `OPENAPI_TOKEN_SDI` su Render con
    `OPENAPI_SANDBOX=true`, poi in Finanza "Prova l'invio allo SdI" (§379:
    registra la società, manda una fattura da 1 €, simula e legge l'esito)
    e solo con tutti i passi verdi togliere la sandbox. **Prova FATTA il
    24/11/2026** da Luca, tutti i passi verdi (registrazione, invio, esito
    "Consegnata"), con dati di prova: "Prova SRL", partita IVA inventata
    69232320585 (la 12345678903 nella sandbox di Openapi è già presa) e
    "Fatture da" 2027-12-31. Al lancio: sostituire tutti i dati di prova con
    quelli veri della società, token Openapi di produzione, `OPENAPI_SANDBOX`
    tolto, "Fatture da" = giorno del lancio, e se serve email e spunta del
    commercialista nel riquadro "Commercialista della società"
    (docs/changelog/2026-11-24-fatture-del-mese-zip.md). **Attività a orario
    dopo il passaggio ai piani a pagamento** (docs/changelog/2026-11-24-scadenze-fiscali-attivita.md):
    il primo mese controllare in `cron_runs` che `InvoicesService.runMonthly`
    (1° alle 7), `CompanyAccountantService.sendMonthly` (5 alle 9) e
    `InvoicesService.checkMonthSdiChain` (16 alle 9) siano partiti
    all'orario e non solo recuperati al risveglio, e che il passo "Attività a
    orario" del workflow Uptime sia verde. **Conservazione**: scaricare dalla
    console Openapi il documento conservato della prima fattura vera (o farsi
    confermare per iscritto dal loro supporto che l'invio con
    `/invoices_legal_storage` la conserva 10 anni) e chiudere la domanda C38
    col commercialista (seconda copia nel servizio gratuito dell'Agenzia).
    **Prima fattura vera dopo il lancio** (docs/changelog/2026-12-01-fatture-controllate-con-lo-schema.md):
    guardarne l'esito in Fisco e fatture → Registro invii (deve diventare
    "Consegnata" o "Nel cassetto fiscale") e, se lo SdI o Openapi la
    scartano per il trasmittente (`IdTrasmittente`, oggi il nostro codice
    fiscale), chiedere a Openapi quale codice vuole in produzione. Le
    fatture sono già controllate in CI con lo schema ufficiale FatturaPA
    1.2.4; quando l'Agenzia ne pubblica uno nuovo, aggiornare
    `apps/api/src/accounting/fatturapa-xsd/`; (c) email di Stripe ai clienti: restano accese sia le ricevute dei
    pagamenti sia le fatture finalizzate (decisione di Luca del 2/11: il
    commercialista fa un doppio controllo). Il PDF "fattura" di Stripe ha un
    numero diverso dalla nostra ABB: dal 24/11 porta in fondo "Copia di
    cortesia, non valida ai fini fiscali" (docs/changelog/2026-11-24-copia-di-cortesia-stripe.md);
    in Live mettere la stessa frase anche in Stripe → Impostazioni →
    Fatturazione → Modello di fattura, piè di pagina predefinito. Far
    confermare al commercialista che non crea doppie registrazioni (domanda F
    del pacchetto, C4). Lo storico
    fatture nel portale clienti è già spento dal codice (portale "Solo la carta");
    (d) dare al commercialista il pacchetto `analisi/pacchetto-commercialista/`
    dei file del progetto (PDF di ogni documento, XML, domande A-E; si
    rigenera con `scripts/pacchetto-commercialista.ts` di `apps/api`); (e) controllare nei log di Resend che arrivino gli allegati
    (file del calendario, PDF e foglio di calcolo al commercialista).

**Claim non veritieri pubblicati dal vivo** (decisione esplicita
dell'utente, §113: non riformulare il testo nel frattempo — costruire
davvero la verifica prima):
15. ~~Claim "Profili verificati"~~ — il badge "Verificato" lo dà solo la
    verifica di documento e selfie con Didit (docs/CHANGELOG.md §253, §338;
    la verifica manuale dell'admin è stata tolta). Prima del lancio:
    controllare nella console Didit che il flusso (`DIDIT_WORKFLOW_ID`)
    comprenda documento, prova di presenza (liveness) e confronto del volto,
    perché il sito scrive "identità controllata con documento e selfie";
    lanciare `/mnt/project-files/analisi/badge-verifica/query-dati-veri.sql`
    sul database vero il giorno dopo aver tolto `DIDIT_SANDBOX` (la query 1
    deve dare zero righe: i badge dati in prova cadono da soli col controllo
    delle 9, docs/CHANGELOG.md §338, e quei professionisti ricevono l'email
    "Badge Verificato tolto").
16. ~~Risposte di `WhatIfSection.tsx` con promesse inesistenti~~ —
    allineate alle regole reali di pagamento e segnalazioni
    (docs/CHANGELOG.md §168).
    Se la verifica KYC reale non fosse pronta per il lancio, il punto 15
    va comunque corretto/rimosso prima di andare in
    produzione — non deve mai restare un'affermazione falsa pubblicata dal
    vivo.

**Giorno del lancio** (richiesta esplicita dell'utente: "ricorda questo
prima del lancio"):
0. **Rendere il sito visibile ai motori di ricerca**: impostare
   `NEXT_PUBLIC_SITE_INDEXABLE=true` su Vercel (Settings → Environment
   Variables, ambiente Production) e rifare il deploy (Deployments →
   ultimo deploy → Redeploy). Finché non si fa, il sito resta `noindex` e
   la sitemap vuota (docs/CHANGELOG.md §132). Subito dopo: inviare
   `/sitemap.xml` in Google Search Console.
0bis. **Impostare `LAUNCH_DATE`** su Render (AAAA-MM-GG, il giorno del
   lancio; meglio qualche giorno prima): da lì partono i mesi gratis dei
   professionisti e prima non scatta nessuna pausa (docs/CHANGELOG.md
   §170). Senza la data i professionisti non possono dare la carta per i
   mesi gratis (docs/changelog/2026-10-29-offerta-mesi-gratis.md): va
   fissata appena si conosce il giorno, così la danno prima del lancio e
   non finiscono in pausa ("Aggiungi la carta") il giorno stesso.
   Dal giorno dopo, alle 11:05, i professionisti già iscritti senza carta
   ricevono da soli un avviso (sito ed email) con la data di apertura
   (docs/changelog/2026-12-11-avviso-data-del-lancio.md): non serve
   scriverglielo a mano. Da quel giorno i dati fiscali si compilano solo
   dopo la carta (punto 5bis).
0ter. **Offerta mesi gratis** (Admin → Profili da confermare): controllare
   che sia quella voluta (di partenza 3 mesi) e, sul conto Stripe vero,
   provare una volta "Attiva i mesi gratis" e il passaggio a Plus (coupon
   `mese-base-gratis-1900`, creato da solo al primo uso).
0quater. **Prova dell'iscrizione completa con il piano** (Luca, 02/11/2026,
   docs/changelog/2026-11-02-registrazione-pro-grafica.md): con Stripe acceso
   e `LAUNCH_DATE` fissata, iscriversi come professionista da
   /per-professionisti → "Base" e controllare tutto il percorso: piano scelto
   in vista nei passi, conferma email, profilo, finestra "Attiva Base" dopo
   il primo salvataggio, carta su Stripe e passo "Piano e carta" segnato
   fatto. Finché Stripe e la data mancano quel passo non compare, quindi
   oggi non si può provare. Rifarla anche partendo da Plus.

**Prodotto**:
17. Rimuovere il blocco "Presto disponibile" (`WaitlistBlock`, homepage)
    quando l'offerta reale di professionisti in una città/categoria supera
    la soglia (`MIN_PROFESSIONALS_TO_SHOWCASE`) e la vetrina vera
    (`RealShowcase`) prende il suo posto.
18. ~~Promemoria automatici anti no-show~~ — fatto (email, vedi §9). SMS
    (Twilio) resta rimandato: nessun caso d'uso ancora non coperto
    dall'email.
21. **Nome e icona del marchio** (decisione dell'utente, 06/10/2026): per ora
    il sito si chiama "Professionisti"; il nome definitivo va scelto e
    cambiato prima del lancio. Per i testi (sito, app, email) basta
    `BRAND.name` in `packages/shared/src/brand.ts` (docs/CHANGELOG.md §199).
    A parte restano l'icona (`icon.svg`, `icon-192.png`, `icon-512.png`,
    `apple-icon.tsx`, `opengraph-image.tsx` in `apps/web/src/app`, il
    disegno in `packages/ui/src/Logo*.tsx`), `apps/mobile/app.json` e
    `RESEND_FROM_EMAIL` su Render; logo delle email da `EMAIL_LOGO_URL` o, di
    default, `icon-192.png` del sito.
21bis. **Email di assistenza reale**: le email e alcune pagine indicano
    `supporto@professionisti.it`, provvisoria come il nome. Crearla col dominio
    del punto 5bis e aggiornarla in `BRAND.supportEmail`
    (`packages/shared/src/brand.ts`): vale per email e pagine.
22. **Promemoria su WhatsApp con Meta** (deciso da Luca il 28/10/2026,
    codice pronto e spento, docs/changelog/2026-10-28-promemoria-whatsapp.md).
    Con la società: Business Manager verificato, SIM aziendale, nome
    visualizzato con il marchio definitivo, carta nel Billing Hub, i 5
    modelli di `docs/whatsapp-modelli.md` approvati con il dominio vero,
    variabili su Render (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
    `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`), webhook
    registrato, prova con un numero vero. Accettare i termini e i Data
    Processing Terms di Meta (domanda A24 per l'avvocato, prima 69). "Come funziona"
    in home dice già "email e WhatsApp" (Luca, 09/11/2026, PR #260): se al
    lancio il canale non è acceso, togliere "e WhatsApp" dalla frase
    (`QuoteExampleSection.tsx`) e, dal 19/11/2026
    (docs/changelog/2026-11-19-whatsapp-nelle-scritte.md), dall'elenco
    "Compreso in ogni livello" (`packages/shared/src/plans.ts`) e dalla FAQ
    "Il cliente riceve un promemoria dell'appuntamento?"
    (`packages/shared/src/faq.ts`). Appena acceso, aggiungere in `/sicurezza`
    che il codice WhatsApp si scrive solo sul sito (riproporlo a Luca).
    Da riprendere quando l'avvocato risponde alla domanda A25, prima 70 (Luca,
    28/10/2026): promemoria WhatsApp anche ai clienti dei lavori esterni
    dell'agenda (non iscritti al sito), mandato per conto del professionista.
    Oggi quei clienti non ricevono nulla.
23. **Conferma email obbligatoria** per i professionisti (docs/CHANGELOG.md §178)
    e, dal 05/11/2026, per il cliente prima di accettare un preventivo
    (docs/changelog/2026-11-05-verifica-email-cliente.md; la richiesta e la
    chat restano libere): già nel codice, ma spenta. Dopo aver verificato il dominio su Resend (punto
    5bis) e provato che il link arriva a un indirizzo qualunque, impostare
    `EMAIL_VERIFICATION_REQUIRED=true` su Render. Prima di allora nessuno
    tranne il titolare dell'account Resend riceverebbe il link.
    La stessa variabile accende le clausole da approvare a parte per chi ha la
    partita IVA (`docs/changelog/2026-12-23-clausole-da-approvare.md`): **prima
    del lancio va accesa**, e si prova una volta il codice da `/dashboard/clausole`.
    Dal 28/10/2026 (`docs/changelog/2026-10-28-verifica-email-con-link.md`)
    la cosa da fare è il **pulsante** dell'email; il codice di 6 cifre resta
    in piccolo sotto, di riserva. Provare da telefono con una casella Gmail e
    una Outlook (arrivo in pochi secondi, niente spam, pulsante che apre la
    pagina con "Conferma la mia email" anche dal browser interno dell'app di
    posta) e, con una casella aziendale con antivirus dei link (es. Outlook
    con Safe Links), che l'email resta da confermare finché non si tocca il
    pulsante. Finché la variabile è spenta, l'attesa mostra "Lo faccio dopo".
    Stato al 19/10/2026: la variabile è su `false` su Render, in attesa del
    dominio (punto 5bis). Dopo il dominio, prima di riaccenderla, provare anche
    che la conferma da un altro dispositivo funziona: registrazione dal PC, link
    aperto dal telefono, la pagina del PC passa avanti da sola e compare il
    popup "Email verificata" (docs/CHANGELOG.md §259).
24. **Cloudflare Turnstile anti-bot** (registrazione, recupero password, contatti) — codice fatto
    (docs/CHANGELOG.md §204), resta spento finché non si mettono le chiavi:
    1. Cloudflare (account gratuito) → Turnstile → Add widget, modalità
       "Managed", dominio del sito (`applicazione-web.vercel.app`, più il
       dominio definitivo quando ci sarà).
    2. `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (site key) su Vercel + nuovo deploy.
    3. `TURNSTILE_SECRET_KEY` (secret key) su Render.
    Mettere prima la chiave su Vercel e poi quella su Render: al contrario,
    per qualche minuto le registrazioni con email verrebbero rifiutate.
25. ~~Email transazionali mancanti~~ — fatto (docs/CHANGELOG.md §185):
    benvenuto, richiesta inviata, preventivi e date, lavori, pagamenti,
    recensioni, recupero password, con modello unico. Partono a tutti solo
    dopo il dominio su Resend (punto 5bis); il nome del marchio si cambia in
    `apps/api/src/email/email-brand.ts` (punto 21).

**Infrastruttura/qualità del codice** (CEO, audit tecnico — "zero test
automatici, zero CI/CD, e soprattutto `prisma db push --accept-data-loss`
gira ad ogni deploy in produzione — con dati reali di utenti paganti, un
push che droppa una colonna è perdita dati silenziosa"). CI minima
(`.github/workflows/ci.yml`, typecheck+build+test su ogni push), prima
infrastruttura di test reale (Vitest — commissione piattaforma, creazione
Booking da preventivo, gate contatti cliente) e CORS ristretto a
`FRONTEND_URL` (`apps/api/src/main.ts`) sono **già fatti**, vedi §9. Restano
aperti solo:
19. ~~Passo manuale di baseline sul database Render~~ — non più
    necessario: fatto in automatico dallo script `start` al primo `P3005`
    (vedi §2 e `docs/CHANGELOG.md` §128).
20. Postgres free che scade ogni 30 giorni — vedi punto 4bis più sopra
    (voce principale di questo problema, in cima alla checklist perché è
    un rischio operativo ricorrente, non solo tecnico).
26. ~~**Prove automatiche nel browser dei percorsi principali**~~ — fatto
    (controllo dell'11/12/2026): le prove Playwright in `e2e/tests/` coprono
    richiesta, preventivo, accettazione, segnalazioni, API spenta con
    "Riprova" (`errore-di-rete.spec.ts`) e orari con il browser in un altro
    fuso (`date-preventivo.spec.ts`), e girano nella CI. Testo di allora:
    (revisione
    esterna del piano, 21/10/2026, thread "Revisione esterna del piano CEO"):
    la CI prova solo l'API. Servono 3-4 prove (Playwright, già nel
    container) con account di prova: cliente che cerca e manda la richiesta,
    professionista che risponde col preventivo, cliente che lo accetta,
    admin che vede la segnalazione. Più una prova con l'API spenta (deve
    comparire "Riprova", docs/CHANGELOG.md §284-§285). Più una prova degli
    orari dell'agenda (decisione dell'utente, 22/10/2026, §287, §288 e §290): un
    preventivo alle 09:00 deve comparire alle 09:00 in agenda, nel
    riquadro dell'appuntamento, in Oggi e lato cliente, con il browser in
    un fuso diverso dall'Italia (es. `timezoneId: "America/New_York"` di
    Playwright) e d'estate e d'inverno (prima e dopo il 25/10).
27. ~~**Misure del percorso**~~ — fatto (controllo dell'11/12/2026): in
    Admin → Andamento i passi del cliente (`clientFunnel` in
    `apps/api/src/admin/site-stats.service.ts`) e del professionista
    ("Iscrizione passo per passo", `apps/api/src/admin/signup-funnel.ts`), dal
    lancio e senza account di prova. Testo di allora: contare ricerca → profilo →
    richiesta inviata → preventivo → accettato, e per i professionisti
    iscrizione → profilo pubblico → primo preventivo → primo lavoro. Nel
    nostro database, come le ricerche della PR #92 (gli eventi di Vercel
    Analytics richiedono il piano a pagamento), senza dati personali.

28. **Sicurezza: cose da fare negli account** (controllo sicurezza del
    22/10/2026, docs/CHANGELOG.md §292, dettaglio in
    `/mnt/project-files/analisi/controllo-sicurezza.md`):
    - **Backup del database**: con il piano a pagamento (punto 4bis) Render
      fa i backup giornalieri. Provare una volta il ripristino su un
      database di prova, prima del lancio.
    - **Account, chiavi e copie** (16/11/2026): gestore di password con
      tutte le variabili e `FISCAL_DATA_KEY` anche su carta, accesso di
      emergenza a una persona di fiducia, carta di riserva sui servizi,
      Time Machine + copia mensile del repo, cartella del progetto scaricata
      sul Mac. Passi uno per uno in `docs/ops/protezione-account.md`.
    - **Copia esterna automatica del database** (decisione di Luca del
      16/11/2026): una copia cifrata a settimana su Backblaze B2 in UE
      (Amsterdam), cancellata dopo 30 giorni, con avviso se fallisce.
      **Accesa il 9/12/2026** (docs/changelog/2026-12-09-copia-database-accesa.md):
      prima copia riuscita, Backblaze nella Privacy, ripristino provato da
      solo a ogni copia. Restano: riscrivere `BACKUP_DATABASE_URL` ogni volta
      che il database cambia (ogni mese finché è Free, poi al passaggio a
      Basic); una volta prima del lancio Luca scarica un file dal bucket e
      lo apre con la frase (`docs/ops/copia-esterna.md`); DPA di Backblaze
      con l'account della società (punto 51). Non più di 30 giorni: lo
      promette la Privacy (punto 5).
    - ~~**`FISCAL_DATA_KEY` su Render**~~ — fatto (24/10/2026). Non
      perderla e non cambiarla più: all'avvio l'API ricifra da sola IBAN e
      codici fiscali salvati con la chiave vecchia.
    - ~~**`ADMIN_ENTRY_PATH` su Vercel**~~ — fatto (24/10/2026): `/admin`
      risponde "pagina non trovata" finché da quel browser non si visita una
      volta `https://<sito>/<ADMIN_ENTRY_PATH>`. Conservare il link: se si
      perde, basta cambiarlo su Vercel e rifare il deploy.
    - **Togliere `ADMIN_BOOTSTRAP_SECRET` da Render** prima del lancio, quando
      il database è quello a pagamento e il primo admin esiste (gli altri si
      nominano da `/admin/utenti`). Fino ad allora resta: il database gratuito
      si azzera e il primo admin va ricreato; dal docs/CHANGELOG.md §359
      `/admin/promuovi` funziona solo se non esiste nessun admin.
    - **Verifica in due passaggi degli admin** (§359): attivarla appena va in
      linea (telefono perso: codice via email); prima del lancio avere almeno due
      super admin, così uno può azzerare la verifica dell'altro.
    - **Repo GitHub pubblico** (decisione di Luca del 15/12/2026): resta
      pubblico, niente da fare. Con il piano gratuito un repo privato avrebbe
      solo 2.000 minuti al mese di controlli automatici e niente CodeQL
      gratis. Quindi nel repo mai segreti né testi dei clienti.
    - ~~**Avvisi di sicurezza di Dependabot**~~ — fatto (24/10/2026,
      docs/CHANGELOG.md §302): accesi "Dependabot alerts" e "Dependabot
      security updates" (raggruppati). Gli aggiornamenti mensili partono dal
      file `.github/dependabot.yml`.
    - **Chiavi Google**: la chiave del browser (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`)
      limitata ai siti `https://<dominio>/*` in Google Cloud → Credenziali;
      la chiave server (`GOOGLE_MAPS_API_KEY`) limitata alle sole API usate
      (Geocoding, Places API (New), Maps Static, Routes).
    - **Tetto di spesa su Google Cloud** (docs/CHANGELOG.md §293): in
      Google Cloud → API e servizi → ogni API → Quote, un limite al giorno
      per Places API (New), Maps Static e Geocoding, più un avviso di budget
      in Fatturazione → Budget e avvisi. L'API ha già un suo tetto
      giornaliero sulle rotte aperte a tutti (dall'08/11/2026 suggerimenti
      1000, dettagli indirizzo e CAP 500, mappe fisse 500, vicino alla quota
      gratuita); `GOOGLE_PUBLIC_DAILY_LIMIT` su Render lo cambia per tutte.
      Budget con avviso a 20 €.
    - **Sentry attivo**: `SENTRY_DSN` impostata su Render e avvisi email
      accesi in Sentry (Alerts), con una prova.
    - **Variabili del servizio EU** (controllo 08/11/2026, E9-03): su
      `professionisti-api-eu` controllare che ci siano `FISCAL_DATA_KEY`
      (se manca, impostarla subito e non cambiarla più), `SENTRY_DSN`,
      `STRIPE_TAX_RATE_IVA`, `LAUNCH_DATE`. Elenco completo in
      `docs/ops/variabili.md`.
    - **Avvisi**: notifiche di GitHub Actions alla casella letta, segreti
      `UPTIME_EMAIL`/`UPTIME_PASSWORD` rifatti con un account di prova del
      database nuovo, `E2E_STRIPE_SECRET_KEY` presente (senza, ora i
      controlli falliscono apposta): `docs/ops/avvisi.md`.
    - **Prova di ripristino del database** e rollback: passi in
      `docs/ops/ripristino.md` e `docs/ops/rollback.md`, da provare una
      volta su un database di prova e correggere dove non tornano.
    - **Verifica in due passaggi** su GitHub, Render, Vercel, Stripe,
      Cloudinary, Resend, Google Cloud, Didit, Openapi e sull'email usata
      per questi account.
    - ~~**Next.js 15**~~ — fatto (PR #103, docs/CHANGELOG.md §297).

29. **Verifiche di sicurezza prima del lancio** (controllo approfondito,
    docs/CHANGELOG.md §293, dettaglio in
    `/mnt/project-files/analisi/controllo-sicurezza-adesso.md`). Le fa un
    thread, sull'anteprima o su una copia del sito, tranne dove scritto:
    - **OWASP ZAP** (scansione base e completa) sull'anteprima Vercel e
      sull'API: nessuna voce alta. Primo giro fatto il 25/11/2026 con ZAP e
      Nuclei, anche dopo l'accesso con gli account di prova cliente e
      professionista: nessuna falla grave, correzioni unite
      (docs/changelog/2026-11-25-correzioni-test-sicurezza.md, rapporto in
      `/mnt/project-files/analisi/test-sicurezza-attacco-simulato.md`).
      **Da rifare la settimana del lancio** (decisione di Luca del
      25/11/2026), sul database nuovo e con le chiavi definitive, come
      ultimo controllo: stesso giro, anche dopo l'accesso, a frequenza
      bassa e senza aggirare il firewall di Vercel né Turnstile. Come
      rifarlo dal container cloud: memoria del progetto
      `test-sicurezza-25-11`.
    - **Stripe CLI**: webhook ripetuti, fuori ordine e con firma sbagliata;
      importi e rimborsi manomessi.
    - **k6**: i limiti al minuto tengono davvero, anche dopo un riavvio di
      Render.
    - ~~**OWASP ASVS livello 2 e API Security Top 10 2023**, voce per
      voce~~ — fatto il 25/11/2026 (`/mnt/project-files/analisi/asvs-livello-2.md`):
      restano tre voci da decidere con Luca (foto su Cloudinary dopo la
      chiusura dell'account, elenco delle password comuni, numeri in lettere
      in chat).
    - **Mappa dei dati personali definitiva** e DPIA della verifica con
      selfie: scritte il 25/11/2026
      (`/mnt/project-files/analisi/mappa-dati-e-dpia-selfie.md`), da far
      vedere all'avvocato (domande A38-A40). Luca: conservazione minima delle
      immagini nel pannello Didit e DPA di Didit.
    - **Stripe CLI**: fatto in locale il 25/11/2026 con webhook firmati da
      noi (firma sbagliata, evento vecchio, contenuto cambiato, ripetuto,
      contemporaneo, non pagato, fuori ordine): tutto tiene.
    - **Piano per gli incidenti**: scritto il 16/11/2026 in
      `docs/ops/emergenza.md` (cosa è giù, rollback, ripristino, chiavi da
      cambiare, Garante entro 72 ore, registro delle violazioni). Resta da
      provarlo insieme alla prova di ripristino del database del punto 28
      (la fa Luca), col foglio
      `/mnt/project-files/analisi/prova-piano-emergenza.md`.
    - **Penetration test esterno** (una o due giornate, da uno studio o un
      professionista): è l'unica verifica davvero indipendente. Lo sceglie
      e lo paga Luca. Testo da mandare agli studi:
      `/mnt/project-files/analisi/pentest-esterno-richiesta.md`.

**Visibilità su Google (SEO)** (thread "Visibilità su Google (SEO)",
22/10/2026, controllo in `/mnt/project-files/analisi/seo-controllo.md`):
Luca ha scelto di farle poco prima del lancio, quando nome e sito sono
definitivi. Già fatte (docs/CHANGELOG.md §295): H1, canonical, indirizzo
leggibile del profilo, pagina "non trovata", percorso Home › Categoria ›
Città, pagine vuote fuori da Google.
30. **Dominio vero nel sito**: vanno cambiati **dieci posti** (anche
    `FRONTEND_URL` su Render, senza il quale il sito resta vuoto, Google
    OAuth, Turnstile, Resend, uptime, Stripe). Elenco e prova finale in
    `docs/ops/cambio-dominio.md` (controllo dell'08/11/2026, E9-09). Per il
    sito basta la variabile `NEXT_PUBLIC_SITE_URL` su Vercel col dominio nuovo
    (es. `https://www.nome.it`, senza barra finale) e un nuovo deploy, nessuna
    modifica al codice (`apps/web/src/lib/siteUrl.ts` la legge: canonical,
    sitemap, dati strutturati e anteprime, E8-09); poi il redirect permanente
    da `applicazione-web.vercel.app`. Controllare con `curl` il canonical di
    home, una pagina città e un profilo.
31. **Google Search Console**: verificare il dominio (record DNS) e inviare
    `/sitemap.xml` (punto 0). Controllare dopo qualche giorno "Pagine" e
    "Esperienza".
32. **Anteprima dei link (WhatsApp, Facebook)**: l'immagine del profilo con
    foto (o iniziali), nome e mestiere c'è già
    (`professionista/[id]/opengraph-image.tsx`, collaudo 08/11 E8-06); resta
    l'immagine generale col marchio definitivo (`app/opengraph-image.tsx`) e
    una prova del link di un profilo su WhatsApp dal dominio vero.
33. **Titoli e descrizioni**: nome del marchio nel titolo della home,
    "Trova e contatta un idraulico" (con l'articolo) nelle categorie, testo
    meno generico per `/cerca`; dati strutturati `Organization` + `WebSite`
    col nome definitivo. Nei titoli delle categorie le parole che la gente
    cerca (strategia SEO Latina, docs/CHANGELOG.md §296): "preventivi e
    pronto intervento"; per le pulizie "impresa di pulizie e colf".
34. **Foto delle categorie più leggere**: oggi arrivano intere (100-200 KB)
    anche nei riquadri piccoli, perché il ridimensionamento funziona solo
    per le foto su Cloudinary; testo alternativo breve su quelle foto. In
    home una foto profilo arriva in JPG pieno.
35. **Velocità della home**: troppo JavaScript (Lighthouse telefono 22/10:
    LCP 3,0 s, blocco 1,1 s; ricerca città LCP 4,5 s). Da rimisurare sul
    sito finito e sistemare.
36. **Aprire a Google solo sul dominio definitivo** (strategia SEO Latina,
    §296): nome e dominio decisi prima, poi `NEXT_PUBLIC_SITE_INDEXABLE=true`
    sul dominio vero, mai su `applicazione-web.vercel.app`. Il piano del
    giorno del cambio (redirect, Search Console, cosa controllare il giorno
    dopo) è in `/mnt/project-files/analisi/seo-strategia-latina.md`, sezione 4.
37. **Professionisti e scheda Google** (§296): al lancio un'email (o un
    riquadro in dashboard) che invita i professionisti a mettere il link al
    loro profilo nella loro scheda Google Business. In cima alle ricerche
    locali c'è quasi sempre la mappa di Google: è lì che li vedono i clienti.
38. **Dopo gli aggiornamenti di Next.js 15, React 19, NestJS 11, Expo 58,
    Prisma 6 e TypeScript 6** (PR #103, docs/CHANGELOG.md §297-§301):
    - **Confronto delle pagine nei controlli automatici**: oggi
      `pnpm --filter @professionisti/web confronto-pagine` si lancia a mano.
      Farlo partire a ogni PR, con un database di prova (seed) e l'API
      avviata nella CI, insieme alle prove del punto 26. Rilanciarlo
      comunque a mano una volta subito prima del lancio, su tutte le pagine
      e da telefono e computer: dopo le ultime PR va guardata anche "Oggi"
      del professionista con il meteo dei tre giorni (PR #126,
      docs/CHANGELOG.md §333, fotografata solo con l'API simulata).
    - **App mobile** (ora Expo 58, React 19, React Native 0.88): i pacchetti
      Android e iOS si generano, ma non è stata provata su un telefono vero.
      Prima di pubblicarla negli store: build con EAS e prova su un iPhone e
      un Android (l'app è comunque ancora da completare).
    - **Primo deploy su Render dopo la PR #103**: parte da sola una piccola
      migrazione di Prisma 6 (chiave delle relazioni molti-a-molti, nessun
      dato toccato). Controllare che arrivi l'email di deploy riuscito e che
      `/health` risponda.
39. **Agenda provata da 2-3 professionisti veri** (docs/CHANGELOG.md §311,
    decisione dell'utente del 24/10/2026): i 5 compiti (domani dove vado,
    chiudere un giorno, avvisare e navigare, lavoro completato, lavoro preso
    fuori dall'app) fatti da professionisti che non conoscono il sito, senza
    aiuto. Il test simulato del §311 non li sostituisce. Testo dei compiti e
    obiettivi nel documento "Verifica dell'agenda come un esperto UX".
40. ~~osv-scanner bloccante~~ — fatto (docs/CHANGELOG.md §335, PR #131):
    blocca la PR su qualunque libreria con vulnerabilità note; quelle usate
    solo per costruire o provare il codice e senza versione corretta vanno
    in `osv-scanner.toml` con il motivo (oggi deepmerge 4.3.1 e minimatch 3;
    zod 3 e node-forge tolti il 05/11/2026,
    docs/changelog/2026-11-05-avvisi-librerie.md).


41. **Segnalazioni dei contenuti (DSA)** (docs/CHANGELOG.md §319): dopo la
    verifica del dominio Resend, fare una segnalazione di prova come
    "contenuto illegale", decidere dal pannello admin e controllare nei log
    di Resend che siano partite le tre email (presa in carico, esito a chi
    segnala, decisione all'autore). Far vedere all'avvocato i punti 32-35 di
    `domande-commercialista-avvocato.md` e il punto 8 dei Termini.
42. **Dal problema ai mestieri: chiave Anthropic della società** (docs/CHANGELOG.md
    §394, decisione di Luca): dall'11/11/2026 su Render c'è già
    `ANTHROPIC_API_KEY` (Claude Haiku) con l'account di Luca e OpenRouter è
    stato tolto. Resta solo il passaggio all'account della società, al
    punto 50. Dal 23/12/2026 il codice non usa più OpenRouter
    (docs/changelog/2026-12-23-via-ia-gratuita.md): se su Render sono rimaste
    `OPENROUTER_API_KEY` e `OPENROUTER_MODEL` si possono cancellare, non fanno
    più nulla.
43. **Dopo il collaudo con gli agenti** (docs/changelog/2026-10-29-collaudo-tempo.md,
    prompt in `/mnt/project-files/analisi/collaudo-completo-prompt.md`): se per
    il collaudo si sono messe le chiavi di prova di Turnstile (quelle che
    passano sempre), rimettere le chiavi vere del punto 24 (prima Vercel con
    nuovo deploy, poi Render). Gli account "Collaudo ..." vanno eliminati da
    Admin → Utenti → "Elimina account di prova".

44. **Ricerca con foto** (docs/changelog/2026-11-13-ricerca-con-foto.md): si
    accende al lancio con `PHOTO_SEARCH_ENABLED=true` su Render **solo se il
    banco di prova con le foto supera la soglia** (testo più foto almeno al
    91%, solo foto almeno all'80%, 9 risposte su 10 entro 6 secondi, nessun
    pericolo mancato: con la sola foto contano solo i pericoli che si vedono
    nella foto, decisione di Luca del 13/11; analisi/ricerca-foto-versione-profonda.md).
    Banco: `apps/api/scripts/banco-foto.mjs`, foto e chiave in
    analisi/ricerca-foto/foto-grezze/ (la chiave la confermano due giudici).
    Prima: domanda A18 per l'avvocato (prima 68), già estesa alle foto, tempi di conservazione
    dei dati di Anthropic controllati sui termini commerciali, valutazione
    d'impatto privacy breve; foto del banco cancellate a fine prova.

45. **Togliere gli account di prova** (docs/changelog/2026-11-16-account-di-prova.md):
    l'ultimo giorno prima del lancio, GitHub → Actions → "Account di prova" →
    Run workflow → `togli`, poi di nuovo con `elenco` per controllare che non ne
    resti nessuno. Poi cancellare i segreti `PROVA_DATABASE_URL` e
    `PROVA_PASSWORD` del repository. Toglie i 14 account
    `@prova.example.com` con richieste, preventivi, lavori e recensioni. Gli
    altri account di prova fatti a mano (elenco in
    `/mnt/project-files/analisi/identita/account-prova.md`) si eliminano da
    Admin → Utenti → "Elimina account di prova". Dopo il `LAUNCH_DATE` lo
    script non ne crea più e, anche se ne restasse uno, la ricerca nasconde già
    gli account di prova.
    **Due account restano**: il cliente e il professionista della prova di ogni
    notte sul sito vero (`.github/workflows/notte.yml`, segreti
    `NOTTE_CLIENT_EMAIL`, `NOTTE_PRO_EMAIL`, `NOTTE_PASSWORD`,
    docs/changelog/2026-11-19-prova-notturna-sito-vero.md). Non eliminarli, o
    rifarli e aggiornare i segreti; devono restare segnati come account di
    prova, così non entrano nei numeri e non compaiono nella ricerca. Con le
    chiavi Stripe vere il professionista di prova non ha più un conto Stripe
    valido (quello di oggi è della sandbox) e un conto vero per un profilo
    finto non si può aprire: il giorno del passaggio a Live la prova va
    fermata a "Accetta il preventivo" (senza arrivare a Stripe), altrimenti
    diventa rossa ogni notte. Subito dopo il lancio: Actions → Prova notturna →
    Run workflow, e guardare che sia verde.

46. **Prove a mano, tutte in un posto** (revisione del 18/11,
    docs/changelog/2026-11-19-revisione-termini-e-video.md): le prove che
    nessun controllo automatico sostituisce, sparse finora nei thread. Si
    spuntano qui; quelle con un punto proprio rimandano lì.
    - **Giro di prova delle novità** dopo le unioni del 18-19/11: foglio in
      `/mnt/project-files/collaudo/2026-11-19-giro-novita/foglio-da-spuntare.md`
      (20 righe: data proposta dal professionista, lavoro finito in anticipo,
      "Ti stanno aspettando", bacheca, acconto sul minimo).
    - ~~**Pagamento con la carta di prova**~~: fatto da Luca il 24/11/2026 sul
      sito vero con Stripe di prova. Carta 4242: acconto 20,00 € pagato una
      volta sola, lavoro "Fissato", saldo a lavoro finito. Carta 4000 0000
      0000 0002: rifiutata, lavoro non fissato. Da rifare solo con la carta
      vera in Live (ultima riga di questo punto).
    - **Aprire una copia del database con la frase scritta su carta**
      (aggiunto il 10/12/2026, richiesta di Luca,
      docs/changelog/2026-12-09-copia-database-accesa.md): su Backblaze
      scaricare un file dalla cartella `database` del bucket e aprirlo sul
      Mac con `gpg --decrypt`, leggendo la frase dal foglio di carta. Il giro
      prova già il ripristino a ogni copia, ma non può provare che la frase
      su carta sia quella giusta. Passi in `docs/ops/copia-esterna.md`.
      **FATTA il 15/12/2026**: Luca ha aperto sul Mac la copia del 13/12
      (GPG Suite, `file copia.dump`: "PostgreSQL custom database dump").
      Decisione di Luca dello stesso giorno: la frase NON si scrive su carta,
      la tiene a memoria ("non posso dimenticarla"). Vuol dire che oggi le
      copie le può aprire solo lui: da riparlarne quando c'è la società, per
      l'accesso di emergenza di una seconda persona. Si rifà solo se cambia
      la frase o se Backblaze passa alla società
      (docs/changelog/2026-12-15-copia-aperta-con-la-frase.md).
    - **Recesso dall'abbonamento nella sandbox di Stripe** (aggiunto il
      30/11/2026, docs/changelog/2026-11-26-recesso-abbonamento.md): con un
      account professionista "Lavoro occasionale" scegliere un livello con la
      carta 4242, poi "Chiedi il recesso" nella pagina Abbonamento. In Admin →
      Pagamenti approvare il recesso: l'abbonamento deve risultare chiuso su
      Stripe e nel sito, il rimborso (pagato meno la parte usata) deve
      comparire su Stripe e la nota di credito in "Fatture e documenti" (con i
      dati della SRL). Provare anche un rifiuto con il motivo e le tre email.
    - **iPhone vero**: scelta della data nella richiesta e nel preventivo
      (#410), campi dell'ora e agenda, fotocamera e "Massimo 1 minuto" del
      video (il video in 4G è già provato il 18/11).
    - **Rete che salta** (#432, docs/changelog/2026-11-19-errore-di-rete-in-italiano.md):
      dal telefono, in modalità aereo, premere "Accedi", "Registrati" e
      "Invia richiesta": deve comparire "Non riusciamo a collegarci al sito"
      con "Riprova", mai "Failed to fetch". Tolta la modalità aereo, "Riprova"
      deve andare e la richiesta deve comparire una volta sola.
    - **Lettori di schermo**: VoiceOver (iPhone) e TalkBack (Android) sui
      percorsi richiesta, preventivo, accettazione e Oggi, più "Richieste e
      lavori" in vista Elenco su un telefono vero: riquadri, interruttore
      Schede/Elenco, gruppi che si aprono, riga che apre la scheda
      (docs/changelog/2026-11-30-vista-elenco-richieste.md); da computer
      con VoiceOver del Mac e solo tastiera la tendina "Documenti" (si apre,
      il cursore va sul primo documento, Esc torna al pulsante, pallino del
      documento nuovo letto) e la colonna "Ultimo aggiornamento", per
      professionista e cliente (docs/changelog/2026-12-01-colonna-documenti.md,
      2026-12-01-ultimo-aggiornamento.md); su un iPad vero allargare una
      colonna col dito dalla lineetta tra i titoli e ritrovare colonne,
      ordine e larghezze su un altro computer con lo stesso account
      (docs/changelog/2026-12-01-colonne-sul-conto.md).
    - **Persone vere che non conoscono il sito, senza aiuto**:
      - 5 clienti sulla scelta del mestiere ("Chi ti serve" e "Cambia");
      - 5 clienti sull'annullamento e l'acconto
        (`/mnt/project-files/analisi/annullamento-acconto/test-5-persone.md`);
      - 5 professionisti sulla casella delle prestazioni a virgole (#393);
      - 2-3 professionisti sull'agenda (punto 39);
      - 2-3 persone esterne sul foglio "l'IA conosce i servizi del sito".
    - **Prova "5 secondi"** (collaudo totale del 19/11,
      `/mnt/project-files/collaudo/2026-11-19-collaudo-totale/rapporto.md`):
      mostrare la home per 5 secondi a 5 persone e chiedere "cosa fa questo
      sito?". Dice se il titolo funziona.
    - **Prova di carico breve** dopo il passaggio ai piani Render a pagamento
      (gennaio, con la SRL): la rifà Claude con gli script di
      `/mnt/project-files/analisi/carico-e-traffico/`.
    - **Servizi esterni dal vivo**: flusso Didit con documento e selfie
      (punto 15), segnalazione DSA con le tre email (punto 41), pagamento con
      una carta vera sul conto Live di Stripe, confronto delle pagine da
      telefono e computer (punto 38), foto e video privati della chat (una
      foto e un video si aprono nella chat; lo stesso link copiato e aperto
      dopo un'ora dà "scaduto", docs/changelog/2026-12-11-foto-private.md).

47. **Iscrizione al ROC dell'AGCOM** (aggiunto il 24/11/2026,
    docs/changelog/2026-11-24-checklist-roc-e-polizza.md): le piattaforme di
    intermediazione online che offrono servizi in Italia devono iscriversi al
    Registro degli operatori di comunicazione (legge 178/2020, delibera AGCOM
    200/21/CONS, regolamento UE 2019/1150). Da fare con la SRL. Tempi,
    contributo annuale e Informativa economica di sistema li conferma
    l'avvocato: domanda E9 (prima L19) in
    `/mnt/project-files/analisi/domande-commercialista-avvocato.md`.
48. **Polizza della società** (aggiunto il 24/11/2026): responsabilità civile
    e danni informatici (perdita o furto di dati), visto che teniamo documenti
    d'identità, dati fiscali e passano pagamenti. Per legge non è obbligatoria, ma è prudente:
    chiedere un preventivo a un broker quando nasce la SRL, prima del lancio;
    massimali da decidere con l'avvocato (domanda E10, prima L20, stesso
    file).
49. **Commissione di 20 € delle contestazioni senza documento** (aggiunto il
    24/11/2026): se una contestazione in banca si perde per colpa del
    professionista, Stripe fa pagare a noi 20 € più i costi e noi li
    riprendiamo da lui, oggi senza nessuna fattura. Prima del lancio serve la
    risposta del commercialista alla domanda C10 (fattura con IVA dentro la
    COM del mese o rimborso fuori campo IVA, art. 15), poi si aggiunge il
    documento nel codice (`apps/api/src/job-payments/online-money.service.ts`,
    `releaseDisputeFeeEurCents`, e `apps/api/src/accounting/invoices.service.ts`).
50. **IA della società e tetto della spesa** (aggiunto il 30/11/2026,
    docs/changelog/2026-11-30-costi-ia-admin.md, scelte di Luca): chiave
    `ANTHROPIC_API_KEY` della società sulle Commercial Terms (con l'accordo
    sui dati, DPA) e tetto di spesa anche nella Console di Anthropic;
    controllare `AI_MONTHLY_BUDGET_EUR` su Render (senza valore 20 €).
    Per il lavoro di sviluppo della società, piano **Team** di Claude al
    posto del Pro personale (Commercial Terms, comprende Claude Code).
    Mai usare l'abbonamento personale per far lavorare l'IA del sito
    (Consumer Terms: niente uso automatico, analisi in
    analisi/admin-costi-ia-versione-profonda.md della cartella del progetto).

51. **Accordi sui dati (DPA) e impostazioni privacy con gli account della
    società** (aggiunto il 02/12/2026, scelta di Luca,
    docs/changelog/2026-12-02-dati-didit-e-ia.md): quando Didit e Anthropic
    passano agli account della società (punti 6ter e 50), il DPA si accetta di
    nuovo con quegli account (Didit: allegato A2 dei termini business;
    Anthropic: dentro le Commercial Terms) e si salva una copia. Nella console
    Didit dell'account nuovo rifare le due impostazioni fatte da Luca il
    02/12/2026, altrimenti la Privacy (punti 5 e 8) non è più vera:
    spegnere "Allow Didit to use my organization's verification data to
    improve models" (Organization Settings → General → Privacy and data use)
    e mettere la conservazione a 1 mese (App Settings → Data retention).
    Anche Backblaze (copia esterna del database, accesa il 9/12/2026): con
    l'account della società accettare il suo DPA e salvarne una copia.
52. **Un secondo admin per i problemi sul lavoro** (aggiunto il
    10/12/2026, scelta di Luca, docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md):
    i Termini promettono la decisione entro 2 giorni lavorativi e il ricorso
    entro 5, esaminato da una persona diversa da chi ha deciso. Con un solo
    admin il ricorso non si può decidere e una settimana di assenza fa
    saltare le scadenze. Prima del lancio: creare il secondo account admin da
    Admin → Ruoli con il ruolo Moderatore, non Super admin ("Problemi
    segnalati" è aperto a ogni admin), con i due passaggi attivi, e
    controllare che riceva l'avviso 12 ore prima delle scadenze.

## Da fare dopo il lancio

Cose decise con Luca da non fare prima del lancio, ma da non dimenticare:
- **Rivedere le soglie di "Da approvare" e dei consigli** (16/12/2026, sì di
  Luca, docs/changelog/2026-12-16-soglie-da-approvare.md): un mese dopo il
  lancio, con i numeri veri, controllare se le soglie scelte da esperto
  funzionano (parole: 5 ricerche in 3 giorni e 1 ogni 500; al massimo 10 in
  coda; prestazioni 5% del mestiere; Contatti 30% dei voti; disdette 20%;
  regole IA 4 e 10%; invii rifiutati 2%). Se la coda è sempre piena o sempre
  vuota, proporre a Luca i numeri nuovi.
- **Mestieri che mancano ancora** (15/12/2026, sì di Luca,
  docs/changelog/2026-12-15-mestiere-infissi.md): un mese dopo la data
  ufficiale del lancio (non prima: prima i numeri sono pochi) guardare in Admin
  "Mestieri richiesti" → "Mestieri che non abbiamo" e "Cercati ma non capiti",
  e dire a Luca se serve un mestiere nuovo (soglia dello studio: circa 3.000
  clienti l'anno su ProntoPro, `analisi/mestieri-mancanti-italia.md`). Nello
  stesso controllo rivedere il limite di 3 mestieri per professionista per i
  mestieri vicini (es. Falegname e parquet + Infissi), con i primi iscritti
  veri (scelta di Luca del 15/12/2026).
- **Punteggio delle recensioni** (17/12/2026, sì di Luca,
  docs/changelog/2026-12-17-punteggio-recensioni.md): un mese dopo il lancio,
  con le recensioni vere, ricontrollare i due numeri della formula
  (`REVIEW_SCORE_PRIOR_COUNT` = 5 recensioni, `REVIEW_SCORE_PRIOR_STARS` = 4
  stelle in `packages/shared/src/reviewScore.ts`): se la media vera del sito è
  molto diversa da 4, proporre a Luca il valore nuovo. Cambiandoli cambiano
  anche la finestra "Come è ordinato l'elenco", i Termini e la domanda frequente.
  Nello stesso controllo chiedere a Luca se far pesare di più le recensioni
  recenti e se far contare nell'ordine la velocità di risposta del
  professionista (entrambe "vediamo successivamente", 17/12/2026).
- **Didit Growth entro 11 mesi dal lancio** (15/12/2026, scelta di Luca,
  docs/changelog/2026-12-15-documenti-tenuti-3-anni.md): documenti e selfie si
  tengono 3 anni, ma il piano gratuito di Didit li tiene al massimo 1 anno.
  Prima che le prime verifiche vere compiano un anno: passare a Growth (99 $
  al mese o 1.128 $ l'anno, senza vincoli) e portare la conservazione a 3
  anni nella console. Se si decide di non pagare: Privacy e
  `PROVIDER_RETENTION_YEARS` a 1 anno.
- **Controllo mensile dei pagamenti doppi** (11/12/2026, sì di Luca,
  docs/changelog/2026-12-11-acconto-una-pagina-sola.md): dal primo mese dopo
  il lancio, una volta al mese, `STRIPE_KEY=<chiave live in sola lettura>
  node scripts/controlla-pagamenti-doppi.mjs`. Cerca acconti, saldi e tappe
  pagati due volte su ogni conto dei professionisti: "ok" se il doppio è già
  rimborsato, "DA RESTITUIRE" se va rimborsato a mano da Stripe. Serve una
  chiave con restrizioni in sola lettura (Connect, Checkout Sessions,
  Rimborsi) creata nell'account Stripe Live.
- **Meteo in Agenda e in Oggi** (19/11/2026,
  docs/changelog/2026-11-18-meteo-tre-giorni.md): spento per non pagare
  l'abbonamento Open-Meteo (circa 30 € al mese). Il codice è pronto: per
  accenderlo fare l'abbonamento commerciale su open-meteo.com, mettere su
  Render `OPEN_METEO_API_KEY` (la chiave) e `WEATHER_ENABLED=true`, poi un
  nuovo deploy dell'API. Il gratuito no: solo uso non commerciale e tetto
  giornaliero condiviso con gli altri siti di Render (esaurito il 18/11).
- **"[Servizio] nelle città vicine"** (21/10/2026, docs/CHANGELOG.md §282):
  nelle pagine categoria+città, link alla stessa categoria nei comuni vicini
  (es. "Idraulico a Sezze", "Idraulico ad Aprilia"), solo dove c'è almeno un
  professionista. Aiuta Google nelle ricerche locali; utile quando ci sono
  professionisti in più comuni.
- **Elenchi admin con totale e pagine** (revisione esterna del piano,
  21/10/2026): oggi alcuni elenchi si fermano a 50 o 200 righe senza dirlo.
  Con pochi utenti non pesa; da fare quando crescono.
- **Link da altri siti verso il nostro** (thread "Visibilità su Google
  (SEO)", 22/10/2026): scheda Google Business del sito, elenchi di attività
  locali, un link "Trovami su …" che i professionisti mettono sul loro sito
  e sui social, giornali locali della città di lancio.
- **Voci del menu del professionista con i dati veri** (24/10/2026,
  docs/CHANGELOG.md §334): un mese dopo il lancio guardare su Vercel Web
  Analytics quali pagine dell'area professionista si aprono di più e
  rivedere le 7 voci fisse della colonna (`SIDEBAR_HREFS` in
  `apps/web/src/lib/accountMenuItems.ts`, al massimo 8 con "Da completare").
  Scelte oggi senza dati, in base a quanto spesso servono.
