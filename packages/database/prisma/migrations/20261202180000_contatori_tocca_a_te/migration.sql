-- Contatori anonimi di "Tocca a te" del cliente (docs/changelog/2026-12-02-tocca-a-te-piu-professionisti.md).
CREATE TABLE "client_todo_use_days" (
    "kind" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "client_todo_use_days_pkey" PRIMARY KEY ("kind","event","day")
);

CREATE INDEX "client_todo_use_days_day_idx" ON "client_todo_use_days"("day");
