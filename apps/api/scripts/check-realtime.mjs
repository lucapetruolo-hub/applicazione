// Controllo in CI che lo stream in tempo reale consegni davvero gli eventi
// (docs/CHANGELOG.md §331-§332): il 24/10/2026, con due copie di rxjs e
// l'interceptor globale di Sentry, `GET /realtime/stream` rispondeva 200 ma
// mandava un evento vuoto, e nessuna notifica arrivava più. Avvia il
// controller vero dal build (dist/) con `SentryModule`, come in produzione,
// senza database. Lanciare dopo `nest build`.
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import { SentryGlobalFilter, SentryModule } from "@sentry/nestjs/setup";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { RealtimeController, RealtimeTicketGuard } = require("../dist/realtime/realtime.controller.js");
const { RealtimeService } = require("../dist/realtime/realtime.service.js");
const { RealtimeTickets } = require("../dist/realtime/realtime-tickets.js");
const { PRISMA } = require("../dist/prisma/prisma.module.js");
const { configureApp } = require("../dist/app-setup.js");

// Database finto: biglietti ed eventi stanno nel database dal 16/11
// (docs/changelog/2026-11-16-traffico-elevato.md); qui una tabella in memoria.
const tickets = new Map();
const prisma = {
  user: { findUnique: async () => ({ suspendedAt: null, sessionVersion: 0 }) },
  revokedSession: { findUnique: async () => null },
  realtimeTicket: {
    deleteMany: async () => ({ count: 0 }),
    create: async ({ data }) => {
      tickets.set(data.codeHash, data);
      return data;
    },
  },
  // Unica query raw dei biglietti: DELETE … WHERE "codeHash" = $1 RETURNING …
  $queryRaw: async (_strings, codeHash) => {
    const row = tickets.get(codeHash);
    tickets.delete(codeHash);
    return row ? [row] : [];
  },
  realtimeEvent: {
    create: async () => ({}),
    findFirst: async () => null,
    findMany: async () => [],
    deleteMany: async () => ({ count: 0 }),
  },
};

class CheckModule {}
Module({
  // ThrottlerModule: il controller conta i biglietti per persona (docs/changelog/2026-12-14-mille-persone-insieme.md).
  imports: [SentryModule.forRoot(), JwtModule.register({ secret: "check-realtime" }), ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])],
  controllers: [RealtimeController],
  providers: [RealtimeService, RealtimeTickets, RealtimeTicketGuard, { provide: PRISMA, useValue: prisma }, { provide: APP_FILTER, useClass: SentryGlobalFilter }],
})(CheckModule);

const app = await NestFactory.create(CheckModule, { logger: ["error"], abortOnError: false, bodyParser: false });
configureApp(app);
await app.listen(0, "127.0.0.1");
const { port } = app.getHttpServer().address();
const ticket = await app.get(RealtimeTickets).issue({ userId: "check", sessionVersion: 0 });
const event = { kind: "notification", notification: { id: "check", type: "CHECK", payload: {}, createdAt: new Date().toISOString() } };
setTimeout(() => app.get(RealtimeService).publish("check", event), 300);

const abort = new AbortController();
const timer = setTimeout(() => abort.abort(), 3000);
let received = "";
try {
  const response = await fetch(`http://127.0.0.1:${port}/realtime/stream?ticket=${ticket}`, { signal: abort.signal });
  const reader = response.body.getReader();
  while (!received.includes('"id":"check"')) {
    const { value, done } = await reader.read();
    if (done) break;
    received += Buffer.from(value).toString();
  }
} catch {
  // timeout: si valuta quello che è arrivato
}
clearTimeout(timer);
abort.abort();
await app.close();

const data = received.split("\n").find((line) => line.startsWith("data: "));
if (!data || JSON.parse(data.slice("data: ".length)).notification?.id !== "check") {
  console.error(`Stream in tempo reale senza eventi. Ricevuto: ${JSON.stringify(received)}`);
  process.exit(1);
}
console.log("Stream in tempo reale: l'evento arriva completo.");
process.exit(0);
