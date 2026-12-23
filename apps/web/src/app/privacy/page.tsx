import type { Metadata } from "next";
import { LegalList, LegalPage, LegalSummary } from "@/components/LegalPage";
import {
  BRAND,
  CLIENT_CONTACT_RETENTION_MONTHS,
  EMERGENCY_INFO_RETENTION_DAYS,
  CLIENT_DELETED_REQUEST_RETENTION_DAYS,
  COMPANY,
  CONTACT_MESSAGE_RETENTION_MONTHS,
  DELETED_EMAIL_HASH_RETENTION_YEARS,
  DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS,
  JOB_CONTENT_RETENTION_MONTHS,
  REPORTED_REQUEST_RETENTION_MONTHS,
} from "@professionisti/shared";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `Come trattiamo i tuoi dati personali su ${BRAND.name}.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updatedAt="23 dicembre 2026"
      intro={
        <LegalSummary
          points={[
            "Usiamo i tuoi dati per farti trovare un professionista o dei clienti, e per la sicurezza del sito.",
            "Al professionista diamo telefono, email e indirizzo solo quando accetti un suo preventivo.",
            "Non vendiamo i tuoi dati a nessuno.",
            // Prima prometteva più del punto 5 (indirizzo e telefono dei lavori restano
            // 26 mesi): prova alla cieca, docs/changelog/2026-12-17-prova-alla-cieca.md.
            "Ogni dato ha un tempo di conservazione, scritto al punto 5: chiudendo l'account, nome e contatti dell'account si cancellano subito; indirizzo e telefono dati per un lavoro restano per il tempo scritto lì.",
            "Puoi vedere, scaricare e correggere i tuoi dati quando vuoi, e chiederci di cancellarli.",
          ]}
        />
      }
      sections={[
        {
          heading: "1. Titolare del trattamento",
          body: `Il titolare del trattamento dei dati è ${COMPANY.legalName}, ${COMPANY.address}, P.IVA ${COMPANY.vatNumber}, PEC ${COMPANY.pec}. Per qualsiasi domanda sui tuoi dati scrivi a ${COMPANY.privacyEmail}. Questa bozza va verificata da un legale prima del lancio definitivo.`,
        },
        {
          heading: "2. Dati che raccogliamo",
          body: "Raccogliamo i dati che ci fornisci direttamente: nome, indirizzo email, numero di telefono (se lo inserisci), città e indirizzo del lavoro, descrizione del lavoro richiesto, eventuali foto o video caricati, i messaggi della chat, e — per i professionisti — i dati del profilo pubblico (nome attività, categoria, zona, servizi e prezzi) e i dati fiscali (codice fiscale, partita IVA, indirizzo, IBAN per la DAC7). Nella descrizione del lavoro e nelle foto scrivi e mostra solo quello che serve: in particolare, per le richieste di Babysitter, non caricare foto di bambini e non scrivere dati sulla loro salute. Il certificato del casellario giudiziale non lo raccogliamo mai: la babysitter può solo dichiarare sul profilo di averlo, e il cliente lo guarda di persona. Per un lavoro di Babysitter o Dogsitter, dopo che hai accettato il preventivo, puoi scrivere, se vuoi, il nome e il telefono di una persona da chiamare in emergenza; per il Dogsitter anche quelli del veterinario, e il permesso di portare l'animale dal veterinario: li vede solo chi fa quel lavoro. Scrivi il numero di un'altra persona solo se lei è d'accordo. Se un nostro operatore crea il profilo di un professionista al telefono, inserisce i dati che il professionista gli detta; il professionista li controlla e li conferma dal link che riceve per email, insieme a questa informativa. Raccogliamo inoltre dati tecnici di navigazione (log, indirizzo IP, tipo di browser) necessari al funzionamento e alla sicurezza del servizio.",
        },
        {
          heading: "3. Perché trattiamo i tuoi dati (finalità e base giuridica)",
          body: "Trattiamo i dati per: (a) creare e gestire il tuo account (esecuzione del contratto); (b) metterti in contatto con i professionisti o con i clienti (esecuzione del contratto); (c) inviarti comunicazioni di servizio relative alle tue richieste e prenotazioni (esecuzione del contratto); (d) migliorare la piattaforma e garantirne la sicurezza e la qualità: a questo scopo le conversazioni tra clienti e professionisti sulla piattaforma possono essere lette dal nostro personale autorizzato, per esempio per gestire segnalazioni, contestazioni o abusi, e ogni lettura viene registrata; per lo stesso scopo l'intelligenza artificiale controlla alcune foto e prepara proposte per il nostro team, come detto al punto 4 (legittimo interesse); (e) proporti il mestiere giusto quando descrivi il problema con parole tue (legittimo interesse a farti trovare la persona giusta, vedi il punto 4); (f) tenere aperta fino a 60 giorni la richiesta per un lavoro che nessun professionista fa ancora nella tua zona, e inoltrarla ai professionisti che in quel periodo si iscrivono e dichiarano quel lavoro; il nostro personale può leggerla per capire quali mestieri mancano e in quali zone (esecuzione del contratto); (g) se lasci acceso \"Mostra in Lavori cercati\" (o, per una richiesta a un professionista scelto, \"Poi in Lavori cercati\" dopo l'inoltro), mostrare la richiesta rimasta senza preventivi nella pagina pubblica \"Lavori cercati\", con titolo e riassunto riscritti senza nome, contatti, via e foto e con il solo comune o la sola provincia, così da trovare un professionista anche tra chi non è ancora iscritto; la puoi togliere quando vuoi da Le mie richieste (legittimo interesse a farti avere preventivi); (h) avvisare con una sola email chi lo chiede in \"Avvisami alla prima richiesta\" (consenso, revocabile scrivendoci); (h-bis) mandare l'Excel gratuito \"Entrate e uscite\" a chi lo chiede e, solo se lo sceglie con la casella apposita, consigli e novità per il lavoro (consenso, revocabile scrivendoci); (h-ter) tenere per il professionista le spese che segna in \"Entrate e uscite\", con la foto dello scontrino se la aggiunge: le vede solo lui (esecuzione del contratto); (i) adempiere obblighi di legge, tra cui fiscali e contabili e la comunicazione DAC7 dei professionisti all'Agenzia delle Entrate. Dove il trattamento si basa sul tuo consenso (verifica con il volto, promemoria su WhatsApp, mappa interattiva) puoi revocarlo in qualsiasi momento, senza effetto su quanto fatto prima. Il conferimento dei dati di contatto è necessario per usare il servizio; senza di essi non possiamo inoltrare le richieste.",
        },
        {
          heading: "4. Con chi condividiamo i dati",
          id: "fornitori",
          body: "Condividiamo i dati strettamente necessari con: i professionisti a cui invii una richiesta (descrizione del lavoro e città; se hai confermato il telefono con il codice su WhatsApp, il fatto che è confermato, mai il numero; nome, telefono, email e indirizzo solo dopo che hai accettato un preventivo); i clienti, se sei un professionista (dati del tuo profilo pubblico; se lavori con partita IVA o come azienda, a chi riceve un tuo preventivo anche nome o ragione sociale, partita IVA, sede, telefono ed email, che la legge chiede di far sapere prima di accettare; se hai una ditta individuale non mostriamo l'indirizzo di residenza, solo la città). Ci aiutano a erogare il servizio, come responsabili del trattamento, questi fornitori: Render (server e database), Vercel (sito web e statistiche di visita anonime, senza cookie), Cloudinary (foto e video caricati), Resend (invio delle email), Google (accesso con Google, mappe, suggerimenti e ricerca degli indirizzi), Sentry (segnalazione degli errori tecnici del server, senza indirizzo IP né cookie), Backblaze (una copia di sicurezza del database a settimana, cifrata prima dell'invio con una chiave che Backblaze non ha, tenuta nei Paesi Bassi per 30 giorni), Cloudflare (controllo anti-bot quando crei un account con email e password, chiedi una nuova password o ci scrivi dalla pagina Contatti, senza cookie di profilazione) e, quando attivi i pagamenti online, Stripe (pagamenti con carta). Se accendi i promemoria su WhatsApp in Notifiche, Meta (WhatsApp) riceve il tuo numero e il testo dei promemoria. Per i professionisti, il controllo dei dati fiscali e dell'identità passa anche da Openapi e Didit (vedi il punto 8), e le fatture della piattaforma vanno al Sistema di Interscambio dell'Agenzia delle Entrate tramite Openapi. Quando descrivi il problema con parole tue e il nostro dizionario non basta a capire il mestiere, il testo, senza email, numeri di telefono, indirizzi e link, va ad Anthropic, un servizio di intelligenza artificiale che propone il mestiere. Il risultato è solo una proposta che puoi sempre cambiare, e lo indichiamo con la scritta \"Suggerimento dell'intelligenza artificiale: può sbagliare\". Per la pagina \"Lavori cercati\" il testo della richiesta, già senza email, numeri di telefono, indirizzi e link, va ad Anthropic, che ne scrive titolo e riassunto senza dati personali: se ne restano, la richiesta non compare. Se alla ricerca aggiungi una foto del problema, la foto, rimpicciolita e senza i dati della posizione, va solo ad Anthropic per capire il mestiere e non la conserviamo; resta nel tuo browser solo per allegarla alla richiesta, se la mandi. Anthropic ci aiuta anche a: controllare la copertina di un profilo prima di pubblicarla (che non mostri telefono, email, siti o QR code); controllare le foto delle recensioni che possono comparire in home (niente contatti, volti riconoscibili, targhe o documenti); controllare le foto del Portfolio di chi fa Babysitter o Dogsitter (niente bambini, documenti, targhe o contatti): una foto tolta viene cancellata e il professionista riceve un'email con il motivo; preparare per il nostro team una proposta su segnalazioni, messaggi arrivati da Contatti e problemi sui lavori, con la descrizione e gli ultimi messaggi della chat già senza email, numeri di telefono, indirizzi e link. La proposta non decide nulla: decide sempre una persona del nostro team. Anthropic tratta questi dati come nostro responsabile del trattamento, secondo il suo accordo sul trattamento dei dati (DPA): non li usa per addestrare i suoi modelli e li cancella entro 30 giorni, salvo i casi che segnala per abusi o quando la legge chiede di tenerli. Comunichiamo i dati alle autorità quando la legge lo chiede: in particolare, ogni anno, i dati dei professionisti e dei loro incassi tramite la piattaforma all'Agenzia delle Entrate (DAC7, D.Lgs. 32/2023). La mappa interattiva viene caricata nel tuo browser solo dopo il tuo consenso. L'accesso con Google si apre in una finestra di Google solo quando lo scegli. L'immagine fissa della mappa e i suggerimenti degli indirizzi li chiede a Google il nostro server, senza cookie né dati del tuo browser (per i suggerimenti invia solo il testo che scrivi). Nell'agenda dei professionisti il nostro server chiede i tempi di strada del giro a Google, a cui invia gli indirizzi delle tappe del giorno, e, quando il meteo è attivo, chiede il meteo a Open-Meteo (solo le coordinate della zona del profilo o del comune dei lavori del giorno, mai l'indirizzo né altri dati personali). Per scrivere sulle schede dei risultati il quartiere o la frazione di un professionista, il nostro server invia a Google solo la posizione pubblica del profilo, arrotondata a circa 1 km, la stessa che si vede sulla mappa. Non vendiamo i tuoi dati a terzi.",
          // Riassunto breve per il link "Come funziona" sotto il mestiere suggerito
          // (scelta 6 di Luca, docs/changelog/2026-12-17-scelte-pagine-chiare.md):
          // prima portava in cima a questo paragrafo lunghissimo.
          after: (
            <LegalSummary
              id="intelligenza-artificiale"
              heading="h3"
              title="L'intelligenza artificiale, in breve"
              note="È un riassunto: vale il testo completo qui sopra."
              points={[
                "Ti propone il mestiere quando le tue parole non bastano al nostro dizionario: è solo una proposta, che puoi sempre cambiare.",
                "Riceve solo il testo, senza email, numeri di telefono, indirizzi e link. Se aggiungi una foto alla ricerca, la riceve rimpicciolita e senza la posizione, e non la conserviamo.",
                "Controlla la copertina dei profili, le foto delle recensioni in home e il Portfolio di Babysitter e Dogsitter, perché non mostrino contatti, volti, bambini, targhe o documenti.",
                "Su segnalazioni, messaggi arrivati da Contatti e problemi sui lavori prepara solo una proposta: decide sempre una persona del nostro team.",
                "Anthropic non usa questi dati per addestrare i suoi modelli.",
              ]}
            />
          ),
        },
        {
          heading: "5. Conservazione",
          body: "Conserviamo i dati solo per il tempo che serve, come indicato qui sotto. Puoi chiudere il tuo account in qualsiasi momento da Impostazioni: nome, cognome, email, telefono, foto del profilo e password vengono cancellati subito; il resto segue i tempi dell'elenco.",
          after: (
            <LegalList
              items={[
                { title: "Dati dell'account", rows: [["Per quanto", "finché l'account è aperto; alla chiusura cancellati subito, come detto sopra"]] },
                {
                  // Controllo pre-lancio 08/11, E4-06: `User.deletedEmailHash`, cancellata da AccountClosuresService.
                  title: "Codice al posto dell'email di un account chiuso",
                  rows: [
                    [
                      "Per quanto",
                      `${DELETED_EMAIL_HASH_RETENTION_YEARS} anni dalla chiusura se hai avuto lavori o pagamenti, altrimenti ${DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS} mesi. Alla chiusura l'email si cancella e resta un codice, da cui l'email non si può leggere. La stessa email dà sempre lo stesso codice. Lo usa solo il nostro team, per riconoscere chi si iscrive di nuovo con la stessa email, e per ritrovare l'account chiuso in una contestazione o se lo chiede un'autorità (legittimo interesse e obblighi di legge)`,
                    ],
                  ],
                },
                {
                  title: "Richieste, preventivi, lavori e recensioni",
                  rows: [
                    ["Per quanto", "finché l'account è aperto; dopo la chiusura restano senza il tuo nome (\"Account eliminato\"), perché all'altra parte servono per il lavoro, per le garanzie e per eventuali segnalazioni"],
                    ["Richiesta eliminata dal cliente", `cancellata dopo ${CLIENT_DELETED_REQUEST_RETENTION_DAYS} giorni, con la chat, le foto e i preventivi ricevuti. Se un professionista l'ha segnalata, la cancelliamo ${REPORTED_REQUEST_RETENTION_MONTHS} mesi dopo la nostra decisione sulla segnalazione`],
                  ],
                },
                {
                  // docs/changelog/2026-12-23-scadenze-chat-foto.md: JobContentRetentionService
                  title: "Chat, foto e video di richieste e lavori",
                  rows: [
                    [
                      "Per quanto",
                      `${JOB_CONTENT_RETENTION_MONTHS} mesi (poco più di 2 anni) dal giorno del lavoro, o dall'ultimo messaggio se la richiesta non è diventata un lavoro. Poi si cancellano anche con l'account aperto, senza avviso: salva prima quello che ti serve. Preventivi, fatture e importi restano. Con una segnalazione o una contestazione aperta restano finché non si chiude`,
                    ],
                    ["Foto delle recensioni", "finché la recensione è pubblicata"],
                  ],
                },
                {
                  // docs/changelog/2026-12-09-contatti-bloccati-ovunque.md: AccountClosuresService.clearOldClientContacts
                  title: "Indirizzo preciso, telefono e nome di chi apre la porta per un lavoro",
                  rows: [
                    [
                      "Per quanto",
                      `${CLIENT_CONTACT_RETENTION_MONTHS} mesi dalla fine del lavoro (o dall'ultima modifica della richiesta, se non è diventata un lavoro), poi si cancellano anche con l'account aperto; resta solo la città. Il tempo copre la garanzia di legge sui lavori (2 anni) e qualche mese per una contestazione; con una segnalazione aperta restano finché non si chiude`,
                    ],
                  ],
                },
                {
                  // docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md e 2026-12-20-emergenze-babysitter.md: AccountClosuresService.clearOldClientContacts
                  title: "Contatto di emergenza di un lavoro di Babysitter o Dogsitter (e veterinario per il Dogsitter)",
                  rows: [["Per quanto", `${EMERGENCY_INFO_RETENTION_DAYS} giorni dalla fine del lavoro o dall'annullamento, poi si cancellano`]],
                },
                { title: "Messaggi del modulo \"Contatti\"", rows: [["Per quanto", `${CONTACT_MESSAGE_RETENTION_MONTHS} mesi dall'invio`]] },
                { title: "Descrizioni del problema per proporre il mestiere", rows: [["Per quanto", "1 anno"]] },
                { title: "Email di \"Avvisami alla prima richiesta\"", rows: [["Per quanto", "fino all'unica email di avviso, al massimo 180 giorni"]] },
                // docs/changelog/2026-11-19-entrate-e-uscite.md
                { title: "Email dell'Excel gratuito \"Entrate e uscite\"", rows: [["Per quanto", "25 mesi; con il consenso alle novità, finché non lo togli"]] },
                { title: "Spese e foto degli scontrini in \"Entrate e uscite\"", rows: [["Per quanto", "finché le tieni o l'account è aperto; con la chiusura dell'account si cancellano"]] }, 
                { title: "Esito della verifica dell'identità e dei dati fiscali", rows: [["Per quanto", "finché l'account è aperto, poi quanto chiede la legge per la DAC7"]] },
                { title: "Immagini del documento e selfie (presso Didit)", rows: [["Per quanto", "3 anni dall'esito della verifica (il tempo per una contestazione), poi Didit le cancella su nostra richiesta; se la verifica non arriva a un esito, 60 giorni; alla chiusura dell'account, entro il giorno dopo"]] },
                { title: "Esempi per provare l'intelligenza artificiale", rows: [["Per quanto", "1 anno, solo testi già senza email, numeri di telefono, indirizzi e link (punto 4)"]] },
                { title: "Proposte dell'intelligenza artificiale per il nostro team", rows: [["Per quanto", "1 anno dalla decisione del nostro team, con il testo del caso già senza email, numeri di telefono, indirizzi e link (punto 4)"]] },
                { title: "Dati fiscali dei professionisti e comunicazioni DAC7", rows: [["Per quanto", "10 anni dalla fine dell'anno a cui si riferiscono (D.Lgs. 32/2023)"]] },
                { title: "Fatture, pagamenti online e documenti contabili", rows: [["Per quanto", "10 anni (art. 2220 del codice civile)"]] },
                { title: "Conteggi per migliorare il sito", rows: [["Per quanto", "25 mesi, solo numeri per giorno (punto 9)"]] },
                { title: "Log tecnici e segnalazioni di errore", rows: [["Per quanto", "il tempo breve previsto dal servizio del fornitore, di norma poche settimane"]] },
                {
                  // docs/changelog/2026-11-16-backup-e-piano-di-emergenza.md
                  title: "Copie di sicurezza (backup)",
                  rows: [["Per quanto", "fino a 30 giorni, cifrate e su server nell'Unione europea, poi si cancellano da sole: un dato cancellato può restare in queste copie fino ad allora, ma non lo usiamo e non torna nel sito, salvo un ripristino dopo un guasto"]],
                },
              ]}
            />
          ),
        },
        {
          heading: "6. I tuoi diritti",
          body: `Hai diritto di accedere ai tuoi dati, rettificarli, cancellarli, limitarne o opporti al trattamento, e alla portabilità. Puoi esercitarli scrivendo a ${COMPANY.privacyEmail}; scarichi una copia dei tuoi dati anche da Impostazioni con "Scarica i tuoi dati". Ti rispondiamo entro un mese. Hai inoltre diritto di reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).`,
        },
        {
          heading: "7. Trasferimenti extra-UE",
          body: "Alcuni dei fornitori elencati al punto 4 hanno sede o server negli Stati Uniti: Render, Vercel, Cloudinary, Resend, Google, Sentry, Backblaze, Cloudflare, Stripe, Meta e Anthropic (Backblaze ha sede negli Stati Uniti ma tiene le nostre copie, cifrate, solo nei Paesi Bassi). Il trasferimento avviene con garanzie adeguate: la decisione di adeguatezza UE-USA (Data Privacy Framework) per i fornitori che vi aderiscono, altrimenti le clausole contrattuali standard approvate dalla Commissione europea. Puoi chiederci copia delle garanzie scrivendo all'indirizzo del punto 1.",
        },
        {
          id: "verifica-identita",
          heading: "8. Verifica dei professionisti (dati fiscali, documento e selfie)",
          body: `Per proteggere i clienti verifichiamo chi lavora sulla piattaforma. (a) Dati fiscali: quando un professionista salva codice fiscale e partita IVA, verifichiamo la partita IVA con VIES, il servizio gratuito della Commissione europea, e, se VIES non la conferma, il codice fiscale e la partita IVA all'Agenzia delle Entrate e al Registro Imprese tramite Openapi S.p.A. (Italia), responsabile del trattamento; conserviamo solo l'esito (valido, non valido, attiva o cessata) e la ragione sociale ufficiale. Base giuridica: obbligo di legge (DAC7, D.Lgs. 32/2023) e legittimo interesse alla sicurezza della piattaforma. (b) Documento e selfie: prima di inviare il primo preventivo il professionista (per un'azienda, il legale rappresentante) fotografa un documento d'identità e fa un breve selfie con Didit Identity S.L. (Unione europea), responsabile del trattamento. Il confronto del volto con la foto del documento è un trattamento di dati biometrici (art. 9 GDPR) e avviene solo con il consenso esplicito della persona verificata, che lo dà spuntando la casella prima di iniziare (per un'azienda lo spunta il legale rappresentante, di solito dal link che gli manda l'azienda) e può revocarlo in qualsiasi momento scrivendoci (senza la verifica però non potrai inviare preventivi). Chi non vuole il confronto automatico del volto può scegliere il controllo a mano: carica su Didit il documento e una foto con il documento in mano, e una persona del nostro team le guarda nella console di Didit, senza alcun riconoscimento automatico del volto e senza creare un modello del volto (le foto guardate da una persona non sono dati biometrici); non serve il consenso biometrico (base giuridica: legittimo interesse alla sicurezza della piattaforma) e ci vuole più tempo, di solito 2 giorni lavorativi. Immagini del documento e selfie restano a Didit, nell'Unione europea, che le tratta solo per la verifica secondo il suo accordo sul trattamento dei dati (DPA) e non le usa per addestrare i suoi sistemi: 3 anni dopo l'esito (il tempo per un ricontrollo o una contestazione, come fanno altre piattaforme) le facciamo cancellare, e se chiudi l'account le facciamo cancellare entro il giorno dopo; ${BRAND.name} non riceve né conserva le immagini: salviamo solo l'esito (approvata, rifiutata o da controllare), il motivo di un eventuale rifiuto, la data del consenso, la data di scadenza del documento, per chiederti di rifare la verifica quando scade, e un'impronta cifrata del numero del documento (non il numero), per accorgerci se lo stesso documento viene usato per più account. Nel controllo a mano la persona del nostro team vede anche i dati letti dal documento accanto a quelli che hai scritto, senza salvarli. Se la verifica non conferma la tua identità ti diciamo il motivo e puoi rifarla. Non usiamo questi dati per altri scopi né per decisioni automatizzate diverse dall'accesso all'invio di preventivi: se la verifica viene rifiutata puoi riprovare, o scriverci all'indirizzo del punto 1 per farla rivedere da una persona.`,
        },
        {
          id: "conteggi",
          heading: "9. Conteggi per migliorare il sito",
          body: "Per capire dove il sito funziona male contiamo, giorno per giorno, quante volte succedono alcune cose: ricerche per lavoro e città, prestazioni del nostro elenco che corrispondono a una ricerca scritta (si salva il nome della prestazione, mai il testo cercato), passi del modulo di richiesta raggiunti, voci di \"Quanto costa\" toccate e i profili aperti e le richieste inviate partiti da lì (per questo la scheda del browser tiene un segno temporaneo, che si cancella chiudendola), uso della pagina \"Lavori cercati\" (mappa, filtri, spostamenti della mappa, \"Vicino a me\", \"Rispondi\" e da dove è stato toccato), voci del riquadro \"Tocca a te\" del cliente viste, toccate e portate a termine (solo il tipo di voce; la scheda del browser tiene un segno temporaneo delle voci toccate, che si cancella chiudendola), invii non riusciti, parole cercate che non corrispondono a nessun lavoro (salvate solo se cercate in almeno 3 giorni diversi e mai se contengono numeri, email o più di tre parole), il canale da cui è arrivato chi si iscrive (Google, social, link diretto) e il motivo facoltativo scelto da chi chiude l'account o l'abbonamento. Salviamo solo il numero per giorno, mai chi ha fatto cosa: nessun nome, indirizzo IP, identificativo del dispositivo o cookie di profilazione, quindi non serve il tuo consenso (legittimo interesse a migliorare il servizio). Gli amministratori e chi prova il sito usano un cookie tecnico (\"non_contare\") che serve solo a non essere contati. I conteggi si cancellano dopo 25 mesi. Unica eccezione legata alla persona: se ti iscrivi come professionista dal link d'invito di un collega o di un partner (per esempio il tuo commercialista), salviamo nel tuo account chi ti ha invitato, per sapere da dove arrivano gli iscritti (legittimo interesse); a chi ti ha invitato diciamo solo quanti colleghi si sono iscritti, mai chi, e nessuno riceve premi o compensi per la tua iscrizione. Allo stesso modo, se ti iscrivi come professionista dopo essere passato da \"Lavori cercati\" nella stessa visita, lo salviamo nel tuo account, per sapere se quella pagina porta professionisti (legittimo interesse).",
        },
      ]}
    />
  );
}
