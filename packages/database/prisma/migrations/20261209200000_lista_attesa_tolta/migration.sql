-- Vecchia lista d'attesa "avvisami quando apre" (docs/changelog/2026-12-09-numeri-lunghi.md):
-- POST /waitlist tolto il 9/12 (#577), elenco e CSV dell'Admin tolti con #584,
-- già in produzione prima di questa migrazione. Nessuna pagina la riempiva più.
DROP TABLE IF EXISTS "waitlist_signups";
