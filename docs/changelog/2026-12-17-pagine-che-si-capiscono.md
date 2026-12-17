# Pagine che si capiscono: etichette delle richieste e conteggi

**Richiesta** (Luca, 17/12/2026, thread "Controllare che le pagine si
capiscano"): "ci sono troppi errori per quanto riguarda la comprensione delle
pagine, fai un controllo delle pagine e delle PR... parlo anche dei vari
bollini e cose da cliccare".

**Come è stato fatto**: sito acceso in locale con gli account di prova
(`apps/api/scripts/account-prova.mjs`), lettura a freddo del testo e dei
cliccabili di Oggi, Richieste e lavori, Statistiche, Abbonamento, Il tuo link,
I miei clienti, Fisco, Verifica, Recensioni, Le mie richieste, Messaggi,
home, ricerca, profilo pubblico; più le scritte aggiunte dalle PR unite dal
15/12 (#653-#694). Le scritte dei pagamenti ("Pagamento protetto" e
dintorni) restano al thread "Imparare da TaskRabbit, Thumbtack e simili".

**Decisione** (errori sicuri, corretti):
1. **"Ha terminato N lavori questo mese"** (schede della ricerca e profilo
   pubblico) e **"N in questo mese"** in Richieste e lavori contavano l'ultima
   modifica del lavoro (`updatedAt`): un lavoro di ottobre toccato a dicembre
   tornava "di questo mese". Ora conta il giorno di "Lavoro terminato"
   (`professionalCompletedAt`, `apps/api/src/common/completed-jobs.util.ts`;
   nel sito il giorno del lavoro).
2. **"Modifica richiesta"** era insieme il pulsante del cliente per cambiare la
   richiesta e lo stato che vede il professionista quando il cliente propone
   un'altra data. Ora per il professionista **"Altra data dal cliente"**, con il
   passo "Il cliente propone un'altra data" e "Altra data proposta" nell'elenco.
3. Lato cliente lo stesso stato diceva **"In attesa di conferma"** dentro
   **"Da rispondere"**: ma tocca al professionista. Ora **"Hai proposto
   un'altra data"**, nella scheda "In attesa"; il gruppo dell'elenco si chiama
   "In attesa del professionista".
4. **"In settimana" / "Con calma"** comparivano da soli su lavori fissati e
   terminati, e accanto a "Richiesta per: sabato 19 dicembre". Ora
   **"Serve in settimana" / "Serve con calma"** solo finché la richiesta aspetta
   e senza un giorno scelto (`requestTimingNote`).
5. **"Scelto tra 3"** si leggeva "hai vinto tra 3": ora **"Per te e altri 2"**.
6. **"Dal tuo link · fuori abbonamento"** sembrava "si paga a parte": ora
   **"non conta nei lavori"** (anche in Il tuo link).
7. Statistiche: "1 preventivi su 2 richieste", "1 lavori fissati su 1
   preventivi" → singolare giusto.
8. **"ultimo il 8 ottobre"**, "chiuso il 8 dicembre", "apre il 1 febbraio" →
   "l'8", "l'11", "l'1" (`ilGiorno`) in I miei clienti, Abbonamento, notifiche,
   email e Le mie richieste.

Le parole nuove sono in `docs/glossario.md` ("Etichette sulle schede delle
richieste"); `pnpm lint` ferma "fuori abbonamento" e "Scelto tra".

**Dati e costi**: nessun dato nuovo, nessun servizio nuovo, peso delle pagine
invariato (solo testi e una condizione).

**Verifica**:
- `apps/api/src/common/completed-jobs.util.test.ts`: un lavoro terminato a
  ottobre e modificato oggi non conta a dicembre (falliva con `updatedAt`).
- `packages/shared`: `requestTimingNote`, `leadAudienceLabel`, `ilGiorno`.
- `apps/api` email: "chiuso l'8 dicembre", "apre l'1 febbraio" (le prove di
  prima si aspettavano "il 8").
- `e2e/tests/pagine-che-si-capiscono.spec.ts`: cliente e professionista con
  una data proposta e un lavoro terminato il mese scorso, sulle pagine vere;
  aggiornate `date-preventivo.spec.ts` e `elenco-le-mie-richieste.spec.ts`.
- Foto prima e dopo in `anteprime/pagine-che-si-capiscono/` (cartella del
  progetto).
- Non verificato: le email vere (Resend spento in locale) e il lettore di
  schermo vero.
