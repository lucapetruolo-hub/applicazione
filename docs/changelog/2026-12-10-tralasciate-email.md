# Cose tralasciate su email e "Tocca a te" (10/12/2026)

**Richiesta (Luca, 10/12/2026):** "Cosa stiamo tralasciando?", poi "1 2 3 si" ai tre punti proposti.

## 1. Prova nel browser dei link delle email
`e2e/tests/tocca-a-te-dalle-email.spec.ts`: apre i link esatti delle email ("Tutto bene" e
"C'è stato un problema", con `da=email&voce=CONFIRM_DONE`) e la notifica della campanella "Il lavoro è
terminato" con `confirmAsked`. Controlla che si apra la finestra giusta, che il tocco si conti una volta
sola anche ricaricando la pagina e che il link si ripulisca.

## 2. Email al professionista rimandate
Le email al professionista rimandate (alle 10:05 "Le cose di oggi", o a dopo la notte) partivano anche se
nel frattempo la cosa era fatta. Ora `NotificationsService.professionalReminderStillDue`, chiamato in
`sendHeldEmails`, le ferma se:
- **JOB_TO_CLOSE / JOB_CLOSE_REMINDER**: il lavoro non è più confermato (chiuso) o è stato chiuso d'ufficio;
- **BOOKING_DATE_CHANGE_UNANSWERED** (al professionista, proposta del cliente): non c'è più una proposta in sospeso.
Controllo non riuscito: l'email parte (come per il cliente). Lavoro che non esiste più: niente email.
Guardati e lasciati come sono: REVIEW_REPLY_REMINDER, IDENTITY_VERIFICATION_REMINDER e
PROFILE_SETUP_REMINDER (nascono alle 10:00 per le 10:05), JOB_INTERRUPT_REQUESTED e
JOB_DAY_SKIP_REQUESTED (mai di notte, non rimandati). I promemoria delle segnalazioni li segue il thread
"Decidere i tempi dei lavori non andati bene".

## 3. Lavoro riaperto con l'acconto rimborsato
Riaprendo un lavoro pagato online con l'acconto già rimborsato, il pagamento torna ad "Acconto da pagare"
ma l'email diceva solo "l'appuntamento torna valido". Ora in `answerReopen` l'acconto si rimette da
pagare prima dell'avviso, e `depositDueEurCents` va nel payload:
- cliente (BOOKING_REOPENED_BY_PROFESSIONAL): oggetto "…: paga l'acconto", riga "il lavoro si conferma
  quando paghi di nuovo l'acconto di X", pulsante "Paga X" che apre "Tocca a te";
- professionista (BOOKING_REOPENED_BY_CLIENT): "si conferma quando lo paga di nuovo. Ti avvisiamo appena lo fa";
- stesse frasi nella campanella (`notificationCopy.ts`).

**Verifica:** `client-reminder-gate.test.ts` (promemoria al professionista), `email-templates.test.ts`
(email di riapertura), prova nel browser sopra (passata in locale).
