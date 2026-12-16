"use client";

import { useEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "@/components/IntentLink";
import { usePathname } from "next/navigation";
import { Avatar, Icon, brand } from "@professionisti/ui";
import { useAuth } from "@/lib/AuthContext";
import { getAccountMenuGroups, hasNavAttention, isNavItemActive, navDotProps } from "@/lib/accountMenuItems";
import { accountMenuUnreadCounts } from "@/lib/notificationSections";
import { useNavAttention } from "@/lib/useNavAttention";
import { OPTIONAL_JOURNEY_MENU_HREF } from "@/lib/journeyMenu";
import styles from "./AccountMenu.module.css";

export function AccountMenu() {
  const { user, logout, unreadCount, unreadNotifications } = useAuth();
  const attention = useNavAttention();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Si chiude cambiando pagina (già durante il render) e con Esc.
  const [openPathname, setOpenPathname] = useState(pathname);
  if (pathname !== openPathname) {
    setOpenPathname(pathname);
    setIsOpen(false);
  }
  useEffect(() => {
    if (!isOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen]);

  // Menu aperto: da telefono la pagina sotto non scorre e la barra in basso
  // "Richiedi un preventivo" non lo copre (classe sull'<html>, regole in
  // globals.css; segnalazione di Luca, docs/changelog/2026-11-09-barra-in-alto-semplice.md).
  useEffect(() => {
    if (!isOpen) return;
    const root = document.documentElement;
    root.classList.add("acct-menu-open");
    return () => root.classList.remove("acct-menu-open");
  }, [isOpen]);

  // Da tastiera (docs/changelog/2026-10-30-tastiera.md, collaudo L-03): il
  // fuoco va sulla prima voce, le frecce si muovono tra le voci, uscire
  // col Tab chiude il menu.
  useEffect(() => {
    if (isOpen) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [isOpen]);

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : event.key === "ArrowDown" ? (current + 1) % items.length : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  function onContainerBlur(event: ReactFocusEvent<HTMLDivElement>) {
    if (isOpen && !containerRef.current?.contains(event.relatedTarget as Node | null)) setIsOpen(false);
  }

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user) return null;

  const groups = getAccountMenuGroups(user.isProfessional);

  // Richiesta esplicita dell'utente: un professionista è identificato dalla
  // propria attività, non dal nome dell'intestatario dell'account — un
  // cliente vede invece sempre il proprio nome come prima. `businessName`
  // resta `null` per un professionista che non ha ancora creato il
  // profilo (subito dopo la registrazione): ricade sul nome personale
  // finché non lo fa, invece di mostrare un'etichetta vuota. `isProfessional`
  // (non `role`) regge anche un admin promosso che aveva già un profilo.
  const displayName = user.isProfessional ? user.businessName ?? user.name ?? user.email : user.name ?? user.phone ?? user.email;
  // Senza nome nella foto va solo la prima lettera dell'email: "PR" preso da
  // "prova.persone…" sembravano iniziali vere (punto 24,
  // docs/changelog/2026-11-08-prova-persone-simulate.md).
  const avatarName = (user.isProfessional ? user.businessName ?? user.name : user.name) ?? (user.email ? user.email.charAt(0) : displayName);
  // Richiesta esplicita dell'utente: l'icona in alto a destra mostra
  // l'immagine profilo pubblica del professionista (ProfessionalProfile.
  // imageUrl) quando disponibile, non le sole iniziali — `user.imageUrl`
  // (User.imageUrl) resta sempre null per un professionista, l'upload in
  // /account è disabilitato per quel ruolo.
  const displayImageUrl = user.isProfessional ? user.businessImageUrl ?? user.imageUrl : user.imageUrl;

  // Numeretto per voce di menu (richiesta esplicita dell'utente: oltre al
  // totale accanto al nome, deve comparire anche sulla voce del sottomenu
  // che porta alla pagina con la novità, es. "Dashboard"/"Le mie visite").
  const menuUnreadCounts = accountMenuUnreadCounts(user.isProfessional, unreadNotifications);
  // Qualcosa da fare (agenda, percorso del profilo): pallino anche accanto al nome.
  // Non per i soli pagamenti online, facoltativi: quel pallino resta solo nel
  // menu (docs/changelog/2026-11-11-pallino-pagamenti-facoltativi.md).
  const toDo = [...attention].some((href) => href !== OPTIONAL_JOURNEY_MENU_HREF);

  return (
    // HTML semplice, senza il calcolo degli stili di Tamagui
    // (docs/changelog/2026-11-09-barra-in-alto-senza-tamagui.md). Invio e
    // Spazio sul tondino arrivano da KeyboardActivation, come prima.
    <div ref={containerRef} className={`is_View ${styles.wrap}`} onBlur={onContainerBlur}>
      <div
        ref={triggerRef}
        className={`is_View ${styles.trigger} acct-trigger`}
        onClick={() => setIsOpen((open) => !open)}
        role="button"
        tabIndex={0}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onKeyDown={(event: ReactKeyboardEvent) => {
          if (event.key !== "ArrowDown" || isOpen) return;
          event.preventDefault();
          setIsOpen(true);
        }}
      >
        {/* Niente etichetta separata: il nome letto è il testo visibile, più
            le novità solo per il lettore di schermo (WCAG 2.5.3, docs/CHANGELOG.md §310). */}
        <span aria-hidden="true" style={{ display: "flex" }}>
          <Avatar name={avatarName ?? "?"} imageUrl={displayImageUrl} size={38} />
        </span>
        {/* Solo la foto, da telefono e da computer: un nome lungo spingeva fuori
            schermo "Richiedi preventivo" (§319) e su computer affollava la
            barra (docs/changelog/2026-11-09-barra-in-alto-semplice.md). Il
            nome resta per il lettore di schermo e nella tendina. */}
        <span className="acct-trigger-name">
          <span className={`is_Text ${styles.name}`}>{displayName ?? "Il mio account"}</span>
        </span>
        <span className="sr-only acct-trigger-name-sr">{displayName ?? "Il mio account"}</span>
        <span className="sr-only">
          {displayName ? ", il mio account" : ""}
          {unreadCount > 0 ? `, ${unreadCount} novità da visualizzare` : toDo ? ", qualcosa da completare" : ""}
        </span>
        {/* Il numero delle novità sta solo sulla campanella accanto (§349):
            due "9+" uno vicino all'altro dicevano la stessa cosa. */}
        {unreadCount === 0 && toDo ? (
          // Stesso pallino delle voci del menu: da telefono restano fuori schermo nella barra.
          <span className="acct-nav-dot" style={{ marginLeft: 2 }} aria-hidden="true" />
        ) : null}
        <span aria-hidden="true" className="acct-trigger-chevron">
          <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={14} color={brand.grafite70} />
        </span>
      </div>

      {isOpen ? (
        // Stessi gruppi e icone del menu laterale (docs/CHANGELOG.md §148):
        // intestazione con chi sei, poi le sezioni, "Esci" in fondo.
        <div ref={menuRef} className="acct-menu" role="menu" aria-label="Il mio account" tabIndex={-1} onKeyDown={onMenuKeyDown}>
          <div className="acct-menu-head">
            <Avatar name={avatarName ?? "?"} imageUrl={displayImageUrl} size={36} />
            <div className="acct-menu-head-text">
              <strong>{displayName}</strong>
              <span>{user.isProfessional ? "Account professionista" : user.email ?? "Il tuo account"}</span>
            </div>
          </div>
          {groups.map((group) => (
            <div key={group.title}>
              <span className="acct-menu-title">{group.title}</span>
              {group.items.map((item) => {
                const itemUnreadCount = menuUnreadCounts[item.href] ?? 0;
                const active = isNavItemActive(item, pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    className={`acct-menu-link${active ? " is-active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setIsOpen(false)}
                  >
                    <Icon name={item.icon} size={16} color={active ? brand.grafite : brand.grafite70} />
                    <span>{item.label}</span>
                    {itemUnreadCount > 0 ? <span className="acct-nav-badge">{itemUnreadCount > 9 ? "9+" : itemUnreadCount}</span> : hasNavAttention(item, attention) ? <span className={navDotProps(item, attention, user.isProfessional).className} role="img" aria-label={navDotProps(item, attention, user.isProfessional).label} /> : null}
                  </Link>
                );
              })}
            </div>
          ))}
          <div className="acct-menu-logout">
            <button
              type="button"
              role="menuitem"
              className="acct-menu-link"
              onClick={() => {
                setIsOpen(false);
                logout();
              }}
              aria-label="Esci dal tuo account"
            >
              Esci
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
