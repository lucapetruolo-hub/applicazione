# Pagamento a tappe: "Tocca a te", promemoria, riquadro Pagamento e prova dal vivo

**Richiesta** (Luca, 11/12/2026): "sì" alle tre migliorie proposte dopo
`2026-12-10-lavori-pagamento-a-tappe.md`: la tappa in "Tocca a te" del cliente
con un promemoria dopo 24 ore, una riga per ogni tappa pagata nel riquadro
"Pagamento" dell'Agenda, prova dal vivo con Stripe di prova prima di accendere
`JOB_STAGES_ENABLED`.

**Decisione presa**
- "Tocca a te" (`packages/shared/src/clientToDo.ts`): voce nuova `STAGE`
  ("Tappa da confermare o pagare"), una per lavoro, la prima tappa aperta.
  "Tappa N finita" (arancio) con la cifra e la riga "dopo 48 ore si paga da
  sola con la carta dell'acconto", oppure "Tappa N da pagare" (rossa) quando
  la carta dell'acconto non è passata, con "Paga la tappa". Solo a lavoro
  confermato.
- Promemoria al cliente 24 ore dopo "Tappa N finita" se non ha risposto
  (`JobPaymentStage.reminderAt`, migrazione `20261211103000_tappe_promemoria`,
  `remindStagesUnanswered` ogni ora, mai di notte, uno solo per tappa): stesso
  avviso `JOB_STAGE_DONE` con `reminder: true`, titolo "Promemoria: la tappa N
  aspetta la tua risposta", link che apre la voce di "Tocca a te". Parte solo
  se la voce c'è ancora (`clientReminderKind`); l'email "Paga la tappa"
  rimandata alla mattina non parte se nel frattempo ha pagato
  (`clientHeldEmailKind`). Sito ed email, niente WhatsApp.
- Riquadro "Pagamento" dell'Agenda (`apps/web/src/lib/agendaPayment.ts`):
  "Acconto pagato online", poi "Tappa N pagata online" per ogni tappa pagata,
  e "Resta a fine lavoro" già senza le tappe. A lavoro finito: acconto, tappe
  e "Saldo pagato online" su righe separate.

**Prova dal vivo** (Stripe di prova, conto collegato con addebito diretto,
esito in `analisi/lavori-piu-giorni/prova-tappe-dal-vivo-esito.md` della
cartella del progetto): addebito dopo 48 ore senza risposta (e non a 47),
promemoria uno solo, "Va bene" addebita subito e un secondo tocco no, carta
rifiutata → "da pagare" e pagina di Stripe, webhook doppio registrato una
volta, annullamento con tre rimborsi (acconto + due tappe) riusciti su Stripe,
trattenuta 7% + IVA anche sulla tappa. Il tocco su "Paga" nella pagina di
Stripe da browser automatico Stripe lo blocca: quel passo è stato provato con
un pagamento vero e il webhook con i metadati veri della pagina.

**Verifica**: test in `packages/shared/src/clientToDo.test.ts` e
`apps/api/src/booking-reminders/date-change-reminders.service.test.ts`.
