-- "Hai trovato qualcuno?": avviso al cliente a metà del tempo della richiesta,
-- se ha preventivi ma non ne ha accettato nessuno, una volta sola
-- (docs/changelog/2026-12-17-scadenze-richieste.md). Solo additiva.
ALTER TABLE "guided_requests" ADD COLUMN "choiceReminderSentAt" TIMESTAMP(3);
