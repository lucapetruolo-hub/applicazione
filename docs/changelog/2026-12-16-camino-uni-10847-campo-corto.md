# Camino al muratore, UNI 10847, campo di ricerca più corto (16/12/2026)

**Richiesta di Luca:** "si" alle tre migliorie proposte dopo "Falegname e
parquet" (docs/changelog/2026-12-16-falegname-e-parquet.md).

## Cosa cambia

1. **Istruzioni dell'IA**: nei "Casi frequenti" una riga in più: costruire,
   sostituire o rifare un camino e l'acqua o le infiltrazioni dal comignolo
   sono del muratore; pulire il camino o la canna fumaria, o un camino che fa
   fumo, restano di Climatizzazione. Con la PR precedente l'IA mandava
   "Sostituzione camino" e "Acqua dal comignolo" a Climatizzazione.
2. **Abilitazione dichiarata UNI 10847** per chi sceglie Climatizzazione e
   caldaie (`TRADE_CERTIFICATIONS`): "Pulizia e controllo di camini e canne
   fumarie (UNI 10847)", sul profilo "secondo la norma UNI 10847 (dichiarato)".
   La UNI 10847:2017 dà i criteri per pulire e controllare i sistemi fumari di
   apparecchi a combustibili liquidi e solidi (legna, pellet). Come la UNI
   11673-2 degli Infissi è dichiarata dal professionista, non controllata dal
   sito.
3. **"Cerca il tuo lavoro"**: fino a 480 px di larghezza la scritta nel campo è
   "Cerca il tuo lavoro: piastrellista…" (sul telefono quella lunga veniva
   tagliata); sul computer resta "piastrellista, porte blindate…".

## Verifica

- Prove nuove che falliscono senza la modifica: UNI 10847 tra le abilitazioni
  di Climatizzazione e non degli altri mestieri
  (`installerQualifications.test.ts`); scritta del campo sul telefono e sul
  computer (`richiesta-preventivo.spec.ts`).
- Banco dell'IA: vedi `docs/banco-ia/esiti.md`, riga "Camino al muratore".
