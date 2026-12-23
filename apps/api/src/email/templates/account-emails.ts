import { HEAVY_CLAUSES } from "@professionisti/shared";
import { EMAIL_BRAND, frontendUrl } from "../email-brand";
import { renderEmail, type RenderedEmail } from "../email-layout";

/**
 * Email legate all'account (docs/CHANGELOG.md §185): benvenuto, conferma
 * dell'indirizzo, recupero password, invito per il profilo creato al
 * telefono, eliminazione. Sono messaggi di servizio: partono sempre, non
 * dipendono dalle preferenze di notifica.
 */

export function welcomeClientEmail(name: string | null): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: `Benvenuto su ${EMAIL_BRAND.name}`,
    preheader: "Descrivi il lavoro che ti serve e ricevi i preventivi dei professionisti della tua zona.",
    greeting: name,
    title: `Benvenuto su ${EMAIL_BRAND.name}!`,
    paragraphs: [
      "Grazie per esserti iscritto. Da oggi trovare un professionista vicino a te è più semplice: idraulici, elettricisti, imprese di pulizie e tanti altri, con recensioni scritte solo da chi ha davvero lavorato con loro.",
      "**Come funziona:** descrivi il lavoro con qualche foto, ricevi i preventivi dei professionisti della tua zona, confrontali e scegli. Puoi scrivere a ognuno in chat prima di decidere.",
      "I tuoi dati di contatto restano riservati: il professionista vede telefono e indirizzo solo dopo che hai accettato il suo preventivo.",
    ],
    cta: { label: "Chiedi un preventivo", url: `${site}/preventivo` },
    after: ["Se non ti sei iscritto tu, scrivici e chiuderemo l'account."],
  });
}

/**
 * Benvenuto del professionista: quando serve, contiene anche il pulsante di
 * conferma dell'email (una sola email invece di due).
 */
/**
 * Conferma dell'email (docs/CHANGELOG.md §178, §243): il pulsante è la cosa
 * da fare, il codice resta in piccolo sotto come riserva per chi non riesce
 * ad aprire il link (docs/changelog/2026-10-28-verifica-email-con-link.md).
 */
export type EmailVerification = { link: string; hours: number; code: string; codeMinutes: number };

const COMPLETE_PROFILE_TEXT =
  "**Poi bastano pochi minuti:** completa il profilo con la tua attività, la zona in cui lavori e qualche foto. Più è completo, più richieste ricevi.";

// Orari di partenza dell'agenda (docs/CHANGELOG.md §365), gli stessi di `starterWeekTemplate`.
const STARTER_HOURS_TEXT = "Completato il profilo, la tua agenda parte già con degli orari: dal lunedì al sabato, 8–13 e 14–20 (per babysitter e dogsitter tutti i giorni, anche la sera). Li cambi quando vuoi da Agenda.";

// Dice dove si scrive il codice (docs/changelog/2026-12-23-dove-scrivere-il-codice.md).
// Per la conferma c'è una pagina fissa, che si ritrova anche dopo aver chiuso il
// sito; per la password le caselle stanno solo nella pagina rimasta aperta.
function backupCode(code: string, where: string) {
  return { label: `Il pulsante non si apre? ${where}, premi «Usa il codice» e scrivi:`, value: code, backup: true };
}

function verifyCode(verify: EmailVerification) {
  const url = `${frontendUrl()}/conferma-email`;
  const text = url.replace(/^https?:\/\//, "");
  return { ...backupCode(verify.code, `Vai su ${text}`), link: { text, url } };
}

const NEW_VERIFY_EMAIL_TEXT = "Pulsante o codice scaduti? Dalla stessa pagina puoi farti mandare una nuova email.";

function verifyValidity(verify: EmailVerification): string {
  return `Il pulsante vale ${verify.hours} ore, il codice ${verify.codeMinutes} minuti. Non dare il codice a nessuno: non te lo chiederemo mai al telefono.`;
}

export function welcomeProfessionalEmail(name: string | null, verify: EmailVerification | null): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: verify ? `Conferma la tua email per ${EMAIL_BRAND.name}` : `Benvenuto su ${EMAIL_BRAND.name}`,
    preheader: verify ? "Benvenuto! Premi il pulsante per confermare la tua email." : "Completa il profilo per iniziare a ricevere richieste.",
    greeting: name,
    title: `Benvenuto su ${EMAIL_BRAND.name}!`,
    paragraphs: [
      "Grazie per esserti iscritto. Qui i clienti della tua zona ti trovano, ti chiedono un preventivo e ti scelgono anche per le recensioni dei lavori fatti. Agenda, preventivi, promemoria e documenti sono compresi, senza programmi a parte.",
      // Con la conferma il pulsante segue subito l'invito; il resto va dopo.
      ...(verify ? ["**Prima di tutto conferma il tuo indirizzo email** con il pulsante qui sotto."] : [COMPLETE_PROFILE_TEXT, STARTER_HOURS_TEXT]),
    ],
    ...(verify ? { code: verifyCode(verify) } : {}),
    cta: verify ? { label: "Conferma la mia email", url: verify.link } : { label: "Completa il profilo", url: `${site}/dashboard/profilo` },
    after: verify
      ? [verifyValidity(verify), NEW_VERIFY_EMAIL_TEXT, COMPLETE_PROFILE_TEXT, STARTER_HOURS_TEXT, "Se non ti sei iscritto tu, ignora questo messaggio."]
      : ["Se non ti sei iscritto tu, scrivici e chiuderemo l'account."],
  });
}

/** Conferma dell'email rispedita, o dopo un cambio di indirizzo. */
export function verifyEmailEmail(name: string | null, verify: EmailVerification): RenderedEmail {
  return renderEmail({
    kind: "account",
    subject: `Conferma la tua email per ${EMAIL_BRAND.name}`,
    preheader: "Premi il pulsante per confermare il tuo indirizzo email.",
    greeting: name,
    title: "Conferma il tuo indirizzo email",
    paragraphs: ["Premi il pulsante qui sotto per confermare che questo indirizzo è tuo."],
    code: verifyCode(verify),
    cta: { label: "Conferma la mia email", url: verify.link },
    after: [verifyValidity(verify), NEW_VERIFY_EMAIL_TEXT, "Se non hai chiesto tu questa email, ignorala: il tuo account non cambia."],
  });
}

/**
 * Codice per approvare le clausole pesanti dei Termini
 * (docs/changelog/2026-12-23-clausole-da-approvare.md). L'elenco sta anche
 * qui: chi legge l'email sa cosa sta approvando e ne tiene una copia.
 */
export function clauseApprovalCodeEmail(name: string | null, input: { code: string; minutes: number }): RenderedEmail {
  return renderEmail({
    kind: "account",
    subject: "Il codice per approvare le clausole dei Termini",
    preheader: "Scrivilo nella pagina Clausole da approvare.",
    greeting: name,
    title: "Codice per approvare le clausole",
    paragraphs: ["Scrivendo questo codice nella pagina **Clausole da approvare** approvi in modo specifico i punti dei nostri Termini elencati più sotto."],
    code: { label: "Il tuo codice", value: input.code },
    after: [
      `Vale ${input.minutes} minuti. Non darlo a nessuno: non te lo chiederemo mai al telefono.`,
      `Hai chiuso la pagina? La ritrovi qui: ${frontendUrl()}/dashboard/clausole`,
      "Se non hai chiesto tu il codice, ignora questa email: non approvi nulla.",
      "**Cosa approvi:**",
      ...HEAVY_CLAUSES.map((clause) => `**Punto ${clause.point}. ${clause.title}.** ${clause.lines.join(" ")}`),
    ],
  });
}

export type PasswordResetEmail = { link: string; minutes: number; code: string; codeMinutes: number };

/** Recupero password: codice da scrivere sul sito oppure pulsante (§185, codice dal §245). */
export function passwordResetEmail(name: string | null, reset: PasswordResetEmail): RenderedEmail {
  // Il pulsante è la cosa da fare, il codice resta in piccolo sotto: serve
  // quando l'email si legge sul telefono e la password si cambia dal
  // computer (docs/changelog/2026-10-28-verifica-email-con-link.md). Niente
  // codice nell'oggetto: si vedrebbe anche dalla schermata bloccata.
  return renderEmail({
    kind: "account",
    subject: "Reimposta la tua password",
    preheader: "Premi il pulsante per scegliere una nuova password.",
    greeting: name,
    title: "Reimposta la tua password",
    paragraphs: ["Abbiamo ricevuto una richiesta per reimpostare la password del tuo account. Premi il pulsante qui sotto per sceglierne una nuova."],
    cta: { label: "Scegli una nuova password", url: reset.link },
    code: backupCode(reset.code, "Torna alla pagina del sito dove hai chiesto questa email"),
    after: [
      `Il pulsante vale ${reset.minutes} minuti, il codice ${reset.codeMinutes} minuti. Non dare il codice a nessuno: non te lo chiederemo mai al telefono.`,
      "Hai chiuso la pagina del sito? Usa il pulsante, oppure chiedi una nuova email con «Hai dimenticato la password?» nella pagina Accedi.",
      "Se non l'hai chiesto tu, ignora questa email: la tua password resta quella di prima.",
    ],
  });
}

export function passwordChangedEmail(name: string | null): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: "La tua password è stata cambiata",
    greeting: name,
    title: "Password cambiata",
    paragraphs: [
      "Ti confermiamo che la password del tuo account è appena stata cambiata.",
      // Prima un indirizzo scritto per intero e nessun pulsante: alla prova alla
      // cieca sembrava un'email truffa (docs/changelog/2026-12-17-prova-alla-cieca.md).
      `Se non sei stato tu, cambiala subito con il pulsante qui sotto e scrivici a ${EMAIL_BRAND.supportEmail}.`,
    ],
    cta: { label: "Non ero io: cambia la password", url: `${site}/password-dimenticata` },
  });
}

/**
 * Avviso al vecchio indirizzo quando l'email dell'account cambia
 * (docs/changelog/2026-12-11-attacchi-altri-siti.md): chi ruba un account
 * cambia per prima cosa l'email. Il pulsante rimette quella di prima.
 */
export function emailChangedEmail(name: string | null, change: { newEmail: string; undoUrl: string; days: number }): RenderedEmail {
  return renderEmail({
    kind: "account",
    subject: "L'email del tuo account è cambiata",
    preheader: `Da ora l'account usa ${change.newEmail}.`,
    greeting: name,
    title: "Email dell'account cambiata",
    paragraphs: [`L'email del tuo account è appena diventata **${change.newEmail}**. Da ora le nostre email arrivano lì.`, "Se sei stato tu, non devi fare nulla."],
    cta: { label: "Non sono stato io: blocca l'account", url: change.undoUrl },
    after: [
      `Il pulsante vale ${change.days} giorni: rimette questa email, fa uscire chiunque sia entrato e ti manda il link per scegliere una password nuova. Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`,
    ],
  });
}

const LOGIN_TIME = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

/** Troppe password sbagliate di fila: accesso con password fermo per qualche minuto (§289). */
export function loginLockedEmail(name: string | null, minutes: number): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: "Troppi tentativi di accesso al tuo account",
    preheader: `Per sicurezza l'accesso con password è fermo per ${minutes} minuti.`,
    greeting: name,
    title: "Troppi tentativi di accesso",
    paragraphs: [
      `Qualcuno ha scritto più volte una password sbagliata per entrare nel tuo account. Per sicurezza l'accesso con password è fermo per ${minutes} minuti.`,
      "Se eri tu, riprova più tardi oppure scegli una password nuova: entri subito.",
    ],
    cta: { label: "Scegli una password nuova", url: `${site}/password-dimenticata` },
    after: [`Se non eri tu, cambiare la password tiene fuori chi ci sta provando. Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/** Accesso da un dispositivo mai visto, per i professionisti (§289). */
export function newDeviceLoginEmail(name: string | null, device: { label: string; at: Date }): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: "Nuovo accesso al tuo account",
    preheader: `Accesso da ${device.label}.`,
    greeting: name,
    title: "Nuovo accesso al tuo account",
    paragraphs: [`Qualcuno è entrato nel tuo account da un dispositivo che non avevi mai usato: **${device.label}**, ${LOGIN_TIME.format(device.at)}.`, "Se eri tu, non devi fare nulla."],
    cta: { label: "Non ero io: cambia la password", url: `${site}/password-dimenticata` },
    after: [`Ti avvisiamo per proteggere i tuoi clienti e i tuoi pagamenti. Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/**
 * Ogni ingresso nell'area admin con il codice della verifica in due passaggi
 * (docs/CHANGELOG.md §359): l'admin vede subito un accesso che non ha fatto.
 */
export function adminAccessEmail(
  name: string | null,
  access: { label: string; at: Date; justEnabled?: boolean; resetByEmail?: boolean },
): RenderedEmail {
  const site = frontendUrl();
  const when = `**${access.label}**, ${LOGIN_TIME.format(access.at)}`;
  return renderEmail({
    kind: "account",
    subject: access.justEnabled ? "Verifica in due passaggi attivata" : access.resetByEmail ? "Verifica in due passaggi azzerata" : "Accesso all'area admin",
    preheader: `Da ${access.label}.`,
    greeting: name,
    title: access.justEnabled ? "Verifica in due passaggi attivata" : access.resetByEmail ? "Verifica in due passaggi azzerata" : "Accesso all'area admin",
    paragraphs: [
      access.justEnabled
        ? `Hai attivato la verifica in due passaggi per l'area admin da ${when}. Da ora per entrare servirà anche il codice dell'app.`
        : access.resetByEmail
          ? `Con il codice ricevuto per email è stata azzerata la verifica in due passaggi dell'area admin, da ${when}. Al prossimo ingresso andrà collegata di nuovo l'app.`
          : `Qualcuno è entrato nell'area admin con il tuo account da ${when}.`,
      "Se eri tu, non devi fare nulla.",
    ],
    cta: { label: "Non ero io: cambia la password", url: `${site}/password-dimenticata` },
    after: [`Cambiare la password chiude l'accesso su tutti i dispositivi. Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/** Telefono perso: codice per azzerare la verifica in due passaggi dell'area admin (§359). */
export function adminResetCodeEmail(name: string | null, code: string, minutes: number): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: `${code} è il codice per l'area admin`,
    preheader: `Vale ${minutes} minuti.`,
    greeting: name,
    title: "Hai perso il telefono?",
    paragraphs: [
      `Scrivi questo codice nell'area admin per collegare un nuovo telefono. Vale ${minutes} minuti.`,
      `**${code}**`,
      "Se non l'hai chiesto tu, qualcuno conosce la tua password: cambiala subito.",
    ],
    cta: { label: "Cambia la password", url: `${site}/password-dimenticata` },
    after: [`Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/**
 * Avviso a tutti i super admin (docs/CHANGELOG.md §359): un admin nominato o
 * tolto, una verifica in due passaggi azzerata. Se non l'ha fatto nessuno di
 * loro, un account admin è in mani sbagliate.
 */
export function adminSecurityAlertEmail(name: string | null, alert: { title: string; text: string; at: Date }): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: `Area admin: ${alert.title.toLowerCase()}`,
    preheader: alert.text,
    greeting: name,
    title: alert.title,
    paragraphs: [`${alert.text}, ${LOGIN_TIME.format(alert.at)}.`, "Ti avvisiamo perché sei super admin. Se nessuno di voi l'ha deciso, un account admin potrebbe essere in mani sbagliate: togli subito il ruolo a quell'account e cambia la tua password."],
    cta: { label: "Apri il registro azioni", url: `${site}/admin/registro` },
    after: [`Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/**
 * Manutenzione da pianificare (docs/changelog/2026-10-30-admin-persone.md): per
 * ora la versione di PostgreSQL su Render vicina alla fine del supporto.
 */
export function adminMaintenanceEmail(name: string | null, notice: { title: string; paragraphs: string[]; url: string }): RenderedEmail {
  return renderEmail({
    kind: "account",
    subject: `Da pianificare: ${notice.title.charAt(0).toLowerCase()}${notice.title.slice(1)}`,
    preheader: notice.paragraphs[0] ?? notice.title,
    greeting: name,
    title: notice.title,
    paragraphs: notice.paragraphs,
    cta: { label: "Vedi il calendario", url: notice.url },
    after: ["Ti avvisiamo perché sei super admin. Arriva una volta al mese finché non è fatto."],
  });
}

/**
 * Verifica in due passaggi scelta da chi lavora sul sito
 * (docs/changelog/2026-12-11-attacchi-altri-siti.md): attivata, tolta o
 * azzerata con il codice via email. Chi non l'ha fatto lo vede subito.
 */
export function accountTwoFactorEmail(
  name: string | null,
  change: { event: "enabled" | "disabled" | "reset-by-email"; label: string; at: Date },
): RenderedEmail {
  const site = frontendUrl();
  const when = `**${change.label}**, ${LOGIN_TIME.format(change.at)}`;
  const title = change.event === "enabled" ? "Verifica in due passaggi attivata" : "Verifica in due passaggi tolta";
  return renderEmail({
    kind: "account",
    subject: title,
    preheader: `Da ${change.label}.`,
    greeting: name,
    title,
    paragraphs: [
      change.event === "enabled"
        ? `Hai attivato la verifica in due passaggi da ${when}. Da ora per entrare servirà anche il codice dell'app sul telefono.`
        : change.event === "disabled"
          ? `La verifica in due passaggi del tuo account è stata tolta da ${when}. Da ora per entrare basta la password.`
          : `Con il codice ricevuto per email è stata tolta la verifica in due passaggi, da ${when}. Se vuoi, riattivala dal tuo account con il telefono nuovo.`,
      "Se eri tu, non devi fare nulla.",
    ],
    cta: { label: "Non ero io: cambia la password", url: `${site}/password-dimenticata` },
    after: [`Cambiare la password chiude l'accesso su tutti i dispositivi. Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/** Telefono perso all'accesso: codice per entrare e togliere la verifica in due passaggi. */
export function accountTwoFactorCodeEmail(name: string | null, code: string, minutes: number): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: `${code} è il codice per entrare`,
    preheader: `Vale ${minutes} minuti.`,
    greeting: name,
    title: "Hai perso il telefono?",
    paragraphs: [
      `Scrivi questo codice per entrare senza l'app. Vale ${minutes} minuti. La verifica in due passaggi verrà tolta: potrai riattivarla con il telefono nuovo.`,
      `**${code}**`,
      "Se non l'hai chiesto tu, qualcuno conosce la tua password: cambiala subito.",
    ],
    cta: { label: "Cambia la password", url: `${site}/password-dimenticata` },
    after: [`Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/** Troppi codici sbagliati all'accesso: fermo per qualche minuto. */
export function accountCodeLockedEmail(name: string | null, minutes: number): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: "Troppi codici sbagliati per entrare nel tuo account",
    preheader: `Per sicurezza l'accesso è fermo per ${minutes} minuti.`,
    greeting: name,
    title: "Troppi codici sbagliati",
    paragraphs: [
      `Con il tuo account sono stati scritti più volte codici sbagliati della verifica in due passaggi. Per sicurezza l'accesso è fermo per ${minutes} minuti.`,
      "Chi ci prova conosce già la tua password: se non eri tu, cambiala subito.",
    ],
    cta: { label: "Cambia la password", url: `${site}/password-dimenticata` },
    after: [`Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/** Troppi codici sbagliati per l'area admin: accesso fermo per qualche minuto (§359). */
export function adminCodeLockedEmail(name: string | null, minutes: number): RenderedEmail {
  const site = frontendUrl();
  return renderEmail({
    kind: "account",
    subject: "Troppi codici sbagliati per l'area admin",
    preheader: `Per sicurezza l'accesso è fermo per ${minutes} minuti.`,
    greeting: name,
    title: "Troppi codici sbagliati",
    paragraphs: [
      `Con il tuo account sono stati scritti più volte codici sbagliati per entrare nell'area admin. Per sicurezza l'accesso è fermo per ${minutes} minuti.`,
      "Chi ci prova conosce già la tua password: se non eri tu, cambiala subito.",
    ],
    cta: { label: "Cambia la password", url: `${site}/password-dimenticata` },
    after: [`Per qualsiasi dubbio scrivici a ${EMAIL_BRAND.supportEmail}.`],
  });
}

export function accountDeletedEmail(name: string | null): RenderedEmail {
  return renderEmail({
    kind: "account",
    subject: "Il tuo account è stato eliminato",
    greeting: name,
    title: "Account eliminato",
    paragraphs: [
      "Come hai chiesto, abbiamo eliminato il tuo account e i tuoi dati personali. Le richieste e i lavori già fatti restano visibili alle altre persone coinvolte, con l'indicazione \"Account eliminato\".",
      "Ci dispiace vederti andare. Se un giorno vorrai tornare, potrai iscriverti di nuovo con lo stesso indirizzo.",
    ],
    after: [`Se non sei stato tu, scrivici subito a ${EMAIL_BRAND.supportEmail}.`],
  });
}

/** Profilo preparato da un operatore al telefono (docs/CHANGELOG.md §170). */
export function profileInviteEmail(name: string | null, businessName: string, url: string, days: number): RenderedEmail {
  return renderEmail({
    kind: "account",
    subject: `Il tuo profilo su ${EMAIL_BRAND.name} è pronto`,
    preheader: "Scegli la password e controlla i dati: poi il profilo comparirà nelle ricerche.",
    greeting: name,
    title: "Il tuo profilo è pronto",
    paragraphs: [
      `Come concordato al telefono, abbiamo preparato il profilo di **${businessName}**.`,
      "Apri il link, scegli la password e controlla i dati: il profilo comparirà nelle ricerche solo dopo che l'avrai salvato tu.",
    ],
    cta: { label: "Completa il tuo profilo", url },
    // Dati dettati al telefono e inseriti da noi: l'informativa arriva subito (GDPR art. 14, controllo pre-lancio 08/11, E4-07).
    secondaryLink: { label: "Come trattiamo i tuoi dati", url: `${frontendUrl()}/privacy` },
    after: [`Il link vale ${days} giorni.`, "I dati li ha inseriti un nostro operatore con quello che ci hai detto al telefono: se qualcosa non va, correggilo prima di salvare."],
  });
}
