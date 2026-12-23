// Chi può usare ogni rotta dell'API (test dei permessi, docs/CHANGELOG.md §312).
// Le rotte admin non stanno qui: il permesso lo dice `@RequireAdminScope` e il
// test lo prova con ogni ruolo. Una rotta nuova che manca da qui fa fallire la
// CI finché non viene classificata.
//
// Tipi:
// - public: nessun accesso richiesto (il test controlla che non abbia guard).
// - ticket: stream in tempo reale, solo con il biglietto (§293).
// - self: agisce solo sui dati di chi chiama, senza id di altri. `role:
//   "professional"` = un cliente non deve ottenere una risposta valida.
// - owned: contiene l'id di qualcosa che appartiene a qualcuno. Gli
//   "estranei" (di serie tutti gli utenti non proprietari) devono ricevere
//   403 o 404; nelle GET i proprietari devono ricevere una risposta valida.
//   `params`, `query` e `body` usano i dati di prova (`f`) creati dal test.
//   `ownerPassesCheck`: per i proprietari basta superare il controllo (dopo
//   la rotta usa un servizio esterno spento nel test).
// - self con `role: "admin"`: verifica in due passaggi dell'admin (§359),
//   prima del codice e quindi senza AdminGuard. Clienti e professionisti
//   devono ricevere 403.

const BOTH = ["clientA", "proA"];
const STRANGERS = ["clientB", "proB"];

const publicRoutes = [
  // Foto private: il biglietto firmato che scade è il permesso (docs/changelog/2026-12-11-foto-private.md).
  "GET /media/:token/:name",
  "GET /address/place/:id",
  "GET /address/postal-code",
  "GET /address/postal-code/check",
  "GET /address/status",
  "GET /address/suggestions",
  "POST /admin/bootstrap",
  "POST /auth/email-status",
  "POST /auth/google/nonce",
  "POST /auth/google/verify",
  "GET /auth/invite/:token",
  "POST /auth/invite/accept",
  "POST /auth/login",
  "POST /auth/password-reset/code",
  "POST /auth/password-reset/confirm",
  "POST /auth/email-change/undo",
  "POST /auth/password-reset/request",
  "POST /auth/register",
  "POST /auth/verify-email",
  "POST /billing/webhook",
  // Pulsanti "Ci sarò" e "Non posso più" dell'email del promemoria: link firmato, senza accedere (docs/changelog/2026-10-28-promemoria-whatsapp.md).
  "GET /booking-replies/:token",
  "POST /booking-replies/:token",
  // File .ics di "Altri calendari": link firmato che scade, senza accedere (docs/changelog/2026-11-10-calendario-iphone.md).
  "GET /bookings/ics/:file",
  "GET /calendar/:file",
  "GET /categories",
  "GET /categories/popular",
  "POST /contact",
  // Excel gratuito "Entrate e uscite" dalla pagina per i professionisti (docs/changelog/2026-11-19-entrate-e-uscite.md).
  "POST /free-spreadsheet",
  "POST /free-spreadsheet/confirm",
  "GET /general-requests/availability",
  "GET /guided-requests/reach",
  "GET /health",
  // Il database risponde? Per l'uptime (docs/changelog/2026-11-08-infrastruttura-lancio.md).
  "GET /health/db",
  // Attività a orario partite? Per l'uptime, solo nomi e orari (docs/changelog/2026-11-24-scadenze-fiscali-attivita.md).
  "GET /health/cron",
  "GET /health/features",
  // Commit in linea, per sapere se un'unione è già rilasciata (docs/changelog/2026-12-15-versione-in-linea.md).
  "GET /health/version",
  // Verifica del legale rappresentante di una società: link firmato, senza accedere (docs/changelog/2026-11-02-iscrizione-verifica-professionisti.md).
  "GET /identity-verification/representative/:token",
  "POST /identity-verification/representative/:token/start",
  "POST /identity-verification/webhook",
  // Webhook di WhatsApp (Meta): registrazione con il token e firma sul corpo (docs/changelog/2026-10-28-promemoria-whatsapp.md).
  "GET /whatsapp/webhook",
  "POST /whatsapp/webhook",
  "GET /maps/static",
  "GET /places/comune",
  "POST /notifications/email-off",
  // Dal problema scritto ai mestieri (§392): dizionario, poi IA nei casi dubbi, con tetto giornaliero.
  "POST /problem-match",
  // Frasi d'esempio della home (docs/changelog/2026-11-03-luci-che-accelerano.md).
  "GET /problem-match/examples",
  // Ricerca con foto (docs/changelog/2026-11-13-ricerca-con-foto.md): pubblica come la
  // ricerca a testo, spenta (404) senza PHOTO_SEARCH_ENABLED.
  "GET /problem-match/photo",
  "POST /problem-match/photo",
  // "Segnala un errore" sotto la proposta dell'IA: pubblica come la ricerca, una volta per ricerca
  // e senza dire se l'id esiste (docs/changelog/2026-11-13-segnala-risposta-ia.md).
  "POST /problem-match/report",
  // "Scatta dal telefono" (docs/changelog/2026-11-16-scatta-dal-telefono.md): si usa prima di
  // accedere. Il codice del QR manda una sola foto; per prenderla serve la chiave del computer.
  "POST /photo-handoff",
  "POST /photo-handoff/:code/cancel",
  "POST /photo-handoff/:code/open",
  "POST /photo-handoff/:code/photo",
  "POST /photo-handoff/:code/release",
  "POST /photo-handoff/:code/take",
  "POST /photo-handoff/:code/video",
  "POST /photo-handoff/:code/video-upload",
  // "Lavori più cercati" della home (docs/changelog/2026-11-07-lavori-piu-cercati-home.md).
  "GET /popular-jobs",
  "GET /request-board",
  "GET /request-board/summary",
  // Mappa dei lavori cercati, pubblica come le schede (analisi/bacheca-mappa-piano.md).
  "GET /request-board/map",
  // Numero di richieste del mese per mestiere e provincia (solo da 10 in su), per le pagine /cerca.
  "GET /request-board/demand",
  // La scheda scelta con "Rispondi", durante l'iscrizione: mestiere, luogo della scheda e fino a quando (docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).
  "GET /request-board/signup-card",
  // "Avvisami alla prima richiesta" dalla bacheca vuota, senza account (Turnstile).
  "POST /request-board/alerts",
  // Prestazioni standard aggiunte dall'admin (§388), mostrate in iscrizione e nel profilo.
  "GET /service-names/standard",
  "GET /professionals/:id",
  "GET /professionals/:id/agenda",
  "POST /professionals/:id/views",
  "GET /professionals/city-hints",
  // Conteggi dell'andamento del sito (§372): passi della richiesta e invii falliti, senza account.
  "POST /site/step",
  "POST /site/failure",
  // Profilo aperto, per dispositivo, dal lancio (§402).
  "POST /site/profile-view",
  // Passi dalle voci di "Quanto costa" (§399), senza account.
  "POST /site/price-tool",
  "POST /site/board",
  "POST /site/todo",
  // "Ti è stata utile?" sotto le domande frequenti (docs/changelog/2026-11-16-domande-frequenti.md), senza account.
  "POST /site/faq-feedback",
  // "Non c'è il tuo lavoro? Scrivilo" (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md), senza account.
  "POST /site/missing-job",
  // Le tre domande frequenti mostrate in Contatti, uguali per tutti.
  "GET /site/contact-faq",
  "GET /professionals/category-counts",
  // Link personale /p/<codice> del professionista: porta solo al profilo pubblico (docs/changelog/2026-11-08-canale-del-professionista.md).
  "GET /professionals/link/:code",
  // Chi ha mandato un invito "Porta un collega" o di un partner: solo il nome già pubblico (docs/changelog/2026-11-09-passaparola.md).
  "GET /professionals/invite/:code",
  "GET /professionals/languages/popular",
  // Prezzi aggregati della pagina "Quanto costa", mai sotto le soglie (§296).
  "GET /professionals/prices/:category",
  "GET /professionals/search",
  // Risultati a pagine da 20 e puntini leggeri della mappa, stessi filtri della ricerca (docs/changelog/2026-11-16-pagine-da-20.md).
  "GET /professionals/search-page",
  "GET /professionals/pins",
  // Elenchi leggeri dei profili pubblici per home e sitemap, con gli stessi filtri della ricerca (docs/changelog/2026-11-16-traffico-elevato.md).
  "GET /professionals/newest",
  "GET /professionals/directory",
  "GET /professionals/services/price-index",
  "GET /reviews/recent",
  "GET /stats/platform",
  // Posti rimasti dell'offerta di lancio, solo due numeri (§363).
  "GET /subscriptions/founders",
];

const selfAny = [
  // Prestazioni più cercate dai clienti, per le pillole del profilo (docs/changelog/2026-11-17-prestazioni-veloci.md).
  "GET /service-names/searched",
  // "Ce ne occupiamo noi" (§392): la richiesta di chi chiama.
  "POST /problem-match/takeover",
  "POST /auth/change-password",
  // Anteprima firmata di un video appena caricato su Cloudinary (docs/changelog/2026-12-11-foto-private.md).
  "POST /guided-requests/video-upload/done",
  // Verifica in due passaggi a scelta (docs/changelog/2026-12-11-attacchi-altri-siti.md): le "login" servono al token a metà.
  "GET /auth/2fa",
  "POST /auth/2fa/setup",
  "POST /auth/2fa/enable",
  "POST /auth/2fa/disable",
  "GET /auth/2fa/login",
  "POST /auth/2fa/login",
  "POST /auth/2fa/login/email-code",
  "POST /auth/2fa/login/email-code/confirm",
  "POST /auth/logout",
  "POST /auth/logout-others",
  "DELETE /auth/me",
  "GET /auth/me",
  "PATCH /auth/me",
  "PATCH /auth/me/preferences",
  "GET /auth/me/closure-check",
  "GET /auth/me/export",
  "GET /auth/me/export/pdf",
  "POST /auth/me/image",
  "POST /auth/verify-email/code",
  "POST /auth/verify-email/resend",
  "POST /bookings/completion-photos",
  "GET /bookings/me",
  // Ultimi dati per la fattura usati dal cliente, per precompilare (§378).
  "GET /client-invoice-requests/last",
  "POST /guided-requests",
  "GET /guided-requests/chat-threads",
  // Chat in cui il professionista aspetta il cliente ("Tocca a te" in Le mie richieste): solo le sue.
  "GET /guided-requests/chat-threads/awaiting-my-reply",
  "GET /guided-requests/me",
  // Indirizzo dell'ultima richiesta del cliente stesso, per precompilare.
  "GET /guided-requests/me/last-address",
  // Stato delle richieste del cliente stesso, tutte insieme (Le mie richieste).
  "GET /guided-requests/me/statuses",
  // Solo il numero di "Tocca a te" del cliente stesso, per il pallino del menu.
  "GET /client-to-do/count",
  "POST /guided-requests/photos",
  "POST /guided-requests/timeline-photos",
  // Permesso firmato per caricare un video direttamente su Cloudinary (nessun dato di altri).
  "POST /guided-requests/video-upload",
  // Quante richieste in attesa di un mestiere ci sono vicino: solo numero e mestiere, mai dati del cliente.
  "GET /guided-requests/waiting-nearby",
  "DELETE /notifications",
  "GET /notifications/history",
  "POST /notifications/mark-all-read",
  "GET /notifications/preferences",
  "PUT /notifications/preferences",
  // Promemoria su WhatsApp: numero e interruttore di chi chiama.
  "GET /whatsapp/me",
  "POST /whatsapp/me/code",
  "POST /whatsapp/me/confirm",
  "POST /whatsapp/me/disable",
  "POST /whatsapp/me/enable",
  "GET /notifications/unread",
  "GET /notifications/unread-count",
  // Prenota la fascia di un professionista qualsiasi (pubblico): nessun dato altrui.
  "POST /professionals/:id/agenda/book",
  "POST /realtime/ticket",
  "POST /reports",
  "GET /reports/mine",
  "GET /reviews/me",
  "POST /reviews/photos",
  // Salvare un professionista pubblico non tocca dati di altri.
  "GET /saved-professionals/me",
  "POST /saved-professionals/:professionalProfileId",
  "DELETE /saved-professionals/:professionalProfileId",
];

const selfProfessional = [
  // "Rispondi" dalla bacheca "Lavori cercati": la richiesta entra nell'elenco di chi chiama.
  "POST /request-board/reply",
  // Riquadro "Lavori cercati" nella pagina Oggi (docs/changelog/2026-11-19-lavori-cercati-in-oggi.md).
  "GET /request-board/near-me",
  // Rubrica "I miei clienti": solo i clienti di chi chiama (docs/changelog/2026-11-08-rubrica-clienti.md).
  "GET /professional-clients/me",
  "PUT /professional-clients/me/note",
  // Recensioni ricevute, per rispondere (docs/changelog/2026-10-30-collaudo-soldi-online.md).
  "GET /reviews/received",
  "DELETE /agenda/calendar-feed",
  "GET /agenda/calendar-feed",
  "POST /agenda/calendar-feed",
  "GET /agenda/days-ahead",
  "GET /agenda/route",
  "GET /agenda/weather",
  "GET /agenda/week-template",
  "PUT /agenda/week-template",
  "PUT /agenda/week-template/month",
  // Giorni cambiati a mano prima di salvare la settimana (docs/changelog/2026-11-10-eccezioni-settimana.md).
  "POST /agenda/week-template/preview",
  "POST /agenda/week-template/starter/keep",
  // "I lavori di più giorni occupano i miei orari" (docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md).
  "PUT /agenda/multi-day-blocks",
  "GET /agenda/online-slots",
  "POST /agenda/online-slots/remove",
  "POST /agenda/online/enable",
  "GET /agenda/zone-demand",
  // Fatture e documenti del professionista (§378).
  "GET /documents",
  "PUT /documents/accountant",
  "POST /billing/boost/checkout",
  // Carta dell'abbonamento (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md).
  "GET /billing/card",
  "POST /billing/portal",
  "POST /billing/subscription/cancel",
  "POST /billing/subscription/checkout",
  "POST /billing/subscription/resume",
  // "Torna a Base" da Plus o Pro (docs/changelog/2026-10-29-offerta-mesi-gratis.md).
  "POST /billing/subscription/return-to-base",
  "POST /external-jobs",
  "GET /external-jobs/me",
  // Entrate e uscite: spese e scelte di chi chiama (docs/changelog/2026-11-19-entrate-e-uscite.md).
  "PUT /cashbook/settings",
  "POST /cashbook/expenses",
  "POST /cashbook/receipt-photo",
  "GET /professionals/me",
  "PUT /professionals/me",
  "GET /professionals/me/availability",
  "PUT /professionals/me/availability",
  "POST /professionals/me/availability/exceptions",
  "DELETE /professionals/me/availability/exceptions/:date",
  "GET /professionals/me/available-slots",
  "GET /professionals/me/bookings",
  // Clausole pesanti dei Termini, ognuno solo le sue (docs/changelog/2026-12-23-clausole-da-approvare.md).
  "GET /professionals/me/clauses",
  "POST /professionals/me/clauses/approve",
  "POST /professionals/me/clauses/code",
  "GET /professionals/me/dac7",
  "PATCH /professionals/me/engagement-radius",
  "GET /professionals/me/fiscal-profile",
  "PUT /professionals/me/fiscal-profile",
  "POST /professionals/me/fiscal-profile/stripe-connect",
  "POST /professionals/me/fiscal-profile/stripe-dashboard",
  "POST /professionals/me/image",
  // Copertina del profilo (docs/changelog/2026-11-13-copertina-profilo.md).
  "POST /professionals/me/cover",
  "PUT /professionals/me/cover",
  "GET /professionals/me/insights",
  "GET /professionals/me/leads",
  "GET /professionals/me/leads/storico",
  "GET /professionals/me/personal-link",
  "GET /professionals/me/online-payments/summary",
  "GET /professionals/me/payout-iban",
  "PUT /professionals/me/payout-iban",
  "POST /professionals/me/portfolio-photos",
  "GET /professionals/me/preview",
  "GET /professionals/me/revenue-analytics",
  "GET /professionals/me/stats",
  "GET /professionals/me/subscription",
  // Recesso entro 14 giorni dall'abbonamento (docs/changelog/2026-11-26-recesso-abbonamento.md).
  "GET /professionals/me/subscription/withdrawal",
  "POST /professionals/me/subscription/withdrawal",
  "GET /professionals/me/verification",
  "POST /professionals/me/verification/identity",
  "POST /professionals/me/verification/representative-link",
  "PUT /professionals/me/away",
];

const booking = (extra = {}) => ({ kind: "owned", owners: BOTH, params: (f) => ({ id: f.bookingA }), ...extra });
const request = (extra = {}) => ({ kind: "owned", owners: ["clientA"], params: (f) => ({ id: f.requestA }), ...extra });
const quote = (extra = {}) => ({ kind: "owned", owners: ["clientA"], params: (f) => ({ id: f.quoteA }), ...extra });
const lead = { kind: "owned", owners: ["proA"], params: (f) => ({ id: f.leadA }) };
const expense = { kind: "owned", owners: ["proA"], strangers: ["clientA", "clientB", "proB"], params: (f) => ({ id: f.expenseA }), body: () => ({ spentOn: "2026-03-03", amountEurCents: 1000, category: "MATERIALS" }) };
const externalJob = { kind: "owned", owners: ["proA"], params: (f) => ({ id: f.externalJobA }) };
const invoice = { kind: "owned", owners: ["proA"], strangers: ["clientA", "clientB", "proB"], params: (f) => ({ id: f.invoiceA }) };
// Estratto di un mese: dati di chi chiama, il mese non è di nessuno.
const statement = { kind: "self", role: "professional", params: () => ({ month: "2026-09" }) };
// Copia del documento: solo a lavoro terminato (docs/changelog/2026-10-30-documenti-fiscali.md).
const courtesy = { kind: "owned", owners: ["proA"], strangers: ["clientA", "clientB", "proB"], params: (f) => ({ bookingId: f.bookingCompleted }) };

const owned = {
  "DELETE /bookings/:id": booking(),
  "PATCH /bookings/:id/cancel": booking(),
  "POST /bookings/recurring/:id/stop": { kind: "owned", owners: BOTH, params: (f) => ({ id: f.recurringA }) },
  "PATCH /bookings/:id/cancel-by-professional": booking({ body: () => ({ reason: "Imprevisto improvviso" }) }),
  "PATCH /bookings/:id/client-confirm-complete": booking(),
  "PATCH /bookings/:id/complete": booking(),
  "PATCH /bookings/:id/ask-early-completion": booking(),
  "POST /bookings/:id/issue": booking({ body: () => ({ type: "NO_SHOW", description: "Il professionista non si è presentato." }) }),
  "POST /bookings/:id/serious-incident": booking({ body: () => ({ kind: "HURT", description: "Il bambino è caduto dalle scale durante il lavoro.", goodFaith: true }) }),
  "POST /bookings/:id/issue/appeal": booking({ body: () => ({ text: "Non sono d'accordo con la decisione presa." }) }),
  "PATCH /bookings/:id/issue/chat-outcome": booking({ body: () => ({ outcome: "RESOLVED" }) }),
  "PATCH /bookings/:id/issue/info": booking({ body: () => ({ response: "Ecco le informazioni richieste." }) }),
  "PATCH /bookings/:id/issue/client-info": booking({ body: () => ({ response: "Ecco la foto che mi avete chiesto." }) }),
  "POST /bookings/:id/issue/accept-refund": booking(),
  "POST /bookings/:id/issue/redispatch": booking(),
  "POST /bookings/:id/issue/refund-offer": booking({ body: () => ({ amountEurCents: 1000 }) }),
  "PATCH /bookings/:id/issue/response": booking({ body: () => ({ response: "Ecco la mia versione dei fatti." }) }),
  "GET /bookings/:id/calendar": booking({ owners: ["clientA"] }),
  "GET /bookings/:id/job-payment": booking(),
  "POST /bookings/:id/job-payment/checkout/:part": booking({ params: (f) => ({ id: f.bookingA, part: "deposit" }) }),
  "POST /bookings/:id/job-payment/dispute": booking({ body: () => ({ reason: "Il lavoro non è stato svolto come concordato." }) }),
  // Spiegazione sulla contestazione in banca: solo il professionista del lavoro.
  "PATCH /bookings/:id/job-payment/bank-dispute-note": booking({
    owners: ["proA"],
    strangers: ["clientA", "clientB", "proB"],
    body: () => ({ note: "Il lavoro è stato fatto il giorno concordato.", photoUrls: [] }),
  }),
  "POST /bookings/:id/job-payment/refund": booking({ body: () => ({ reason: "Il lavoro non è stato svolto come concordato." }) }),
  "PATCH /bookings/:id/arrival-time": booking({ body: () => ({ arrivalTime: null }) }),
  // Dogsitter: contatto di emergenza scritto dal cliente (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
  "PATCH /bookings/:id/emergency": booking({ owners: ["clientA"], body: () => ({ emergencyContactName: "Anna", emergencyContactPhone: "", vetName: "", vetPhone: "", vetConsent: false }) }),
  "PATCH /bookings/:id/meeting-link": booking({ body: () => ({ meetingLink: "https://meet.google.com/abc-defg-hij" }) }),
  "PATCH /bookings/:id/note": booking({ body: () => ({ note: "Nota di prova" }) }),
  "POST /bookings/:id/on-the-way": booking(),
  // "No, solo per oggi" in un lavoro su più giorni (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  "POST /bookings/:id/day-done": booking(),
  "POST /bookings/:id/interrupt-request": booking({ owners: ["clientA"] }),
  "POST /bookings/:id/withdraw": booking({ owners: ["clientA"] }),
  "POST /bookings/:id/skip-day-request": booking({ owners: ["clientA"], body: () => ({ date: "2026-03-05" }) }),
  "POST /bookings/:id/skip-day-answer": booking({ owners: ["proA"], body: () => ({ accept: false }) }),
  // "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
  "POST /bookings/:id/extra-items": booking({ owners: ["proA"], body: () => ({ name: "Stuccatura in più", priceEurCents: 5000 }) }),
  "POST /bookings/:id/extra-items/:itemId/withdraw": booking({ owners: ["proA"], params: (f) => ({ id: f.bookingA, itemId: "00000000-0000-4000-8000-000000000000" }) }),
  "POST /bookings/:id/extra-items/:itemId/answer": booking({ owners: ["clientA"], params: (f) => ({ id: f.bookingA, itemId: "00000000-0000-4000-8000-000000000000" }), body: () => ({ accept: false }) }),
  // Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
  "POST /bookings/:id/stages/:stageId/done": booking({ owners: ["proA"], params: (f) => ({ id: f.bookingA, stageId: "00000000-0000-4000-8000-000000000000" }) }),
  "POST /bookings/:id/stages/:stageId/answer": booking({ owners: ["clientA"], params: (f) => ({ id: f.bookingA, stageId: "00000000-0000-4000-8000-000000000000" }), body: () => ({ accept: false, note: "Manca la seconda stanza" }) }),
  "POST /bookings/:id/job-payment/stages/:stageId/checkout": booking({ owners: ["clientA"], params: (f) => ({ id: f.bookingA, stageId: "00000000-0000-4000-8000-000000000000" }) }),
  "POST /bookings/:id/professional-problem": booking({ body: () => ({ type: "CLIENT_ABSENT", description: "Il cliente non era in casa." }) }),
  "PATCH /bookings/:id/reopen": booking(),
  "POST /bookings/:id/reopen/accept": booking(),
  "POST /bookings/:id/reopen/decline": booking(),
  "PATCH /bookings/:id/report-no-show": booking(),
  "PATCH /bookings/:id/status": booking({ body: () => ({ status: "CANCELED" }) }),
  "POST /bookings/from-quote/:quoteId": { kind: "owned", owners: ["clientA"], params: (f) => ({ quoteId: f.quoteA }) },
  "GET /bookings/from-quote/:quoteId/seller": { kind: "owned", owners: ["clientA"], params: (f) => ({ quoteId: f.quoteA }) },
  "POST /bookings/from-quote/:quoteId/verify-deposit": { kind: "owned", owners: ["clientA"], params: (f) => ({ quoteId: f.quoteA }) },

  // Fattura chiesta dal cliente al professionista, sul lavoro accettato (§378).
  "PUT /client-invoice-requests/:quoteId": { kind: "owned", owners: ["clientA"], params: (f) => ({ quoteId: f.quoteDone }) },
  "DELETE /client-invoice-requests/:quoteId": { kind: "owned", owners: ["clientA"], params: (f) => ({ quoteId: f.quoteDone }) },
  // "Fatta" sulla fattura chiesta, dalla pagina Oggi: solo il professionista del lavoro.
  "PUT /client-invoice-requests/booking/:bookingId/done": { kind: "owned", owners: ["proA"], strangers: ["clientA", "clientB", "proB"], params: (f) => ({ bookingId: f.bookingA }), body: () => ({ done: true }) },

  // Le nostre fatture al professionista e la copia di cortesia del suo documento: solo lui (§378).
  "GET /documents/invoices/:id": invoice,
  "GET /documents/invoices/:id/xml": invoice,
  "GET /documents/invoices/:id/pdf": invoice,
  "GET /documents/courtesy/:bookingId": courtesy,
  // Documenti di un lavoro dal menu della richiesta: le due parti; la copia in PDF solo il cliente (§386).
  "GET /documents/jobs/:bookingId": { kind: "owned", owners: BOTH, params: (f) => ({ bookingId: f.bookingA }) },
  "GET /documents/jobs/:bookingId/copy/pdf": { kind: "owned", owners: ["clientA"], strangers: ["clientB", "proB", "proA"], params: (f) => ({ bookingId: f.bookingCompleted }) },
  // Riepilogo dei pagamenti in PDF: solo il cliente; il preventivo in PDF: cliente e professionista (05/11/2026).
  "GET /documents/jobs/:bookingId/payments/pdf": { kind: "owned", owners: ["clientA"], strangers: ["clientB", "proB", "proA"], params: (f) => ({ bookingId: f.bookingCompleted }) },
  // Avviso della nostra trattenuta in PDF: solo il professionista (docs/changelog/2026-11-26-avviso-trattenuta.md).
  "GET /documents/jobs/:bookingId/fees/pdf": { kind: "owned", owners: ["proA"], strangers: ["clientA", "clientB", "proB"], params: (f) => ({ bookingId: f.bookingOnline }) },
  "GET /documents/quotes/:quoteId/pdf": { kind: "owned", owners: BOTH, params: (f) => ({ quoteId: f.quoteA }) },
  "GET /documents/courtesy/:bookingId/pdf": courtesy,
  "PUT /documents/courtesy/:bookingId/details": { ...courtesy, body: () => ({ customerName: "Cliente A" }) },

  "PUT /cashbook/expenses/:id": expense,
  "DELETE /cashbook/expenses/:id": expense,
  "DELETE /external-jobs/:id": externalJob,
  "PATCH /external-jobs/:id": externalJob,
  "PATCH /external-jobs/:id/status": { ...externalJob, body: () => ({ status: "COMPLETED" }) },

  "PATCH /guided-requests/:id": request({ body: () => ({ description: "Descrizione modificata da un estraneo" }) }),
  "DELETE /guided-requests/:id": request(),
  "POST /guided-requests/:id/restore": request(),
  // Stato personale (archiviata, silenziata): del cliente e dei professionisti che l'hanno ricevuta.
  "PATCH /guided-requests/:id/board": request({ body: () => ({ allowed: false }) }),
  // "Non serve risposta" sulla chat in Oggi: solo il professionista della chat.
  "POST /guided-requests/:id/no-reply-needed": request({ owners: ["proA"], strangers: ["clientA", "clientB", "proB"] }),
  // "Non serve risposta" del cliente su una chat di "Tocca a te": solo il cliente della richiesta.
  "POST /guided-requests/:id/chat/:professionalProfileId/no-reply-needed": request({ params: (f) => ({ id: f.requestA, professionalProfileId: f.profileA }) }),
  // Chat in cui il cliente aspetta il professionista (pagina Oggi): solo le sue.
  "GET /guided-requests/chat-threads/awaiting-reply": { kind: "self", role: "professional" },
  "PATCH /guided-requests/:id/my-state": request({ owners: BOTH, body: () => ({ archived: true }) }),
  "GET /guided-requests/:id/status": request(),
  "GET /guided-requests/:id/timeline": request({ owners: BOTH, query: (f) => ({ professionalProfileId: f.profileA }) }),
  "POST /guided-requests/:id/timeline": request({
    owners: BOTH,
    body: (f, actor) => ({ professionalProfileId: actor === "proB" ? f.profileB : f.profileA, message: "Messaggio da un estraneo" }),
  }),

  // Allegato della chat: solo chi partecipa alla chat (o un admin, §313).
  "GET /guided-requests/timeline-photos/download": {
    kind: "owned",
    owners: BOTH,
    query: (f) => ({ url: f.attachmentUrl }),
    ownerPassesCheck: true,
  },

  "DELETE /notifications/:id": { kind: "owned", owners: ["clientA"], params: (f) => ({ id: f.notificationA }) },

  "DELETE /professionals/me/leads/:id": lead,
  "PATCH /professionals/me/leads/:id/decline": lead,
  "PATCH /professionals/me/leads/:id/note": { ...lead, body: () => ({ note: "Nota" }) },

  "POST /quotes": { kind: "owned", owners: ["proA"], strangers: ["proB"], body: (f) => quoteBody(f) },
  // Su un appuntamento fissato risponde anche il cliente, alla data proposta dal professionista.
  "POST /quotes/:id/confirm-proposed-date": quote({ owners: ["proA", "clientA"] }),
  "POST /quotes/:id/counter-propose-date": quote({ owners: ["proA"] }),
  // "Serve un giorno in più": la rotta prende il lavoro, non il preventivo (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  "POST /quotes/bookings/:bookingId/extra-day": booking({ params: (f) => ({ bookingId: f.bookingA }) }),
  "POST /quotes/:id/propose-date": quote(),
  "POST /quotes/:id/reject": quote({ body: () => ({ note: "No grazie" }) }),
  "POST /quotes/:id/reject-proposed-date": quote({ owners: ["proA", "clientA"] }),
  "POST /quotes/:id/withdraw": quote({ owners: ["proA"] }),

  // Ricorso contro una decisione: solo chi possiede il contenuto segnalato.
  "POST /reports/:id/appeal": {
    kind: "owned",
    owners: ["proA"],
    strangers: ["clientA", "clientB", "proB"],
    params: (f) => ({ id: f.reportA }),
    body: () => ({ text: "Contesto la decisione perché il contenuto era corretto." }),
  },
  "POST /reviews": { kind: "owned", owners: ["clientA"], body: (f) => ({ bookingId: f.bookingA, rating: 5, comment: "Recensione di un estraneo" }) },
  "PATCH /reviews/:id": { kind: "owned", owners: ["clientA"], params: (f) => ({ id: f.reviewA }), body: () => ({ rating: 1, comment: "Aggiornata da un estraneo" }) },
  // Consenso a mostrare il lavoro nel profilo (docs/changelog/2026-11-08-lavori-fatti.md).
  "PUT /reviews/:id/showcase": { kind: "owned", owners: ["clientA"], params: (f) => ({ id: f.reviewA }), body: () => ({ showcase: true }) },
  "PUT /reviews/:id/reply": { kind: "owned", owners: ["proA"], params: (f) => ({ id: f.reviewA }), body: () => ({ reply: "Risposta di un estraneo" }) },
};

function quoteBody(f) {
  const start = new Date(Date.now() + 7 * 86_400_000).toISOString();
  return { requestId: f.requestA, estimatedStartDate: start, items: [{ name: "Manodopera", priceMinEurCents: 5000, priceMaxEurCents: 8000 }] };
}

const selfAdmin = [
  "GET /admin/2fa",
  "POST /admin/2fa/enable",
  "POST /admin/2fa/reset-code",
  "POST /admin/2fa/reset-code/confirm",
  "POST /admin/2fa/setup",
  "POST /admin/2fa/verify",
];

export const POLICY = {
  ...Object.fromEntries(publicRoutes.map((key) => [key, { kind: "public" }])),
  "SSE /realtime/stream": { kind: "ticket" },
  ...Object.fromEntries(selfAny.map((key) => [key, { kind: "self" }])),
  ...Object.fromEntries(selfProfessional.map((key) => [key, { kind: "self", role: "professional" }])),
  ...Object.fromEntries(selfAdmin.map((key) => [key, { kind: "self", role: "admin" }])),
  "GET /documents/statements/:month": statement,
  "GET /documents/statements/:month/csv": statement,
  "GET /documents/statements/:month/pdf": statement,
  "GET /professionals/me/dac7/:year/pdf": { kind: "self", role: "professional", params: () => ({ year: "2026" }) },
  // Riepilogo dell'anno dei documenti dati ai clienti: dati di chi chiama (§382).
  "GET /documents/client-documents/:year/pdf": { kind: "self", role: "professional", params: () => ({ year: "2026" }) },
  "GET /documents/client-documents/:year/csv": { kind: "self", role: "professional", params: () => ({ year: "2026" }) },
  "GET /cashbook/:year": { kind: "self", role: "professional", params: () => ({ year: "2026" }) },
  "GET /cashbook/:year/csv": { kind: "self", role: "professional", params: () => ({ year: "2026" }) },
  ...owned,
};

export const DEFAULT_STRANGERS = STRANGERS;
