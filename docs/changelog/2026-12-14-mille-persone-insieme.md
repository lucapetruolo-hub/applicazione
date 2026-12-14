# 14/12/2026 — Reggere 1.000 persone insieme

**Richiesta di Luca.** L'11/12 ha chiesto la versione profonda della prova di carico, per scegliere a gennaio i
piani Render a pagamento. Ha scelto di fare ora solo la parte in locale (resoconto in
`analisi/carico-e-traffico-risultati-locale.md` nei file del progetto, script in
`analisi/carico-e-traffico/banco-1000/`). Il 14/12, sulle migliorie trovate: "Procedi 1-7".

**Cosa non andava.** Con 12.000 professionisti, 143.000 recensioni e le chiamate registrate dalle pagine vere, il
database si fermava a circa 250 persone insieme (10 pagine al secondo). Una sola query, le "recensioni recenti"
della pagina città con un mestiere, costava 507 ms a ogni visita ed era l'84% del lavoro del database.

## 1. Recensioni della pagina città più leggere

- `ReviewsService.getRecentPublic` con mestiere e città cerca prima i professionisti con gli stessi filtri di
  sempre (non demo, non cancellati, sospesi, in pausa o in attesa di conferma, `publicVisibilityWhere()`, città e
  mestiere principale o in più), poi le recensioni dei loro lavori per id. Prima partiva dalle recensioni di
  tutta Italia e scartava quelle delle altre città. Nessun professionista: nessuna seconda query.
- Indice su `reviews.createdAt` (migrazione additiva `20261214180000_recensioni_per_data`) per le recensioni
  recenti della home, ordinate per data.
- Filtri, numero di recensioni e scelta delle foto restano identici.

**Verifica.** Sul banco locale la query scende da 507 ms a pochi millisecondi, il database da un core pieno a un
terzo di core; la home da ~100 ms a ~14 ms. Prove in `apps/api/src/reviews/reviews.service.test.ts`.

## 2-6. Meno chiamate dal browser, risposta "riprova" nei picchi, pause a blocchi

2. **Permesso CORS ricordato per 2 ore** (`maxAge: 7200` in `apps/api/src/app-setup.ts`, il massimo di Chrome).
   Prima il browser mandava un `OPTIONS` prima di quasi ogni chiamata: era metà delle chiamate dal browser.
3. **Link al profilo col solo id**: l'agenda si chiede solo se la pagina resta quella. Prima si chiedeva
   anche quando la pagina passava subito all'indirizzo col nome, che la chiede di nuovo
   (`apps/web/src/app/professionista/[id]/page.tsx`).
4. **Ordine dei mestieri ricordato dal browser per 60 s** (`Cache-Control: public, max-age=60` su
   `/categories/popular` e `/professionals/category-counts`, `SUMMARY_BROWSER_CACHE_CONTROL`). Sono solo numeri
   uguali per tutti, già tenuti un minuto in memoria dall'API. Nelle prove del browser
   (`E2E_SUMMARY_CACHE_SECONDS=0`) resta `no-store`. Profili e risultati restano sempre senza memoria.
5. **"Riprova tra poco" quando una copia è piena** (`apps/api/src/common/load-shedding.ts`): oltre 150 richieste
   in corso nella stessa copia (`API_MAX_IN_FLIGHT` su Render per cambiarlo) le altre ricevono subito 503 con
   `Retry-After: 5`. Il sito riprova da solo le letture. Restano sempre fuori lo stato del servizio, il canale in
   tempo reale, i webhook e gli `OPTIONS`.
6. **Giro orario delle pause a blocchi di 200** con una pausa di 100 ms fra un blocco e l'altro
   (`runPauseSweep`), invece di tutti i professionisti in un colpo solo.

**Verifica** (banco locale, API su 2 core, 12.000 professionisti):
- Picco da 20 a 60 pagine al secondo: prima tutto si fermava (30 s per ogni chiamata) e si riprendeva dopo più
  di un minuto. Ora durante il picco circa metà delle chiamate riceve subito "riprova", le altre rispondono
  (p95 ~2 s), e a picco finito tutto torna normale in meno di 15 s.
- 2 e 4 tolgono circa il 45% delle chiamate dal browser; sulla CPU dell'API non si vede differenza (gli
  `OPTIONS` costavano poco), conta per la rete del telefono e per i limiti per indirizzo.
- Prove: `load-shedding.test.ts`, `pause-sweep-batches.test.ts`.

## Biglietti del tempo reale contati per persona

- `POST /realtime/ticket` ammetteva 20 biglietti al minuto **per indirizzo**. Dietro lo stesso indirizzo
  dell'operatore telefonico stanno molti telefoni: con tanta gente insieme una persona vera poteva restare
  senza aggiornamenti in tempo reale. Ora il limite di 20 al minuto è **per persona** (contato nel database,
  vale per tutte le copie) e per indirizzo resta un tetto più largo di 120.
- Trovato perché le prove nel browser, che girano tutte dallo stesso indirizzo, superavano i 20 al minuto
  in un gruppo di prove più fitto. Prova: `apps/api/src/realtime/ticket-per-user.test.ts`.
