# Perdite a carico di Stripe e tetto online tolto

**Richiesta** (Luca, 23/11/2026, scheda di decisione nel thread "Aggiornare
Stripe e NestJS alla versione nuova"): dopo la prova riuscita in sandbox di un
conto Express con le perdite a carico di Stripe
(docs/changelog/2026-11-23-chiusura-api-e-express-perdite-stripe.md), scelta
"Perdite a Stripe e niente tetto". Lavoro fatto il 3/12, quando stripe 23.2.0
aveva due settimane.

**Decisione**

- `stripe` 23.1.0 → 23.2.0 (API fissata a `2026-11-18.endive`). Nessun cambio
  che rompe il nostro codice: tipi nuovi, messaggi di errore dei webhook più
  chiari.
- I conti Stripe nuovi dei professionisti nascono con
  `losses_collector: "stripe"` (prima `"application"`), commissioni sempre a
  noi (`fees_collector: "application"`, trattenuta unica del 7% + IVA). Se un
  conto va in negativo e il professionista non rimborsa, la perdita è di
  Stripe e non della piattaforma ("Managed Risk"). Si sceglie solo alla
  creazione del conto: i conti già creati (solo di prova, nessun dato reale)
  restano come sono.
- Tolto per tutti il tetto dei professionisti nuovi (PR #178,
  docs/changelog/2026-10-28-tetto-pagamenti-online.md): niente più 2.000 € a
  lavoro chiesti online e niente più 3.000 € online non ancora sbloccati. Il
  tetto proteggeva la piattaforma dalle perdite, che ora sono di Stripe.

**Cosa è cambiato**

1. `professional-fiscal.service.ts`: `losses_collector: "stripe"` alla
   creazione del conto.
2. Tolti `packages/shared/src/onlineLimit.ts`, `onlineLimitSchemas.ts` e
   `apps/api/src/job-payments/online-limit.ts`, con i controlli su preventivo,
   chiusura del lavoro e acconto, la riga sotto i modi di pagamento nel modulo
   del preventivo, la sezione "Tetto ai pagamenti online" di Admin →
   Pagamenti con le sue due rotte, l'email e l'avviso "Limite tolto"
   (`ONLINE_LIMIT_LIFTED`) e il ripristino del tetto dopo una contestazione
   persa. Resta, spostato in `job-payments/held-money.ts`, il conteggio dei
   soldi non ancora sbloccati che impedisce di chiudere l'account.
3. Testi: punto 5 di /per-professionisti/pagamenti ("Nessun limite di
   importo"), riquadro Pagamenti online, FAQ "C'è un limite agli importi...?"
   (ora "No"), Termini (punto 5 e "Trattamenti diversi") con la voce
   `2026-12-03` in `termsChanges.ts` (senza avviso: prima del lancio).
4. Le colonne `onlineLimitRemovedAt` e `onlineLimitLiftNotifiedAt` restano
   nello schema, non usate: le migrazioni sono solo additive.

**Radar** (verificato sulla documentazione di Stripe il 3/12): Managed Risk
chiede Radar acceso per i conti collegati. Con gli addebiti diretti Stripe usa
di serie le regole del conto collegato, quindi va bene "Solo account
connessi" con Radar Lite gratis; "Solo la mia piattaforma" applica le tariffe
di Radar Pro e non serve. Resta da far confermare al supporto di Stripe
(checklist di lancio).

**Da fare a mano** (Luca): webhook di prova sulla versione `2026-11-18.endive`;
al lancio tutto di nuovo in Live (checklist di lancio).

**Verifica**

- `pnpm typecheck`, `pnpm lint`, `pnpm test` verdi (API 221 file, 1.933 test),
  `nest build` pulito; stripe 23.2.0 risponde con la versione
  `2026-11-18.endive`.
- Test tolti: quelli del tetto (`online-limit*.test.ts`,
  `online-held-limit.test.ts`, `online-limit-completion.test.ts`); il test
  della contestazione persa ora controlla che il profilo non si tocchi.
