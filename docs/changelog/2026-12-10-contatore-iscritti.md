# Admin: contatore degli iscritti e via l'elenco "primi 100"

**Richiesta** (Luca, 10/12/2026, thread "Studiare le sentenze utili per il
sito"): fare le due migliorie proposte dopo la #582 (togliere dall'Admin
l'elenco dei "primi 100", foto della banda verde con l'offerta accesa) e
aggiungere in Admin un contatore con quanti professionisti e clienti sono
iscritti e, per i professionisti, quanti per ogni piano.

**Decisione**:
- **Elenco "primi 100" tolto** da `/admin/professionisti` (tabella e riga
  "Primi 100 professionisti"), con la rotta `GET /admin/founders`,
  `listFounders()`, `adminListFounders` del client, il tipo `AdminFounders` e
  la sua prova. Dal 9/12 la banda dice "Per chi si iscrive ora" (#582): un
  elenco di posti numerati non aveva più senso. Resta la rotta pubblica
  `GET /subscriptions/founders` che dice se l'offerta è accesa.
- In "Numeri dei professionisti" la casella si chiama "Nei mesi gratis, con
  la carta" (prima "Nell'offerta di lancio (su 100)"); nella scheda utente
  tolto "e non prende un posto dei primi 100".
- **Contatore "Iscritti"** in cima alla home dell'Admin
  (`RegisteredCountsCard`, `GET /admin/registered-counts`,
  `@RequireAdminScope("ANY")`): professionisti e clienti con i nuovi degli
  ultimi 7 giorni, e i professionisti per abbonamento (Prova, Mesi gratis con
  la carta, Base, Plus, Pro, Senza abbonamento). Il piano si calcola con la
  stessa regola di "Numeri dei professionisti" (`planOfSubscription` in
  `admin/professional-stats.ts`). Non contano account di prova
  (`COUNTED_USER`), account eliminati e profili dimostrativi.

**Motivo**: un solo colpo d'occhio per sapere quanti iscritti ci sono e come
si dividono tra i piani, senza aprire le pagine dei numeri.

**Verifica**: prova in `professional-stats.test.ts` (3 professionisti su 3
piani, clienti 12 con 4 nuovi); vitest admin e abbonamenti, typecheck di API
e sito, lint del sito; foto da telefono del contatore e della banda con
l'offerta accesa (telefono e computer) su API e database locali.
