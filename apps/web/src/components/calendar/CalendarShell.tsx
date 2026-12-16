"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, Text, XStack, YStack, brand, motionEasing, motionFast } from "@professionisti/ui";
import {
  addDaysUtc,
  addMonthsUtc,
  addYearsUtc,
  isSameDateUtc,
  monthGridDays,
  monthLabel,
  monthTitle,
  todayUtc,
  weekDays,
  weekdayShortLabel,
  formatDayRangeLabel,
} from "@/lib/calendarDates";

export type CalendarView = "day" | "week" | "month" | "year";

export type CalendarShellProps = {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  currentDate: Date;
  onNavigate: (date: Date) => void;
  onSelectDay?: (date: Date) => void;
  renderDayColumn: (date: Date) => ReactNode;
  renderMonthCell?: (date: Date) => ReactNode;
  /**
   * Vista "Anno" (richiesta esplicita dell'utente: "la possibilità di avere
   * una lista annuale") — a differenza di Giorno/Settimana/Mese non è una
   * griglia (renderDayColumn/renderMonthCell non si applicano: un anno di
   * celle giorno non è leggibile), è una lista cronologica fornita per
   * intero dal chiamante. Puramente opt-in: il toggle "Anno" compare nella
   * riga Giorno/Settimana/Mese solo quando questa prop è passata — il
   * calendario "Disponibilità" (che non la passa) resta invariato, zero
   * rischio di regressione lì.
   */
  renderYearList?: () => ReactNode;
  /**
   * Vista Giorno senza frecce, data e intestazione del giorno: il chiamante
   * mostra già la striscia della settimana (T7, docs/CHANGELOG.md §311).
   */
  dayStripAbove?: boolean;
  /**
   * Riga tra i pulsanti Giorno/Settimana/Mese e la griglia (la striscia dei
   * giorni): sotto i pulsanti, così comparendo o sparendo non li sposta
   * (docs/changelog/2026-11-09-giorno-per-giorno-fermo.md).
   */
  belowToolbar?: ReactNode;
};

const BASE_VIEW_LABELS: { value: CalendarView; label: string }[] = [
  { value: "day", label: "Giorno" },
  { value: "week", label: "Settimana" },
  { value: "month", label: "Mese" },
];

/**
 * Shell di calendario condivisa (nessuna libreria: Tamagui + CSS grid via
 * styled-jsx, stesso pattern già in uso per ResultsListWithMap/MegaMenu —
 * componenti "difficili" che Tamagui da solo non rende bene). Usata sia dal
 * calendario "Disponibilità" (editor) che da "Prenotazioni" (eventi):
 * gestisce solo il guscio (toggle vista, navigazione, griglia), il
 * contenuto di ogni giorno è deciso dal chiamante via render prop —
 * evita di dover tenere sincronizzate due fonti di dati nella stessa
 * griglia, ognuno dei due calendari resta responsabile solo dei propri dati.
 */
export function CalendarShell({
  view,
  onViewChange,
  currentDate,
  onNavigate,
  onSelectDay,
  renderDayColumn,
  renderMonthCell,
  renderYearList,
  dayStripAbove = false,
  belowToolbar,
}: CalendarShellProps) {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  const compactDay = dayStripAbove && view === "day";
  const viewLabels = renderYearList ? [...BASE_VIEW_LABELS, { value: "year" as const, label: "Anno" }] : BASE_VIEW_LABELS;
  const today = todayUtc();
  // Vista a schermo intero (richiesta esplicita dell'utente per una
  // migliore visualizzazione): overlay fisso a tutto viewport, stesso
  // guscio (toggle vista + navigazione + griglia) mostrato più grande,
  // nessuna Fullscreen API del browser — stesso pattern DOM già in uso per
  // PhotoLightbox/BookingDetailPanel (più affidabile in contesti
  // sandboxed/iframe rispetto a requestFullscreen).
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsFullscreen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isFullscreen]);

  function handlePrev() {
    if (view === "day") onNavigate(addDaysUtc(currentDate, -1));
    else if (view === "week") onNavigate(addDaysUtc(currentDate, -7));
    else if (view === "year") onNavigate(addYearsUtc(currentDate, -1));
    else onNavigate(addMonthsUtc(currentDate, -1));
  }
  function handleNext() {
    if (view === "day") onNavigate(addDaysUtc(currentDate, 1));
    else if (view === "week") onNavigate(addDaysUtc(currentDate, 7));
    else if (view === "year") onNavigate(addYearsUtc(currentDate, 1));
    else onNavigate(addMonthsUtc(currentDate, 1));
  }

  // Navigazione a swipe (richiesta esplicita dell'utente): orizzontale
  // (sinistra/destra) in Giorno/Settimana — solo touchstart/touchend, mai
  // touchmove/preventDefault: lo scroll naturale della pagina resta sempre
  // intatto durante il gesto, valutato solo a fine gesto. Soglia di
  // distanza (60px) + dominanza di un asse sull'altro (1.5×) per non
  // scattare su un tap o su uno scroll di pagina con una leggera
  // componente diagonale. Lo swipe verticale in Mese (sù/giù per cambiare
  // mese) è stato rimosso su richiesta esplicita dell'utente: confliggeva
  // con lo scroll verticale naturale della pagina in quella vista.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  function handleTouchStart(e: React.TouchEvent) {
    // La vista "Anno" è una lista scorrevole verticalmente (stesso motivo
    // per cui lo swipe è già disattivato in Mese): niente swipe orizzontale
    // qui, confliggerebbe con lo scroll naturale della lista.
    if (view === "month" || view === "year") return;
    const touch = e.touches[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  function handleTouchEnd(e: React.TouchEvent) {
    if (view === "month" || view === "year") return;
    const start = touchStart.current;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
      if (deltaX < 0) handleNext();
      else handlePrev();
    }
  }

  let rangeLabel: string;
  if (view === "day") {
    rangeLabel = `${currentDate.getUTCDate()} ${monthLabel(currentDate)} ${currentDate.getUTCFullYear()}`;
  } else if (view === "week") {
    const days = weekDays(currentDate);
    rangeLabel = formatDayRangeLabel(days[0]!, days[6]!);
  } else if (view === "year") {
    rangeLabel = `${currentDate.getUTCFullYear()}`;
  } else {
    rangeLabel = `${monthTitle(currentDate)} ${currentDate.getUTCFullYear()}`;
  }

  const content = (
    <YStack gap="3">
      <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="3">
        <XStack backgroundColor={brand.gesso} borderRadius={999} padding="1" gap="1">
          {viewLabels.map((item) => {
            const active = item.value === view;
            return (
              <XStack
                key={item.value}
                paddingHorizontal="3"
                paddingVertical="2"
                borderRadius={999}
                backgroundColor={active ? "#ECECE8" : "transparent"}
                cursor="pointer"
                onPress={() => onViewChange(item.value)}
                role="button"
                style={{
                                transition: `background-color ${motionFast} ${motionEasing}`,
                              }}
              >
                <Text fontFamily="body" fontSize={13} fontWeight="600" color={active ? brand.grafite : brand.grafite70}>
                  {item.label}
                </Text>
              </XStack>
            );
          })}
        </XStack>

        <XStack alignItems="center" gap="3">
          {compactDay ? null : (
            <>
              <XStack
                paddingHorizontal="2"
                height={30}
                borderRadius="2"
                borderWidth={1}
                borderColor={brand.filetto}
                alignItems="center"
                justifyContent="center"
                cursor="pointer"
                onPress={() => onNavigate(today)}
                role="button"
              >
                <Text fontFamily="body" fontSize={12} fontWeight="600" color={brand.grafite}>
                  Oggi
                </Text>
              </XStack>
              <XStack alignItems="center" gap="2">
                <XStack
                  width={30}
                  height={30}
                  borderRadius="2"
                  borderWidth={1}
                  borderColor={brand.filetto}
                  alignItems="center"
                  justifyContent="center"
                  cursor="pointer"
                  onPress={handlePrev}
                  role="button"
                  aria-label="Periodo precedente"
                >
                  <Icon name="chevron-left" size={15} color={brand.grafite} />
                </XStack>
                <Text fontFamily="body" fontSize={13} fontWeight="600" color={brand.grafite} minWidth={140} textAlign="center">
                  {rangeLabel}
                </Text>
                <XStack
                  width={30}
                  height={30}
                  borderRadius="2"
                  borderWidth={1}
                  borderColor={brand.filetto}
                  alignItems="center"
                  justifyContent="center"
                  cursor="pointer"
                  onPress={handleNext}
                  role="button"
                  aria-label="Periodo successivo"
                >
                  <Icon name="chevron-right" size={15} color={brand.grafite} />
                </XStack>
              </XStack>
            </>
          )}
          <XStack
            width={30}
            height={30}
            borderRadius="2"
            borderWidth={1}
            borderColor={brand.filetto}
            alignItems="center"
            justifyContent="center"
            cursor="pointer"
            onPress={() => setIsFullscreen((v) => !v)}
            role="button"
            aria-label={isFullscreen ? "Esci da schermo intero" : "Apri a schermo intero"}
          >
            <Icon name={isFullscreen ? "minimize-2" : "maximize-2"} size={14} color={brand.grafite} />
          </XStack>
        </XStack>
      </XStack>

      {belowToolbar}

      <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
        {/* `key={view}` forza un nuovo nodo DOM ad ogni cambio di vista
            (Giorno/Settimana/Mese/Anno, non ad ogni navigazione
            precedente/successivo — quella non cambia `view`): una
            transizione CSS non riparte da sola su un elemento già montato,
            solo su uno nuovo, da qui la remount mirata invece di un
            controllo JS più complesso. Nessuno stato locale vive dentro
            WeekOrDayGrid/MonthGrid/renderYearList (puri render da props),
            quindi il remount non perde nulla — richiesta esplicita
            dell'utente ("rendi la pagina agenda più innovativa"), stesso
            principio "micro-interazioni coerenti, non aggiunte a caso" già
            seguito nella Fase "motion" del redesign (CLAUDE.md §10). */}
        <div key={view} className="cal-grid-fade">
          {view === "year" ? (
            renderYearList ? (
              renderYearList()
            ) : null
          ) : view === "month" ? (
            <MonthGrid currentDate={currentDate} today={today} onSelectDay={onSelectDay} renderMonthCell={renderMonthCell} />
          ) : (
            <WeekOrDayGrid
              days={view === "day" ? [currentDate] : weekDays(currentDate)}
              today={today}
              renderDayColumn={renderDayColumn}
              hideHeader={compactDay}
            />
          )}
        </div>
      </div>

      <style jsx>{`
        :global(.cal-month-grid) {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          border: 1px solid ${brand.filetto};
          border-radius: 6px;
          overflow: hidden;
          background: ${brand.calce};
        }
        :global(.cal-week-grid) {
          display: grid;
          border: 1px solid ${brand.filetto};
          border-radius: 6px;
          overflow: hidden;
          background: ${brand.calce};
        }
        .cal-grid-fade {
          animation: cal-grid-fade-in 220ms ease-out;
        }
        @keyframes cal-grid-fade-in {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </YStack>
  );

  if (!isFullscreen) {
    return content;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Calendario a schermo intero"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1000,
        backgroundColor: brand.gesso,
        overflow: "auto",
        padding: 24,
      }}
    >
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>{content}</div>
    </div>
  );
}

function WeekOrDayGrid({
  days,
  today,
  renderDayColumn,
  hideHeader = false,
}: {
  days: Date[];
  today: Date;
  renderDayColumn: (date: Date) => ReactNode;
  hideHeader?: boolean;
}) {
  return (
    <div className="cal-week-grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
      {days.map((date) => {
        const isToday = isSameDateUtc(date, today);
        return (
          <YStack key={date.toISOString()} borderRightWidth={1} borderRightColor={brand.filetto} minWidth={0} overflow="hidden">
            {hideHeader ? null : (
              <YStack
                paddingVertical="2"
                paddingHorizontal="2"
                borderBottomWidth={1}
                borderBottomColor={brand.filetto}
                backgroundColor={brand.gesso}
                alignItems="center"
                gap="1"
              >
                <Text fontFamily="body" fontSize={11} fontWeight="600" color={brand.grafite70}>
                  {weekdayShortLabel(date)}
                </Text>
                <XStack
                  width={26}
                  height={26}
                  borderRadius={13}
                  alignItems="center"
                  justifyContent="center"
                  backgroundColor={isToday ? brand.grafite : "transparent"}
                >
                  <Text fontFamily="body" fontWeight="600" fontSize={14} color={isToday ? "white" : brand.grafite}>
                    {date.getUTCDate()}
                  </Text>
                </XStack>
              </YStack>
            )}
            {/* Nella vista Giorno con la striscia sopra il riquadro è alto quanto le fasce, senza vuoto sotto (docs/changelog/2026-11-09-giorno-per-giorno-fermo.md). */}
            <YStack padding="2" gap="2" minHeight={hideHeader ? undefined : 220} minWidth={0} overflow="hidden">
              {renderDayColumn(date)}
            </YStack>
          </YStack>
        );
      })}
    </div>
  );
}

/** Griglia del mese, usata anche da sola dalla nuova agenda (docs/CHANGELOG.md §288). */
export function MonthGrid({
  currentDate,
  today,
  onSelectDay,
  renderMonthCell,
}: {
  currentDate: Date;
  today: Date;
  onSelectDay?: (date: Date) => void;
  renderMonthCell?: (date: Date) => ReactNode;
}) {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  const days = monthGridDays(currentDate);
  const currentMonth = currentDate.getUTCMonth();

  return (
    <YStack>
      <XStack borderWidth={1} borderColor={brand.filetto} borderBottomWidth={0} borderTopLeftRadius="2" borderTopRightRadius="2" overflow="hidden">
        {["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map((label) => (
          <YStack key={label} flex={1} paddingVertical="2" alignItems="center" backgroundColor={brand.gesso}>
            <Text fontFamily="body" fontSize={10.5} fontWeight="700" color={brand.grafite70}>
              {label}
            </Text>
          </YStack>
        ))}
      </XStack>
      <div className="cal-month-grid">
        {days.map((date) => {
          const isToday = isSameDateUtc(date, today);
          const inMonth = date.getUTCMonth() === currentMonth;
          return (
            <YStack
              key={date.toISOString()}
              minHeight={84}
              minWidth={0}
              overflow="hidden"
              padding="2"
              gap="1"
              borderRightWidth={1}
              borderBottomWidth={1}
              borderColor={brand.filetto}
              backgroundColor={inMonth ? brand.calce : brand.gesso}
              opacity={inMonth ? 1 : 0.55}
              cursor={onSelectDay ? "pointer" : undefined}
              onPress={onSelectDay ? () => onSelectDay(date) : undefined}
              role={onSelectDay ? "button" : undefined}
              aria-label={onSelectDay ? `Vai al ${date.getUTCDate()} ${monthLabel(date)} ${date.getUTCFullYear()}` : undefined}
            >
              <XStack
                width={22}
                height={22}
                borderRadius={11}
                alignItems="center"
                justifyContent="center"
                backgroundColor={isToday ? brand.grafite : "transparent"}
              >
                <Text fontFamily="body" fontWeight="600" fontSize={12} color={isToday ? "white" : brand.grafite}>
                  {date.getUTCDate()}
                </Text>
              </XStack>
              {renderMonthCell ? renderMonthCell(date) : null}
            </YStack>
          );
        })}
      </div>
      <style jsx global>{`
        .cal-month-grid {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          border: 1px solid ${brand.filetto};
          border-radius: 6px;
          overflow: hidden;
          background: ${brand.calce};
        }
      `}</style>
    </YStack>
  );
}
