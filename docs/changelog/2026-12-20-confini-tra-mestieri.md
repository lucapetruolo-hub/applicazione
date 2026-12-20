# Tabella dei confini tra mestieri vicini (20/12/2026)

**Richiesta**: punto 1 della versione profonda dei mestieri mancanti ("sì" di
Luca del 15/12 e del 20/12): una tabella di chi fa cosa tra mestieri vicini,
con una prova automatica per riga.

**Decisione**:
- `docs/mestieri/confini-tra-mestieri.md`: 33 righe (tapparelle, cancelli,
  citofono, antifurto, TV, caldaia e gas, camini e comignolo, stufe, parquet,
  finestre e porte, mobili, zanzariere, grondaie, ingombranti, divani,
  elettrodomestici, muffa e umido, sgomberi, cani, amianto, tappezziere), con il
  perché e la data della scelta di Luca. Raccoglie quello che già dicevano il
  dizionario e le istruzioni dell'IA.
- Prova in `packages/shared/src/problemMatch.test.ts` che legge la tabella:
  il dizionario dà il mestiere della riga o ha un dubbio e passa all'IA, mai
  sicuro sul mestiere sbagliato.
- Errore trovato dalla tabella: "Rimuovere il tetto in eternit" il dizionario
  lo dava sicuro al muratore, quindi l'IA (che dal 17/12 dice "nessun mestiere,
  Bonifica amianto") non veniva mai chiesta. Ora "amianto" ed "eternit" passano
  sempre all'IA (`ALWAYS_ASK_WORDS`).

**Verifica**: `packages/shared` 530 prove passano; senza la correzione la
prova della tabella fallisce sulla riga dell'eternit. Istruzioni dell'IA non
toccate (impronta del banco `26c70fe4d5e3` invariata); il cambio del
dizionario tocca solo le frasi con amianto o eternit, che ora decide l'IA come
già faceva sul banco (M028, 17/12).

## Prova del percorso completo di Infissi e Antennista

Punto 7 della versione profonda: `e2e/tests/percorso-infissi-antennista.spec.ts`.
Per ciascun mestiere il cliente scrive il problema ("Cambiare le finestre in
PVC" ad Ancona da telefono, "Installare l'antifurto in casa" a Pesaro da
computer), vede il professionista del mestiere, manda la richiesta a domicilio,
e il professionista la trova in "Richieste e lavori". 2 su 2 in locale; foto
nella cartella del progetto `collaudo/2026-12-20-percorso-infissi-antennista/`.
