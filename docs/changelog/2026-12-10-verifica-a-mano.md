# Verifica dell'identità: controllo a mano senza riconoscimento del volto

**Richiesta** (Luca, 10/12/2026, thread "Studiare le sentenze utili per il
sito"): dopo il confronto con gli altri siti, scelta "Come Airbnb, dentro
Didit" per chi non vuole o non riesce a fare il selfie; "con il pulsante
controllo a mano spieghiamo anche che ci vorrà più tempo".

**Perché**: il confronto automatico del volto è un dato biometrico (art. 9
GDPR). Il Garante ha multato Foodinho (2021, 2024) per il riconoscimento
facciale senza alternativa; il comitato dei Garanti europei chiede
un'alternativa senza volto, gratuita e senza ostacoli, e il Garante spagnolo
accetta che sia più lenta purché vera. Airbnb offre "controllo a mano delle
foto"; Uber è criticata proprio perché non ha un'alternativa. Va contro la
decisione del 15/10/2026 "niente admin sui casi dubbi": Luca l'ha scelto
sapendolo; i casi del selfie restano senza admin come prima.

**Decisione**:
- Sotto "Inizia la verifica" il link "Preferisco un controllo a mano, senza
  riconoscimento del volto". Il primo tocco apre la spiegazione (documento e
  una foto con il documento in mano, guardati da una persona; "Ci vuole più
  tempo: di solito entro 2 giorni lavorativi, invece di pochi minuti. Fino ad
  allora non puoi inviare preventivi"), il secondo avvia. Niente casella del
  consenso biometrico (`biometricConsentAt`/`Version` vuoti, nel registro
  azioni "Controllo a mano chiesto"). Vale anche per il legale rappresentante
  dal link dell'azienda (`/verifica-legale`).
- Il controllo si fa su Didit con un secondo flusso (`DIDIT_MANUAL_WORKFLOW_ID`
  su Render, facoltativa: senza, il link non compare): ID Verification senza
  Liveness, Face Match, NFC e Face Search, più un Questionnaire con la foto,
  tutte le risposte "In Review". Foto e documento restano a Didit come per il
  selfie (cancellati 30 giorni dopo l'esito).
- "In Review" del controllo a mano → stato `NEEDS_REVIEW` (prima non usato):
  la pagina mostra "Stiamo controllando a mano" senza rotella, e ogni admin
  riceve l'avviso `ADMIN_IDENTITY_MANUAL_REVIEW` (notifica ed email con il link
  alla console di Didit). In `/admin/verifiche` l'etichetta è "Controllo a
  mano: da fare". L'admin decide nella console di Didit (Approve o Decline con
  il motivo): il webhook aggiorna il sito, l'approvazione passa comunque dal
  confronto del documento con i dati fiscali, il rifiuto avvisa il
  professionista con il motivo. Un "In Review" del selfie resta un rifiuto da
  rifare da soli (§255). Le sessioni in controllo a mano non si cancellano
  da Didit finché non c'è l'esito.
- Migrazione `20261211090000_verifica_a_mano`: colonna `manualReview` e
  consenso biometrico facoltativo (solo aggiunte, l'API di prima funziona).
- Privacy (punto 8, aggiornata al 10/12/2026) e Termini ("Chi compare")
  spiegano l'alternativa; base giuridica del controllo a mano: legittimo
  interesse alla sicurezza della piattaforma.
- Checklist di lancio, punto 6quinquies: creare il flusso nella console Didit
  e metterne l'id su Render.

**Verifica**: prove in `identity-verification.test.ts` (flusso giusto verso
Didit, niente consenso salvato, "In Review" a mano → in attesa con avviso
agli admin, approvazione col confronto dei dati fiscali, selfie "In Review"
ancora rifiutato) e in `identityVerificationSchemas.test.ts`; typecheck di
API e sito, lint del sito; foto della pagina da telefono e computer con
risposte finte dell'API.
