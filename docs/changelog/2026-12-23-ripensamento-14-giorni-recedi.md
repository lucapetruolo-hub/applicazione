# Ripensamento di 14 giorni sui lavori, passo 3: "Recedi dal contratto qui" (23/12/2026)

**Richiesta di Luca** (23/12/2026): sì al pulsante "Recedi" al posto di "Annulla
il lavoro" finché valgono i 14 giorni, e il ripensamento non conta come
annullamento all'ultimo momento.

**Cosa cambia**
- **Pulsante con le parole della legge** (art. 54-bis del Codice del consumo):
  "Recedi dal contratto qui", poi "Conferma recesso". Nella finestra: lavoro,
  professionista, nome del cliente, dove arriva la ricevuta, cosa succede ai soldi.
- **Ricevuta per email** con contenuto, data e ora (`JOB_WITHDRAWAL_RECEIVED`), che
  non si può spegnere.
- **Prima dell'inizio**: lavoro annullato e tutto rimborsato. Anche un
  annullamento normale nei 14 giorni vale come recesso e ha la ricevuta.
- **A lavoro iniziato**: il lavoro si ferma senza chiedere il permesso. Il
  professionista scrive quanto vale la parte fatta (art. 57 c. 3), anche in un
  lavoro di un giorno: mai più del preventivo, senza voci nuove, con scritto cosa
  ha fatto. Il cliente paga quella, o segnala un problema. Il di più pagato online
  torna da solo.
- Se il professionista ha già detto "ho finito prima", si paga la parte fatta.
- **Lavoro ricorrente**: "Salta questa volta" resta; "Recedi" ferma tutte le visite.
- **Soldi entro 14 giorni** (art. 56): ogni mattina, dal 10° giorno, la Finanza
  riceve i recessi ancora fermi (`ADMIN_JOB_WITHDRAWAL_LATE`) con il motivo.
- Nei 14 giorni sparisce "Vuoi interrompere il lavoro?", che chiedeva il permesso:
  due strade per la stessa cosa confondevano.
- In Admin > Lavori terminati si vedono i recessi con data e ora.
- Aggiornati Termini (punto 11), Problemi e rimborsi, Pagamenti per i
  professionisti e registro dei trattamenti.

- **Mentre si aspetta la cifra** lo stato è "Fermo", non "Fissato" o "Confermato",
  e al professionista non si propongono più "Naviga" e "Sto arrivando" (prova alla
  cieca: facevano credere che il lavoro andasse avanti).

**Dove sta nel codice**: regole e frasi in `packages/shared/src/withdrawal.ts`,
`BookingsService.withdrawForClient`, campo `Booking.withdrawnAt`.

**Verifica**: `apps/api/src/bookings/recesso-lavoro.test.ts`,
`packages/shared/src/withdrawal.test.ts`, nel browser
`e2e/tests/recesso-lavoro.spec.ts` e `ripensamento-14-giorni.spec.ts`, da telefono
e da computer.

**Limiti**: il ripensamento della sola voce aggiunta, passati i 14 giorni del
lavoro, non ha un pulsante suo: si scrive in chat. Rimborso parziale non provato
con Stripe di prova vero. L'app mobile, ferma, non ha il pulsante.
