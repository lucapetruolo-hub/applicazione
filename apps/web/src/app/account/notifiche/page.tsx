"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  NOTIFICATION_DIGEST_HOURS,
  NOTIFICATION_TOPICS,
  NOTIFICATION_TOPIC_INFO,
  notificationDigestHour,
  notificationItemChannelOn,
  notificationItemsFor,
  withNotificationItemChannel,
  type NotificationPreferences,
  type NotificationSoundKey,
  type NotificationTopic,
} from "@professionisti/shared";
import { Button, Icon, Text, YStack, brand, type IconName } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { NOTIFICATION_SOUND_OPTIONS, playNotificationSound } from "@/lib/notificationSound";
import { NOTIFICATION_TOPIC_STYLE } from "@/lib/notificationTopicStyle";
import { WhatsAppRemindersCard } from "@/components/WhatsAppRemindersCard";
import { PageLoading } from "@/components/PageLoading";
import { WaitBarSignal } from "@/components/WaitBar";

/**
 * Impostazioni delle notifiche (docs/CHANGELOG.md §152; nuova veste in
 * docs/changelog/2026-10-28-notifiche-impostazioni.md, richiesta di Luca):
 * una scheda per argomento con i canali come pulsanti (Sito, Email) e, dove
 * l'argomento raccoglie più avvisi, un sottomenu per spegnere i singoli
 * avvisi. Ogni scelta si salva subito. "Account e sicurezza" non si spegne
 * (DSA art. 17). WhatsApp ha una scheda sua con un solo interruttore
 * (docs/changelog/2026-10-28-promemoria-whatsapp.md).
 */
const CHANNELS = [
  { key: "inApp", label: "Sito" },
  { key: "email", label: "Email" },
] as const;

export default function NotifichePage() {
  const { user, token, isLoading, notificationPrefs, setNotificationPrefs } = useAuth();
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // Link da un'email ("Spegni o riaccendi questa email", docs/changelog/2026-11-18-bacheca-cliente.md):
  // ?avviso=<chiave> apre i singoli avvisi del suo argomento e porta la riga in vista. La lista si
  // disegna solo dopo il caricamento dell'account, quindi leggere l'indirizzo qui non cambia l'HTML del server.
  const [targetItem] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const key = new URLSearchParams(window.location.search).get("avviso");
    const topic = key?.split(".")[0];
    return key && topic && (NOTIFICATION_TOPICS as readonly string[]).includes(topic) ? key : null;
  });
  const [openTopics, setOpenTopics] = useState<NotificationTopic[]>(() => (targetItem ? [targetItem.split(".")[0] as NotificationTopic] : []));
  useEffect(() => {
    if (!targetItem || isLoading || !user) return;
    // Dopo il primo disegno: il sito riporta la pagina in cima all'apertura.
    const timer = window.setTimeout(() => {
      document.getElementById(`avviso-${targetItem.replace(/\./g, "-")}`)?.scrollIntoView({ block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [targetItem, isLoading, user]);

  if (isLoading) return <PageLoading />;
  if (!user || !token) {
    return (
      <YStack width="100%" alignItems="center" paddingVertical="9" paddingHorizontal="4" gap="4">
        <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
          Accedi per gestire le notifiche
        </Text>
        <Link href={`/accedi?redirect=${encodeURIComponent(targetItem ? `/account/notifiche?avviso=${targetItem}` : "/account/notifiche")}`} style={{ textDecoration: "none" }}>
          <Button tabIndex={-1} variant="primary">Accedi</Button>
        </Link>
      </YStack>
    );
  }

  async function save(next: NotificationPreferences) {
    if (!token) return;
    const previous = notificationPrefs;
    setNotificationPrefs(next);
    setStatus("saving");
    try {
      const saved = await apiClient.updateNotificationPreferences(token, next);
      setNotificationPrefs(saved);
      setStatus("saved");
    } catch {
      if (previous) setNotificationPrefs(previous);
      setStatus("error");
    }
  }

  function toggleChannel(topic: NotificationTopic, channel: "inApp" | "email") {
    if (!notificationPrefs) return;
    const next: NotificationPreferences = JSON.parse(JSON.stringify(notificationPrefs));
    next.topics[topic][channel] = !next.topics[topic][channel];
    void save(next);
  }

  function toggleItemChannel(key: string, channel: "inApp" | "email") {
    if (!notificationPrefs) return;
    void save(withNotificationItemChannel(notificationPrefs, key, channel, !notificationItemChannelOn(notificationPrefs, key, channel)));
  }

  const role = user.isProfessional ? "professional" : "client";
  const soundName: NotificationSoundKey = notificationPrefs?.soundName ?? "dolce";
  const isAdmin = user.role === "ADMIN";

  return (
    <YStack width="100%" alignItems="center" paddingVertical="8" paddingHorizontal="4">
      <div className="nt-page">
        <div className="nt-header">
          <div>
            <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize={30} color={brand.inchiostro}>
              Notifiche
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              Scegli cosa ti avvisiamo e come. Ogni modifica si salva da sola.
            </Text>
          </div>
          <span className={`nt-status is-${status}`} role="status">
            {status === "saving" ? (
              "Salvataggio…"
            ) : status === "saved" ? (
              <>
                <Icon name="check" size={16} color={brand.cianografiaScuro} strokeWidth={2.5} /> Salvato
              </>
            ) : status === "error" ? (
              "Non salvato: riprova"
            ) : null}
          </span>
        </div>

        {!notificationPrefs ? (
          <Text color={brand.grafite70}>
            Caricamento…
            <WaitBarSignal />
          </Text>
        ) : (
          <>
            <section aria-labelledby="nt-site-title" className="nt-section">
              <h2 id="nt-site-title">Mentre sei sul sito</h2>
              <div className="nt-tiles">
                <SiteTile
                  icon="bell"
                  label="Avviso sullo schermo"
                  description="Un avviso in alto quando arriva una notifica. La campanella resta comunque."
                  checked={notificationPrefs.popups}
                  onChange={() => void save({ ...notificationPrefs, popups: !notificationPrefs.popups })}
                />
                <SiteTile
                  icon="bell-ring"
                  label="Suono"
                  description="Un suono leggero. Le richieste urgenti e le buone notizie hanno un suono loro. Su iPhone non si sente in modalità silenziosa."
                  checked={notificationPrefs.sound}
                  onChange={() => void save({ ...notificationPrefs, sound: !notificationPrefs.sound })}
                  extra={
                    notificationPrefs.sound ? (
                      <div className="nt-sound">
                        <label className="nt-hour">
                          <span>Scegli</span>
                          <select
                            value={soundName}
                            onChange={(e) => {
                              const next = e.target.value as NotificationSoundKey;
                              // Si sente subito quello scelto: il cambio è un gesto, l'audio parte.
                              playNotificationSound(next, "normal", { preview: true });
                              void save({ ...notificationPrefs, soundName: next });
                            }}
                          >
                            {NOTIFICATION_SOUND_OPTIONS.map((option) => (
                              <option key={option.key} value={option.key}>
                                {option.label}
                                {option.key === "dolce" ? " (consigliato)" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button type="button" className="notif-link" onClick={() => playNotificationSound(soundName, "normal", { preview: true })}>
                          Prova il suono
                        </button>
                      </div>
                    ) : undefined
                  }
                />
              </div>
            </section>

            <section aria-labelledby="nt-topics-title" className="nt-section">
              <h2 id="nt-topics-title">Cosa ti avvisiamo</h2>
              <div className="nt-topics">
                {NOTIFICATION_TOPICS.map((topic) => {
                  const info = NOTIFICATION_TOPIC_INFO[topic];
                  const style = NOTIFICATION_TOPIC_STYLE[topic];
                  const copy = info[role];
                  const prefs = notificationPrefs.topics[topic];
                  // Gli avvisi che si scelgono in un'altra pagina (es. l'email del lunedì in "Lavori cercati") qui non si vedono.
                  const items = notificationItemsFor(topic, role, isAdmin).filter((item) => !item.elsewhere);
                  const activeItems = items.filter(
                    (item) =>
                      item.locked ||
                      (item.channels ?? (["inApp", "email"] as const)).some((c) => prefs[c] && notificationItemChannelOn(notificationPrefs, item.key, c)),
                  ).length;
                  const shownChannels = CHANNELS.filter((channel) => role !== "professional" || !info.professionalChannels || info.professionalChannels.includes(channel.key));
                  const topicOff = !info.locked && shownChannels.every((channel) => !prefs[channel.key]);
                  const isOpen = openTopics.includes(topic);
                  const panelId = `nt-items-${topic}`;
                  return (
                    <article key={topic} className={`nt-topic${topicOff ? " is-off" : ""}`} style={{ ["--nt-tint" as string]: style.tint }}>
                      <div className="nt-topic-main">
                        <span className="nt-topic-icon" style={{ background: style.tint }}>
                          <Icon name={style.icon} size={22} color={style.color} strokeWidth={1.75} />
                        </span>
                        <div className="nt-topic-text">
                          <h3>{copy.label}</h3>
                          <p>
                            {topicOff
                              ? items.some((item) => item.locked)
                                ? role === "client" && topic === "lavori"
                                  ? "Spento: ricevi solo la conferma degli appuntamenti e gli avvisi sui problemi del lavoro, che hanno delle scadenze."
                                  : "Spento: ti avvisiamo solo dei problemi sul lavoro, che hanno delle scadenze."
                                : "Spento: nessun avviso, le novità restano nella campanella."
                              : copy.description}
                          </p>
                        </div>
                        {info.locked ? (
                          <span className="nt-locked">
                            <Icon name="lock" size={14} color={brand.grafite70} strokeWidth={2} />
                            Sempre attivi
                          </span>
                        ) : (
                          <div className="nt-channels" role="group" aria-label={`${copy.label}: dove avvisarti`}>
                            {/* Solo i canali che funzionano già: "presto" prometteva cose che non ci sono (collaudo dell'8/11, E6-24). */}
                            {shownChannels.filter((channel) => info.activeChannels.includes(channel.key)).map((channel) => {
                              const on = prefs[channel.key];
                              return (
                                <button
                                  key={channel.key}
                                  type="button"
                                  className={`nt-chip${on ? " is-on" : ""}`}
                                  aria-pressed={on}
                                  onClick={() => toggleChannel(topic, channel.key)}
                                >
                                  <span className="nt-chip-check" aria-hidden="true">
                                    {on ? <Icon name="check" size={14} color="#ffffff" strokeWidth={3} /> : null}
                                  </span>
                                  {channel.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      {items.length > 1 ? (
                        <>
                          <button
                            type="button"
                            className="nt-more"
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            onClick={() => setOpenTopics((prev) => (isOpen ? prev.filter((t) => t !== topic) : [...prev, topic]))}
                          >
                            <span>
                              {/* "Singoli avvisi · tutti e 2 attivi" non si capiva alla prova alla
                                  cieca (docs/changelog/2026-12-17-prova-alla-cieca.md). */}
                              Scegli avviso per avviso{" "}
                              <small>
                                {activeItems === items.length ? "tutti accesi" : `${activeItems} accesi su ${items.length}`}
                              </small>
                            </span>
                            <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={brand.grafite} strokeWidth={2} />
                          </button>
                          {isOpen ? (
                            <div id={panelId}>
                              {/* Una colonna per canale, con il nome scritto una volta sola in alto: il testo dell'avviso va a capo e i
                                  pulsanti restano allineati a destra su ogni riga (docs/changelog/2026-11-11-avvisi-colonne.md). */}
                              <div className="nt-items-head" aria-hidden="true">
                                <span className="nt-cols">
                                  {CHANNELS.map((channel) => (
                                    <span key={channel.key}>{channel.label}</span>
                                  ))}
                                </span>
                              </div>
                              <ul className="nt-items">
                                {topicOff ? <li className="nt-items-note">Accendi Sito o Email qui sopra per scegliere i singoli avvisi.</li> : null}
                                {items.map((item) => (
                                  <li key={item.key} id={`avviso-${item.key.replace(/\./g, "-")}`} className={item.key === targetItem ? "is-target" : undefined}>
                                    <span className="nt-item-text">
                                      <strong>{item.copy.label}</strong>
                                      {item.copy.description ? <small>{item.copy.description}</small> : null}
                                    </span>
                                    {item.locked ? (
                                      <span className="nt-cols nt-item-locked">
                                        <Icon name="lock" size={14} color={brand.grafite70} strokeWidth={2} />
                                        {/* Su telefono si legge "Sempre" (più spazio al testo); il lettore di schermo legge sempre tutto. */}
                                        <span>
                                          Sempre<span className="nt-locked-extra"> attivo</span>
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="nt-cols" role="group" aria-label={`${item.copy.label}: dove avvisarti`}>
                                        {CHANNELS.map((channel) => {
                                          if (item.channels && !item.channels.includes(channel.key)) return <span key={channel.key} className="nt-tick-none" aria-hidden="true">–</span>;
                                          // L'argomento spento su questo canale vale per tutti i suoi avvisi.
                                          const masterOff = !prefs[channel.key];
                                          const on = !masterOff && notificationItemChannelOn(notificationPrefs, item.key, channel.key);
                                          return (
                                            <button
                                              key={channel.key}
                                              type="button"
                                              className={`nt-tick${on ? " is-on" : ""}`}
                                              aria-pressed={on}
                                              aria-label={`${item.copy.label}: ${channel.label}`}
                                              disabled={masterOff}
                                              title={masterOff ? `${channel.label} è spento per tutto l'argomento` : channel.label}
                                              onClick={() => toggleItemChannel(item.key, channel.key)}
                                            >
                                              <span className="nt-tick-box" aria-hidden="true">
                                                {on ? <Icon name="check" size={14} color="#ffffff" strokeWidth={3} /> : null}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="nt-email-title" className="nt-section">
              <h2 id="nt-email-title">Quando arrivano le email</h2>
              <div className="nt-tiles">
                <SiteTile
                  icon="clock"
                  label="Riassunto della sera"
                  description={
                    role === "professional"
                      ? "Le novità senza fretta, come recensioni e pagamenti, in un'unica email. Se non c'è niente, nessuna email. Alla stessa ora arriva il riepilogo dei lavori di domani."
                      : "Le novità senza fretta, come pagamenti e documenti, in un'unica email. Se non c'è niente, nessuna email."
                  }
                  checked={notificationPrefs.digest ?? true}
                  onChange={() => void save({ ...notificationPrefs, digest: !(notificationPrefs.digest ?? true) })}
                  extra={
                    <label className="nt-hour">
                      <span>Alle</span>
                      <select
                        value={notificationDigestHour(notificationPrefs)}
                        onChange={(e) => void save({ ...notificationPrefs, digestHour: Number(e.target.value) })}
                      >
                        {NOTIFICATION_DIGEST_HOURS.map((hour) => (
                          <option key={hour} value={hour}>
                            {hour}:00
                          </option>
                        ))}
                      </select>
                    </label>
                  }
                />
                <SiteTile
                  icon="moon"
                  label="Di notte niente email"
                  description="Dalle 22 alle 7 le email aspettano il mattino."
                  checked={notificationPrefs.quietNight ?? true}
                  onChange={() => void save({ ...notificationPrefs, quietNight: !(notificationPrefs.quietNight ?? true) })}
                  extra={
                    role === "professional" && (notificationPrefs.quietNight ?? true) ? (
                      <label className="nt-check">
                        <input
                          type="checkbox"
                          checked={notificationPrefs.quietNightUrgent ?? true}
                          onChange={() => void save({ ...notificationPrefs, quietNightUrgent: !(notificationPrefs.quietNightUrgent ?? true) })}
                        />
                        <span>
                          Anche le richieste urgenti aspettano il mattino
                          <small>Senza la spunta le urgenti ti arrivano subito, anche di notte.</small>
                        </span>
                      </label>
                    ) : undefined
                  }
                />
                {role === "professional" ? (
                  <SiteTile
                    icon="sun"
                    label="Promemoria del mattino tutti insieme"
                    description="Lavori da chiudere, agenda, recensioni e profilo in un'unica email alle 10:05. Se lo togli, ogni promemoria arriva da solo appena c'è."
                    checked={notificationPrefs.morningTogether ?? true}
                    onChange={() => void save({ ...notificationPrefs, morningTogether: !(notificationPrefs.morningTogether ?? true) })}
                  />
                ) : null}
              </div>
            </section>

            {/* WhatsApp in fondo finché non è acceso (collaudo dell'8/11, E6-24). */}
            <WhatsAppRemindersCard token={token} role={role} digestHour={notificationDigestHour(notificationPrefs)} />
          </>
        )}
      </div>
    </YStack>
  );
}

function Switch({ checked, disabled, label, onChange }: { checked: boolean; disabled?: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`notif-switch${checked ? " is-on" : ""}`}
      onClick={onChange}
    >
      <span />
    </button>
  );
}

function SiteTile({
  icon,
  label,
  description,
  checked,
  onChange,
  extra,
}: {
  icon: IconName;
  label: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className={`nt-tile${checked ? " is-on" : ""}`}>
      <div className="nt-tile-top">
        <span className="nt-tile-icon">
          <Icon name={icon} size={20} color={checked ? brand.cianografiaScuro : brand.grafite70} strokeWidth={1.75} />
        </span>
        <Switch checked={checked} label={label} onChange={onChange} />
      </div>
      <strong>{label}</strong>
      <small>{description}</small>
      {extra}
    </div>
  );
}
