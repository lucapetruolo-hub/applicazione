# Dati fiscali solo dopo la carta

**Richiesta** (Luca, 11/12/2026, thread "Elencare tutto ciò che manca al
lancio"): fare subito il punto 5bis della checklist del lancio, rimasto
aperto dal 30/10 (docs/changelog/2026-10-30-iscrizione-carta-solida.md), e
sistemare i punti 26, 27 e 42 della checklist, che non erano più veri.

**Decisione**

- **Server**: `PUT /professionals/me/fiscal-profile` rifiuta i dati fiscali con
  "Prima attiva i mesi gratis con la carta dalla pagina Abbonamento: poi
  compili i dati fiscali." quando:
  - la carta si può già dare (Stripe acceso e, prima del lancio,
    `LAUNCH_DATE` fissata);
  - non c'è un abbonamento attivo o in ritardo.

  La regola è `cardStepPending` in
  `apps/api/src/subscriptions/subscription-rules.ts`, la stessa del passo
  "Piano e carta" del percorso (`planStep` in `SetupJourney.tsx`).
- **Chi ha già i dati completi** (`fiscalDataCompleteAt`) può sempre
  correggerli: senza carta è comunque in pausa e fuori dalla ricerca.
- **Pagina Dati fiscali**: quando il prossimo passo è la carta, al posto del
  modulo c'è un riquadro "Prima la carta, poi i dati fiscali". Mostra il
  testo del passo ("3 mesi Base gratis, oggi 0 €…") e il pulsante "Attiva i
  mesi gratis", nello stesso stile del riquadro "Prossimo passo" della
  pagina.
- **Senza Stripe o senza `LAUNCH_DATE`** non cambia nulla: oggi sul sito vero
  `LAUNCH_DATE` non c'è.

**Motivo**: prima il lucchetto "Dopo il piano" c'era solo nel percorso.
Dal menu Fisco e pagamenti si potevano salvare i dati anche senza carta.
Così, tra la `LAUNCH_DATE` fissata e il lancio, un professionista poteva
finire nella ricerca senza abbonamento.

**Checklist del lancio**:
- 5bis segnato come fatto;
- 26 (prove nel browser) e 27 (misure del percorso) segnati come fatti, con
  i file che li coprono;
- 42 corretto: Haiku è già su Render dall'11/11, resta solo la chiave della
  società (punto 50).

**Verifica**

- Prove nuove:
  - `cardStepPending` in `subscription-rules.test.ts`: senza Stripe, prima
    del lancio con e senza data, abbonamento attivo o in ritardo, prova
    finita e abbonamento chiuso;
  - `professional-fiscal/fiscal-after-card.test.ts`: rifiuto senza
    salvare, anche della seconda parte, correzione libera con i dati già
    completi e nessun cambio senza Stripe.
- Prove di abbonamenti e dati fiscali verdi. Typecheck di API e sito pulito.
