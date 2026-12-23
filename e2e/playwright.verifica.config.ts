import { defineConfig, devices } from "@playwright/test";
import { API_URL, WEB_URL } from "./fixtures/env";
import { DIDIT_WEBHOOK_SECRET, FINTO_DIDIT_URL } from "./verifica/finto-didit";

/**
 * Verifica dell'identità con un finto Didit
 * (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md): controllo a
 * mano, coda "Da fare" dell'Admin, rifiuto con il commento di chi controlla e
 * approvazione. API separata dalle prove dell'agenda: qui la verifica è
 * accesa, e là ogni professionista dovrebbe farla prima dei preventivi.
 */
const reuse = !process.env.CI;

export default defineConfig({
  testDir: "./verifica",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_URL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    trace: "retain-on-failure",
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  projects: [{ name: "telefono-verifica", use: { ...devices["Pixel 7"], timezoneId: "Europe/Rome" } }],
  webServer: [
    {
      command: "node verifica/finto-didit.mjs",
      url: `${FINTO_DIDIT_URL}/health`,
      reuseExistingServer: reuse,
      timeout: 30_000,
    },
    {
      command: "node ../apps/api/dist/main.js",
      url: `${API_URL}/health`,
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: {
        PORT: "3001",
        JWT_SECRET: process.env.JWT_SECRET ?? "e2e-secret",
        // Accende anche le clausole da approvare (clausole-da-approvare.spec.ts).
        EMAIL_VERIFICATION_REQUIRED: "true",
        FRONTEND_URL: WEB_URL,
        DATABASE_URL: process.env.DATABASE_URL ?? "",
        RATE_LIMIT_PER_MINUTE: "1000",
        DIDIT_API_KEY: "chiave-finta",
        DIDIT_WORKFLOW_ID: "flusso-selfie",
        DIDIT_MANUAL_WORKFLOW_ID: "flusso-a-mano",
        DIDIT_WEBHOOK_SECRET,
        E2E_DIDIT_URL: `${FINTO_DIDIT_URL}/v3`,
      },
    },
    {
      command: "pnpm --filter @professionisti/web start",
      url: WEB_URL,
      reuseExistingServer: reuse,
      timeout: 120_000,
    },
  ],
});
