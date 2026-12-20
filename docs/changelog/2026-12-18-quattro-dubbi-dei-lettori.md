# Quattro dubbi dei lettori della prova alla cieca (PR 716)

**Richiesta** (Luca, 18/12/2026, "1-5" nel thread "Semplificare le spiegazioni
in stile Apple"): correggere quattro difetti trovati dai lettori della prova
alla cieca della PR 716.

**Decisione**:
1. **Profilo senza foto**: l'icona di Pulizie (una spatola) grande al posto
   della foto sembrava una matita "modifica". Ora l'icona è un flacone spray e
   sotto ci sono le iniziali del professionista, come già nelle schede dei
   risultati e nella mappa (`name` passato a `ProfessionalAvatar`).
2. **"1 di 3"** accanto a "Chi ti serve" (e "2 di 3 scelte" nel pannello
   Cambia) si leggeva come un passo o una foto. Ora "1 mestiere scelto,
   massimo 3" (`chosenTradesText` in `packages/shared/src/categories.ts`). Con
   più mestieri la riga "Partono N richieste, una per mestiere." resta sotto
   la scheda, quindi "· 2 richieste" non si ripete in alto.
3. **Freccia in su sulla copertina**: provata con la scritta "Vedi la foto",
   poi "Vedi lo sfondo" con l'occhio. Nella seconda prova i lettori capivano
   cosa fa ma lo trovavano inutile. Proposte a Luca: toglierlo, tenere la
   scritta o tornare alla sola freccia. **Luca 20/12: resta la sola freccia**,
   come prima. Codice del pulsante invariato.
4. **"Se il materiale ce l'hai già, scrivilo qui."**: si vedeva a campo vuoto
   con il mestiere arrivato dal link, e una babysitter la leggeva come una
   frase per tutti. Ora compare solo dopo che si è cominciato a scrivere (4
   caratteri), e resta solo per i mestieri con pezzi.

5. **"Iscritto da poco"** diventa **"Da poco sul sito"** (fumetto "Sul sito da
   meno di 30 giorni."): era al maschile anche per le donne (Luca 20/12, sì).
   Stesso bollino in profilo, schede dei risultati e home (`BADGE_INFO.newProfile`).

**Verifica**: `packages/shared/src/materialHint.test.ts` (fallisce senza la
correzione: 2 prove su 5), `e2e/tests/copertina-profilo.spec.ts` (iniziali),
`scelte-pagine-chiare` e `bollini-telefono` (nuovo nome del bollino), `e2e/tests/richiesta-preventivo.spec.ts` (nuove scritte),
`cosa-ti-serve-e-altre-scelte.spec.ts` invariata: 66 prove verdi in locale,
telefono e computer. Prova alla cieca in due giri, registro
`analisi/prove-alla-cieca.md` (cartella del progetto), foto in
`anteprime/quattro-dubbi/`.
