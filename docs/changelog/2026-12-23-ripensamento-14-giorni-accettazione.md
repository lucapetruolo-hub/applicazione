# Ripensamento di 14 giorni sui lavori, passo 2: prima di accettare (23/12/2026)

**Richiesta di Luca** (23/12/2026): sì a tutti gli obblighi di legge sul
ripensamento, sì ai contatti del professionista nell'ultima finestra prima di
accettare, sì alla casella anche quando si anticipa la data e quando si accetta
una voce aggiunta.

**Cosa cambia**
- **Riga in vista** nella finestra "Accetta il preventivo": fino a che giorno il
  cliente può ripensarci (art. 49 c. 1 lett. h), con una "i" che dice come si fa
  e cosa si paga e porta ai Termini.
- **Casella mai già spuntata** se il lavoro inizia dentro i 14 giorni (artt. 51
  c. 8 e 59 lett. a). Senza, il server rifiuta: vale anche prima di aprire la
  pagina di Stripe. Il ritorno da Stripe non blocca mai un pagamento già fatto.
  Le parole lette e l'ora restano sul lavoro (`Booking.earlyStartRequestedAt`,
  `acceptedTerms.earlyStartRequest`).
- **La stessa casella** se il cliente anticipa la data dentro i 14 giorni, che la
  proponga lui o la accetti, e per ogni voce aggiunta al lavoro, che è un accordo
  nuovo (`BookingExtraItem.earlyStartRequestedAt`).
- **Contatti di chi esegue il lavoro** (art. 49 c. 1 lett. b-c): telefono, email e
  sede, letti solo aprendo la finestra (`GET /bookings/from-quote/:id/seller`),
  solo dal cliente di quel preventivo e solo finché può accettarlo. È l'eccezione
  decisa da Luca alla regola del 02/11/2026; in chat e per i contatti del cliente
  non cambia niente. Mai per chi lavora da privato.
- **Mai la residenza**: nei dati fiscali una ditta individuale scrive dove abita,
  non la sede. Si vede solo la città, o la sede se è aperta al pubblico. Le aziende
  mostrano la sede legale.
- **Email di conferma e PDF** con il testo del ripensamento per intero, la casella
  spuntata e, nell'email, il modulo di legge e i contatti (art. 51 c. 7).
- Nei Dati fiscali "Non li vede nessun cliente" resta solo per i privati: con la
  partita IVA diciamo cosa vede chi riceve un preventivo. Aggiornati Termini
  (punto 11), Privacy (punto 4) e registro dei trattamenti.

- **Finestra troppo alta**: con le righe nuove, da telefono, la finestra "Accetta il
  preventivo" con pagamento online superava lo schermo e l'inizio non si raggiungeva
  più, nemmeno scorrendo. Ora parte sempre dall'alto (`ModalDialog`,
  `CancelBookingModal`; prova `pagamento-come-funziona.spec.ts`).

**Dove sta nel codice**: frasi e regole in `packages/shared/src/withdrawal.ts`.

**Verifica**: prove di `packages/shared` e dell'API (senza casella non si accetta,
con la casella resta scritto, privati e date oltre i 14 giorni esclusi, residenza
mai mostrata); nel browser `e2e/tests/ripensamento-accettazione.spec.ts` da
telefono e da computer.

**Prova alla cieca** (4 giri, 8 lettori nuovi, telefono e computer): corretti "14
giorni" contro "24 ore prima" (adesso si dice che annullando più tardi non si paga
lo stesso), il ripensamento che non vale a lavoro finito, la casella obbligatoria
detta solo dopo l'errore, dove si propone un'altra data, l'acconto nominato a chi
paga in diretto, "regole di sempre" quando si può ancora ripensarci. Alla fine
tutti e due i lettori capiscono giusto soldi, tempi e dati.

**Limiti**: per una ditta individuale la legge chiede l'indirizzo della sede: va
aggiunto un campo a parte, scelta di Luca. Pulsante "Recedi" e ripensamento a
lavoro iniziato nel passo 3. L'app mobile, ferma, non manda ancora la casella.
