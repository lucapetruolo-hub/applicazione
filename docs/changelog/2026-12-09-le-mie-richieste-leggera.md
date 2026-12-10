# "Le mie richieste" più leggera

**Richiesta** (Luca, 9/12/2026, thread "Riportare in piedi il sito"): capire
perché "Le mie richieste" era la pagina più lenta del controllo Lighthouse
(blocco della pagina 580-730 ms in locale, tetto 500 ms), poi sì alle due
migliorie proposte: caricare le finestre solo quando si aprono e fare una sola
chiamata per lo stato di tutte le schede.

**Causa trovata** (React Profiler su una build `next build --profile`, CPU
rallentata 4 volte): all'apertura la pagina si ridisegna 5-6 volte (richieste,
lavori, notifiche, cose da fare, e una risposta `/status` per ogni scheda), e
ogni volta ridisegnava tutte le schede: circa 380 ms solo per l'elenco. Le
chiamate all'API in sé non erano il problema.

**Decisione**:
- `_components/lazyParts.tsx`: finestre (cronologia, documenti, segnalazione,
  annullamento, foto ingrandita, confronto preventivi, elimina) e campi pesanti
  (indirizzo, telefono, foto, video) con `next/dynamic` e `ssr: false`: si
  scaricano solo quando servono.
- `_components/StableGuidedRequestCard.tsx`: la scheda si ridisegna solo se
  cambia qualcosa che la riguarda (`memo`). Le funzioni della pagina diventano
  stabili e chiamano sempre l'ultima versione; gli elenchi ricreati con gli
  stessi elementi contano come uguali; l'orologio al minuto della pagina passa
  come `clock`, così gli orari "fra 2 ore" restano giusti.
- Nuova rotta `GET /guided-requests/me/statuses` (`getStatusesForClient`):
  contattati/risposto/in attesa di tutte le richieste del cliente con tre
  conteggi raggruppati, nello stesso giro di richieste e lavori. La frase sotto
  la scheda viene da una funzione sola (`statusSummaryFor`) usata anche da
  `GET /guided-requests/:id/status`, che resta per compatibilità. Con l'elenco
  ricaricato si aggiorna anche lo stato (prima restava quello dell'apertura).

**Verifica**: prova `guided-request-statuses.test.ts`; stessa risposta della
rotta vecchia sulla stessa richiesta; Lighthouse locale su `/le-mie-richieste`
da 580-730 ms a 397-497 ms di blocco (punteggio 87-90), nessun errore in
console; tipi e lint puliti.
