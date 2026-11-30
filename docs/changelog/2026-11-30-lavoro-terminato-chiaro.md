# "Lavoro terminato" più chiaro

**Richiesta** (Luca, 30/11/2026): da "Lavori da chiudere" in Oggi,
"Lavoro terminato" apriva una finestra che non si capiva molto. Portare il
professionista su una schermata che c'è già e si capisce meglio. Poi: sì ai
ritocchi della finestra, al pulsante con l'importo e al riepilogo voce per voce
oltre al totale, "così si capisce cosa inserire".

**Decisione** (strada A, scelta tra due proposte con foto):
- Da Oggi ("Lavori da chiudere" e il pulsante sui lavori di oggi già finiti)
  si apre la **scheda dell'appuntamento in Agenda**, non più subito la finestra.
  La scheda mostra cliente, giorno e ora, indirizzo e pagamento, e in fondo ha
  già "Lavoro terminato". I vecchi link con `&termina=1` (per esempio una pagina
  rimasta aperta) aprono la scheda.
- Finestra "Lavoro terminato" (la stessa da Agenda e da Richieste e lavori):
  - in cima "Cliente · Mestiere · giorno" (`completeJobSummary`);
  - la riga "Scrivi quanto ti paga il cliente per ogni voce. Dopo gli chiediamo
    una recensione." al posto di "Scrivi l'importo finale di ogni voce.";
  - per ogni voce "Nel preventivo: 80–120 €" e la casella "Ti paga (€)";
  - una voce a prezzo unico ha già la cifra nella casella: si cambia solo se
    serve;
  - da due voci in su, sopra il totale c'è il riepilogo voce per voce ("da
    scrivere" dove manca la cifra). Con una voce sola sarebbe la stessa cifra
    due volte;
  - il pulsante dice "Conferma 120,00 €" appena c'è un importo;
  - note e foto chiuse dietro "+ Aggiungi note o foto" (sì di Luca), così
    all'inizio si vedono solo le cifre;
  - dall'Agenda ora dice anche quanto arriva tolta la trattenuta quando il
    lavoro è pagato tutto online, come già da Richieste e lavori.

**Scartate**: togliere "Annulla" accanto a "Conferma" e "Conferma" fisso in
fondo allo schermo da telefono (no di Luca). Aprire il dettaglio del lavoro in "Richieste e lavori". Da telefono
è una scheda lunga e "Lavoro terminato" sta in fondo.

**Verifica**: `e2e/tests/oggi-ti-stanno-aspettando.spec.ts` (link alla scheda,
riga del lavoro nella finestra, importo sul pulsante, riepilogo con due voci).
Foto prima e dopo in `anteprime/lavoro-terminato-chiaro/` (cartella del progetto).
