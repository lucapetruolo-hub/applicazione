# Traslochi e sgomberi: cosa può fare chi è senza partita IVA

**Richiesta** (Luca, 23/12/2026): sì al punto 4 dei cambi legali, sgomberi e
smaltimento solo con partita IVA e numero dell'Albo; "chi non ha partita IVA può
comunque fare lavori meno problematici… far selezionare a lui cosa fare".

**Motivo**:
- Portare via rifiuti di altri chiede l'iscrizione all'Albo gestori ambientali
  (D.Lgs. 152/2006, art. 212 c. 5; sanzione penale all'art. 256). Un privato
  non può iscriversi.
- Portare cose di altri a pagamento chiede l'albo degli autotrasportatori
  (L. 298/1974, artt. 26 e 40). Eccezioni per i mezzi piccoli: domanda A75.

**Decisione**:
- Da "Privato", in "Traslochi e sgomberi", si scelgono solo: smontaggio e
  montaggio mobili, imballaggio oggetti, carico e scarico senza trasporto
  (prestazione nuova). Gli altri lavori restano visibili ma spenti, con il
  perché e il link ai Dati fiscali.
- Con partita IVA sgomberi e smaltimento si sbloccano scrivendo il numero
  dell'Albo (`wasteRegisterNumber`), dichiarato e mostrato sul profilo come il
  Registro F-gas. Il sito non lo verifica.
- Le richieste arrivano solo a chi può farle: il testo del cliente dice se
  chiede rifiuti, trasporto o solo aiuto in casa (`movingWork` in
  `packages/shared/src/movingWork.ts`). Se non si capisce, vanno a chi ha
  partita IVA. "Ho già il furgone" vale come lavoro senza trasporto.
- Lo stesso controllo sta sul preventivo (richiesta e voci scritte a mano) e
  sulla scelta diretta di un professionista.
- Chi passa da partita IVA a privato perde da solo le prestazioni non permesse.

**Limite**: per i trasporti con partita IVA oggi non si chiede l'iscrizione
all'albo degli autotrasportatori (domanda A75).

**Verifica**: `movingWork.test.ts`, `moving-worker.test.ts` e nel browser
`e2e/tests/traslochi-senza-partita-iva.spec.ts` (profilo da telefono e da
computer, privato e partita IVA, tre richieste vere allo smistamento).
