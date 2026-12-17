# Punteggio delle recensioni nell'ordine dei risultati

**Richiesta** (Luca, 17/12/2026): in "Come è ordinato l'elenco", al posto di
"la valutazione media più alta, poi a parità il numero di recensioni", una
formula che tenga già conto sia della valutazione sia del numero di
recensioni. Proposta con esempi nel thread, Luca: "ok" alle scelte 1-4.

**Decisione**:
- L'ordine usa il punteggio delle recensioni (`reviewScore`,
  `packages/shared/src/reviewScore.ts`), una media pesata: ogni profilo parte
  come se avesse già 5 recensioni da 4 stelle.
  Punteggio = (5 × 4 + somma delle stelle) ÷ (5 + numero di recensioni).
  Esempi: 40 da 4,9 → 4,80; 5 da 5 → 4,50; 10 da 4,5 → 4,33; 1 da 5 → 4,17;
  nessuna → 4,00; 3 da 2 → 3,25.
- Valore di partenza fisso (4 stelle), non la media del sito, che con poche
  recensioni vere cambierebbe di continuo.
- Chi non ha recensioni viene dopo chi le ha buone e prima di chi le ha
  cattive. Prima contava 0 stelle e finiva anche sotto chi aveva 1 stella.
- Le schede mostrano sempre la media vera: il punteggio serve solo all'ordine.
- A parità di punteggio restano il numero di recensioni, la distanza e l'id.
  Tutto il resto dell'ordine (abbassati, verifica dell'identità, problema,
  sponsorizzati, merito=1) non cambia.

- Testo della finestra e della domanda frequente senza formula né esempio:
  "più recensioni ha un professionista, più conta la sua media" (Luca, 17/12,
  dopo aver visto che nessun concorrente pubblica una formula). Nei Termini
  resta la regola intera (5 recensioni da 4 stelle di partenza), perché i
  criteri e il loro peso vanno dichiarati ai professionisti (Reg. UE
  2019/1150 art. 5).
- Recensioni recenti che pesano di più (come MioDottore e Amazon) e velocità
  di risposta nell'ordine (come Thumbtack): Luca "vediamo successivamente",
  nel controllo di un mese dopo il lancio.

**Perché**: con l'ordine di prima una sola recensione da 5 stelle (anche di un
conoscente) passava davanti a 40 recensioni da 4,9. Conta soprattutto nei
primi mesi, quando quasi tutti hanno da 0 a 3 recensioni.

**Dove**: ordine nel codice (`rankedSearchWithArea`) e nel database
(`REVIEW_SCORE_SQL` in `searchPageInDatabase`, stesse operazioni nello stesso
ordine); finestra "Come è ordinato l'elenco"; Termini (punto sull'ordine dei
risultati, riga nella versione `2026-12-17` di `TERMS_CHANGES`, copia in
`docs/legale/versioni/termini-2026-12-17.md`); domanda frequente
"ordine-risultati". Si usa la media salvata nel profilo (un decimale): lo
scarto sul punteggio è sotto 0,05 e non serve una migrazione.

**Verifica**:
- `packages/shared/src/reviewScore.test.ts`: gli esempi qui sopra.
- `professionals.service.test.ts`, "ordina con il punteggio delle
  recensioni": fallisce con l'ordine di prima.
- Su Postgres vero il conto SQL dà lo stesso numero del codice, bit per bit,
  per 2.501 combinazioni (da 0 a 60 recensioni, medie da 1,0 a 5,0): le
  pagine ordinate nel database e nel codice non si scambiano i professionisti.

- Prova dal vivo su un database locale con gli account di prova: 40 da 4,9,
  5 da 5, 1 da 5, due senza recensioni, 3 da 2 escono in quest'ordine sia
  dalla pagina ordinata nel database (`/professionals/search-page`) sia da
  quella ordinata nel codice (`/professionals/search`).
- Foto della finestra da telefono e da computer: cartella del progetto
  `anteprime/punteggio-recensioni/`.

**Da rivedere**: i due numeri (5 recensioni, 4 stelle) un mese dopo il lancio,
con le recensioni vere: Luca sì (17/12), nella sezione "Da fare dopo il lancio" della skill `checklist-lancio`
tra le cose dopo il lancio.
