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
