# Documenti e selfie della verifica tenuti 3 anni (15/12/2026)

**Richiesta (Luca, 15/12/2026)**: alla miglioria "chiedere all'avvocato se
tenere i documenti 30 giorni basta in caso di contestazioni (Airbnb li tiene
3 anni)": "teniamoli per 3 anni e vediamo successivamente se abbassarlo".

**Decisione**: foto del documento, selfie e dati della sessione restano a
Didit 3 anni dopo l'esito (approvata o rifiutata), poi li facciamo
cancellare (`PROVIDER_RETENTION_YEARS` in
`apps/api/src/identity-verification/identity-verification.service.ts`).
Restano com'erano: sessione scaduta senza esito cancellata dopo 30 giorni,
iniziata e mai finita dopo 60, account chiuso entro il giorno dopo.
Privacy aggiornata ai punti 5 e 8 (stessa data 15/12/2026, copia
riscritta in `docs/legale/versioni/privacy-2026-12-15.md`: sito non ancora
lanciato, nessuno l'ha accettata). Il tempo va confermato dall'avvocato
(domanda A57).

**Da fare a mano**: nella console di Didit la conservazione era a 1 mese
(app di produzione, 2/12): va portata ad almeno 3 anni, altrimenti Didit
cancella prima di noi.

**Motivo**: una contestazione (per esempio un cliente truffato da chi ha
usato un documento altrui) può arrivare mesi dopo la verifica; Airbnb tiene
i documenti 3 anni.

**Verifica**: prova in `identity-verification.test.ts` con le tre date
(3 anni, 30 e 60 giorni); typecheck dell'API; build del sito e archivio dei
testi legali.

**Piano di Didit**: con il piano gratuito la conservazione massima nella
console è 1 anno (didit.me/pricing, letto il 15/12/2026; Growth 5 anni,
Scale 10). Per tenere davvero 3 anni serve il piano Growth prima che una
verifica compia un anno; fino ad allora Didit cancella dopo 1 anno al più.
