"use client";

import { formatAppointmentDate, jobDayOf, type BookingDayLog } from "@professionisti/shared";

/**
 * Diario del giorno di un lavoro su più giorni (docs/changelog/2026-12-10-lavori-diario-del-giorno.md):
 * per ogni giorno con "No, solo per oggi" la riga e le foto del professionista.
 * Lo vedono il cliente nella scheda del lavoro e il professionista in Agenda.
 */
export function JobDayLogs({
  logs,
  scheduledAt,
  scheduledEndAt,
  skippedDays,
  title = "Diario del lavoro",
  headingClassName,
}: {
  logs: readonly BookingDayLog[] | undefined;
  scheduledAt: string;
  scheduledEndAt: string | null;
  skippedDays?: readonly string[] | null;
  title?: string;
  headingClassName?: string;
}) {
  const shown = (logs ?? []).filter((log) => log.note || log.photoUrls.length > 0);
  if (shown.length === 0) return null;
  return (
    <section data-testid="job-day-logs" aria-label={title}>
      <h3 className={headingClassName} style={headingClassName ? undefined : { margin: "0 0 8px", fontSize: 18 }}>
        {title}
      </h3>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
        {shown.map((log) => {
          const day = jobDayOf(scheduledAt, scheduledEndAt, log.date, skippedDays ?? undefined);
          const when = formatAppointmentDate(`${log.date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" });
          return (
            <li key={log.date}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#5c5c58" }}>
                {day ? `Giorno ${day.day} · ${when}` : `${when.charAt(0).toUpperCase()}${when.slice(1)}`}
              </p>
              {log.note ? <p style={{ margin: "2px 0 0", fontSize: 15, lineHeight: 1.35 }}>{log.note}</p> : null}
              {log.photoUrls.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  {log.photoUrls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`Foto ${index + 1} di ${when}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- miniatura di Cloudinary */}
                      <img src={url} alt="" width={72} height={72} style={{ display: "block", objectFit: "cover", borderRadius: 10, border: "1px solid #e7e1d8" }} />
                    </a>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
