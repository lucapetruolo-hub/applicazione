-- "Non serve risposta" del cliente sulle chat di "Tocca a te" (Le mie richieste).
CREATE TABLE "client_chat_reply_dismissals" (
    "guidedRequestId" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "dismissedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_chat_reply_dismissals_pkey" PRIMARY KEY ("guidedRequestId","professionalProfileId")
);

CREATE INDEX "client_chat_reply_dismissals_professionalProfileId_idx" ON "client_chat_reply_dismissals"("professionalProfileId");

ALTER TABLE "client_chat_reply_dismissals" ADD CONSTRAINT "client_chat_reply_dismissals_guidedRequestId_fkey" FOREIGN KEY ("guidedRequestId") REFERENCES "guided_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "client_chat_reply_dismissals" ADD CONSTRAINT "client_chat_reply_dismissals_professionalProfileId_fkey" FOREIGN KEY ("professionalProfileId") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
