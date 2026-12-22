# "Da chiudere" sulla scheda, lavoro annullato, prezzo intero

**Richiesta** (Luca, 22/12/2026, "1 2 3 sì"): tre migliorie uscite dalla prova
alla cieca del riquadro "Tutte" (`2026-12-22-riquadro-tutte.md`).

**Decisione**:

1. **"Da chiudere" sulla scheda** di Richieste e lavori: un lavoro già passato
   e non chiuso diceva "Fissato" in verde, come se fosse tutto a posto. Ora la
   pillola dice "Da chiudere" (stessi colori di Elenco, `TO_CLOSE_STYLE`), con
   una riga che spiega come: "L'orario è passato. Hai finito? Apri la scheda e
   premi "Lavoro terminato"". Stessa regola del riquadro Fissati e di Oggi
   (`bookingToClose`). L'etichetta uguale sotto il prezzo non si ripete.
2. **Lavoro annullato**: "Appuntamento: sabato 26 dicembre" in grassetto
   faceva temere di andarci lo stesso. Ora "Era fissato: sabato 26 dicembre" in
   grigio, anche nei Dettagli cliente. La scheda del cliente barrava già la data.
3. **Prezzo intero in Elenco** (Le mie richieste e Richieste e lavori): "80–12…"
   non si taglia più, la colonna del cliente è più larga e un prezzo lungo va a
   capo. Lo stesso per l'orario in "Quando".

**Verifica**: `vista-elenco-richieste.spec.ts` e
`elenco-le-mie-richieste.spec.ts`, da telefono e da computer, anche con un
prezzo a quattro cifre.
