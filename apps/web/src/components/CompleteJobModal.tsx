"use client";

import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { X } from "lucide-react";
import {
  completionDeclaration,
  completionDeviation,
  finalFarBelowQuote,
  completionDeviationText,
  quotedWithAcceptedExtras,
  formatAppointmentDate,
  formatAppointmentTime,
  formatEurCents,
  formatJobDays,
  jobDayOf,
  jobDaysText,
  multiDayDates,
  wallClockToday,
  formatServicePriceRange,
  ONLINE_APP_FEE_PERCENT,
  onlineFeeWithVatEurCents,
  type CompleteBookingInput,
} from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { LearnMoreToggle } from "@/components/LearnMore";
import { MediaPreview } from "@/components/MediaPreview";
import { moveItem, usePhotoReorder } from "@/lib/usePhotoReorder";
import { UploadingDots } from "@/components/UploadingDots";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { ButtonWaitBar } from "@/components/WaitBar";
import { PhotoPicker } from "@/components/PhotoPicker";

const MAX_COMPLETION_PHOTOS = 5;
const MAX_DAY_PHOTOS = 3;
const MAX_NOTE_LENGTH = 1000;

const textareaStyle = {
  width: "100%",
  boxSizing: "border-box" as const,
  minHeight: 76,
  padding: 10,
  borderRadius: 10,
  border: `1px solid ${brand.bordoCampo}`,
  fontSize: 16,
  fontFamily: "inherit",
  color: brand.grafite,
  resize: "vertical" as const,
};

const smallInputStyle = {
  padding: 10,
  borderRadius: 10,
  border: `1px solid ${brand.bordoCampo}`,
  fontSize: 16,
  fontFamily: "inherit",
  color: brand.grafite,
};

type QuotedRow = { name: string; hint: string; price: string };
type ExtraRow = { name: string; price: string };

function formatRangeHint(priceMinEurCents: number | null, priceMaxEurCents: number | null): string {
  if (priceMinEurCents == null && priceMaxEurCents == null) return "Nel preventivo: su richiesta";
  return `Nel preventivo: ${formatServicePriceRange(priceMinEurCents, priceMaxEurCents)}`;
}

/** Prezzo unico nel preventivo: già scritto nella casella, il professionista lo cambia solo se serve. */
function fixedPrice(priceMinEurCents: number | null, priceMaxEurCents: number | null): string {
  if (priceMinEurCents == null || priceMinEurCents !== priceMaxEurCents) return "";
  return (priceMinEurCents / 100).toFixed(2).replace(".", ",").replace(",00", "");
}

export function parseEuroToCents(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const euros = Number(normalized);
  if (Number.isNaN(euros) || euros < 0) return null;
  return Math.round(euros * 100);
}

/** Riga "Cliente · Mestiere · giorno" in cima alla finestra, uguale da Agenda e da Richieste. */
export function completeJobSummary(clientName: string | null | undefined, jobName: string | null | undefined, scheduledAt: string, scheduledEndAt?: string | null, now: Date = new Date(), skipped?: string[]): string {
  const day = formatAppointmentDate(summaryDay(scheduledAt, scheduledEndAt, now, skipped), { weekday: "long", day: "numeric", month: "long" });
  return [clientName || "Cliente", jobName, day].filter(Boolean).join(" · ");
}

/**
 * Giorno da scrivere in cima alla finestra: in un lavoro su più giorni quello
 * di oggi (o l'ultimo, se si chiude dopo), non il primo
 * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
 */
function summaryDay(scheduledAt: string, scheduledEndAt: string | null | undefined, now: Date, skipped?: string[]): string {
  const dates = multiDayDates(scheduledAt, scheduledEndAt, skipped);
  if (dates.length < 2) return scheduledAt;
  const today = wallClockToday(now).toISOString().slice(0, 10);
  const day = dates.includes(today) ? today : today > dates.at(-1)! ? dates.at(-1)! : dates[0]!;
  return day === dates[0] ? scheduledAt : `${day}${scheduledAt.slice(10)}`;
}

/**
 * "Segnala lavoro terminato" (richiesta esplicita dell'utente): a
 * differenza di un semplice cambio di stato, raccoglie l'importo preciso
 * seguendo le voci del preventivo originale (mostrate con il range
 * preventivato come riferimento, ma con un prezzo esatto da inserire) più
 * eventuali voci aggiuntive non preventivate — stesso pattern overlay di
 * AcceptQuoteModal/BookingDetailPanel.
 */
export function CompleteJobModal({
  quotedItems,
  extraItems = [],
  jobName,
  jobSummary,
  paidOnline = false,
  paidOnlineEurCents = 0,
  days,
  onDayDone,
  interrupt = false,
  withdrawn = false,
  interruptRequestNote,
  onClose,
  onComplete,
  uploadPhoto,
}: {
  quotedItems: { name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
  /**
   * "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md):
   * le voci accettate dal cliente entrano già scritte e valgono come preventivate.
   */
  extraItems?: { name: string; priceEurCents: number; status: string }[];
  /** Nome del lavoro (es. "Idraulico"): già scritto nella voce quando il preventivo non ha voci (U2, §310). */
  jobName?: string | null;
  /** Di quale lavoro si tratta, es. "Ornella Bianchi · Idraulico · domenica 29 novembre" (docs/changelog/2026-11-30-lavoro-terminato-chiaro.md). */
  jobSummary?: string | null;
  /** Lavoro pagato tutto online: si dice quanto arriva tolta la trattenuta (collaudo F-06). */
  paidOnline?: boolean;
  /**
   * Quanto il cliente ha già pagato online (acconto): l'importo da scrivere è il
   * prezzo intero, l'acconto si toglie da solo (settima prova alla cieca, Luca sì il 22/12,
   * docs/changelog/2026-12-22-chiusura-lavoro-chiara.md).
   */
  paidOnlineEurCents?: number;
  /**
   * Date del lavoro: in un giorno prima dell'ultimo di un lavoro su più giorni
   * si chiede prima se è finito tutto o solo per oggi
   * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
   */
  days?: { start: string; end: string | null; skipped?: string[] };
  /** "No, solo per oggi": avvisa il cliente che si continua domani, con il diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md). */
  onDayDone?: (log: { note?: string; photoUrls: string[] }) => Promise<void>;
  /**
   * "Interrompi il lavoro" di un lavoro su più giorni già cominciato
   * (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md): niente
   * domanda, si scrive quanto vale il lavoro fatto e il motivo è obbligatorio.
   */
  interrupt?: boolean;
  /** Il cliente ci ha ripensato entro 14 giorni: si scrive la parte fatta (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). */
  withdrawn?: boolean;
  /** Cosa ha scritto il cliente chiedendo di interrompere, se l'ha chiesto. */
  interruptRequestNote?: string | null;
  onClose: () => void;
  onComplete: (input: CompleteBookingInput) => Promise<void>;
  /** Upload di una foto/video del lavoro terminato (richiesta esplicita dell'utente), restituisce l'URL. */
  uploadPhoto: (file: File) => Promise<string>;
}) {
  const { token } = useAuth();
  // Giorno a metà di un lavoro su più giorni: prima la domanda, poi la cifra.
  const [today] = useState(() => wallClockToday().toISOString().slice(0, 10));
  const jobDay = days ? jobDayOf(days.start, days.end, today, days.skipped) : null;
  const midJob = jobDay && !jobDay.isLast ? jobDay : null;
  const [step, setStep] = useState<"ask" | "form" | "dayLog" | "dayDone">(midJob && onDayDone && !interrupt ? "ask" : "form");
  const [dayDoneBusy, setDayDoneBusy] = useState(false);
  const [dayDoneError, setDayDoneError] = useState<string | null>(null);
  // Diario del giorno: una riga e fino a 3 foto, facoltative.
  const [dayNote, setDayNote] = useState("");
  const [dayPhotos, setDayPhotos] = useState<string[]>([]);
  const [dayPhotoBusy, setDayPhotoBusy] = useState(false);
  async function addDayPhotos(files: File[]) {
    const kept = files.slice(0, Math.max(0, MAX_DAY_PHOTOS - dayPhotos.length));
    setDayDoneError(null);
    setDayPhotoBusy(true);
    try {
      for (const file of kept) {
        const url = await uploadPhoto(file);
        setDayPhotos((prev) => [...prev, url].slice(0, MAX_DAY_PHOTOS));
      }
    } catch (err) {
      setDayDoneError(err instanceof Error ? err.message : "Errore durante il caricamento della foto.");
    } finally {
      setDayPhotoBusy(false);
    }
  }
  const nextTime = days ? formatAppointmentTime(days.start) : null;
  const freedDays = midJob ? jobDaysText(midJob.daysAfter) : null;
  const jobDaysLine = days ? formatJobDays(days.start, days.end, days.skipped) : null;
  const acceptedExtras = extraItems.filter((item) => item.status === "ACCEPTED");
  // Con il preventivo le voci accettate diventano righe come quelle preventivate.
  const comparedItems = quotedWithAcceptedExtras(quotedItems, extraItems);
  const [quotedRows, setQuotedRows] = useState<QuotedRow[]>(
    quotedItems.length > 0
      ? comparedItems.map((item, index) => ({
          name: item.name,
          hint: index >= quotedItems.length ? `Aggiunta durante il lavoro: accettata dal cliente a ${formatServicePriceRange(item.priceMinEurCents, item.priceMaxEurCents)}` : formatRangeHint(item.priceMinEurCents, item.priceMaxEurCents),
          price: fixedPrice(item.priceMinEurCents, item.priceMaxEurCents),
        }))
      : [],
  );
  const [extraRows, setExtraRows] = useState<ExtraRow[]>(
    quotedItems.length === 0
      ? [{ name: jobName ?? "", price: "" }, ...acceptedExtras.map((item) => ({ name: item.name, price: fixedPrice(item.priceEurCents, item.priceEurCents) }))]
      : [],
  );
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  // Ordine delle foto: si trascinano col dito, col mouse o con le frecce
  // (richiesta di Luca del 18/11, docs/changelog/2026-11-18-luci-ia-solo-con-ia.md).
  const {
    containerRef: photoReorderRef,
    itemProps: photoReorderItemProps,
    announcement: photoReorderAnnouncement,
  } = usePhotoReorder({
    count: photoUrls.length,
    move: (from, to) => setPhotoUrls((prev) => moveItem(prev, from, to)),
    label: (index) => `Foto ${index + 1}`,
  });
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Riga grigia (non un errore) quando si scelgono più file dei posti liberi.
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Casella da correggere: in rosso e con il cursore dentro (T8 del test dei compiti, docs/CHANGELOG.md §311).
  const [invalidField, setInvalidField] = useState<string | null>(null);
  function fail(message: string, field: string | null) {
    setError(message);
    setInvalidField(field);
    if (field) requestAnimationFrame(() => document.getElementById(field)?.focus());
  }
  const fieldStyle = (field: string, base: React.CSSProperties): React.CSSProperties =>
    invalidField === field ? { ...base, borderColor: brand.urgenza, boxShadow: `0 0 0 1px ${brand.urgenza}` } : base;
  const [isSaving, setIsSaving] = useState(false);
  const [note, setNote] = useState("");
  // Note e foto chiuse all'inizio: si vedono subito solo le cifre (Luca, 30/11,
  // docs/changelog/2026-11-30-lavoro-terminato-chiaro.md).
  const [showExtras, setShowExtras] = useState(false);
  const [changeReason, setChangeReason] = useState("");
  // Dichiarazione sull'importo (DAC7, docs/CHANGELOG.md §246-§247): si
  // accetta premendo "Conferma", il testo completo è dietro "Scopri di più".
  // Il testo dipende dal tipo fiscale del professionista: `undefined` finché
  // non è caricato; se il caricamento fallisce si usa il testo valido per
  // tutti (il server rifiuta comunque una versione diversa dalla sua).
  const [entityType, setEntityType] = useState<"PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR" | "BUSINESS" | null | undefined>(undefined);
  const [declarationOpen, setDeclarationOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    apiClient
      .myFiscalProfile(token)
      .then((profile) => !cancelled && setEntityType(profile?.entityType ?? null))
      .catch(() => !cancelled && setEntityType(null));
    return () => {
      cancelled = true;
    };
  }, [token]);
  const declaration = entityType === undefined ? null : completionDeclaration(entityType);

  // Fuoco dentro, Tab chiuso nella finestra, Esc chiude, fuoco restituito alla chiusura (lib/useDialogFocus.ts).
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  function updateQuotedPrice(index: number, price: string) {
    setQuotedRows((prev) => prev.map((row, i) => (i === index ? { ...row, price } : row)));
  }

  function updateExtraRow(index: number, field: "name" | "price", value: string) {
    setExtraRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  function removeExtraRow(index: number) {
    setExtraRows((prev) => prev.filter((_, i) => i !== index));
  }

  // Più foto o video scelti insieme, fino al massimo (richiesta di Luca del 18/11,
  // docs/changelog/2026-11-18-luci-ia-solo-con-ia.md): uno alla volta, nell'ordine scelto.
  async function handlePhotoChange(picked: File[]) {
    if (picked.length === 0) return;
    const kept = picked.slice(0, Math.max(0, MAX_COMPLETION_PHOTOS - photoUrls.length));
    setPhotoNotice(
      picked.length > kept.length
        ? `Si possono aggiungere fino a ${MAX_COMPLETION_PHOTOS} foto o video: ne abbiamo ${kept.length === 1 ? "aggiunto 1" : `aggiunti ${kept.length}`}.`
        : null,
    );

    setPhotoError(null);
    setIsUploadingPhoto(true);
    try {
      for (const file of kept) {
        const imageUrl = await uploadPhoto(file);
        setPhotoUrls((prev) => [...prev, imageUrl].slice(0, MAX_COMPLETION_PHOTOS));
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Errore durante il caricamento della foto.");
    } finally {
      setIsUploadingPhoto(false);
    }
  }


  function removePhoto(url: string) {
    setPhotoUrls((prev) => prev.filter((u) => u !== url));
  }

  const parsedQuoted = quotedRows.map((row) => ({ name: row.name, cents: parseEuroToCents(row.price) }));
  const parsedExtra = extraRows
    .filter((row) => row.name.trim() || row.price.trim())
    .map((row) => ({ name: row.name.trim(), cents: parseEuroToCents(row.price) }));
  // Riepilogo: le voci del preventivo e quelle aggiunte con un nome.
  const summaryRows = [...parsedQuoted, ...parsedExtra.filter((row) => row.name)];
  const totalEurCents = [...parsedQuoted, ...parsedExtra].reduce((sum, row) => sum + (row.cents ?? 0), 0);
  // Caselle ancora vuote: il pulsante e la dichiarazione non mostrano una cifra a metà, che sembrava
  // pronta da confermare (prova alla cieca del 22/12, docs/changelog/2026-12-22-importo-sbagliato.md).
  const amountsMissing = parsedQuoted.some((row) => row.cents === null);
  // Voci aggiunte o totale fuori dal preventivo: motivo obbligatorio
  // (docs/CHANGELOG.md §163). Calcolato solo quando tutti gli importi del
  // preventivo sono compilati, per non chiederlo a metà inserimento.
  const deviation = parsedQuoted.every((row) => row.cents !== null)
    ? completionDeviation(
        comparedItems,
        [...parsedQuoted, ...parsedExtra].filter((row) => row.name && row.cents !== null).map((row) => ({ name: row.name, priceEurCents: row.cents as number })),
      )
    : null;
  const needsReason = Boolean(deviation?.needsReason);
  // Interrotto: il motivo serve sempre, anche dentro il preventivo.
  const reasonRequired = interrupt || needsReason;
  // "Sei sicuro?" sotto la metà del minimo del preventivo: al primo "Conferma" si chiede,
  // al secondo si invia. Se l'importo cambia si richiede (Luca sì il 22/12,
  // docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md).
  const farBelow = Boolean(deviation) && finalFarBelowQuote(totalEurCents, deviation?.quoteMinEurCents);
  const [lowAskedFor, setLowAskedFor] = useState<number | null>(null);
  const lowAsked = farBelow && lowAskedFor === totalEurCents;

  async function handleSubmit() {
    setError(null);
    setInvalidField(null);

    const badQuoted = quotedRows.findIndex((row) => parseEuroToCents(row.price) === null);
    if (badQuoted >= 0) {
      fail(`Scrivi l'importo di "${quotedRows[badQuoted]!.name}".`, `complete-q-${badQuoted}`);
      return;
    }
    const badExtraName = extraRows.findIndex((row) => !row.name.trim() && row.price.trim());
    if (badExtraName >= 0) {
      fail("Scrivi il nome della voce, o toglila.", `complete-x-${badExtraName}-name`);
      return;
    }
    const badExtraPrice = extraRows.findIndex((row) => row.name.trim() && parseEuroToCents(row.price) === null);
    if (badExtraPrice >= 0) {
      fail(`Scrivi l'importo di "${extraRows[badExtraPrice]!.name.trim()}".`, `complete-x-${badExtraPrice}-price`);
      return;
    }

    const items = [...parsedQuoted, ...parsedExtra]
      .filter((row) => row.cents !== null)
      .map((row) => ({ name: row.name, priceEurCents: row.cents as number }));

    if (items.length === 0) {
      fail("Aggiungi almeno una voce con il suo importo.", extraRows.length > 0 ? "complete-x-0-name" : null);
      return;
    }
    if (interrupt && !changeReason.trim()) {
      fail(withdrawn ? "Scrivi cosa hai fatto finora: lo legge il cliente." : "Scrivi perché il lavoro si ferma: lo legge il cliente.", "complete-reason");
      return;
    }
    if (needsReason && !changeReason.trim()) {
      fail("Spiega il motivo delle differenze rispetto al preventivo.", "complete-reason");
      return;
    }
    if (!declaration) return;
    if (farBelow && !lowAsked) {
      setLowAskedFor(totalEurCents);
      return;
    }

    setIsSaving(true);
    try {
      await onComplete({
        items,
        photoUrls,
        note: note.trim() || undefined,
        changeReason: reasonRequired ? changeReason.trim() : undefined,
        ...(interrupt ? { interrupted: true } : {}),
        declarationVersion: declaration.version,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDayDone() {
    if (!onDayDone) return;
    setDayDoneError(null);
    setDayDoneBusy(true);
    try {
      await onDayDone({ note: dayNote.trim() || undefined, photoUrls: dayPhotos });
      setStep("dayDone");
    } catch (err) {
      setDayDoneError(err instanceof Error ? err.message : "Non è andata, riprova.");
    } finally {
      setDayDoneBusy(false);
    }
  }

  const capitalized = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

  return (
    <div
      role="presentation"
      onClick={closeOnBackdrop(onClose)}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(20,24,30,0.55)",
        display: "flex",
        // `alignItems: "flex-start"` (non "center"): con contenuto più alto
        // del viewport un contenitore centrato rende irraggiungibile la
        // parte superiore anche scorrendo — stesso bug reale già corretto
        // altrove per lo stesso pattern (CLAUDE.md §35), qui rilevante
        // perché la sezione foto aggiunge altezza al modulo.
        alignItems: "flex-start",
        justifyContent: "center",
        zIndex: 1000,
        padding: 16,
        overflowY: "auto",
      }}
    >
      <YStack
        ref={dialogRef as never} role="dialog"
        aria-modal
        aria-label={step === "ask" ? "Hai finito tutto il lavoro?" : step === "dayDone" ? "A domani" : withdrawn ? "Scrivi la parte fatta" : interrupt ? "Interrompi il lavoro" : "Segnala lavoro terminato"}
        width="100%"
        maxWidth={520}
        backgroundColor={brand.calce}
        borderRadius="3"
        borderWidth={1}
        borderColor={brand.filetto}
        padding="5"
        gap="4"
        marginVertical="6"
      >
        {step === "ask" && midJob ? (
          // Giorno a metà di un lavoro su più giorni: finito tutto o solo per oggi?
          // (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md)
          <>
            <YStack gap="1">
              <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                Hai finito tutto il lavoro?
              </Text>
              {jobSummary ? (
                <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                  {jobSummary}
                </Text>
              ) : null}
              <Text fontSize={16} color={brand.grafite70} data-testid="complete-job-day">
                {jobDaysLine ? `${capitalized(jobDaysLine)}: oggi è il giorno ${midJob.day} di ${midJob.total}.` : `Oggi è il giorno ${midJob.day} di ${midJob.total}.`}
              </Text>
            </YStack>
            <YStack gap="3">
              <YStack gap="1">
                <Button variant="primary" size="3" height={48} onPress={() => setStep("form")} disabled={dayDoneBusy}>
                  Sì, è tutto finito
                </Button>
                <Text fontSize={13} color={brand.grafite70}>
                  Scrivi quanto ti paga il cliente. {capitalized(freedDays ?? "")} si liberano in agenda e lo diciamo al cliente.
                </Text>
              </YStack>
              <YStack gap="1">
                <Button variant="secondary" size="3" height={48} onPress={() => setStep("dayLog")} disabled={dayDoneBusy}>
                  No, solo per oggi
                </Button>
                <Text fontSize={13} color={brand.grafite70}>
                  Il lavoro resta com&apos;è. Diciamo al cliente che domani si continua{nextTime ? ` alle ${nextTime}` : ""}.
                </Text>
              </YStack>
            </YStack>
            {dayDoneError ? (
              <div role="alert">
                <Text color={brand.urgenza} fontSize={16}>
                  {dayDoneError}
                </Text>
              </div>
            ) : null}
            <Button variant="ghost" size="3" height={44} alignSelf="flex-start" onPress={onClose} disabled={dayDoneBusy}>
              Torna indietro
            </Button>
          </>
        ) : step === "dayLog" ? (
          <>
            <YStack gap="1">
              <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                Cosa hai fatto oggi?
              </Text>
              <Text fontSize={16} color={brand.grafite70}>
                Facoltativo: una riga e qualche foto per il cliente. Restano nel diario del lavoro, utili se poi serve dimostrare cosa è stato fatto.
              </Text>
            </YStack>
            <textarea
              value={dayNote}
              onChange={(e) => setDayNote(e.target.value.slice(0, 300))}
              placeholder="Es. stuccate le pareti della camera"
              aria-label="Cosa hai fatto oggi"
              style={textareaStyle}
            />
            <XStack gap="2" flexWrap="wrap" alignItems="center" data-testid="day-log-photos">
              {dayPhotos.map((url, index) => (
                <YStack key={url} width={64} height={64} borderRadius="3" overflow="hidden" borderWidth={1} borderColor={brand.filetto} position="relative">
                  <MediaPreview url={url} />
                  <button
                    type="button"
                    aria-label={`Togli la foto ${index + 1}`}
                    onClick={() => setDayPhotos((prev) => prev.filter((u) => u !== url))}
                    style={{ position: "absolute", top: 2, right: 2, width: 22, height: 22, borderRadius: 999, border: 0, background: brand.grafite, color: "#fff", cursor: "pointer", display: "grid", placeItems: "center" }}
                  >
                    <X size={12} aria-hidden />
                  </button>
                </YStack>
              ))}
              {dayPhotos.length < MAX_DAY_PHOTOS ? (
                <PhotoPicker
                  accept="image/*"
                  disabled={dayPhotoBusy}
                  maxPhotos={MAX_DAY_PHOTOS - dayPhotos.length}
                  onFile={(file) => void addDayPhotos([file])}
                  onFiles={(files) => void addDayPhotos(files)}
                  trigger={(open) => (
                    <YStack
                      width={64}
                      height={64}
                      borderRadius="3"
                      borderWidth={1}
                      borderColor={brand.filetto}
                      borderStyle="dashed"
                      alignItems="center"
                      justifyContent="center"
                      cursor="pointer"
                      opacity={dayPhotoBusy ? 0.6 : 1}
                      onPress={open}
                      role="button"
                      aria-label="Aggiungi una foto di oggi"
                    >
                      {dayPhotoBusy ? <UploadingDots dotSize={6} /> : <Text fontSize="6" color={brand.grafite70}>+</Text>}
                    </YStack>
                  )}
                />
              ) : null}
            </XStack>
            {dayDoneError ? (
              <div role="alert">
                <Text color={brand.urgenza} fontSize={16}>
                  {dayDoneError}
                </Text>
              </div>
            ) : null}
            <XStack gap="3" flexWrap="wrap" alignItems="center">
              <Button variant="primary" size="3" height={48} onPress={() => void handleDayDone()} disabled={dayDoneBusy || dayPhotoBusy}>
                {dayNote.trim() || dayPhotos.length > 0 ? "Manda al cliente" : "Avvisa il cliente"}
                {dayDoneBusy ? <ButtonWaitBar label="Un attimo…" /> : null}
              </Button>
              <Button variant="ghost" size="3" height={44} onPress={() => setStep("ask")} disabled={dayDoneBusy}>
                Indietro
              </Button>
            </XStack>
            <Text fontSize={13} color={brand.grafite70}>
              Diciamo al cliente che domani si continua{nextTime ? ` alle ${nextTime}` : ""}.
            </Text>
          </>
        ) : step === "dayDone" ? (
          <>
            <YStack gap="1" role="status">
              <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                A domani
              </Text>
              <Text fontSize={16} color={brand.grafite70}>
                Abbiamo avvisato il cliente: domani si continua{nextTime ? ` alle ${nextTime}` : ""}. Il lavoro resta in agenda fino all&apos;ultimo giorno.
              </Text>
            </YStack>
            <Button variant="primary" size="3" height={44} alignSelf="flex-start" onPress={onClose}>
              Chiudi
            </Button>
          </>
        ) : (
        <>
        {/* Di quale lavoro si tratta e cosa succede dopo: prima la finestra
            diceva solo "Scrivi l'importo finale di ogni voce"
            (docs/changelog/2026-11-30-lavoro-terminato-chiaro.md). */}
        <YStack gap="1">
          <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
            {withdrawn ? "Scrivi la parte fatta" : interrupt ? "Interrompi il lavoro" : "Lavoro terminato"}
          </Text>
          {jobSummary ? (
            <Text fontSize={16} fontWeight="600" color={brand.grafite}>
              {jobSummary}
            </Text>
          ) : null}
          <Text fontSize={16} color={brand.grafite70}>
            {withdrawn
              ? "Il cliente ci ha ripensato e paga solo la parte già fatta, materiale già usato compreso. Scrivi quanto vale, mai più del preventivo. Se non avevi iniziato scrivi 0. Se avevi già finito scrivi il prezzo di tutto il lavoro."
              : interrupt
              ? "Scrivi quanto vale il lavoro fatto finora, voce per voce. Anche 0 se non è dovuto nulla."
              : "Scrivi quanto ti paga il cliente per ogni voce. Dopo gli chiediamo una recensione."}
          </Text>
          {interrupt && interruptRequestNote ? (
            <Text fontSize={13} color={brand.grafite70} data-testid="complete-interrupt-note">
              Il cliente ha scritto: «{interruptRequestNote}»
            </Text>
          ) : null}
          {freedDays ? (
            <Text fontSize={13} color={brand.grafite70} data-testid="complete-freed-days">
              {interrupt ? `Il lavoro si ferma oggi: ${freedDays} si liberano in agenda.` : `Il lavoro finisce oggi: ${freedDays} si liberano in agenda.`}
            </Text>
          ) : null}
        </YStack>

        {paidOnlineEurCents > 0 ? (
          <Text fontSize={13} color={brand.grafite70} data-testid="complete-deposit-included">
            Scrivi il prezzo intero di ogni voce: i {formatEurCents(paidOnlineEurCents)} che il cliente ha già pagato online si tolgono da soli.
          </Text>
        ) : null}
        <YStack gap="3">
          {quotedRows.map((row, index) => (
            <YStack key={index} gap="1">
              <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                {row.name}
              </Text>
              {/* Preventivo sopra e casella sotto, per tutte le voci: con "flexWrap" una scritta lunga
                  mandava a capo solo alcune caselle e da telefono sembravano in disordine
                  (Luca sì il 22/12, docs/changelog/2026-12-22-caselle-in-fila.md). */}
              <YStack gap="1">
                <Text fontSize={13} color={brand.grafite70}>
                  {row.hint}
                </Text>
                <XStack alignItems="center" gap="1" data-testid="complete-price-row">
                  <Text fontSize={13} color={brand.grafite70}>
                    Ti paga (€) *
                  </Text>
                  <input aria-label={`Importo di ${row.name} in euro`}
                    id={`complete-q-${index}`}
                    aria-invalid={invalidField === `complete-q-${index}` || undefined}
                    value={row.price}
                    onChange={(e) => updateQuotedPrice(index, e.target.value)}
                    inputMode="decimal"
                    style={fieldStyle(`complete-q-${index}`, { ...smallInputStyle, width: 90 })}
                  />
                </XStack>
              </YStack>
            </YStack>
          ))}

          {extraRows.length > 0 ? (
            <YStack gap="2">
              <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                {/* "Altre" solo se ci sono anche le voci del preventivo (T8, §311). */}
                {quotedRows.length > 0 ? "Altre voci" : "Voci"}
              </Text>
              {extraRows.map((row, index) => (
                <XStack key={index} gap="2" alignItems="center" flexWrap="wrap">
                  <input aria-label="Descrizione della voce"
                    id={`complete-x-${index}-name`}
                    aria-invalid={invalidField === `complete-x-${index}-name` || undefined}
                    value={row.name}
                    onChange={(e) => updateExtraRow(index, "name", e.target.value)}
                    placeholder="Es. Materiale extra"
                    style={fieldStyle(`complete-x-${index}-name`, { ...smallInputStyle, flex: 1, minWidth: 140 })}
                  />
                  <input aria-label="Importo in euro"
                    id={`complete-x-${index}-price`}
                    aria-invalid={invalidField === `complete-x-${index}-price` || undefined}
                    value={row.price}
                    onChange={(e) => updateExtraRow(index, "price", e.target.value)}
                    placeholder="€"
                    inputMode="decimal"
                    style={fieldStyle(`complete-x-${index}-price`, { ...smallInputStyle, width: 90 })}
                  />
                  <XStack
                    width={36}
                    height={36}
                    alignItems="center"
                    justifyContent="center"
                    borderWidth={1}
                    borderColor={brand.filetto}
                    borderRadius="2"
                    cursor="pointer"
                    onPress={() => removeExtraRow(index)}
                    role="button"
                    aria-label="Rimuovi voce"
                  >
                    <X size={16} strokeWidth={1.5} color={brand.grafite70} />
                  </XStack>
                </XStack>
              ))}
            </YStack>
          ) : null}

          {withdrawn && quotedRows.length > 0 ? null : (
            <Button
              variant="ghost"
              size="2"
              height={36}
              alignSelf="flex-start"
              onPress={() => setExtraRows((prev) => [...prev, { name: "", price: "" }])}
            >
              + Aggiungi voce
            </Button>
          )}
        </YStack>

        {/* Voce per voce sopra il totale (richiesta di Luca del 30/11): con una
            voce sola sarebbe la stessa cifra due volte, quindi solo da due voci. */}
        {summaryRows.length > 1 ? (
          <YStack gap="1" paddingTop="2" borderTopWidth={1} borderTopColor={brand.filetto}>
            {summaryRows.map((row, index) => (
              <XStack key={index} justifyContent="space-between" gap="3">
                <Text fontSize={16} color={brand.grafite70} flexShrink={1}>
                  {row.name}
                </Text>
                <Text fontSize={16} color={row.cents === null ? brand.grafite70 : brand.grafite}>
                  {row.cents === null ? "da scrivere" : formatEurCents(row.cents)}
                </Text>
              </XStack>
            ))}
          </YStack>
        ) : null}
        <XStack
          justifyContent="space-between"
          alignItems="center"
          paddingTop="2"
          borderTopWidth={summaryRows.length > 1 ? 0 : 1}
          borderTopColor={brand.filetto}
        >
          <Text fontWeight="700" color={brand.grafite}>
            Totale
          </Text>
          <Text fontWeight="800" fontSize="5" color={amountsMissing ? brand.grafite70 : brand.cianografiaScuro} data-testid="complete-total">
            {amountsMissing ? `${formatEurCents(totalEurCents)} finora` : formatEurCents(totalEurCents)}
          </Text>
        </XStack>

        {interrupt ? (
          <YStack gap="1">
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              {withdrawn ? "Cosa hai fatto finora? *" : "Perché il lavoro si ferma? *"}
            </Text>
            <Text fontSize={13} color={brand.grafite70}>
              Lo legge il cliente, insieme all&apos;importo. Se ha pagato un acconto online, quello in più gli torna da solo.
            </Text>
            <textarea
              id="complete-reason"
              value={changeReason}
              onChange={(e) => {
                setChangeReason(e.target.value.slice(0, MAX_NOTE_LENGTH));
                // Scritto il motivo, l'errore sotto non serve più.
                if (invalidField === "complete-reason") {
                  setError(null);
                  setInvalidField(null);
                }
              }}
              placeholder={withdrawn ? "Es. tolta la carta da parati e stuccate due pareti su quattro" : "Es. d'accordo con il cliente ci fermiamo dopo la prima stanza"}
              aria-label={withdrawn ? "Cosa hai fatto finora" : "Perché il lavoro si ferma"}
              aria-invalid={invalidField === "complete-reason" || undefined}
              style={fieldStyle("complete-reason", textareaStyle)}
            />
          </YStack>
        ) : needsReason && deviation ? (
          <YStack gap="1" padding="3" borderRadius="3" backgroundColor={brand.urgenzaVelo}>
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              {completionDeviationText(deviation)}: spiega il motivo *
            </Text>
            <Text fontSize={13} color={brand.grafite70}>
              Preventivo: {formatServicePriceRange(deviation.quoteMinEurCents, deviation.quoteMaxEurCents)}. Lo legge anche il cliente.
            </Text>
            <textarea
              id="complete-reason"
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value.slice(0, MAX_NOTE_LENGTH))}
              placeholder="Es. il tubo era da sostituire per intero, non solo il raccordo"
              aria-label="Motivo delle differenze dal preventivo"
              style={textareaStyle}
            />
          </YStack>
        ) : null}

        {showExtras ? (
          <>
            <YStack gap="1">
              <Text fontSize={13} color={brand.grafite70}>
                Note sul lavoro svolto (opzionale)
              </Text>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE_LENGTH))}
                placeholder="Es. consigliato un controllo tra 6 mesi"
                aria-label="Note sul lavoro svolto"
                style={textareaStyle}
              />
            </YStack>

            {/* Foto/video del lavoro terminato (richiesta esplicita
                dell'utente), distinte dalle foto della recensione. */}
            <YStack gap="1">
              <Text fontSize={13} color={brand.grafite70}>
                Foto o video del lavoro svolto (opzionale, fino a {MAX_COMPLETION_PHOTOS})
              </Text>
              <div ref={photoReorderRef} className="portfolio-thumbs">
                {photoUrls.map((url, index) => (
                  <div
                    key={url}
                    className={photoUrls.length > 1 ? "portfolio-thumb portfolio-thumb-mini reorder-item" : "portfolio-thumb portfolio-thumb-mini"}
                    {...(photoUrls.length > 1 ? photoReorderItemProps(index) : {})}
                  >
                    <MediaPreview url={url} />
                    <YStack
                      position="absolute"
                      top={2}
                      right={2}
                      width={18}
                      height={18}
                      borderRadius={9}
                      backgroundColor="rgba(20,24,30,0.7)"
                      alignItems="center"
                      justifyContent="center"
                      cursor="pointer"
                      onPress={() => removePhoto(url)}
                      role="button"
                      aria-label="Rimuovi foto"
                    >
                      <X size={11} strokeWidth={2} color="white" />
                    </YStack>
                  </div>
                ))}
                {photoUrls.length < MAX_COMPLETION_PHOTOS ? (
                  <PhotoPicker
                    accept="image/*,video/*"
                    allowVideo
                    videoHint="Massimo 1 minuto"
                    disabled={isUploadingPhoto}
                    maxPhotos={MAX_COMPLETION_PHOTOS - photoUrls.length}
                    onFile={(file) => void handlePhotoChange([file])}
                    onFiles={(files) => void handlePhotoChange(files)}
                    trigger={(open) => (
                      <YStack
                        width={64}
                        height={64}
                        borderRadius="3"
                        borderWidth={1}
                        borderColor={brand.filetto}
                        borderStyle="dashed"
                        alignItems="center"
                        justifyContent="center"
                        cursor="pointer"
                        opacity={isUploadingPhoto ? 0.6 : 1}
                        onPress={open}
                        role="button"
                        aria-label="Aggiungi foto"
                      >
                        {isUploadingPhoto ? (
                          <UploadingDots dotSize={6} />
                        ) : (
                          <Text fontSize="6" color={brand.grafite70}>
                            +
                          </Text>
                        )}
                      </YStack>
                    )}
                  />
                ) : null}
              </div>
              {photoUrls.length > 1 ? (
                <Text fontSize={13} color={brand.grafite70}>
                  Per cambiare l&apos;ordine, tieni premuta una foto e spostala.
                </Text>
              ) : null}
              <span className="sr-only" aria-live="polite">
                {photoReorderAnnouncement}
              </span>
              {photoNotice ? (
                <Text fontSize={13} color={brand.grafite70} role="status">
                  {photoNotice}
                </Text>
              ) : null}
              {photoError ? (
                <div role="alert">
                  <Text color={brand.urgenza} fontSize={13}>
                    {photoError}
                  </Text>
                </div>
              ) : null}
            </YStack>
          </>
        ) : (
          <Button variant="ghost" size="2" height={36} alignSelf="flex-start" onPress={() => setShowExtras(true)}>
            + Aggiungi note o foto
          </Button>
        )}

        {error ? (
          // Annunciato dal lettore di schermo (U2, docs/CHANGELOG.md §310).
          <div role="alert">
            <Text color={brand.urgenza} fontSize={16}>
              {error}
            </Text>
          </div>
        ) : null}

        {/* Dichiarazione sull'importo (DAC7, docs/CHANGELOG.md §247): una
            riga accanto al pulsante, accettata premendo "Conferma" e salvata
            con data e versione; il testo completo dietro "Scopri di più". */}
        <YStack gap="2">
          <Text fontSize={13} color={brand.grafite70}>
            {amountsMissing ? "Scrivi tutti gli importi: confermando dichiari quanto ti paga il cliente per questo lavoro." : <>Confermando dichiari che il cliente paga {formatEurCents(totalEurCents)} per questo lavoro.</>} Dopo non puoi più cambiarlo: se il cliente non è d&apos;accordo, può segnalare un problema.
            {paidOnline && totalEurCents > 0 && !amountsMissing
              ? ` Online ti arrivano ${formatEurCents(totalEurCents - onlineFeeWithVatEurCents(totalEurCents))}, tolta la trattenuta del ${ONLINE_APP_FEE_PERCENT}% + IVA.`
              : ""}{" "}
            <LearnMoreToggle open={declarationOpen} onToggle={() => setDeclarationOpen((v) => !v)} controls="completion-declaration" />
          </Text>
          {declarationOpen ? (
            <YStack id="completion-declaration" padding="3" borderRadius="3" backgroundColor={brand.gesso}>
              <Text fontSize={13} color={brand.grafite70}>
                {declaration ? declaration.text : "Carico il testo..."}
              </Text>
            </YStack>
          ) : null}
        </YStack>
        {lowAsked && deviation ? (
          <YStack padding="3" borderRadius="3" backgroundColor={brand.ottoneVelo} data-testid="complete-far-below" role="alert">
            <Text fontSize={16} fontWeight="600" color={brand.ottoneScuro}>
              Sei sicuro? {formatEurCents(totalEurCents)} è meno della metà del preventivo ({formatServicePriceRange(deviation.quoteMinEurCents, deviation.quoteMaxEurCents)}). Controlla di non aver scritto un numero sbagliato.
            </Text>
          </YStack>
        ) : null}
        <XStack gap="2" flexWrap="wrap">
          <Button
            variant="primary"
            size="3"
            height={44}
            opacity={!isSaving && !declaration ? 0.6 : 1}
            onPress={handleSubmit}
            disabled={isSaving || isUploadingPhoto || !declaration}
          >
            {lowAsked ? `Sì, conferma ${formatEurCents(totalEurCents)}` : totalEurCents > 0 && !amountsMissing ? `Conferma ${formatEurCents(totalEurCents)}` : "Conferma"}
            {isSaving ? <ButtonWaitBar label="Salvataggio…" /> : null}
          </Button>
          <Button variant="ghost" size="3" height={44} onPress={onClose} disabled={isSaving}>
            Torna indietro
          </Button>
        </XStack>
        </>
        )}
      </YStack>
    </div>
  );
}
