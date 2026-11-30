# Banco fisso rifatto, frasi nuove e titoli più chiari nelle proposte dell'IA

**Richiesta** (Luca, 30/11/2026, thread "Far migliorare il sito da solo ogni
settimana"): "sì" alle tre migliorie proposte dopo
`2026-11-27-il-sito-impara.md`, poi "prova a cercare altre frasi nei vari
thread online":

1. rifare il banco fisso con la chiave di oggi e aggiornare i numeri di partenza;
2. scrivere nel titolo della proposta "Ricerche senza risultato" quale mestiere
   hanno scelto i clienti;
3. accorciare il titolo di una regola nuova per l'IA quando è lunga;
4. raccogliere frasi nuove, vere, dove il banco ne aveva poche.

**Decisione**

- **Titolo con la scelta dei clienti** (`noResultTitle` in
  `apps/api/src/ai-learning/ai-learning.ts`): «Con «serranda» suggerisci Fabbro:
  2 clienti hanno scelto lo stesso», oppure «… (un cliente ha scelto
  Elettricista)» quando i clienti hanno scelto un altro mestiere. Senza scelte
  il titolo resta com'era. La frase uguale nel "perché" è tolta, per non
  ripeterla.
- **Titolo corto per le regole** (`ruleTitle`): oltre 90 caratteri si taglia
  alla fine di una frase o a una virgola (anche poco dopo il limite), se no
  all'ultima parola intera, con "…". La regola intera è la prima riga
  dell'anteprima («La regola intera: «…»»), ed è quella che "Approva" aggiunge
  alle istruzioni (`data.text`, come prima).
- **Banco fisso rifatto** con Claude Haiku e la chiave di oggi, istruzioni
  invariate (impronta `3c9fc0fe6328`): riga del 30/11 in
  `docs/banco-ia/esiti.md`.
- **Frasi nuove**: 166 frasi (N001-N166) nella cartella del progetto,
  `analisi/abbinamento-problema/frasi/frasi-nuove-2026-11-30.csv`, mai nel
  repo. Ci sono 48 frasi per Elettrodomestici, 32 per Falegname, 31 per
  Giardiniere, 16 per Fabbro e 13 per Tende da sole, più 7 fuori servizio o
  "non è un lavoro". Vengono da titoli e prime righe di discussioni pubbliche:
  Il Sito del Fai da Te, Samsung Community, forum.giardinaggio.it,
  Arredamento.it. Non usati: Cronoshare (ora solo schede a domande fisse),
  CondominioWeb (il robots.txt vieta l'uso con l'IA), forum che bloccano gli
  accessi automatici. Dettagli in `note.md` della stessa cartella.

**Motivo**: i numeri di partenza erano del 12-13/11, misurati con istruzioni e
prompt diversi da quelli di oggi. Elettrodomestici e Tende da sole, mestieri
del 06/11, nel banco avevano solo frasi nate come "fuori servizio". Nei titoli,
la scelta dei clienti è il dato che fa decidere più in fretta. Una regola di
40 parole nel titolo non si legge in Da approvare.

**Verifica**

- Ricerca a parole, 376 frasi dubbie: 86% (70/81) con le etichette della
  cartella del progetto, come il 12/11. Con le etichette aggiornate del repo
  (`packages/shared/test-data/banco-problemi.csv`) il risultato è 88% (77/88).
  Le etichette della cartella segnano ancora "fuori servizio" sulle 29 frasi di
  elettrodomestici e tende. Quando risponde l'IA: 89%. Mediana 2,8 s, massimo
  5,0 s.
- Prestazioni, 100 frasi del repo: 57 giuste su 75 (erano 56), 3 sbagliate,
  1 data senza prestazione adatta su 25 (erano 5).
- Admin, 30 casi con pulsanti del banco del 13/11, rifatti con le istruzioni
  vere di oggi (`CaseAdviceService.tryCase`, 3 giri, maggioranza): 23 su 30
  come la scelta finale di Luca. Contando i casi 7 e 40, dove la regola scritta
  dopo le sue note dice "chiedi all'autore di correggere", sono 25 su 30. L'87%
  del 13/11 era un'altra prova, con istruzioni più corte. Restano diversi i
  casi 6, 8, 13, 16 e 35: sono il tipo di caso da cui la domenica nascono le
  regole nuove (miglioria 3).
- Frasi nuove (166): primo mestiere giusto 96% (109/113). Fabbro 13 su 13,
  Giardiniere 21 su 21, Tende da sole 13 su 13, Falegname 17 su 18,
  Elettrodomestici 39 su 42. Fuori servizio e "non è un lavoro" riconosciuti
  7 su 7. Tre dei quattro errori sono del dizionario, che risponde senza
  chiedere all'IA: «lavastoviglie… tenuta sempre pulita… acqua per terra» →
  Pulizie, «odore di bruciato forno» → Elettricista, «freezer… non raffredda
  più» → Climatizzazione. Il quarto è dell'IA: anta della lavastoviglie che
  tocca i mobili → Elettrodomestici. Come da regola (le frasi del banco non
  servono a tarare parole o esempi), il dizionario non si ritocca su queste
  frasi.
- `ai-learning.test.ts`: prove nuove per i due titoli; prove di
  `src/ai-learning` e `src/admin-proposals` verdi (45), typecheck dell'API
  verde.
