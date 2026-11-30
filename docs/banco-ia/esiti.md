# Esiti del banco di prova

Una riga ogni volta che cambiano le istruzioni dell'IA (come si fa:
[README.md](README.md)). La CI vuole la riga con l'impronta di adesso.

| Data | Impronta | Cosa è cambiato | Prima | Dopo |
|---|---|---|---|---|
| 27/11/2026 | `3c9fc0fe6328` | Riga di partenza: istruzioni di oggi, nessun cambio. Numeri dell'ultima misura, non rifatti oggi (docs/changelog/2026-11-12-attesa-ia-5-secondi.md, 2026-11-13-banco-prestazioni-haiku.md, analisi/admin-automatico/banco/esito-banco-ia.md) | - | Ricerca: 86% primo mestiere giusto (376 frasi); prestazioni 56 su 75; Admin: 87% con la decisione finale di Luca (40 casi) |
| 30/11/2026 | `3c9fc0fe6328` | Nessun cambio alle istruzioni: banco fisso rifatto con la chiave di oggi (docs/changelog/2026-11-30-banco-rifatto-e-titoli.md) | Ricerca 86% (376 frasi, 12/11); prestazioni 56 su 75; Admin 87% | Ricerca: 86% (70/81) con le etichette vecchie, 88% (77/88) con quelle del repo; prestazioni 57 su 75, 3 sbagliate, 1 data senza prestazione adatta su 25; Admin: 23 su 30 come la scelta finale di Luca (25 contando i 2 casi dove la regola scritta dice "chiedi di correggere"); 166 frasi nuove dai forum (cartella del progetto): 96% (109/113), fuori servizio 7 su 7 |
| 30/11/2026 | `41a0238f90cf` | Regole dell'IA dell'Admin: due regole nuove sulle recensioni (l'autore chiede di toglierla; contraddice quello che il sito sa del lavoro), minaccia o frase razzista si nasconde con il motivo all'autore (scelta di Luca), profilo con un telefono: si chiede di correggere. Istruzioni della ricerca invariate (docs/changelog/2026-11-30-regole-admin-e-dizionario.md) | Admin: 23 su 30 | Admin: 27 su 30 come la scelta finale di Luca (casi 13 e 16 contati come "Nascondi", la sua decisione nuova), nessun caso da giusto a sbagliato; il caso 11 era peggiorato con la prima versione e torna giusto 3 su 3. Ricerca: non rifatta, istruzioni uguali |
