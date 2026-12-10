# Lavori su più giorni: "Aggiungi al lavoro" (B6)

**Richiesta** (Luca, 9/12/2026): "tutte sì tranne C2-C3" dello studio in
`analisi/lavori-piu-giorni/` → si fa anche la B6, "Aggiungi al lavoro"
durante il lavoro con il cliente che accetta.

**Decisione presa**
- Dal giorno del lavoro (anche nei lavori di un giorno) il professionista, in
  Agenda, preme **Aggiungi al lavoro**, scrive la voce e il prezzo e preme
  **Chiedi al cliente**. Nulla cambia da solo.
- Il cliente riceve l'avviso sul sito e per email (mai WhatsApp, regola §5.13)
  e nella scheda del lavoro trova il riquadro ambra "Una voce in più per il
  lavoro" con **Accetta** / **No, grazie**. Il professionista riceve la risposta.
- Le voci accettate entrano **già scritte** nella finestra "Lavoro terminato",
  come righe del preventivo a prezzo fisso: niente motivo da spiegare
  (`quotedWithAcceptedExtras` in `packages/shared/src/completion.ts`, stessa
  regola sul server e in Admin → Lavori). Una voce rifiutata, se poi compare
  nella cifra, chiede il motivo come prima.
- Al massimo 5 voci in attesa alla volta; il professionista può ritirare una
  voce a cui il cliente non ha risposto; chiudendo il lavoro le voci senza
  risposta si ritirano da sole.
- Tutto resta nella cronologia della richiesta (prova in caso di contestazione).

**Motivo**: artt. 1659-1661 c.c. (variazioni concordate). È la prima causa di
litigio nei lavori lunghi: prima la sorpresa arrivava solo alla fine, come
cifra diversa con un motivo.

**Codice**
- `BookingExtraItem` + enum `BookingExtraItemStatus`, migrazione
  `20261210180000_aggiungi_al_lavoro` (solo aggiunte).
- `POST /bookings/:id/extra-items`, `.../:itemId/withdraw`, `.../:itemId/answer`
  (in `apps/api/scripts/access-policy.mjs`).
- Avvisi `JOB_EXTRA_PROPOSED` (cliente) e `JOB_EXTRA_ANSWERED` (professionista),
  gruppo "Lavoro terminato".
- Web: `AppointmentPanel` (sezione "Voci aggiunte al lavoro"), `BookingSection`
  (riquadro del cliente), `CompleteJobModal` (`extraItems`).

**Verifica**
- `apps/api/src/bookings/aggiungi-al-lavoro.test.ts` (6 prove), suite API 2030 ok.
- `e2e/tests/lavori-aggiungi-al-lavoro.spec.ts` da telefono e computer:
  proposta, accettazione, cifra finale con la voce già scritta e senza motivo.
- Foto in `anteprime/lavori-piu-giorni/aggiungi-voce-*.png`.
