# Correzioni di testo dalle domande legali (23/12/2026)

**Richiesta di Luca** (23/12/2026): sì al punto 9 dei cambi legali, le frasi da
correggere, tutte insieme. Le risposte sono letture di Claude, non un parere firmato
(`analisi/risposte-avvocato-2026-12-22.md`, A10, A44, A46, A47, A53, A55, A58).

**Cosa cambia**
- **Conferma del lavoro**: in cima alla finestra "Controlla il lavoro prima di
  confermare." Dopo l'accettazione restano solo i difetti nascosti (artt. 1665,
  1667 e 2226 c.c.); prima il sito diceva "resta la garanzia di legge", troppo.
- **Difetti scoperti dopo**: i 7 giorni valgono solo per il rimborso chiesto al
  sito. Al professionista si scrive subito, perché la legge può dare solo 8 giorni.
- **"Se qualcosa va storto ti assistiamo noi"** sembrava una garanzia: ora "Se
  prima segnali un problema, esaminiamo il caso e possiamo farti rimborsare".
- **Pagamento diretto**: nella scheda del preventivo, prima di scegliere, "Quello
  che paghi così il sito non può rimborsarlo". Supera la riga sola del §228.
- **Recensioni in home**: scritto accanto che si vedono quelle da 4 stelle in su e
  che tutte le altre sono sui profili (linee guida AGCM). La media le conta tutte.
- **Privati e impianti**: anche una riparazione importante spetta a un'impresa
  abilitata (DM 37/2008, artt. 3 e 8), non solo impianti nuovi e modifiche.
- **Contestazione in banca**: scritto che sospendiamo la nostra decisione. Il sito
  lo faceva già.
- **Termini**: punto 6 (conferma, difetti nascosti, 8 giorni, banca) e punto 10
  (lavori di traslochi e sgomberi che un privato può offrire, numero dell'Albo).

- La "i" della finestra di conferma dice che per i difetti nascosti restano i
  diritti di legge: "accetti il lavoro come lo vedi" da solo spaventava (prova alla cieca).

**Verifica**: `e2e/tests/testi-chiesti-dal-legale.spec.ts`,
`packages/shared/src/installerQualifications.test.ts`, controllo delle frasi lunghe.
