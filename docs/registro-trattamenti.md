# Registro delle attività di trattamento (art. 30 GDPR)

> Documento interno, non pubblico — non collegato da nessuna pagina del
> sito. Redatto seguendo il piano d'azione del "Verbale di Conformità"
> (audit legale/privacy della piattaforma). Descrive i trattamenti di dati
> personali effettuati da Professionisti così come risultano dal codice
> reale (scritto a settembre 2026, ricontrollato con il codice il 2
> dicembre 2026 dopo l'ispezione simulata,
> docs/changelog/2026-12-02-registro-e-fornitori.md): va aggiornato ogni
> volta che cambia un trattamento o un fornitore. La CI controlla che ogni
> servizio esterno trovato nel codice sia nell'elenco dei responsabili qui
> sotto e nella Privacy (`scripts/controlla-fornitori.mjs`).
>
> **Titolare del trattamento**: [DA COMPILARE: ragione sociale, sede
> legale, P.IVA] — stesso segnaposto già presente in `/privacy`, da
> completare quando disponibili i dati societari reali.

---

## 1. Registrazione e gestione dell'account

- **Finalità**: creare e gestire l'account utente (cliente o
  professionista), autenticazione, sicurezza dell'accesso.
- **Base giuridica**: esecuzione di un contratto (art. 6.1.b GDPR) — i
  Termini di Servizio accettati alla registrazione.
- **Interessati**: chiunque si registri come cliente o professionista.
- **Categorie di dati**: nome, cognome, email, password (hash bcrypt, mai
  in chiaro), telefono (facoltativo), data di nascita (facoltativa),
  identificativo Google (solo per chi usa "Accedi con Google"), indirizzo
  IP e user agent nei log applicativi standard, data/versione del consenso
  a Termini/Privacy (`User.legalConsentAt`/`legalConsentVersion`); per i
  professionisti con partita IVA o azienda, approvazione a parte delle
  clausole dei Termini (`clause_approvals`: testo letto, versione, data e ora,
  impronta del codice mandato per email, cancellata dopo l'uso).
- **Origine**: fornita direttamente dall'interessato al momento della
  registrazione (`apps/api/src/auth/`).
- **Destinatari esterni**: Google (solo per il flusso "Accedi con
  Google": verifica del token OAuth, nessun dato aggiuntivo condiviso
  oltre a quanto Google stesso raccoglie per il proprio servizio di
  accesso).
- **Conservazione**: per tutta la durata dell'account. Alla cancellazione
  richiesta dall'utente (`DELETE /auth/me`), l'account professionista
  viene rimosso definitivamente (cascata su profilo, prenotazioni non
  ancora concluse, ecc.); l'account cliente è invece reso anonimo
  (soft-delete, `User.deletedAt`, email sostituita con un valore
  sintetico, telefono/nome/data di nascita azzerati) mentre restano le
  righe collegate a prenotazioni/recensioni già concluse, per non
  cancellare lo storico che riguarda anche il professionista (vedi §5).
- **Misure di sicurezza**: password mai salvata in chiaro (bcrypt), JWT
  con scadenza, endpoint di autenticazione soggetti a rate limiting
  (`@nestjs/throttler`, 5-10 richieste/minuto) contro credential
  stuffing/enumerazione account.

## 2. Profilo pubblico del professionista e ricerca

- **Finalità**: mostrare il professionista nei risultati di ricerca
  (categoria + città) e sulla sua pagina profilo pubblica; posizionarlo
  sulla mappa dei risultati.
- **Base giuridica**: esecuzione di un contratto (il professionista crea
  volontariamente il proprio profilo per essere trovato dai clienti).
- **Interessati**: utenti con ruolo professionista.
- **Categorie di dati**: nome attività, categoria/sotto-categorie, città
  (comune ISTAT) e coordinate geografiche derivate, indirizzo preciso
  facoltativo (usato solo per la geocodifica interna, **mai mostrato
  pubblicamente** — vedi CLAUDE.md §10 "Fase 5"), bio, immagine profilo,
  prestazioni offerte con prezzi, lingue parlate, foto/video del
  portfolio, agenda di disponibilità.
- **Destinatari esterni**: chiunque visiti il sito (dato per sua natura
  pubblico, essendo un profilo professionale destinato alla ricerca);
  **Google** riceve l'indirizzo testuale al solo scopo di ottenerne le
  coordinate: Places Autocomplete nel browser (solo dopo il consenso del
  banner cookie) e Geocoding API lato server al salvataggio del profilo
  (`apps/api/src/geocoding/geocoding.service.ts`, da docs/CHANGELOG.md
  §133 al posto di Nominatim/OpenStreetMap); **Cloudinary** ospita le
  immagini/i video caricati (foto profilo, portfolio).
- **Conservazione**: fino alla cancellazione del profilo/account da parte
  del professionista.
- **Nota**: l'indirizzo preciso del professionista **non è mai esposto
  pubblicamente** (rimosso dalla resa pubblica in un giro di redesign
  precedente, CLAUDE.md §10) — resta nel database solo per la
  geolocalizzazione sulla mappa.
- **Nota (23/12/2026)**: con partita IVA o come azienda, il cliente che apre
  "Accetta il preventivo" vede anche telefono, email e sede di chi esegue il
  lavoro (art. 49 c. 1 lett. b-c Codice del consumo, base: obbligo di legge). Mai
  la residenza di una ditta individuale, solo la città o la sede aperta al
  pubblico (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
- **Nota (17/12/2026)**: la babysitter può spuntare "Ho il certificato del
  casellario giudiziale" e il profilo lo mostra come dichiarato. Non
  raccogliamo, non vediamo e non conserviamo il certificato (art. 10 GDPR,
  art. 2-octies Codice privacy), come Sitly: resta solo la spunta, tolta con
  il mestiere o con il profilo (docs/changelog/2026-12-17-babysitter-casellario-in-regola.md).

## 3. Richiesta guidata di preventivo (fan-out lead)

- **Finalità**: mettere in contatto un cliente con uno o più professionisti
  compatibili per categoria, zona e disponibilità; consentire lo scambio
  di un preventivo strutturato.
- **Base giuridica**: esecuzione di un contratto (richiesta esplicita del
  cliente) per l'invio al/ai professionisti selezionati; legittimo
  interesse del gestore della piattaforma per la selezione automatica dei
  professionisti da contattare (fan-out intelligente, CLAUDE.md §14).
- **Interessati**: clienti che inviano una richiesta; professionisti che
  la ricevono.
- **Categorie di dati**: descrizione del lavoro, foto/video allegati,
  città (facoltativa per le richieste online), e — **solo per un
  intervento a domicilio** — nome, cognome, telefono, indirizzo completo
  del destinatario dell'intervento (raccolti alla richiesta, non
  necessariamente coincidenti con l'account: "un cliente può avere lavori
  in indirizzi diversi da una richiesta all'altra").
- **Destinatari**: il/i professionista/i selezionati dal fan-out (mai
  tutti i professionisti della piattaforma, vedi CLAUDE.md §14) —
  **telefono/email/indirizzo del cliente restano nascosti al
  professionista fino all'accettazione del lavoro** (CLAUDE.md, sezione
  "Correzione — contatto cliente...", ribaltata più volte nel tempo,
  stato attuale: visibili solo dopo la conferma dell'appuntamento).
  Dal 16/12/2026 il professionista vede "Telefono confermato" sulla
  richiesta di chi ha confermato il numero con il codice su WhatsApp: solo
  il fatto, mai il numero (docs/changelog/2026-12-16-telefono-confermato.md).
- **Conservazione**: la richiesta e i preventivi collegati restano nel
  database anche dopo la chiusura (scadenza, annullamento, completamento)
  per la cronologia condivisa cliente↔professionista (`ConversationEvent`,
  CLAUDE.md §21) e per le metriche di affidabilità del professionista
  (§15). Foto e chat: 26 mesi dalla fine del lavoro o dall'ultimo messaggio
  (`JOB_CONTENT_RETENTION_MONTHS`, `JobContentRetentionService`). Richiesta
  eliminata dal cliente: 90 giorni, con foto e video; se segnalata resta come prova
  (scadenza di 12 mesi proposta a Luca il 23/12/2026).

## 4. Prenotazione e completamento del lavoro

- **Finalità**: gestire l'appuntamento accettato, il relativo importo
  concordato/finale, la conferma reciproca di completamento.
- **Base giuridica**: esecuzione di un contratto.
- **Interessati**: cliente e professionista coinvolti nella prenotazione.
- **Categorie di dati**: data/ora dell'intervento, indirizzo di lavoro
  strutturato, voci di preventivo e importo finale, foto/video del lavoro
  svolto (caricate da entrambe le parti), note private del professionista
  (mai visibili al cliente), eventuale segnalazione di mancata
  presentazione. Solo per Babysitter e Dogsitter
  (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md; la
  babysitter dal 20/12/2026, docs/changelog/2026-12-20-emergenze-babysitter.md):
  nome e telefono di una persona da chiamare in emergenza (dato di un terzo,
  scritto dal cliente, facoltativo); solo per Dogsitter anche nome e telefono
  del veterinario e data del permesso di portare l'animale dal veterinario in
  urgenza. Li vede solo il professionista del lavoro, con gli altri contatti
  (spariscono se il lavoro è annullato).
- **Destinatari esterni**: **Cloudinary** per le foto/video del lavoro
  completato.
- **Conservazione**: lo storico (date, voci, importi) resta per la cronologia
  condivisa e i documenti. Foto e video del lavoro: 26 mesi dalla fine, poi
  cancellati anche da Cloudinary; con una segnalazione o una contestazione in
  banca aperta restano finché non si chiude. Contatto di emergenza e veterinario: cancellati 30 giorni dopo la
  fine del lavoro o l'annullamento (`EMERGENCY_INFO_RETENTION_DAYS`,
  `AccountClosuresService.clearOldClientContacts`) e subito alla chiusura
  dell'account del cliente.

## 5. Recensioni (bilaterali, "doppio cieco")

- **Finalità**: costruire un sistema di reputazione affidabile —
  recensioni consentite solo a valle di una prenotazione realmente
  confermata da entrambe le parti (CLAUDE.md §40).
- **Base giuridica**: esecuzione di un contratto/legittimo interesse
  (garantire l'affidabilità del sistema reputazionale, elemento
  centrale del modello di business, CLAUDE.md §1).
- **Interessati**: cliente (recensito dal professionista) e professionista
  (recensito dal cliente).
- **Categorie di dati**: voto, commento testuale, foto/video allegati.
- **Destinatari**: la recensione del professionista è pubblica (visibile
  sul suo profilo, solo dopo che esiste anche la recensione della
  controparte); la recensione sul cliente è visibile **solo al
  professionista stesso** che l'ha ricevuta (il cliente non ha un profilo
  pubblico in questo marketplace).
- **Conservazione**: nessuna cancellazione automatica; una recensione
  collegata a un account cliente cancellato resta visibile (traccia dello
  storico), l'identità del cliente viene invece anonimizzata (vedi §1).

## 6. Notifiche in-app

- **Finalità**: informare l'utente di aggiornamenti rilevanti (nuova
  richiesta, nuovo preventivo, cambio data, lavoro completato, nuovo
  messaggio in chat).
- **Base giuridica**: esecuzione di un contratto.
- **Interessati**: utenti registrati.
- **Categorie di dati**: tipo di evento, riferimento all'oggetto collegato
  (richiesta/preventivo/prenotazione), timestamp, stato di lettura.
- **Destinatari esterni**: nessuno — canale interno alla piattaforma
  (`Notification`, polling lato client). Alcuni tipi partono anche via
  email (Resend). Su WhatsApp (Meta, solo a chi ha confermato il numero
  con un codice e acceso i promemoria) partono solo il promemoria del
  giorno prima, "sto arrivando" e appuntamento annullato; il registro
  `outbound_messages` tiene tipo, esito, costo e date, mai il numero né il
  testo dopo l'invio. Nessun SMS (Twilio tolto dallo stack il 28/10/2026).
- **Conservazione**: nessuna cancellazione automatica.

## 7. Lista d'attesa marketing ("Arriviamo presto nella tua zona")

- **Finalità**: raccogliere l'interesse di potenziali clienti in zone
  ancora poco coperte da professionisti reali, per un eventuale contatto
  futuro.
- **Base giuridica**: consenso (l'utente inserisce volontariamente la
  propria email in un modulo dedicato, nessun account necessario).
- **Interessati**: chiunque compili il modulo.
- **Categorie di dati**: solo indirizzo email.
- **Destinatari esterni**: nessuno oggi (nessun invio email automatico
  ancora attivo).
- **Conservazione**: fino a cancellazione manuale (nessuna scadenza
  automatica) — visibile solo agli amministratori (`GET /admin/waitlist`).

## 8. Segnalazione di contenuti (notice-and-action)

- **Finalità**: permettere a un utente autenticato di segnalare un
  contenuto problematico (profilo, recensione), per la moderazione da
  parte degli amministratori — meccanismo richiesto dal Digital Services
  Act (Reg. (UE) 2022/2065, art. 16).
- **Base giuridica**: legittimo interesse (sicurezza e affidabilità della
  piattaforma).
- **Interessati**: chi segnala (`reporterId`, obbligatorio: il canale
  richiede login) e, indirettamente, il contenuto/profilo segnalato.
- **Categorie di dati**: motivo della segnalazione, dettagli facoltativi,
  identificativo di chi segnala (mai mostrato al segnalato).
- **Destinatari**: solo gli amministratori della piattaforma
  (`GET /admin/reports`).
- **Conservazione**: nessuna cancellazione automatica (storico delle
  decisioni di moderazione).

## 9. Amministrazione e promozione ad admin

- **Finalità**: gestione interna della piattaforma (elenco utenti,
  moderazione, lista d'attesa).
- **Base giuridica**: legittimo interesse del titolare.
- **Interessati**: tutti gli utenti registrati (visibili in forma
  aggregata agli amministratori).
- **Misure di sicurezza**: accesso protetto da `AdminGuard` (verifica il
  ruolo `ADMIN` letto dal database ad ogni richiesta, mai dal solo JWT);
  la promozione del primissimo admin è protetta da un codice segreto solo
  in variabile d'ambiente (`ADMIN_BOOTSTRAP_SECRET`), mai committato.

## 9-bis. Verifica fiscale e d'identità dei professionisti (docs/CHANGELOG.md §253)

- **Finalità**: sapere che dietro un profilo c'è la persona (o l'azienda)
  dei dati fiscali, prima che compaia nelle ricerche e prima che invii
  preventivi; adempimenti DAC7.
- **Base giuridica**: obbligo di legge (DAC7, D.Lgs. 32/2023) e legittimo
  interesse per il controllo di CF e partita IVA; **consenso esplicito (art.
  9.2.a GDPR)** per il confronto biometrico del selfie con il documento,
  raccolto con casella dedicata, versionato (`BIOMETRIC_CONSENT_VERSION`) e
  registrato nel registro azioni.
- **Interessati**: professionisti (per le aziende, il legale rappresentante).
- **Dati**: CF, partita IVA, esito del controllo e ragione sociale
  ufficiale (`tax_id_checks`); esito della verifica identità, motivo di un
  rifiuto, data del consenso (`identity_verifications`). Immagini del
  documento e selfie restano a Didit: il sito non le riceve.
- **Decisione automatizzata**: l'esito Didit sblocca l'invio dei preventivi;
  il professionista riceve il motivo e la rifà da solo; su sua richiesta scritta una persona la rivede (art. 22 GDPR, §255).
- **Conservazione**: esiti finché l'account esiste; immagini presso Didit
  cancellate su nostra richiesta 3 anni dopo l'esito (decisione del 15/12/2026), o il giorno dopo la
  chiusura dell'account (`deleteFromProvider`, ogni notte alle 4:30,
  docs/changelog/2026-12-02-dati-didit-e-ia.md); nella console Didit
  conservazione 1 anno (piano gratuito) e "miglioramento dei modelli" spento; Growth e 3 anni entro 11 mesi dal lancio (scelta di Luca del 15/12/2026).
  Impronta cifrata (HMAC) del numero del documento, mai il numero, finché
  l'account esiste: trova lo stesso documento su più account
  (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
- **Prima del lancio**: valutazione d'impatto (DPIA, art. 35) per il dato
  biometrico (bozza in analisi/mappa-dati-e-dpia-selfie.md), DPA con Didit e
  Openapi firmati dalla società (checklist del lancio, punto 51).

## 9-ter. Intelligenza artificiale (Anthropic)

- **Finalità**: (a) proporre il mestiere giusto quando il cliente descrive il
  problema con parole sue o con una foto (`apps/api/src/problem-match/`);
  (b) scrivere titolo e riassunto senza dati personali per "Lavori cercati";
  (c) controllare copertine dei profili, foto delle recensioni mostrate in
  home e foto del Portfolio di Babysitter e Dogsitter (niente contatti, volti,
  bambini, targhe, documenti; `care-portfolio-check.service.ts`); (d) preparare per il team
  una proposta su segnalazioni, messaggi da Contatti e problemi sui lavori,
  che non decide nulla (`apps/api/src/admin/case-advice.service.ts`).
- **Base giuridica**: legittimo interesse (trovare la persona giusta,
  sicurezza e qualità della piattaforma).
- **Interessati**: clienti, professionisti, chi scrive da Contatti.
- **Dati**: testo della richiesta o del caso **già senza email, telefoni,
  indirizzi e link**; foto rimpicciolite e senza posizione; copertine, foto
  delle recensioni e del Portfolio di Babysitter e Dogsitter.
- **Decisioni automatizzate**: nessuna con effetti giuridici. Il mestiere
  proposto si cambia sempre ("Suggerimento dell'intelligenza artificiale:
  può sbagliare"); in Admin decide sempre una persona. Una foto del Portfolio
  di Babysitter o Dogsitter tolta dal controllo automatico: il professionista
  riceve un'email con motivo e come chiedere che la riveda una persona (DSA
  art. 17).
- **Destinatari esterni**: Anthropic (responsabile, DPA nelle Commercial
  Terms, niente addestramento, cancellazione entro 30 giorni). Nessun altro servizio di IA: quello
  gratuito di riserva è stato tolto il 23/12/2026.
- **Conservazione**: foto della ricerca non conservate; esempi per il banco
  di prova 1 anno (`BANK_RETENTION_DAYS`); proposte all'Admin 1 anno dalla
  decisione (`removeOldCases`).

## 9-quater. Chat tra cliente e professionista

- **Finalità**: accordarsi sul lavoro; gestire segnalazioni, contestazioni e
  abusi.
- **Base giuridica**: esecuzione del contratto; legittimo interesse per la
  lettura da parte del personale autorizzato (ogni lettura è registrata) e
  per il blocco di telefono, email e link prima dell'accettazione (CLAUDE.md
  §5 punto 9).
- **Dati**: testo dei messaggi, foto e video allegati.
- **Destinatari esterni**: Cloudinary per gli allegati; Anthropic solo per
  gli ultimi messaggi di un caso in Admin, già senza contatti (§9-ter).
- **Conservazione**: 26 mesi dalla fine del lavoro o dall'ultimo messaggio
  (`JOB_CONTENT_RETENTION_MONTHS`), anche con l'account aperto; più a lungo solo
  con una segnalazione, un reclamo o una contestazione in banca ancora aperti.
  Se l'account si chiude prima, restano senza nome ("Account eliminato").

## 9-quinquies. Pagamenti online, contestazioni e rimborsi (Stripe)

- **Finalità**: acconto e saldo del lavoro sul conto Stripe del
  professionista, abbonamenti, rimborsi, contestazioni bancarie, recesso
  dall'abbonamento e dai lavori entro 14 giorni.
- **Base giuridica**: esecuzione del contratto; obblighi di legge
  (antiriciclaggio e verifica dei conti collegati, a carico di Stripe).
- **Dati**: importi, stato dei pagamenti, data e ora del recesso
  (`Booking.withdrawnAt`), identificativi Stripe; i dati della
  carta li tiene solo Stripe.
- **Destinatari esterni**: Stripe (titolare autonomo per la verifica dei
  conti Connect, responsabile per il resto).
- **Conservazione**: 10 anni per i documenti contabili (art. 2220 c.c.).

## 9-sexies. Fatture della piattaforma, SdI e DAC7

- **Finalità**: fatture COM (trattenute) e ABB (abbonamento) ai
  professionisti, invio al Sistema di Interscambio, estratto mensile;
  comunicazione annuale DAC7 all'Agenzia delle Entrate.
- **Base giuridica**: obbligo di legge (D.P.R. 633/1972, D.Lgs. 32/2023).
- **Dati**: nome o ragione sociale, codice fiscale (cifrato), partita IVA,
  indirizzo, IBAN, importi incassati tramite la piattaforma. Chi passa tra
  privato, partita IVA e azienda: anche tipo e intestazione di prima
  (`fiscal_entity_periods`, codice fiscale cifrato), per le ricevute e gli
  estratti dei lavori già fatti; stessa conservazione dei dati DAC7.
- **Destinatari esterni**: Openapi (invio allo SdI), Agenzia delle Entrate.
- **Conservazione**: fatture 10 anni (art. 2220 c.c.); dati DAC7 10 anni
  dalla fine dell'anno a cui si riferiscono.

## 9-septies. Agenda, calendario collegato, entrate e uscite

- **Finalità**: strumenti del professionista inclusi nell'abbonamento.
- **Base giuridica**: esecuzione del contratto.
- **Dati**: appuntamenti con indirizzo (solo dopo l'accettazione), lavori
  esterni segnati dal professionista, spese con l'eventuale foto dello
  scontrino (le vede solo lui).
- **Destinatari esterni**: Google (tempi di strada del giro: indirizzi delle
  tappe del giorno), Open-Meteo quando il meteo è acceso (solo coordinate
  della zona, oggi spento con `WEATHER_ENABLED`); il feed del calendario lo
  legge l'app di calendario scelta dal professionista.
- **Conservazione**: finché l'account è aperto; le spese si cancellano con
  la chiusura dell'account.

## 9-octies. Sicurezza, conteggi e copie del database

- **Finalità**: proteggere account e moduli dai bot, tenere traccia delle
  azioni degli admin, capire dove il sito funziona male, ripartire dopo un
  guasto.
- **Base giuridica**: legittimo interesse.
- **Dati**: esito del controllo anti-bot (Cloudflare Turnstile, senza cookie
  di profilazione); registro azioni degli admin; conteggi solo per giorno,
  senza persone (Privacy punto 9); copie del database cifrate.
- **Destinatari esterni**: Cloudflare (Turnstile); Render (copie
  automatiche); Backblaze B2 a Amsterdam per la copia settimanale esterna,
  accesa il 9/12/2026 (docs/ops/copia-esterna.md, Privacy punto 4).
- **Conservazione**: conteggi 25 mesi; copie del database fino a 30 giorni.

## 10. Diritto di accesso e portabilità (art. 15/20 GDPR)

- **Meccanismo**: `GET /auth/me/export` (`AuthService.exportMyData`)
  restituisce all'utente autenticato l'esportazione strutturata (JSON) di
  tutti i propri dati — profilo, richieste/prenotazioni proprie,
  recensioni scritte/ricevute — accessibile da `/account` ("Esporta i miei
  dati"). Esclude esplicitamente dati che appartengono solo alla
  controparte (es. le note private del professionista non compaiono
  nell'esportazione del cliente).

---

## Elenco dei responsabili del trattamento (fornitori terzi, art. 28 GDPR)

| Fornitore | Ruolo | Dati coinvolti | Paese / garanzia trasferimento | Accordo (DPA) |
|---|---|---|---|---|
| **Render** | Hosting backend (`apps/api`) e database Postgres, copie automatiche | Tutti i dati applicativi (l'intero database) | Germania (Francoforte, `region: frankfurt` in `render.yaml`); società USA — DPF o SCC [DA VERIFICARE] | [DA VERIFICARE: DPA standard di Render] |
| **Vercel** | Hosting frontend (`apps/web`) e Web Analytics | Richieste HTTP in transito, log infrastrutturali; statistiche di visita aggregate senza cookie né identificativi personali | USA — DPF o SCC [DA VERIFICARE] | [DA VERIFICARE: DPA standard di Vercel] |
| **Cloudinary** | Hosting immagini/video (foto profilo, portfolio, foto richieste/recensioni/lavori) | File multimediali caricati dagli utenti | USA — DPF o SCC [DA VERIFICARE] | [DA VERIFICARE: accettazione dei termini/DPA standard di Cloudinary sull'account usato] |
| **Resend** | Email transazionali (promemoria, notifiche, inviti, moderazione) | Email, nome, testo del messaggio | USA — DPF o SCC [DA VERIFICARE] | **Attivo** (`RESEND_API_KEY` su Render) — [DA VERIFICARE: DPA standard di Resend] |
| **Google** (Identity Services) | Autenticazione "Accedi con Google" | Token OAuth, email/nome associati all'account Google dell'utente | USA — DPF | Regolato dai Termini di servizio di Google Cloud/Identity, non un DPA su misura |
| **Google** (Maps JavaScript, Places, Geocoding, Routes) | Mappa dei risultati, suggerimenti di indirizzo, geocodifica server, tempi di strada del giro nell'agenda | Indirizzo testuale; nel browser dati tecnici di navigazione (IP), solo dopo consenso cookie | USA — DPF | [DA VERIFICARE: Google Maps Platform Data Processing Terms accettati sul progetto Google Cloud] |
| **Sentry** | Error tracking di `apps/api` | Stack trace e contesto tecnico dell'errore; `dataCollection` restrittivo in `apps/api/src/instrument.ts` (niente IP, header con IP, cookie, corpo delle richieste, query al database; da Sentry 11, prima `sendDefaultPii: false`) — un messaggio d'errore può comunque contenere un identificativo | USA — DPF o SCC [DA VERIFICARE] | [DA VERIFICARE: DPA standard di Sentry] |
| **Stripe** | Pagamenti (abbonamenti, boost, pagamenti online dei lavori, Connect) | **Non ancora attivo** — codice pronto, nessuna chiave reale in produzione (CLAUDE.md §9). Una volta attivo: dati di pagamento, nome, email, importi | USA/Irlanda — DPF o SCC [DA VERIFICARE] | Da stipulare/verificare prima dell'attivazione |
| **VIES** (Commissione europea) | Verifica gratuita della partita IVA, prima di Openapi | Partita IVA | UE — nessun trasferimento | Servizio pubblico, nessun DPA |
| **Openapi** | Controllo CF (Agenzia delle Entrate) e partita IVA (Registro Imprese); invio delle fatture della piattaforma allo SdI | CF, partita IVA; dati delle fatture COM e ABB | Italia — nessun trasferimento | [DA VERIFICARE: DPA di Openapi] |
| **Didit** | Verifica identità con documento e selfie (dato biometrico) | Immagini del documento, selfie, dati letti dal documento; al sito torna solo l'esito | UE (Spagna) | DPA = allegato A2 dei termini business di Didit, da accettare con l'account della società; immagini cancellate dopo 30 giorni; DPIA in bozza |
| **Meta** (WhatsApp Business, Cloud API) | Promemoria degli appuntamenti e codice di conferma del numero su WhatsApp (docs/changelog/2026-10-28-promemoria-whatsapp.md) | Numero di cellulare, testo del messaggio (orario, nome dell'attività o nome e iniziale del cliente, categoria e città), stato di consegna | Irlanda (Meta Platforms Ireland), con possibili trasferimenti USA — DPF o SCC [DA VERIFICARE] | **Codice pronto, spento** (senza `WHATSAPP_ACCESS_TOKEN` non parte nulla). Termini WhatsApp Business e Data Processing Terms di Meta da accettare all'attivazione; domanda 69 per l'avvocato |
| **Anthropic** | Intelligenza artificiale (Claude Haiku): proposta del mestiere, foto della ricerca, copertine, foto delle recensioni in home, Portfolio di Babysitter e Dogsitter, testi di "Lavori cercati", proposte all'Admin (§9-ter) | Testi già senza contatti, foto rimpicciolite senza posizione | USA — DPF o SCC | DPA compreso nelle Commercial Terms (niente addestramento, cancellazione entro 30 giorni); da riaccettare con l'account della società |
| **Cloudflare** (Turnstile) | Controllo anti-bot su registrazione, password dimenticata e Contatti | Dati tecnici del browser per il controllo, senza cookie di profilazione | USA — DPF | Termini Turnstile / DPA standard di Cloudflare [DA VERIFICARE] |
| **Open-Meteo** | Meteo nell'agenda, **oggi spento** (`WEATHER_ENABLED`) | Solo coordinate della zona, nessun dato personale | Europa [DA VERIFICARE] | Nessun DPA necessario finché riceve solo coordinate di zona |
| **Backblaze B2** | Copia settimanale esterna e cifrata del database, **accesa il 9/12/2026** | L'intero database, cifrato prima dell'invio con una frase che Backblaze non ha | UE (Amsterdam); società USA | **Attivo** — [DA VERIFICARE: DPA di Backblaze, checklist punto 51] |

Nominatim/OpenStreetMap non è più usato (sostituito da Google Geocoding,
docs/CHANGELOG.md §133).

Nota: questa tabella va aggiornata a ogni cambio di fornitore o
all'attivazione di uno dei servizi non ancora live (Stripe, WhatsApp con Meta) — è la stessa lista di "Da fare prima del lancio" già tracciata in
CLAUDE.md §9, qui vista dal lato obblighi di trasparenza sui responsabili
del trattamento invece che dal lato tecnico/di configurazione.
