# Prezzo di un annullato, lavoro non finito, stato intero

**Richiesta** (Luca, 22/12/2026, "si" alle tre proposte): migliorie uscite dalla
prova alla cieca della PR #755 (`2026-12-22-da-chiudere-annullato-prezzo.md`).

**Decisione**:

1. **Prezzo di un lavoro annullato** in grigio e non in grassetto, nella scheda
   del professionista e in Elenco (anche del cliente): sembrava da incassare.
2. **"Non hai ancora finito?"** sotto "L'orario è passato. Hai finito?": "Non
   premere "Lavoro terminato": apri "Messaggi" e accordati con il cliente." Passato l'orario non si
   può più proporre un'altra data da lì, quindi la frase manda alla chat e non
   promette altro. Resta anche a scheda aperta, vicino ai pulsanti; non compare se
   il cliente ha già confermato che il lavoro è finito.
3. **Stato intero in Elenco**: "Preventivo ric…" e "In attesa di pr…" si leggono
   per intero, se serve su due righe dentro la pillola.

**Verifica**: `vista-elenco-richieste.spec.ts` e
`elenco-le-mie-richieste.spec.ts`, da telefono e da computer.
