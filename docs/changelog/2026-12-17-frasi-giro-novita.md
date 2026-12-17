# Frasi poco chiare trovate nel giro delle novità

**Richiesta** (Luca, 17/12/2026, thread "Fare il giro delle novità prima di
Natale"): "correggi tutto come meglio ritieni" sui punti 11-29 del rapporto
(`collaudo/2026-12-17-giro-novita/rapporto.md` nella cartella del progetto),
più tre punti della lettura a freddo fatta dal vivo con l'acconto online.

**Decisioni** (una riga per punto, numeri del rapporto):
- 11. Preavviso per annullare: sempre "Se devi annullare, avvisa almeno N prima."
  (`cancellationNotice.ts`).
- 12. Niente doppio punto dopo un nome che finisce con il punto ("S.r.l..."):
  `withFinalDot` in `packages/shared/src/sentence.ts`, usato nell'estratto e nella richiesta.
- 13. Riepilogo della richiesta con un giorno scelto: dice il giorno e la fascia,
  non "In settimana".
- 14. "Rispondi entro": orario arrotondato al quarto d'ora (5 minuti per le urgenti),
  mai "16:02" (`computeDirectForwardAt`).
- 15. Fasce piene: scritta "al completo" visibile, non solo per il lettore di schermo.
- 16. Modifica richiesta: etichette sopra ogni campo e ordine Nome, Cognome,
  Telefono, Indirizzo, Civico e Città, CAP e Provincia.
- 17. Contatore "altra data dal cliente" / "altre date dai clienti".
- 18. NON cambiato: prima dell'accettazione il professionista vede solo il nome
  del cliente, dopo nome e cognome (§216, CLAUDE.md §5.9). È voluto.
- 19. Un solo "Proponi un'altra data": nel menu della scheda solo se la scheda è
  chiusa; dal lato cliente non nella riga "Serve cambiare?" quando c'è già una
  proposta del professionista (lettura a freddo dal vivo).
- 20. Avviso "In questa fascia hai già..." con il giorno quando l'orario scelto
  copre più giorni.
- 21. Niente calendario "Prenotazioni" (non esiste): "la vedrai in Agenda".
- 22. Oggi: "Il cliente non c'è sabato 19 dicembre: chiede di spostare quel
  giorno alla fine del lavoro".
- 23. "Aggiungi al lavoro": tolto "senza dover spiegare il motivo".
- 24. Tocca a te: "Propone una nuova data: ..." (mai "spostare a dal"), e per i
  giorni in più etichetta "Giorni in più" con "Gli servono più giorni".
- 25. Agenda: "In corso" invece di "Prossimo" quando il lavoro è già cominciato.
- 26. Città senza professionisti: "entro 100 km da <città>" (`SEARCH_FALLBACK_MAX_KM`).
- 27. Da computer Invio nei campi della ricerca avvia la ricerca se nessun
  suggerimento è evidenziato (`enterAction`, `onSubmit` di Autocomplete).
- 29. Iscrizione da "Rispondi" in Lavori cercati: riga "La richiesta che hai
  scelto ti aspetta" nei primi due passi.
- Lettura a freddo: sotto la proposta di una nuova data, "Se rifiuti resta <data>".
- Lettura a freddo (Luca sì 17/12): "Se non ti va bene nessuna delle due date,
  finché non rispondi puoi annullare il lavoro: l'acconto ti torna sulla carta."
  (`rescheduleFreeCancelText`, anche per il professionista e nelle email).

**Verifica**: prove automatiche (shared, ui, API), e2e aggiornate
(`lavori-giorno-saltato`, `sposta-e-terminato-in-anticipo`, preventivi),
lint e tipi; prova dal vivo dell'acconto online con Stripe di prova il 17/12.
