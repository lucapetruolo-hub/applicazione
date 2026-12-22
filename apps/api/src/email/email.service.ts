import { Injectable, Logger } from "@nestjs/common";
import { Resend } from "resend";
import { EMAIL_BRAND } from "./email-brand";
import { opsAlert } from "../common/ops-alert";
import { emailFingerprint } from "../common/email-fingerprint";

/**
 * Destinatario come compare nel log (E2-05/E1-04 del controllo dell'08/11):
 * mai l'email in chiaro (minimizzazione, art. 5 GDPR), solo il dominio, utile
 * a capire un rifiuto del fornitore, e l'inizio dell'impronta, che in Admin
 * si può confrontare scrivendo l'email esatta.
 */
export function recipientForLog(to: string): string {
  const domain = to.includes("@") ? to.slice(to.lastIndexOf("@")) : "";
  return `destinatario ${emailFingerprint(to).slice(0, 12)} (${domain || "senza dominio"})`;
}

/**
 * Invio email transazionali (Resend) — CEO, tattico: "promemoria automatici
 * via email prima di considerare l'MVP davvero completo" (CLAUDE.md §1: le
 * notifiche/promemoria sono feature core, non accessoria). Stesso principio
 * già seguito per Stripe/Cloudinary/Google in questo progetto: senza la
 * chiave reale (`RESEND_API_KEY`) il servizio non va in crash, semplicemente
 * non invia (logga e ritorna) — il primo consumatore concreto è
 * `BookingRemindersService` (promemoria anti no-show).
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend: Resend | null;
  private readonly fromAddress: string;

  constructor() {
    const apiKey = process.env.RESEND_API_KEY;
    this.resend = apiKey ? new Resend(apiKey) : null;
    // Deve essere un dominio verificato su Resend — nessun default reale
    // possibile prima che l'utente configuri il proprio dominio d'invio.
    this.fromAddress = process.env.RESEND_FROM_EMAIL ?? `${EMAIL_BRAND.name} <onboarding@resend.dev>`;
  }

  get isConfigured(): boolean {
    return this.resend !== null;
  }

  /**
   * Non lancia mai un'eccezione verso il chiamante: un promemoria mancato
   * non deve mai bloccare un flusso applicativo (creazione booking, cron di
   * sistema) — a differenza degli upload Cloudinary o dei pagamenti Stripe,
   * dove l'assenza di configurazione blocca l'azione con un errore chiaro
   * all'utente, qui l'azione (es. "conferma prenotazione") deve comunque
   * andare a buon fine anche se l'email non parte. Ritorna `true`/`false`
   * solo per permettere al chiamante di loggare/contare gli invii falliti.
   */
  async send(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    /** Allegati, es. il file .ics dei promemoria (docs/CHANGELOG.md §235) o il PDF dell'estratto (§379). */
    attachments?: { filename: string; content: string | Buffer; contentType?: string }[];
    /** Intestazioni in più, es. List-Unsubscribe per "Non ricevere più email come questa". */
    headers?: Record<string, string>;
  }): Promise<boolean> {
    if (!this.resend) {
      this.logger.warn(`RESEND_API_KEY non configurata: email "${params.subject}" a ${recipientForLog(params.to)} non inviata.`);
      return false;
    }
    try {
      const result = await this.resend.emails.send({
        from: this.fromAddress,
        to: params.to,
        subject: params.subject,
        html: params.html,
        ...(params.text ? { text: params.text } : {}),
        ...(params.headers ? { headers: params.headers } : {}),
        // Resend vuole il contenuto in base64: un testo (il .ics, il CSV) va codificato (§378), un PDF è già in byte (§379).
        ...(params.attachments?.length
          ? { attachments: params.attachments.map((a) => ({ ...a, content: (typeof a.content === "string" ? Buffer.from(a.content, "utf8") : a.content).toString("base64") })) }
          : {}),
      });
      if (result.error) {
        resendProblemAlert(result.error.name, result.error.statusCode);
        this.logger.error(`Invio email fallito a ${recipientForLog(params.to)}: ${result.error.message}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.error(`Invio email fallito a ${recipientForLog(params.to)}: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }
}

/**
 * Avviso a chi gestisce il sito quando Resend rifiuta per un limite o per un
 * suo guasto (docs/changelog/2026-11-08-infrastruttura-lancio.md): sul piano
 * gratuito dopo 100 email al giorno non parte più nulla, nemmeno la conferma
 * dell'email, e prima lo diceva solo il log. Al massimo un avviso l'ora per
 * tipo (`opsAlert`); un indirizzo sbagliato non avvisa. Una chiave sbagliata
 * arriva come `validation_error` con stato 401: la riconosce lo stato, non il
 * nome (docs/changelog/2026-12-22-resend-e-domutils.md).
 */
export function resendProblemAlert(errorName: string | undefined, statusCode?: number | null): boolean {
  const name = errorName ?? "";
  if (/quota|rate_limit/.test(name)) {
    return opsAlert("resend-limite", `Resend rifiuta le email per un limite (${name}): controlla il piano e la quota su resend.com.`);
  }
  const keyRefused = statusCode === 401 || name === "missing_api_key" || name === "invalid_api_key";
  if (keyRefused || name === "application_error" || name === "internal_server_error") {
    return opsAlert("resend-guasto", `Resend non manda le email (${name}): controlla la chiave RESEND_API_KEY e lo stato di Resend.`);
  }
  return false;
}
