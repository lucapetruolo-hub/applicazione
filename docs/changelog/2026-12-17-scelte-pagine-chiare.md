# Scelte sulle pagine che si capiscono (1-7)

**Richiesta** (Luca, 17/12/2026, thread "Controllare che le pagine si
capiscano"), sulle scelte proposte dopo la PR #698: "1 sì, 3 sì, 4 sì, 5 sì,
6 sì, 7 sì". Sulla 2: "la scelta B più una frase che dice semplicemente che la
chat viene salvata", poi "va bene tranne «e serve se c'è un problema sul
lavoro»".

**Decisione**:
1. **"bollino" e mai "badge"** nelle scritte (pagine, notifiche, email,
   Admin, registro azioni): "il bollino Verificato", "Bollino Verificato
   tolto". `controlla-glossario.mjs` blocca "il/con/un badge" e "Badge
   Verificato" (anche nei commenti dentro il JSX, che il controllo legge).
2. **Chat**: in cima resta sempre la riga di prima (§166), anche dopo
   l'accettazione, con in più "La chat resta salvata." (vero: Privacy, punto 5,
   chat conservate finché l'account è aperto e poi senza nome). Niente
   "garanzia": si leggerebbe come una garanzia nostra sul lavoro (CLAUDE.md §5.18).
3. **Oggi**: il sottotitolo "Rispetto agli altri professionisti di …" compare
   solo se almeno una tessera mostra la media della zona
   (`insightsCompareSubtitle`, `packages/shared/src/insightsCompare.ts`).
4. **Abbonamento**: la scheda di Base mostrava già "Gratis" in grande nei mesi
   gratis (la scelta nasceva da una lettura del solo testo, dove "19 €" viene
   prima). Restava un caso vero: con il pulsante "Riprendi N mesi gratis"
   (abbonamento chiuso con mesi in attesa) Base diceva "19 €" in grande. Ora
   anche lì prezzo barrato e "Gratis" (`baseTierShownFree` in
   `packages/shared/src/plans.ts`).
5. **Home, "Appena arrivati"**: il bollino "Nuovo" ora dice "Iscritto da poco",
   come nel profilo e nelle schede (stesso testo da `BADGE_INFO`).
6. **"Come funziona"** sotto il mestiere suggerito dall'IA (scelta della
   categoria e fascia del problema) porta a `/privacy#intelligenza-artificiale`:
   un riassunto di cinque righe in fondo al punto 4, non più in cima al
   paragrafo lunghissimo dei fornitori. Il riassunto ripete il testo della
   Privacy senza aggiungere trattamenti; la data della Privacy era già il 17/12.
7. **Pagina città**: "Cosa dicono i clienti soddisfatti dei professionisti di
   Milano" invece di "a Milano": le recensioni sono dei professionisti della
   città (`reviews.service.ts`, filtro sulla città del profilo), il lavoro può
   essere stato fatto altrove.

**Verifica**: prove a unità nuove (`insightsCompare.test.ts`,
`baseTierShownFree.test.ts`), prova sulle pagine
`e2e/tests/scelte-pagine-chiare.spec.ts` (home, città, Privacy, chat), prove
aggiornate (registro azioni, verifica a mano, legale rappresentante), glossario.
Foto in `anteprime/scelte-pagine-chiare/` della cartella del progetto.

**Dopo** (Luca, 17/12): i riquadri "In breve" di Termini e Privacy mostrano il
pallino dell'elenco (prima i punti erano senza segno: `display: list-item`
nel `LegalSummary`). NON chiedere all'avvocato del riassunto sull'IA (Luca: no).
