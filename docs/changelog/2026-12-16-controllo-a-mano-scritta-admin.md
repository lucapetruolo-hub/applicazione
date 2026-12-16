# 16/12/2026 — Verifica profili: scritta giusta per il controllo a mano

**Richiesta**: dopo la prova dal vivo, Luca "si" alla miglioria: chi ha
scelto il controllo a mano compariva come "Documento e selfie: approvata",
ma il selfie non c'era.

**Decisione**: in Admin › Verifica profili, per una verifica con
`manualReview` la scritta diventa "Documento (controllo a mano): approvato"
(e iniziato, in attesa di esito, rifiutato, scaduto). Colori e resto della
riga invariati.

**Verifica**: lint e `tsc` del sito.

## Link diretto alle foto (stesso giorno, Luca "si")

Il link "Apri le foto del documento" apriva solo la pagina iniziale della
console Didit: l'admin doveva cercare la persona, che lì ha il nome letto dal
documento. Ora, con `DIDIT_ORG_ID` e `DIDIT_APP_ID` su Render (i due codici
dell'indirizzo della console, non segreti, controllati come UUID), il link
apre subito la verifica di quella persona
(`business.didit.me/it/console/<org>/<app>/kyc/verifications/<sessione>`),
con documento e foto con il documento in mano. Senza le due variabili resta il
link alla pagina iniziale. Le foto restano su Didit, come scritto nella Privacy.
Prova in `identity-verification.test.ts`.
