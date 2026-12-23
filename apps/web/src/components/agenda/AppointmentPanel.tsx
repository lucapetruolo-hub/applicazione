"use client";

import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import Link from "next/link";
import { Check, Info, Navigation, Phone, Repeat, Truck, Video, X } from "lucide-react";
import {
  RECURRING_FREQUENCY_LABELS,
  capitalizeFirst,
  formatAppointmentDate,
  formatAppointmentTime,
  formatAppointmentTimeRange,
  formatBookingAddress,
  formatJobDays,
  jobDayOf,
  jobEndPlusOneDay,
  multiDayDates,
  addWorkDays,
  skippedDaysPhrase,
  MAX_JOB_DAYS,
  jobOccurrenceOn,
  navigateUrl,
  wallClockNow,
  wallClockToday,
  type ProfessionalBooking,
  type BookingExtraItem,
  type JobStage,
  currentStage,
  onTheWaySentToday,
  formatEurCents,
  MAX_PENDING_EXTRA_ITEMS,
} from "@professionisti/shared";
import { parseEuroToCents } from "@/components/CompleteJobModal";
import { PhotoPicker } from "@/components/PhotoPicker";
import { JobDayLogs } from "@/components/JobDayLogs";

const MAX_EXTRA_PHOTOS = 3;
import { agendaPayment } from "@/lib/agendaPayment";
import { CanceledInfo } from "@/components/CanceledInfo";
import { canceledInfoForProfessional } from "@/lib/canceledInfo";

const STATUS_PILL: Record<ProfessionalBooking["status"], { label: string; tone: string }> = {
  PENDING: { label: "Da confermare", tone: "brass" },
  CONFIRMED: { label: "Confermato", tone: "green" },
  COMPLETED: { label: "Terminato", tone: "teal" },
  CANCELED: { label: "Annullato", tone: "red" },
  NO_SHOW: { label: "Cliente assente", tone: "red" },
};

// "Aggiungi al lavoro": a che punto è ogni voce (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
// Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
const STAGE_STATUS: Record<JobStage["status"], { label: string; tone: string }> = {
  PENDING: { label: "Da fare", tone: "" },
  DONE: { label: "Aspetta il cliente", tone: "brass" },
  AWAITING_PAYMENT: { label: "Il cliente deve pagarla", tone: "brass" },
  PAID: { label: "Pagata", tone: "green" },
  CANCELED: { label: "Nel saldo", tone: "" },
};

const EXTRA_STATUS: Record<BookingExtraItem["status"], { label: string; tone: string }> = {
  PROPOSED: { label: "Aspetta il cliente", tone: "brass" },
  ACCEPTED: { label: "Accettata", tone: "green" },
  REJECTED: { label: "Non accettata", tone: "" },
  WITHDRAWN: { label: "Ritirata", tone: "" },
};

/**
 * Riquadro di un appuntamento (docs/CHANGELOG.md §288): pannello laterale su
 * computer, a tutto schermo su telefono. Solo quello che serve mentre si è
 * in giro (decisione dell'utente): chi, quando, dove, una riga sul
 * pagamento, Naviga / Sto arrivando / Chiama. Tutto il resto (voci del
 * preventivo, descrizione, foto) sta nella richiesta completa, a un tocco.
 */
export function AppointmentPanel({
  booking,
  onClose,
  onConfirm,
  onComplete,
  onCancel,
  onOnTheWay,
  onExtraDay,
  onInterrupt,
  onSkipDayAnswer,
  onProposeExtraItem,
  onWithdrawExtraItem,
  onStageDone,
  uploadExtraPhoto,
  onSaveNote,
  onSaveMeetingLink,
  onOpenMessages,
  isBusy,
}: {
  booking: ProfessionalBooking;
  onClose: () => void;
  onConfirm: () => void;
  onComplete: () => void;
  onCancel: () => void;
  onOnTheWay: () => Promise<void>;
  /** "Serve un giorno in più" dall'ultimo giorno del lavoro (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md). */
  onExtraDay?: (days: number) => Promise<void>;
  /** "Interrompi il lavoro" in un lavoro su più giorni già cominciato (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md). */
  onInterrupt?: () => void;
  /** "Un giorno non ci sei?" del cliente: sposta il giorno in fondo o serve (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md). */
  onSkipDayAnswer?: (accept: boolean) => Promise<void>;
  /** "Aggiungi al lavoro": voce con il prezzo, il cliente accetta o rifiuta (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md). */
  onProposeExtraItem?: (name: string, priceEurCents: number, photoUrls: string[]) => Promise<void>;
  onWithdrawExtraItem?: (itemId: string) => Promise<void>;
  /** "Tappa finita" (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
  onStageDone?: (stageId: string) => Promise<void>;
  /** Foto facoltative della voce (fino a 3), caricate come quelle di fine lavoro. */
  uploadExtraPhoto?: (file: File) => Promise<string>;
  onSaveNote: (note: string) => Promise<void>;
  onSaveMeetingLink: (link: string) => Promise<void>;
  onOpenMessages?: () => void;
  isBusy: boolean;
}) {
  const [noteDraft, setNoteDraft] = useState(booking.professionalNote ?? "");
  const [linkDraft, setLinkDraft] = useState(booking.meetingLink ?? "");
  const [savingNote, setSavingNote] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [sendingOnTheWay, setSendingOnTheWay] = useState(false);
  const [askingExtraDay, setAskingExtraDay] = useState(false);
  const [sendingExtraDay, setSendingExtraDay] = useState(false);
  const [answeringSkip, setAnsweringSkip] = useState(false);
  const [addingExtra, setAddingExtra] = useState(false);
  const [extraName, setExtraName] = useState("");
  const [extraPrice, setExtraPrice] = useState("");
  const [sendingExtra, setSendingExtra] = useState(false);
  const [withdrawingExtra, setWithdrawingExtra] = useState<string | null>(null);
  const [extraPhotos, setExtraPhotos] = useState<string[]>([]);
  const [uploadingExtraPhoto, setUploadingExtraPhoto] = useState(false);
  const [markingStage, setMarkingStage] = useState(false);
  async function addExtraPhotos(files: File[]) {
    if (!uploadExtraPhoto) return;
    const kept = files.slice(0, Math.max(0, MAX_EXTRA_PHOTOS - extraPhotos.length));
    await run(async () => {
      for (const file of kept) {
        const url = await uploadExtraPhoto(file);
        setExtraPhotos((prev) => [...prev, url].slice(0, MAX_EXTRA_PHOTOS));
      }
    }, setUploadingExtraPhoto);
  }
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  // Fuoco dentro, Tab chiuso nella finestra, Esc chiude, fuoco restituito alla chiusura (lib/useDialogFocus.ts).
  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(dialogRef, onClose);

  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [noteDraft]);

  // In testa il nome dell'account, sotto quello scritto nella richiesta se è
  // diverso, come nei "Dettagli cliente" (richiesta di Luca,
  // docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
  const recipient = [booking.recipientName, booking.recipientSurname].filter(Boolean).join(" ").trim();
  const name = booking.clientName || recipient || "Cliente";
  const sameName = (a: string, b: string) => a.toLocaleLowerCase("it-IT").replace(/\s+/g, " ").trim() === b.toLocaleLowerCase("it-IT").replace(/\s+/g, " ").trim();
  const otherRecipient = recipient && booking.clientName && !sameName(recipient, booking.clientName) ? recipient : null;
  const phone = booking.recipientPhone ?? booking.clientPhone;
  const address = formatBookingAddress(booking) ?? booking.address;
  const navigateTo = booking.street && booking.houseNumber ? `${booking.street} ${booking.houseNumber}, ${[booking.postalCode, booking.city].filter(Boolean).join(" ")}` : address;
  const online = booking.serviceMode === "ONLINE";
  const isOpen = booking.status === "PENDING" || booking.status === "CONFIRMED";
  // Anche un giorno in mezzo a un lavoro su più giorni (§310).
  // "Lavoro terminato" dal giorno del lavoro in poi (T11, docs/CHANGELOG.md §311).
  const startsLater = new Date(booking.scheduledAt).toISOString().slice(0, 10) > wallClockToday().toISOString().slice(0, 10);
  const isToday = jobOccurrenceOn(booking.scheduledAt, booking.scheduledEndAt, wallClockToday().toISOString().slice(0, 10), booking.skippedDays) !== null;
  // Chiuso con "Interrompi il lavoro" (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
  const pill = booking.status === "CONFIRMED" && booking.withdrawnAt ? { label: "Fermo", tone: "" } : booking.status === "COMPLETED" && booking.interruptedAt ? { label: "Interrotto", tone: "" } : STATUS_PILL[booking.status];
  const payment = agendaPayment(booking);
  const kindLabel = [online ? "Online" : booking.serviceMode === "HOME" ? "A domicilio" : null, booking.categoryLabel].filter(Boolean).join(" · ");

  async function run(action: () => Promise<void>, setBusy: (v: boolean) => void) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Non è andata, riprova.");
    } finally {
      setBusy(false);
    }
  }

  const jobDays = formatJobDays(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays);
  // "Giorno 2 di 4" e, l'ultimo giorno, "Serve un giorno in più" (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  const todayIso = wallClockToday().toISOString().slice(0, 10);
  const jobDay = booking.status === "CONFIRMED" ? jobDayOf(booking.scheduledAt, booking.scheduledEndAt, todayIso, booking.skippedDays) : null;
  const lastJobDay = new Date(new Date(booking.scheduledEndAt ?? booking.scheduledAt).getTime() - (booking.scheduledEndAt ? 1 : 0)).toISOString().slice(0, 10);
  const extraDayPending = booking.dateChange?.extraDay === true;
  // Dal primo giorno all'ultimo escluso si può interrompere; dal secondo non si annulla più.
  // Ci ha ripensato (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md): resta solo da scrivere la parte fatta.
  const withdrawn = booking.status === "CONFIRMED" && !!booking.withdrawnAt;
  const canInterrupt = Boolean(onInterrupt) && !withdrawn && !!jobDay && !jobDay.isLast;
  const canCancel = !withdrawn && !(jobDay && jobDay.day > 1);
  const interruptAsked = booking.status === "CONFIRMED" && !!booking.interruptRequestedAt;
  // "Servono altri giorni" in un giorno qualsiasi del lavoro, da 1 a 5
  // (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
  const jobDates = multiDayDates(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays);
  const canAskExtraDay =
    Boolean(onExtraDay) && !withdrawn && booking.status === "CONFIRMED" && !booking.recurring && !!booking.guidedRequestId && todayIso >= jobDates[0]! && todayIso <= lastJobDay && !booking.dateChange;
  const [extraDays, setExtraDays] = useState(1);
  const tooManyDays = jobDates.length + extraDays > MAX_JOB_DAYS;
  const longer = booking.scheduledEndAt ? addWorkDays(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays, extraDays) : null;
  const extraDayLabel = longer
    ? formatAppointmentDate(`${longer.lastDate}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" })
    : formatAppointmentDate(new Date(jobEndPlusOneDay(booking.scheduledAt, booking.scheduledEndAt).getTime() - 1), { weekday: "long", day: "numeric", month: "long" });
  // Giorni che si saltano allungando (sabato, domenica o festa, ognuno per conto suo).
  const newlySkipped = longer ? skippedDaysPhrase(longer.skipped.filter((date) => !(booking.skippedDays ?? []).includes(date))) : "";
  // Il cliente non c'è un giorno: dove finirebbe il lavoro spostandolo in fondo.
  const skipDay = booking.status === "CONFIRMED" ? (booking.skipDayRequestedFor ?? null) : null;
  const skipEnd = skipDay && booking.scheduledEndAt ? addWorkDays(booking.scheduledAt, booking.scheduledEndAt, [...(booking.skippedDays ?? []), skipDay], 1).lastDate : null;
  const dayLong = (date: string) => formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" });
  // "Aggiungi al lavoro" dal giorno del lavoro (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
  const extraItems = booking.extraItems ?? [];
  const canAddExtra = Boolean(onProposeExtraItem) && booking.status === "CONFIRMED" && !withdrawn && !startsLater;
  const pendingExtras = extraItems.filter((item) => item.status === "PROPOSED").length;
  const canceledInfo = booking.status === "CANCELED" ? canceledInfoForProfessional(booking, "Annullato") : null;
  // Tappe del pagamento: "Tappa finita" dal primo giorno, una alla volta, in ordine.
  const stages = booking.jobStages ?? [];
  const nextStage = currentStage(stages);
  const canMarkStage = Boolean(onStageDone) && booking.status === "CONFIRMED" && !startsLater && nextStage?.status === "PENDING";

  return (
    <>
      <div className="ag-scrim" onClick={onClose} aria-hidden />
      <aside ref={dialogRef} className="ag-sheet" role="dialog" aria-modal="true" aria-label={`Appuntamento con ${name}`}>
        <div className="ag-sheet-top">
          {/* Chi ha annullato, quando e perché (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md). */}
          <CanceledInfo info={canceledInfo}>
            <span className={`ag-pill ${pill.tone}`}>
              {pill.label}
              {canceledInfo ? <Info size={13} strokeWidth={2.25} aria-hidden /> : null}
            </span>
          </CanceledInfo>
          {kindLabel ? <span className="ag-pill">{kindLabel}</span> : null}
          {booking.recurring ? (
            // Lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md).
            <span className="ag-pill">
              <Repeat size={13} aria-hidden />
              {RECURRING_FREQUENCY_LABELS[booking.recurring.frequency]}
            </span>
          ) : null}
          <button ref={closeRef} type="button" className="ag-icon-btn" onClick={onClose} aria-label="Chiudi" data-autofocus>
            <X size={18} aria-hidden />
          </button>
        </div>
        <h2>{name}</h2>
        {otherRecipient ? (
          <p className="ag-muted" style={{ fontSize: 14, marginTop: 2 }}>
            Nome sulla richiesta: <strong style={{ color: "var(--ag-ink, inherit)" }}>{otherRecipient}</strong>
          </p>
        ) : null}
        {jobDays ? (
          // Lavoro su più giorni (docs/CHANGELOG.md §310).
          <p style={{ fontSize: 14.5, marginTop: 4 }}>
            {jobDays.charAt(0).toUpperCase()}
            {jobDays.slice(1)} · ogni giorno {formatAppointmentTimeRange(booking.scheduledAt, booking.scheduledEndAt)}
          </p>
        ) : null}
        {jobDay ? (
          <p className="ag-muted" style={{ fontSize: 14, marginTop: 2, fontWeight: 600 }} data-testid="job-day-of">
            Oggi: giorno {jobDay.day} di {jobDay.total}
          </p>
        ) : null}
        {jobDays ? null : (
          <p style={{ fontSize: 14.5, marginTop: 4 }}>
            {capitalizeFirst(formatAppointmentDate(booking.scheduledAt, { weekday: "long", day: "numeric", month: "long" }))} · {formatAppointmentTimeRange(booking.scheduledAt, booking.scheduledEndAt)}
          </p>
        )}
        {!online && address ? (
          <p className="ag-muted" style={{ fontSize: 14, marginTop: 4 }}>
            {address}
          </p>
        ) : null}

        {isOpen ? (
          <div className="ag-actions">
            {online ? (
              booking.meetingLink ? (
                <a className="ag-btn sm primary" href={booking.meetingLink} target="_blank" rel="noreferrer">
                  <Video size={16} aria-hidden /> Videochiamata
                </a>
              ) : null
            ) : navigateTo && !withdrawn ? (
              <a className="ag-btn sm primary" href={navigateUrl(navigateTo)} target="_blank" rel="noreferrer">
                <Navigation size={16} aria-hidden /> Naviga
              </a>
            ) : null}
            {booking.status === "CONFIRMED" && isToday && !online && !withdrawn ? (
              onTheWaySentToday(booking.onTheWayAt) ? (
                <span className="ag-btn sm done" aria-live="polite">
                  <Check size={16} aria-hidden /> Avvisato alle {formatAppointmentTime(wallClockNow(new Date(booking.onTheWayAt!)))}
                </span>
              ) : (
                <button type="button" className="ag-btn sm" disabled={sendingOnTheWay} onClick={() => run(onOnTheWay, setSendingOnTheWay)}>
                  <Truck size={16} aria-hidden /> {sendingOnTheWay ? "Invio..." : "Sto arrivando"}
                </button>
              )
            ) : null}
            {phone ? (
              <a className="ag-btn sm" href={`tel:${phone.replace(/\s+/g, "")}`}>
                <Phone size={16} aria-hidden /> Chiama
              </a>
            ) : null}
          </div>
        ) : null}

        {withdrawn ? (
          <div className="ag-sec" data-testid="withdrawn">
            <h3>Il cliente ci ha ripensato</h3>
            <p className="ag-muted" style={{ fontSize: 14 }}>
              Il lavoro si ferma: per legge può ripensarci nei primi 14 giorni. Premi &quot;Scrivi la parte fatta&quot; e indica quanto vale: ti paga quella.
            </p>
          </div>
        ) : null}

        <div className="ag-sec">
          <h3>Pagamento</h3>
          <div className={`ag-pay${payment.paid ? " paid" : ""}`}>
            {payment.rows.length > 0 ? (
              <dl>
                {payment.rows.map((row) => (
                  <div key={row.label} className={row.strong ? "strong" : undefined}>
                    <dt>
                      {row.done ? <Check size={14} aria-hidden /> : null}
                      {row.label}
                    </dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <p>{payment.note}</p>
          </div>
        </div>

        {online && isOpen ? (
          <div className="ag-sec">
            <h3>Link della videochiamata · lo vede il cliente</h3>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="ag-input"
                style={{ flex: 1 }}
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="https://meet.google.com/..."
                aria-label="Link della videochiamata"
              />
              {linkDraft !== (booking.meetingLink ?? "") ? (
                <button type="button" className="ag-btn sm" disabled={savingLink} onClick={() => run(() => onSaveMeetingLink(linkDraft), setSavingLink)}>
                  {savingLink ? "Salvo..." : "Salva"}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="ag-sec">
          <h3>Le tue note · solo per te</h3>
          <textarea
            ref={noteRef}
            className="ag-note"
            rows={2}
            maxLength={2000}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Es. portare il ricambio, citofono guasto"
            aria-label="Note personali"
          />
          {noteDraft !== (booking.professionalNote ?? "") ? (
            <button type="button" className="ag-btn sm" style={{ marginTop: 8 }} disabled={savingNote} onClick={() => run(() => onSaveNote(noteDraft), setSavingNote)}>
              {savingNote ? "Salvo..." : "Salva nota"}
            </button>
          ) : null}
        </div>

        {/* "Richiesta completa" e "Messaggi" due link uguali (docs/CHANGELOG.md
            §349): prima un pulsante con bordo e un link, due stili per due
            azioni dello stesso peso. */}
        {booking.guidedRequestId || onOpenMessages ? (
          <div className="ag-sec">
            <div className="ag-links">
              {booking.guidedRequestId ? (
                <Link className="ag-link" href={`/dashboard/richieste?open=${booking.guidedRequestId}`}>
                  Richiesta completa
                </Link>
              ) : null}
              {onOpenMessages ? (
                <button type="button" className="ag-link" onClick={onOpenMessages}>
                  Messaggi
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {!withdrawn && interruptAsked ? (
          <div className="ag-sec" data-testid="interrupt-requested">
            <h3>Il cliente chiede di interrompere</h3>
            {booking.interruptRequestNote ? <p style={{ fontSize: 14, marginBottom: 6 }}>«{booking.interruptRequestNote}»</p> : null}
            <p className="ag-muted" style={{ fontSize: 14, marginBottom: canInterrupt ? 10 : 0 }}>
              {canInterrupt
                ? "Se siete d'accordo, interrompi il lavoro e scrivi quanto vale quello fatto finora. Se serve, prima scrivigli."
                : "Oggi è l'ultimo giorno: chiudi con \"Lavoro terminato\" e scrivi quanto vale il lavoro fatto."}
            </p>
            {canInterrupt ? (
              <button type="button" className="ag-btn sm primary" disabled={isBusy} onClick={onInterrupt}>
                Interrompi il lavoro
              </button>
            ) : null}
          </div>
        ) : null}

        {skipDay ? (
          <div className="ag-sec" data-testid="skip-day-requested">
            <h3>Il cliente non c&apos;è {dayLong(skipDay)}</h3>
            {booking.skipDayRequestNote ? <p style={{ fontSize: 14, marginBottom: 6 }}>«{booking.skipDayRequestNote}»</p> : null}
            <p className="ag-muted" style={{ fontSize: 14, marginBottom: onSkipDayAnswer ? 10 : 0 }}>
              {skipEnd ? <>Spostando quel giorno in fondo il lavoro finisce <strong>{dayLong(skipEnd)}</strong>, stesso orario.</> : "Spostando quel giorno in fondo il lavoro finisce un giorno dopo, stesso orario."}
            </p>
            {onSkipDayAnswer ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="ag-btn sm primary" disabled={answeringSkip} onClick={() => run(() => onSkipDayAnswer(true), setAnsweringSkip)}>
                  {answeringSkip ? "Invio..." : "Va bene, sposto il giorno"}
                </button>
                <button type="button" className="ag-btn sm" disabled={answeringSkip} onClick={() => run(() => onSkipDayAnswer(false), setAnsweringSkip)}>
                  Mi serve quel giorno
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {extraDayPending ? (
          <div className="ag-sec" data-testid="extra-day-pending">
            <h3>Giorni in più</h3>
            <p className="ag-muted" style={{ fontSize: 14 }}>
              Hai chiesto al cliente di finire {formatAppointmentDate(new Date(new Date(booking.dateChange!.end ?? booking.dateChange!.start).getTime() - 1), { weekday: "long", day: "numeric", month: "long" })}: aspettiamo la sua risposta.
            </p>
          </div>
        ) : canAskExtraDay ? (
          <div className="ag-sec" data-testid="extra-day">
            {askingExtraDay ? (
              <>
                <h3 id={`extra-days-${booking.id}`}>Quanti giorni in più?</h3>
                <div className="slot-pills" role="radiogroup" aria-labelledby={`extra-days-${booking.id}`} style={{ marginBottom: 10 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={extraDays === n} className={`slot-pill${extraDays === n ? " is-on" : ""}`} onClick={() => setExtraDays(n)}>
                      {n === 1 ? "1 giorno" : `${n} giorni`}
                    </button>
                  ))}
                </div>
                {tooManyDays ? (
                  <p style={{ fontSize: 14, marginBottom: 10 }} data-testid="extra-days-too-many">
                    Un lavoro dura al massimo {MAX_JOB_DAYS} giorni: per continuare manda un nuovo preventivo dalla richiesta.
                  </p>
                ) : (
                  <p style={{ fontSize: 14, marginBottom: 10 }}>
                    Il lavoro finirebbe <strong>{extraDayLabel}</strong>, con lo stesso orario{newlySkipped ? `, ${newlySkipped}` : ""}. Chiediamo al cliente: finché non risponde resta com&apos;è.
                  </p>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="ag-btn sm primary" disabled={sendingExtraDay || tooManyDays} onClick={() => run(async () => { await onExtraDay!(extraDays); setAskingExtraDay(false); }, setSendingExtraDay)}>
                    {sendingExtraDay ? "Invio..." : "Chiedi al cliente"}
                  </button>
                  <button type="button" className="ag-btn sm" disabled={sendingExtraDay} onClick={() => setAskingExtraDay(false)}>
                    Non serve
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="ag-link" onClick={() => setAskingExtraDay(true)}>
                Servono altri giorni?
              </button>
            )}
          </div>
        ) : null}

        {(booking.dayLogs ?? []).length > 0 ? (
          <div className="ag-sec">
            <JobDayLogs logs={booking.dayLogs} scheduledAt={booking.scheduledAt} scheduledEndAt={booking.scheduledEndAt} skippedDays={booking.skippedDays} title="Il tuo diario · lo vede il cliente" headingClassName="ag-day-logs-title" />
          </div>
        ) : null}

        {stages.length > 0 ? (
          <div className="ag-sec" data-testid="job-stages">
            <h3>Pagamento a tappe</h3>
            <ul className="ag-extra-list">
              {stages.map((stage) => (
                <li key={stage.id} data-testid="job-stage">
                  <span className="ag-extra-name">
                    Tappa {stage.number} · {stage.percent}%
                  </span>
                  <span className="ag-extra-price">{formatEurCents(stage.amountEurCents)}</span>
                  <span className={`ag-pill ${STAGE_STATUS[stage.status].tone}`}>{STAGE_STATUS[stage.status].label}</span>
                </li>
              ))}
            </ul>
            {nextStage?.status === "PENDING" && nextStage.rejectNote ? (
              <p className="ag-muted" style={{ fontSize: 14, marginTop: 6 }}>
                Il cliente dice che la tappa {nextStage.number} non è ancora finita: &ldquo;{nextStage.rejectNote}&rdquo;
              </p>
            ) : null}
            {nextStage?.status === "DONE" ? (
              <p className="ag-muted" style={{ fontSize: 14, marginTop: 6 }}>
                Il cliente ha 48 ore per confermare la tappa {nextStage.number}: poi si paga da sola con la carta dell&apos;acconto.
              </p>
            ) : null}
            {canMarkStage && nextStage ? (
              <button
                type="button"
                className="ag-btn sm primary"
                style={{ marginTop: 8 }}
                disabled={markingStage}
                onClick={() => run(() => onStageDone!(nextStage.id), setMarkingStage)}
              >
                {markingStage ? "Avviso il cliente..." : `Tappa ${nextStage.number} finita`}
              </button>
            ) : null}
            <p className="ag-muted" style={{ fontSize: 13.5, marginTop: 8, marginBottom: 0 }}>
              Le tappe pagate restano bloccate fino alla fine del lavoro, come l&apos;acconto. Quelle non fatte finiscono nel saldo.
            </p>
          </div>
        ) : null}

        {canAddExtra || extraItems.length > 0 ? (
          <div className="ag-sec" data-testid="extra-items">
            {extraItems.length > 0 ? (
              <>
                <h3>Voci aggiunte al lavoro</h3>
                <ul className="ag-extra-list">
                  {extraItems.map((item) => (
                    <li key={item.id} data-testid="extra-item">
                      <span className="ag-extra-name">{item.name}</span>
                      <span className="ag-extra-price">{formatEurCents(item.priceEurCents)}</span>
                      <span className={`ag-pill ${EXTRA_STATUS[item.status].tone}`}>{EXTRA_STATUS[item.status].label}</span>
                      {item.photoUrls.length > 0 ? (
                        <span className="ag-extra-thumbs">
                          {item.photoUrls.map((url, index) => (
                            <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`Foto ${index + 1} di ${item.name}`}>
                              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura di Cloudinary, già piccola */}
                              <img src={url} alt="" width={40} height={40} />
                            </a>
                          ))}
                        </span>
                      ) : null}
                      {item.status === "PROPOSED" && onWithdrawExtraItem && booking.status === "CONFIRMED" ? (
                        <button
                          type="button"
                          className="ag-link"
                          disabled={withdrawingExtra === item.id}
                          onClick={() => run(() => onWithdrawExtraItem(item.id), (busy) => setWithdrawingExtra(busy ? item.id : null))}
                        >
                          Ritira
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {extraItems.some((item) => item.status === "ACCEPTED") && booking.status === "CONFIRMED" ? (
                  <p className="ag-muted" style={{ fontSize: 13.5, marginTop: 6, marginBottom: canAddExtra ? 10 : 0 }}>
                    Le voci accettate sono già scritte quando segni il lavoro come terminato.
                  </p>
                ) : null}
              </>
            ) : null}
            {canAddExtra ? (
              addingExtra ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const cents = parseEuroToCents(extraPrice);
                    if (!extraName.trim()) return setError("Scrivi cosa aggiungi al lavoro.");
                    if (!cents) return setError("Scrivi il prezzo della voce, in euro.");
                    void run(async () => {
                      await onProposeExtraItem!(extraName.trim(), cents, extraPhotos);
                      setExtraName("");
                      setExtraPrice("");
                      setExtraPhotos([]);
                      setAddingExtra(false);
                    }, setSendingExtra);
                  }}
                >
                  <h3>Aggiungi al lavoro</h3>
                  <div className="ag-extra-form">
                    <input
                      className="ag-input"
                      value={extraName}
                      onChange={(e) => setExtraName(e.target.value)}
                      placeholder="Es. stuccatura del soffitto"
                      aria-label="Cosa aggiungi al lavoro"
                      maxLength={120}
                    />
                    <div className="ag-extra-price-field">
                      <input
                        className="ag-input"
                        value={extraPrice}
                        onChange={(e) => setExtraPrice(e.target.value)}
                        inputMode="decimal"
                        placeholder="0"
                        aria-label="Prezzo in euro"
                      />
                      <span aria-hidden>€</span>
                    </div>
                  </div>
                  {uploadExtraPhoto ? (
                    <div className="ag-extra-photos">
                      {extraPhotos.map((url, index) => (
                        <span key={url} className="ag-extra-photo">
                          {/* eslint-disable-next-line @next/next/no-img-element -- anteprima di Cloudinary */}
                          <img src={url} alt={`Foto ${index + 1}`} width={56} height={56} />
                          <button type="button" aria-label={`Togli la foto ${index + 1}`} onClick={() => setExtraPhotos((prev) => prev.filter((u) => u !== url))}>
                            <X size={12} aria-hidden />
                          </button>
                        </span>
                      ))}
                      {extraPhotos.length < MAX_EXTRA_PHOTOS ? (
                        <PhotoPicker
                          accept="image/*"
                          disabled={uploadingExtraPhoto}
                          maxPhotos={MAX_EXTRA_PHOTOS - extraPhotos.length}
                          onFile={(file) => void addExtraPhotos([file])}
                          onFiles={(files) => void addExtraPhotos(files)}
                          className="ag-link"
                          label="Aggiungi una foto"
                        >
                          {uploadingExtraPhoto ? "Carico la foto..." : extraPhotos.length === 0 ? "Aggiungi una foto (facoltativa)" : "Un'altra foto"}
                        </PhotoPicker>
                      ) : null}
                    </div>
                  ) : null}
                  <p className="ag-muted" style={{ fontSize: 13.5, margin: "8px 0 10px" }}>
                    Lo chiediamo al cliente: se accetta, la voce entra nella cifra finale.
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="submit" className="ag-btn sm primary" disabled={sendingExtra || uploadingExtraPhoto}>
                      {sendingExtra ? "Invio..." : "Chiedi al cliente"}
                    </button>
                    <button type="button" className="ag-btn sm" disabled={sendingExtra} onClick={() => setAddingExtra(false)}>
                      Non serve
                    </button>
                  </div>
                </form>
              ) : pendingExtras >= MAX_PENDING_EXTRA_ITEMS ? (
                <p className="ag-muted" style={{ fontSize: 13.5 }}>Il cliente ha {MAX_PENDING_EXTRA_ITEMS} voci da guardare: aspetta che risponda.</p>
              ) : (
                <button type="button" className="ag-link" onClick={() => { setError(null); setAddingExtra(true); }}>
                  Aggiungi al lavoro
                </button>
              )
            ) : null}
          </div>
        ) : null}

        {error ? (
          <div className="ag-banner error" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>
            {error}
          </div>
        ) : null}

        {isOpen ? (
          <div className="ag-actions" style={{ marginTop: 20 }}>
            {booking.status === "PENDING" ? (
              <button type="button" className="ag-btn primary" disabled={isBusy} onClick={onConfirm}>
                Conferma
              </button>
            ) : startsLater && !withdrawn ? null : (
              <button type="button" className="ag-btn primary" disabled={isBusy} onClick={onComplete}>
                {withdrawn ? "Scrivi la parte fatta" : "Lavoro terminato"}
              </button>
            )}
            {canInterrupt && !interruptAsked ? (
              <button type="button" className="ag-btn" disabled={isBusy} onClick={onInterrupt}>
                Interrompi il lavoro
              </button>
            ) : null}
            {canCancel ? (
              <button type="button" className="ag-btn danger" disabled={isBusy} onClick={onCancel}>
                {booking.recurring && !booking.recurring.stoppedAt ? "Salta questa volta" : "Annulla"}
              </button>
            ) : null}
          </div>
        ) : null}
      </aside>
    </>
  );
}

