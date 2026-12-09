# Account della prova notturna creati dallo script degli account di prova

**Richiesta** (Luca, 09/12/2026, thread "Riportare in piedi il sito"): "sì" alla
miglioria "professionista apposta per la prova notturna nello script". Con il
database nuovo del 09/12 (docs/changelog/2026-12-09-database-free-scaduto.md)
gli account della prova notturna non esistevano più e andavano rifatti a mano.

**Decisione**: `apps/api/scripts/account-prova.mjs crea` crea anche
`nino.notturno@prova.example.com` (idraulico a Latina, completo, verificato,
pagamenti di serie online e diretti) e `nora.notturna@prova.example.com`
(cliente a Latina), **solo se mancano**. "crea" e "togli" non li tolgono mai:
il collegamento a Stripe di prova si fa a mano dal sito e rifarlo a ogni giro
vorrebbe dire ricollegarlo. La loro password segue sempre `PROVA_PASSWORD`, così
`NOTTE_PASSWORD` è lo stesso valore. "elenco" li mostra. Passi in
`docs/ops/avvisi.md`.

**Verifica**: su un Postgres locale con tutte le migrazioni: `crea` due volte
(la seconda li lascia com'erano), `togli` toglie i 14 e lascia i due della
prova notturna, `elenco` li mostra.
