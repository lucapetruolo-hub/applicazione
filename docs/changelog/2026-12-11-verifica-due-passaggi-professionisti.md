# Verifica in due passaggi a scelta dei professionisti

**Richiesta** (Luca, 11/12/2026, thread "Proteggere il sito dagli attacchi
subiti da altri", punto 9 dello studio
`analisi/attacchi-altri-siti-versione-profonda.md`): "sì 1-9". Era nella
checklist pre-lancio tra le cose "dopo il lancio" ("Secondo codice
all'accesso", §289): tolta da lì.

**Decisione**:
- In Account > Accesso e sicurezza il professionista trova "Verifica in due
  passaggi": codice QR (o chiave scritta a mano), poi il primo codice
  dell'app. È a scelta, non obbligatoria. Attivarla fa uscire gli altri
  dispositivi. Si toglie solo con un codice dell'app.
- Dopo la password, Google o la password nuova, l'API dà un token "a metà"
  (`mfa: "pending"`, 10 minuti) che apre solo le rotte per dare il codice e
  per uscire (`ACCOUNT_2FA_PENDING_ROUTES` in `apps/api/src/auth/jwt-auth.guard.ts`).
  Il sito lo tiene a parte (sessionStorage) e copre la pagina con
  `SecondStepGate`: il percorso di accesso resta uno solo e riprende dopo il
  codice (per esempio verso la dashboard).
- Telefono perso: "Ho perso il telefono" manda un codice all'email
  dell'account (15 minuti); con quello si entra e la verifica si toglie.
  Serve quindi password ed email.
- Stessi codici e stessi campi della verifica dell'area admin (§359,
  `adminTotp*`, nessuna migrazione); gli admin restano sulla loro. Cinque
  codici sbagliati di fila fermano l'accesso 15 minuti, con email. Email
  anche quando si attiva, si toglie o si azzera con il codice via email.
- I pezzi comuni (titolo, codice QR, sei caselle) stanno in
  `apps/web/src/components/TwoFactorParts.tsx`, usati anche dall'area admin.

**Motivo**: chi ruba la password di un professionista (password riusate,
finti messaggi del sito) arriva a clienti, indirizzi e pagamenti. Con il
codice dell'app la sola password non basta.

**Verifica**:
- `apps/api/src/auth/account-two-factor.test.ts` (codice giusto, sbagliato,
  già usato, account fermo, admin esclusi, attivazione con uscita degli altri
  dispositivi, disattivazione col codice, codice via email) e
  `jwt-auth.guard.test.ts` (il token a metà apre solo le sue rotte).
- `e2e/tests/attacchi-altri-siti.spec.ts` da telefono e computer:
  attivazione dal profilo, accesso con password, codice sbagliato, codice
  giusto e arrivo in dashboard, axe sulla finestra del codice. Foto in
  `anteprime/attacchi-altri-siti/due-passaggi-*.png` nella cartella del progetto.
