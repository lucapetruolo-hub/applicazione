# Regole nuove per l'IA dell'Admin, tre correzioni al dizionario e frasi nuove nel banco

**Richiesta** (Luca, 30/11/2026, thread "Far migliorare il sito da solo ogni
settimana"), dopo `2026-11-30-banco-rifatto-e-titoli.md`:

1. «valuta bene tu» sulle regole chiare per l'IA dell'Admin, nate dai casi in
   cui la sua proposta era diversa dalla scelta di Luca;
2. «valuta bene tu» sulle 166 frasi nuove nel banco del lunedì;
3. sui tre errori del dizionario: «1 correggi come meglio ritieni; 2 sì
   elettricista e elettrodomestici se necessario; 3 correggi».

Su una minaccia o una frase razzista in chat Luca ha scelto «Nascondi, con
spiegazione»: il messaggio si nasconde e all'autore arriva il motivo. L'IA
legge sempre il testo segnalato e propone di nascondere solo se la minaccia o
la frase razzista ci sono davvero, altrimenti propone di lasciarlo (casi 15 e
37 del banco). Decide sempre Luca con Approva o Modifica.

**Decisione**

- **Regole dell'IA dell'Admin** (`CASE_ADVICE_RULES` in
  `apps/api/src/admin/case-advice.service.ts`):
  - se l'autore stesso chiede di togliere la sua recensione ("era per un altro
    professionista"), la recensione si nasconde senza avviso;
  - una recensione che contraddice quello che il sito sa del lavoro ("non è
    mai venuto" su un lavoro terminato da tutti e due, con le foto) è falsa e
    si nasconde;
  - una minaccia o una frase razzista si nascondono (HIDE_CONTENT), con il
    motivo nella nota per l'autore;
  - un profilo con un telefono per accordarsi fuori dal sito: si chiede di
    correggere, e si toglie dalla ricerca solo se non corregge. Questa riga
    più chiara serve perché con le regole nuove l'IA proponeva di togliere
    subito il profilo (caso 11, 6 volte su 6).
- **Dizionario** (`packages/shared/src/problemMatch.ts`):
  - "acqua per terra" e "acqua a terra" contano come guasto
    dell'elettrodomestico: la lavastoviglie «tenuta sempre pulita» con acqua
    per terra va a Elettrodomestici, non più a Pulizie;
  - "freezer" è un elettrodomestico: il freezer che non raffredda va a
    Elettrodomestici, non più a Climatizzazione;
  - un elettrodomestico con un pericolo elettrico ("odore di bruciato dal
    forno") resta prima all'Elettricista, con l'avviso di sicurezza, e mette
    Elettrodomestici come seconda scelta (`APPLIANCE_SAFETY_POINTS`, 5 punti).
    Con due mestieri vicini il dizionario non è più sicuro e chiede all'IA.
- **Frasi nuove nel banco**: nella cartella del progetto,
  `frasi/frasi-banco-completo.csv` (etichette del repo più le 166 nuove) e
  `misura-ia/da-provare-con-nuove.txt` (376 dubbie più 163 nuove). Le tre frasi
  usate per correggere il dizionario (N032, N045, N155) sono fuori dalle misure
  (`frasi/usate-per-correggere.txt`). Le frasi restano fuori dal repo, che è
  pubblico.

**Motivo**: le regole scritte sono quelle che Luca aveva già applicato nelle
sue scelte. Le correzioni del dizionario erano errori senza IA, cioè il
dizionario rispondeva sicuro e sbagliato. Con un pericolo elettrico chi
interviene per primo è l'elettricista (DM 37/2008), ma il guasto è spesso
dell'elettrodomestico.

**Verifica**

- Admin, 30 casi del banco, 3 giri a maggioranza con le istruzioni nuove: 27 su
  30 come la scelta finale di Luca (prima 23). Nessun caso è passato da giusto
  a sbagliato. Restano diversi il 7 e il 40 (l'IA chiede all'autore di
  correggere, come dice la regola scritta) e l'8 («odio la gente maleducata»:
  l'IA chiede di correggere, Luca ha lasciato). Riga in `docs/banco-ia/esiti.md`
  con l'impronta `41a0238f90cf`.
- Dizionario, 935 frasi (769 del repo più 166 nuove), prima e dopo: cambia il
  primo mestiere solo nelle 3 frasi corrette. In altre 2 frasi (presa della
  lavastoviglie con puzza di bruciato, lavatrice che fa saltare la corrente con
  acqua sotto) Elettrodomestici entra come secondo mestiere, dopo
  l'Elettricista.
- Prove di `packages/shared` verdi (274).
