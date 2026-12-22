# Passare da privato a partita IVA, ad azienda, e tornare indietro

**Richiesta** (Luca, 22/12/2026): "un account che si registra ad esempio senza
partita iva può passare agli altri e viceversa?". Approvate le proposte 1-6, con
in più: "valuta dove magari i passaggi si possono effettuare solo se non ci sono
contenziosi o quando non si può fare il passaggio, se ne vale la pena".

**Prima**: il tipo si poteva cambiare, ma le ricevute dei lavori vecchi
prendevano il tipo di oggi (una ricevuta occasionale diventava "P.IVA …"), con
Stripe collegato il passaggio era sempre fermo, e documento e selfie si
rifacevano anche per la stessa persona.

**Decisione**

| Passaggio | Si può? |
|---|---|
| Privato → partita IVA | Sempre, anche con lavori aperti e Stripe collegato |
| Partita IVA → privato | Con tutto chiuso e la spunta "Ho chiuso la partita IVA" |
| Persona ↔ azienda, senza Stripe | Con tutto chiuso |
| Persona ↔ azienda, con Stripe | A mano: `docs/ops/cambio-tipo-azienda.md` |

- "Tutto chiuso" (`type-change-blockers.ts`): lavori accettati da finire,
  segnalazioni e ricorsi, contestazioni (anche in banca), soldi online non ancora
  arrivati, rimborsi da restituire. **Perché**: chi chiude la partita IVA o passa
  a una società cambia chi fa la fattura e chi risponde del lavoro. Aprire la
  partita IVA non si ferma: la persona è la stessa e fermarla la terrebbe fuori
  regola più a lungo.
- **Storia del tipo** (`FiscalEntityPeriod`, `entity-history.ts`): a ogni cambio si
  salva com'era prima (codice fiscale cifrato). Ricevute, PDF, estratto, recesso e
  Entrate e uscite usano il tipo che c'era quel giorno.
- **Stripe**: privato e partita IVA sono entrambi `individual`; il passaggio non
  manda nulla a Stripe.
- **Documento e selfie** restano validi se nome, cognome, data di nascita e codice
  fiscale sono gli stessi. Va contro la regola di prima (ogni cambio di tipo
  toglieva il bollino): approvato da Luca.
- Avviso "Cosa cambia quando salvi" prima di salvare (`entityTypeChange.ts`).
- Non fatto, di proposito: passaggio automatico ad azienda con Stripe.
- DAC7 non toccato: per l'anno del cambio decide il commercialista (domanda C60;
  per l'avvocato A72).

**Verifica**: prove su API, `packages/shared` e `e2e/tests/cambio-tipo.spec.ts`
(telefono e computer, con axe e la ricevuta vecchia dopo il cambio). Prova alla
cieca nella PR. Non provato: la scrittura su Stripe, perché il passaggio non ne
fa.
