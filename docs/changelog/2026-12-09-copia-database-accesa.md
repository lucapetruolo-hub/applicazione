# Copia esterna del database accesa, con prova di ripristino a ogni copia

**Data**: 9 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Dopo che il database Free
è stato rifatto (docs/changelog/2026-12-09-database-free-scaduto.md), Luca ha
messo su GitHub gli ultimi due segreti (`BACKUP_DATABASE_URL`,
`BACKUP_PASSPHRASE`) e ha detto sì a due proposte: provare il ripristino da
solo a ogni copia e scrivere Backblaze tra i fornitori della Privacy.

## Decisione

- **Copia accesa**: prima copia lanciata a mano il 9/12/2026, riuscita
  (PostgreSQL 18, file `database/professionisti-2026-12-09.dump.gpg`). Da qui
  gira ogni domenica alle 03:15 UTC.
- **Prova di ripristino dentro il giro** (`.github/workflows/copia-database.yml`):
  prima di caricare il file, il giro lo riapre con la frase e lo ripristina
  con `pg_restore --exit-on-error` in un database usa e getta della stessa
  versione principale, poi confronta numero di tabelle e di migrazioni con il
  database vero. Se qualcosa non torna il giro è rosso e il file non parte.
- **Privacy** (`apps/web/src/app/privacy/page.tsx`, data 9 dicembre 2026):
  Backblaze al punto 4 (cosa riceve, cifrata, Paesi Bassi, 30 giorni) e al
  punto 7 (società con sede negli Stati Uniti, dati solo nei Paesi Bassi).
  Copia archiviata in `docs/legale/versioni/privacy-2026-12-09.md`.
- **Registro dei trattamenti** e `scripts/controlla-fornitori.mjs`: Backblaze
  tra i fornitori attivi, così la CI controlla che resti scritto.
- `docs/ops/copia-esterna.md` e checklist di lancio (punto 28) aggiornate.

## Motivo

Una copia mai provata non è una copia. La chiave di Backblaze può solo
scrivere e la frase la conosce solo Luca: da fuori nessuno può scaricare e
provare il file, quindi la prova si fa nel giro stesso, sul file appena
cifrato e prima di caricarlo. La Privacy va aggiornata il giorno in cui un
fornitore comincia a ricevere dati, non prima e non dopo.

## Cosa resta a mano

- `BACKUP_DATABASE_URL` va riscritto ogni volta che il database cambia (ogni
  mese finché è Free).
- Una volta prima del lancio Luca scarica un file dal bucket e lo apre con la
  frase scritta su carta: è l'unico pezzo che il giro non può provare.
- DPA di Backblaze con l'account della società (checklist punto 51).

## Verifica

- In locale, con PostgreSQL 16 e il database delle prove: copia cifrata,
  riaperta e ripristinata, 105 tabelle e 179 migrazioni da tutte e due le
  parti; con la frase sbagliata `gpg` si ferma con errore.
- `node scripts/controlla-fornitori.mjs`: 17 fornitori in ordine.
- `node apps/web/scripts/archivia-testi-legali.mjs`: copia della data nuova presente.
- Dopo l'unione: giro "Copia del database" lanciato a mano su `main`.

## Aggiunta del 10/12/2026

Su richiesta di Luca la prova "aprire una copia con la frase scritta su carta"
è anche tra le prove a mano della checklist di lancio (punto 46), così si
spunta insieme alle altre.
