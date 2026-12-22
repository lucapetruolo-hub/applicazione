# Passare da persona ad azienda (o il contrario) con i pagamenti online collegati

Da aprire quando un professionista con Stripe collegato apre una società, o la
chiude e torna a lavorare da solo. Senza Stripe collegato fa tutto da sé in
Dati fiscali → Modifica → Cambia. Privato ↔ partita IVA lo fa sempre da sé,
anche con Stripe: per Stripe è la stessa persona.

**Perché a mano**: il conto Stripe è di una persona o di una società. Rimborsi,
contestazioni e bonifici dei lavori vecchi passano dal conto con cui sono
stati pagati: se lo si stacca troppo presto, non si riesce più a rimborsare
un cliente. Codice e motivi:
[2026-12-22-cambio-tipo-privato-partita-iva.md](../changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).

## 1. Prima controllare che sia tutto chiuso

In Admin, sulla scheda del professionista:
- nessun lavoro accettato da finire;
- nessuna segnalazione o ricorso aperto;
- nessuna contestazione in banca aperta;
- nessun soldo online ancora fermo o da restituire.

Se c'è qualcosa, gli si risponde di chiuderlo e riscrivere. Non si forza.

## 2. Prima strada: stesso conto Stripe

Da provare sempre per prima, perché non si perde nulla.

1. Il professionista apre Pagamenti online → "Apri Stripe" e cerca i dati
   dell'attività (impostazioni, dettagli dell'attività). Se Stripe gli fa
   cambiare il tipo, compila i dati della società.
2. Se non trova la voce, scriviamo noi all'assistenza Stripe con il codice del
   conto (`acct_…`) e chiediamo se il tipo si può cambiare su quel conto. Noi
   dalla piattaforma non possiamo farlo.
3. Quando su Stripe il conto è della società e i pagamenti sono di nuovo
   attivi, si passa al punto 4.

Non è stato possibile provarlo dal vivo (22/12/2026): la documentazione di
Stripe dice che il professionista può farlo dal suo pannello, non lo garantisce
per tutti. La prima volta si annota qui com'è andata.

## 3. Seconda strada: conto Stripe nuovo

Solo se Stripe dice di no.

1. Aspettare **120 giorni dall'ultimo pagamento online**: in genere è il tempo
   che un cliente ha per contestare in banca. Intanto lavora con il pagamento
   diretto.
2. Ripetere i controlli del punto 1.
3. Staccare il conto vecchio è un intervento sul database: **si fa solo con
   l'ok scritto di Luca**, in un thread dedicato, dopo una copia del database.
   Oggi non c'è un pulsante, di proposito.

## 4. Cambiare il tipo sul sito

Con Stripe collegato il sito rifiuta il passaggio, anche dall'Admin: anche
questo è un intervento a mano, da fare nello stesso thread del punto 3 e
salvando il tipo di prima in `fiscal_entity_periods` (ricevute ed estratti dei
lavori già fatti lo leggono da lì). Poi il professionista:
- completa i dati fiscali nuovi;
- rifà documento e selfie, se il legale rappresentante non è la persona già
  verificata.

## Domande aperte

- Recensioni da tenere quando una persona diventa una società: A72, avvocato.
- DAC7 nell'anno del passaggio: C60, commercialista.
