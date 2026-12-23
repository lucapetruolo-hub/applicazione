# Ripensamento di 14 giorni sui lavori, passo 1: i soldi (23/12/2026)

**Richiesta di Luca** (23/12/2026): applicare la legge sul ripensamento ai lavori
presi dal sito (scelte 1, 4 e 6 sì, 5 no) e trattenere al massimo il 30% del
prezzo quando il cliente annulla tardi (cambio 2).

**Come funziona**
- Con un professionista con partita IVA o un'azienda, il cliente ha 14 giorni
  dall'accettazione per ripensarci (Codice del consumo, artt. 52 e 59): se
  annulla prima dell'appuntamento l'acconto torna **tutto**, anche a poche ore
  dall'inizio, e l'annullamento non è segnato come "all'ultimo". Vale anche per
  le urgenze.
- Non vale con chi lavora da privato (non è un professionista per la legge), per
  babysitter e per i traslochi veri e propri (trasporto di beni, art. 47 e 59).
  Nel dubbio vale.
- Passati i 14 giorni, o dove non valgono, resta la regola del preventivo: se il
  professionista ha scelto di tenere l'acconto e si annulla dentro il
  preavviso, tiene **al massimo il 30% del prezzo più basso**; il resto torna
  sulla carta.
- Riaprire un lavoro annullato fa ripartire i 14 giorni; in una serie contano
  quelli della prima visita.

**Dove sta nel codice**: regole in `packages/shared/src/withdrawal.ts`, frasi e
cifre da una sola fonte in `packages/shared/src/cancellationNotice.ts`; il giorno
finale è fissato sul lavoro all'accettazione (`Booking.withdrawalUntil`). I
lavori accettati prima di oggi restano senza data, quindi con la regola di
prima, ma con il tetto del 30%.

**Se il rimborso della parte oltre il 30% non parte** da Stripe, nasce una
richiesta di rimborso per la Finanza e i soldi restano bloccati finché non è
decisa.

**Verifica**: prove di `packages/shared` e dell'API; prova nel browser
`e2e/tests/ripensamento-14-giorni.spec.ts` con lo stesso acconto di 40 € su 80 €
(partita IVA: tornano 40 €; "Privato": restano 24 € e ne tornano 16); banco delle
proposte IA in Admin in `docs/banco-ia/esiti.md`.

**Non provato**: il rimborso parziale con lo Stripe di prova vero (nelle prove
Stripe è simulato).

**Limiti, nei passi 2 e 3**: l'avviso dei 14 giorni e la casella per iniziare
prima nella finestra di accettazione, il pulsante "Recedi" e il recesso a lavoro
iniziato, le prenotazioni dirette dall'agenda del professionista.
