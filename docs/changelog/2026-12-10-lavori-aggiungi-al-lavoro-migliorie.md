# "Aggiungi al lavoro": migliorie (Tocca a te, promemoria, foto, contestazioni, data del cliente)

**Richiesta** (Luca, 10/12/2026): "Effettua tutte le migliorie proposte con sì o
facoltativo" dopo la PR di "Aggiungi al lavoro"
(`2026-12-10-lavori-aggiungi-al-lavoro.md`).

**Decisione presa**
1. **"Tocca a te" del cliente**: nuova voce `EXTRA_ITEM` ("Voce in più",
   subito dopo "Nuova data proposta") con il nome e il prezzo, o quante voci e
   il totale, e il pulsante "Rispondi" (`packages/shared/src/clientToDo.ts`).
2. **Promemoria dopo 24 ore** senza risposta: `remindExtraItemsUnanswered`
   (ogni ora, mai tra le 21 e le 8, uno solo per voce, un avviso per lavoro
   anche con più voci), `BookingExtraItem.reminderAt`. Come gli altri
   promemoria parte solo se "Tocca a te" chiede ancora la voce.
3. **Contestazioni in banca**: le voci accettate, con data e ora del sì del
   cliente, entrano nel testo per Stripe e nel PDF del fascicolo
   ("Voci aggiunte durante il lavoro, accettate dal cliente").
4. **Foto facoltative** della voce (fino a 3, es. il pezzo rotto), caricate come
   le foto di fine lavoro e controllate con `OwnMediaUrlsPipe`; il cliente le
   vede nel riquadro dove accetta, il professionista nell'elenco delle voci.
5. **Data chiesta dal cliente** che cade su un altro lavoro (anche un giorno di
   un lavoro su più giorni): lo stesso avviso del preventivo, prima di
   accettarla, con "Proponi un'altra data o accettala lo stesso".

**Codice**: migrazione `20261210200000_aggiungi_al_lavoro_foto_promemoria`
(solo aggiunte: `photoUrls`, `reminderAt`).

**Verifica**
- Shared: prova di "Tocca a te" (407 ok). API: promemoria (una volta, mai di
  notte, un avviso per lavoro), suite completa.
- e2e: `lavori-aggiungi-al-lavoro.spec.ts` controlla anche "Voce in più";
  `lavori-agenda-occupata.spec.ts` nuova prova della data del cliente.
- Le foto non si provano in e2e (serve Cloudinary): stesso caricamento già
  usato per le foto di fine lavoro.
