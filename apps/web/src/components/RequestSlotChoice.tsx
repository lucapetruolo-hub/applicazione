"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@professionisti/ui";
import type { ProfessionalAgenda } from "@professionisti/shared";
import { careTimeLabel, timeSlotLabel } from "@professionisti/shared";
import { WeekSlotPicker, shortDayLabel } from "@/components/WeekSlotPicker";

/**
 * Scelta della data nella richiesta a un professionista: la scheda "data
 * scelta dall'agenda" con "Cambia", oppure l'elenco a settimane con "Nessuna
 * preferenza" (docs/changelog/2026-11-18-scelta-data-come-profilo.md). Usata
 * dal modulo della richiesta e da "Modifica" in Le mie richieste
 * (docs/changelog/2026-12-01-cambiare-orario-richiesta.md): stesso aspetto,
 * stesse parole, un solo posto da cambiare.
 */
export type PickableAgendaSlot = { date: string; startTime: string; endTime: string; remaining?: number };

/**
 * Ogni fascia libera che offre la modalità scelta (o entrambe le modalità
 * se non ancora scelta) — richiesta esplicita dell'utente: "differenzia
 * sempre se si è partiti con una consulenza online". Nessuna distinzione
 * più tra fasce "esatte" e "generiche": da quando la prenotazione diretta è
 * stata rimossa (CLAUDE.md §20, "ogni fascia apre sempre una richiesta di
 * preventivo") entrambe passano da qui, il backend le rivalida comunque
 * (resolveGenericSlot/resolveFreeExactSlot non escludono più maxBookings=1).
 */
export function flattenPickableSlots(agenda: ProfessionalAgenda, mode: "HOME" | "ONLINE" | null): PickableAgendaSlot[] {
  const result: PickableAgendaSlot[] = [];
  for (const day of agenda.days) {
    for (const slot of day.slots) {
      const modeInfo = mode === "ONLINE" ? slot.online : mode === "HOME" ? slot.home : (slot.home ?? slot.online);
      if (modeInfo && modeInfo.bookedCount < modeInfo.maxBookings) {
        result.push({ date: day.date, startTime: slot.startTime, endTime: slot.endTime, remaining: modeInfo.maxBookings - modeInfo.bookedCount });
      }
    }
  }
  return result;
}

/** Fasce al completo nella modalità scelta: in grigio nell'elenco, come nel profilo pubblico. */
export function flattenFullSlots(agenda: ProfessionalAgenda, mode: "HOME" | "ONLINE"): PickableAgendaSlot[] {
  const result: PickableAgendaSlot[] = [];
  for (const day of agenda.days) {
    for (const slot of day.slots) {
      const modeInfo = mode === "ONLINE" ? slot.online : slot.home;
      if (modeInfo && modeInfo.bookedCount >= modeInfo.maxBookings) result.push({ date: day.date, startTime: slot.startTime, endTime: slot.endTime });
    }
  }
  return result;
}

export function pickableSlotValue(slot: Pick<PickableAgendaSlot, "date" | "startTime" | "endTime">): string {
  return `${slot.date}|${slot.startTime}-${slot.endTime}`;
}

export function pickableSlotLabel(slot: PickableAgendaSlot): string {
  const date = new Date(`${slot.date}T00:00:00Z`);
  const dateLabel = date.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  if (slot.remaining === undefined) return `${dateLabel} · ${slot.startTime}–${careTimeLabel(slot.endTime)}`;
  const seatsLabel = slot.remaining === 1 ? "1 posto libero" : `${slot.remaining} posti liberi`;
  return `${dateLabel} · ${slot.startTime}–${careTimeLabel(slot.endTime)} (${seatsLabel})`;
}

export function RequestSlotChoice({
  slots,
  fullSlots,
  value,
  onChange,
  serviceMode,
  open,
  onOpen,
  animateIn,
  cardNote,
  marked,
}: {
  slots: PickableAgendaSlot[];
  fullSlots: PickableAgendaSlot[];
  /** "AAAA-MM-GG|HH:MM-HH:MM", "" = nessuna preferenza. */
  value: string;
  onChange: (value: string) => void;
  serviceMode: "HOME" | "ONLINE";
  /** Elenco aperto; chiuso, con un orario scelto, si vede la scheda con "Cambia". */
  open: boolean;
  /** "Cambia" sulla scheda. */
  onOpen: () => void;
  /** Elenco aperto da "Cambia": entra con l'animazione leggera e il fuoco va sull'orario scelto. */
  animateIn: boolean;
  /** Seconda riga della scheda dopo "A domicilio"/"Online", es. "scelto dall'agenda". */
  cardNote: string;
  /** Orario da segnare col pallino, es. quello scelto prima in "Modifica". */
  marked?: { key: string; text: string };
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!animateIn) return;
    listRef.current?.querySelector<HTMLElement>('.week-slots [aria-checked="true"]')?.focus({ preventScroll: true });
  }, [animateIn]);

  const [date, timeSlot] = value ? (value.split("|") as [string, string]) : [undefined, undefined];
  if (!open && date && timeSlot) {
    return (
      <div className="cat-choice-card" role="group" aria-label="Data e orario scelti">
        <div className="cat-choice-row">
          <span className="cat-choice-icon slot-choice-icon" aria-hidden="true">
            <Icon name="calendar" size={22} color="currentColor" strokeWidth={1.8} />
          </span>
          <span className="cat-choice-text">
            <span className="cat-choice-name">{`${shortDayLabel(date)} · ${timeSlotLabel(timeSlot)}`}</span>
            <span className="cat-choice-note">
              {serviceMode === "HOME" ? "A domicilio" : "Online"} · {cardNote}
            </span>
          </span>
          <button type="button" className="cat-choice-change" aria-expanded={false} onClick={onOpen}>
            Cambia
          </button>
        </div>
      </div>
    );
  }
  /* Stesso elenco del preventivo, con l'aspetto dell'agenda del profilo:
     sette giorni alla volta da oggi, un giorno per riga
     (docs/changelog/2026-11-18-scelta-data-come-profilo.md). */
  return (
    <div ref={listRef} className={`slot-picker${animateIn ? " slot-picker-in" : ""}`}>
      <div className="slot-pills" role="radiogroup" aria-label="Preferenza di orario">
        <button type="button" role="radio" aria-checked={value === ""} className={`slot-pill${value === "" ? " is-on" : ""}`} onClick={() => onChange("")}>
          Nessuna preferenza
        </button>
      </div>
      <WeekSlotPicker slots={slots} fullSlots={fullSlots} selectedKey={value} keyOf={pickableSlotValue} onSelect={onChange} label="Data e orario dell'appuntamento" marked={marked} />
    </div>
  );
}
