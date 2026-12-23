"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Camera, X } from "lucide-react";
import {
  BRAND,
  CANCELLATION_NOTICE_OPTIONS,
  DEFAULT_CANCELLATION_NOTICE_HOURS,
  cancellationNoticeLabel,
  isCancellationNoticeHours,
  type CancellationNoticeHours,
  MAX_PROFESSIONAL_CATEGORIES,
  NO_CATEGORY_MESSAGE,
  POPULAR_SERVICES,
  ALL_SUGGESTED_SERVICES,
  serviceCategoryOf,
  isProfessionalCategorySlug,
  PROFESSIONAL_CATEGORIES,
  categorySubTags,
  subTagLabel,
  validSubTags,
  type StandardServicesByCategory,
  PROFILE_DECLARATION_TEXT,
  looksLikeCompanyName,
  type MyProfessionalProfile,
  type MyProfilePreview,
  type MyVerificationStatus,
  type ProfessionalCategorySlug, professionalPath, validInstallerQualifications, certificationsExample, isCareCategory, qualificationServicesFor, hasFgasCategory, isMovingService, movingServiceBlocked, MOVING_CATEGORY, validFgasNumber, validWasteRegisterNumber, FGAS_NUMBER_MAX_LENGTH, parseSubscriptionTier, subscriptionTierInfo, type SubscriptionTier, profileTextContactMessage, DEFAULT_ENGAGEMENT_RADIUS_KM, DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM,
  MAX_KEPT_DEPOSIT_PERCENT,
  WITHDRAWAL_KEEP_DEPOSIT_NOTE,
} from "@professionisti/shared";
import { Autocomplete, Button, Chip, Icon, InfoTip, Surface, Text, XStack, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { ImageCropModal } from "@/components/ImageCropModal";
import { CoverPicker, type CoverValue } from "@/components/CoverPicker";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { EngagementRadiusSection } from "@/components/EngagementRadiusSection";
import { MediaPreview } from "@/components/MediaPreview";
import { UploadingDots } from "@/components/UploadingDots";
import { PhotoPicker } from "@/components/PhotoPicker";
import { useUnsavedChangesGuard } from "@/lib/useUnsavedChangesGuard";
import { SaveBar } from "@/components/SaveBar";
import { InstallerQualificationsPicker } from "@/components/InstallerQualificationsPicker";
import { AddressAutocompleteInput } from "@/components/AddressAutocompleteInput";
import { CategoryMultiPicker } from "@/components/CategoryMultiPicker";
import { ProfessionalDetailContent } from "@/app/professionista/[id]/ProfessionalDetailContent";
import { journeyCurrent, setupJourney, useJourneySubscription } from "@/components/verification/SetupJourney";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { localPreviewUrl } from "@/lib/media";
import { keyActivate } from "@/lib/keyActivate";
import { ChosenPlanChip } from "@/components/ChosenPlanChip";
import { PageLoading } from "@/components/PageLoading";
import { ButtonWaitBar } from "@/components/WaitBar";
import { MovingServicesNote } from "./_components/MovingServicesNote";
import { ServicesEditor, type EditableService } from "./_components/ServicesEditor";
import { WaitingRequestsNearby } from "@/components/WaitingRequestsNearby";
import { moveItem, usePhotoReorder } from "@/lib/usePhotoReorder";
import { useComuni } from "@/lib/comuniLazy";

const MAX_PORTFOLIO_PHOTOS = 10;

// Elenco di candidati per il selettore "Lingue parlate" (richiesta esplicita
// dell'utente: mostrare già un elenco selezionabile invece del solo campo
// libero) — nomi di lingue reali, non un dato inventato: solo l'ORDINE con
// cui compaiono viene dal conteggio reale d'uso sulla piattaforma
// (`languagePopularity`, sotto), mai questo elenco statico da solo. Lingue
// più rilevanti per il mercato italiano (comunitarie + comunità straniere
// più diffuse in Italia) più le principali lingue mondiali.
const CANDIDATE_LANGUAGES = [
  "Italiano",
  "Inglese",
  "Francese",
  "Spagnolo",
  "Tedesco",
  "Rumeno",
  "Albanese",
  "Arabo",
  "Cinese",
  "Portoghese",
  "Russo",
  "Polacco",
  "Ucraino",
  "Hindi",
  "Urdu",
  "Bengalese",
  "Wolof",
  "Tigrino",
  "Amarico",
  "Bulgaro",
  "Moldavo",
  "Ungherese",
  "Filippino",
  "Vietnamita",
  "Giapponese",
  "Coreano",
  "Turco",
  "Greco",
  "Serbo",
  "Croato",
];

const inputStyle = { padding: 12, borderRadius: 10, border: `1px solid ${brand.bordoCampo}`, fontSize: 16, fontFamily: "inherit", color: brand.grafite };
const smallInputStyle = { ...inputStyle, padding: 10, fontSize: 16 };

/**
 * Campo da raggiungere toccando l'errore sopra "Salva profilo"
 * (docs/changelog/2026-11-19-campi-obbligatori-profilo.md): uno dei campi
 * qui sotto, oppure i prezzi di una prestazione, che va prima riaperta.
 */
type ProfileField = keyof typeof PROFILE_FIELD_ID | { serviceIndex: number };
/** Cosa non va in un campo: il messaggio e, per i prezzi, quale dei due. */
type ProfileProblem = { message: string; field: ProfileField; price?: "min" | "max" };
const sameProfileField = (a: ProfileField, b: ProfileField) =>
  typeof a === "string" || typeof b === "string" ? a === b : a.serviceIndex === b.serviceIndex;
const notAPrice = (price: string) => price.trim() !== "" && Number.isNaN(Number(price.trim().replace(",", ".")));
const PROFILE_FIELD_ID = {
  nome: "profilo-campo-nome",
  citta: "profilo-campo-citta",
  categorie: "profilo-campo-categorie",
  anni: "profilo-campo-anni",
} as const;

/** Prezzo nel campo di testo: "60" per 60,00 € e "12,50" solo con i centesimi (§349), mai "60.00". */
const NO_CITIES: string[] = [];

function eurInputValue(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace(".", ",");
}

function FieldLabel({ children }: { children: string }) {
  return (
    <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
      {children}
    </Text>
  );
}

// Intestazione di sezione (richiesta esplicita dell'utente + "Verbale
// Cognitivo" F5.2: una singola pagina lunghissima senza sezioni percepibili
// — spezzata in blocchi (Surface, chunking alla Miller) ognuno col proprio
// titolo, invece di un unico scroll continuo di soli FieldLabel).
/** Indice in cima al modulo del profilo (docs/changelog/2026-11-02-registrazione-pro-grafica.md). */
const PROFILE_SECTIONS = [
  { id: "profilo-identita", label: "Identità" },
  { id: "profilo-mestieri", label: "Mestieri e bio" },
  { id: "profilo-esperienza", label: "Esperienza" },
  { id: "profilo-preavviso", label: "Preavviso" },
  { id: "profilo-prestazioni", label: "Prestazioni" },
  { id: "profilo-lingue", label: "Lingue" },
  { id: "profilo-portfolio", label: "Portfolio" },
] as const;

/**
 * Indice che resta in vista scorrendo, con la parte che si sta guardando in
 * evidenza (docs/changelog/2026-11-02-registrazione-pro-migliorie.md).
 */
function ProfileIndex() {
  const [activeId, setActiveId] = useState<string>(PROFILE_SECTIONS[0].id);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const sections = PROFILE_SECTIONS.map((section) => document.getElementById(section.id)).filter((el): el is HTMLElement => !!el);
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        // La prima parte (in ordine di pagina) dentro la fascia alta dello schermo.
        const first = PROFILE_SECTIONS.find((section) => visible.has(section.id));
        if (first) setActiveId(first.id);
      },
      // Fascia sotto l'intestazione e l'indice stesso, fino a metà schermo.
      { rootMargin: "-190px 0px -50% 0px" },
    );
    for (const section of sections) observer.observe(section);
    // In fondo alla pagina le ultime parti non arrivano mai in alto: vale
    // l'ultima che si vede.
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (window.innerHeight + window.scrollY < document.documentElement.scrollHeight - 4) return;
        const last = [...sections].reverse().find((el) => el.getBoundingClientRect().top < window.innerHeight);
        if (last) setActiveId(last.id);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  // La voce attiva resta visibile nell'indice che scorre di lato (telefono),
  // senza muovere la pagina.
  useEffect(() => {
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>(`[data-section="${activeId}"]`);
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;
    const target = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }, [activeId]);

  return (
    <nav ref={navRef} className="profile-index" aria-label="Parti del profilo" data-barra-ferma="">
      {PROFILE_SECTIONS.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          data-section={section.id}
          className={`profile-index-link${activeId === section.id ? " is-active" : ""}`}
          aria-current={activeId === section.id ? "location" : undefined}
          onClick={() => setActiveId(section.id)}
        >
          {section.label}
        </a>
      ))}
    </nav>
  );
}

/** "Per salvarlo: Nome · Mestiere · Città", spuntati mentre si compilano. Non "Per pubblicarlo":
 * per comparire nelle ricerche servono poi i dati fiscali (prova da utente nuovo, 04/11/2026). */
function RequiredFieldsProgress({ items }: { items: { label: string; done: boolean; sectionId: string }[] }) {
  const doneCount = items.filter((item) => item.done).length;
  return (
    <div className="profile-required">
      <span className="profile-required-title">
        Per salvarlo <span className="profile-required-count">{doneCount} su {items.length}</span>
      </span>
      <ul className="profile-required-list">
        {items.map((item) => (
          <li key={item.label}>
            <a href={`#${item.sectionId}`} className={`profile-required-item${item.done ? " is-done" : ""}`}>
              <span className="profile-required-mark" aria-hidden="true">
                {item.done ? <Icon name="check" size={12} strokeWidth={3} color="white" /> : null}
              </span>
              {item.label}
              <span className="sr-only">{item.done ? ", fatto" : ", da compilare"}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text fontFamily="heading" fontWeight="800" fontSize="5" color={brand.grafite}>
      {children}
    </Text>
  );
}

/**
 * Suggerimenti per la Bio — richiesta esplicita dell'utente: "dai dei
 * suggerimenti in modo che sia più professionale". Consigli statici
 * (nessun servizio IA nello stack, CLAUDE.md §2 — anche il suggerimento
 * categoria da foto resta esplicitamente rimandato per lo stesso motivo),
 * concreti invece che generici ("scrivi qualcosa di professionale" non
 * aiuterebbe nessuno).
 */
const BIO_TIPS = [
  "Indica da quanti anni lavori in questo settore.",
  "Elenca le prestazioni in cui sei più specializzato.",
  "Specifica la zona in cui operi con facilità.",
  "Menziona eventuali certificazioni, garanzie o assicurazioni.",
  "Racconta cosa ti distingue: preventivo gratuito, tempi di risposta rapidi, disponibilità per urgenze.",
  'Evita frasi generiche come "professionista serio e affidabile": preferisci esempi concreti.',
];

/** Stato del profilo sopra l'anteprima (docs/CHANGELOG.md §252). */
const VISIBILITY_STATUS: Record<MyProfilePreview["visibility"], { label: string; tone: "ok" | "warn" | "off" }> = {
  PUBLIC: { label: "Visibile ai clienti", tone: "ok" },
  FISCAL_DATA_MISSING: { label: "Non ancora visibile ai clienti", tone: "warn" },
  NOT_CONFIRMED: { label: "Non ancora visibile ai clienti", tone: "warn" },
  SUSPENDED: { label: "Profilo sospeso", tone: "off" },
};

const BIO_EXAMPLE =
  "Lavoro in questo settore da oltre 10 anni, con esperienza in manutenzione, riparazione e lavori su misura. Offro un preventivo gratuito dopo un sopralluogo rapido e garantisco una risposta entro 24 ore. Uso solo materiali di qualità e rilascio garanzia scritta su ogni lavoro.";

export default function DashboardProfiloPage() {
  // Elenco dei comuni scaricato dopo la pagina (docs/changelog/2026-12-10-comuni-dopo-la-pagina.md).
  const comuni = useComuni(true);
  const router = useRouter();
  const { user, token, isLoading, refreshUser } = useAuth();

  const [businessName, setBusinessName] = useState("");
  // Tipo dichiarato (Dati fiscali, altrimenti quello della registrazione): da
  // privato il nome non può essere quello di una società, e lo si dice mentre
  // lo si scrive, non solo al salvataggio (docs/changelog/2026-11-10-nome-societa-privato.md).
  const [fiscalEntityType, setFiscalEntityType] = useState<string | null>(null);
  // Badge assegnato da un admin dopo il controllo dei documenti (docs/CHANGELOG.md §200).
  const [verified, setVerified] = useState(false);
  // "Richiedi la verifica" (docs/CHANGELOG.md §201): data della richiesta già inviata.
  // Da 1 a 3 categorie, la prima è la principale (docs/CHANGELOG.md §217).
  const [categorySlugs, setCategorySlugs] = useState<ProfessionalCategorySlug[]>([]);
  // Specializzazioni (docs/CHANGELOG.md §296): danno le pagine per servizio
  // ("Idraulico per caldaie a Latina"). Solo quelle delle categorie scelte.
  const [subTags, setSubTags] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  // Coordinate esatte dell'indirizzo scelto dai suggerimenti di Google
  // (docs/CHANGELOG.md §141): inviate al salvataggio, così il server non
  // deve geocodificare. Azzerate appena l'indirizzo viene modificato a mano.
  const [addressCoords, setAddressCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  /** Comune dell'indirizzo scelto quando è diverso dalla città del profilo: una riga propone di usarlo. */
  const [addressComune, setAddressComune] = useState<string | null>(null);
  const [bio, setBio] = useState("");
  const [remoteAvailable, setRemoteAvailable] = useState(false);
  // Sede aperta al pubblico (docs/changelog/2026-12-01-correzioni-security-review.md).
  const [publicOffice, setPublicOffice] = useState(false);
  // Prestazioni aggiunte dall'admin tra le standard (docs/CHANGELOG.md §388).
  const [standardServices, setStandardServices] = useState<StandardServicesByCategory>({});
  // Prestazioni più cercate dai clienti, in testa alle pillole (docs/changelog/2026-11-17-prestazioni-veloci.md).
  const [searchedServices, setSearchedServices] = useState<StandardServicesByCategory>({});
  // Preavviso per annullare chiesto al cliente (docs/CHANGELOG.md §347).
  const [cancellationNoticeHours, setCancellationNoticeHours] = useState<CancellationNoticeHours>(DEFAULT_CANCELLATION_NOTICE_HOURS);
  const [lateCancelKeepsDeposit, setLateCancelKeepsDeposit] = useState(false);
  const [services, setServices] = useState<EditableService[]>([]);
  // Da Oggi o dal preventivo con "Aggiungi lavori" (?campo=prestazioni): modulo aperto sulle prestazioni.
  // Da Oggi o dal preventivo: alla prossima apertura del modulo si scorre alla
  // parte chiesta (prestazioni, foto o presentazione,
  // docs/changelog/2026-12-15-oggi-profilo-a-meta.md).
  const focusSectionRef = useRef<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  // Copertina del profilo pubblico: si salva subito, come la foto (docs/changelog/2026-11-13-copertina-profilo.md).
  const [cover, setCover] = useState<CoverValue>({ coverImageUrl: null, coverPreset: null });
  // Primo profilo: la foto di copertina scelta prima di salvare, caricata
  // subito dopo il primo salvataggio (docs/changelog/2026-12-15-copertina-subito.md).
  const pendingCoverFileRef = useRef<Blob | null>(null);
  const [coverError, setCoverError] = useState<string | null>(null);
  // Foto reali di lavori svolti (fino a MAX_PORTFOLIO_PHOTOS), mostrate in
  // una galleria sul profilo pubblico — richiesta esplicita dell'utente:
  // "un'idea dei lavori svolti". Distinte da imageUrl (la foto profilo
  // singola sopra).
  const [portfolioUrls, setPortfolioUrls] = useState<string[]>([]);
  // Babysitter e Dogsitter: foto non ancora controllate, i clienti non le vedono
  // ancora (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
  const [portfolioPendingUrls, setPortfolioPendingUrls] = useState<string[]>([]);
  // Riga grigia (non un errore) quando si scelgono più file dei posti liberi.
  const [portfolioNotice, setPortfolioNotice] = useState<string | null>(null);
  // Ordine del portfolio: la prima foto è quella che si nota di più nel profilo.
  // Si trascina col dito, col mouse o con le frecce (richiesta di Luca del 18/11,
  // docs/changelog/2026-11-18-luci-ia-solo-con-ia.md).
  const {
    containerRef: portfolioReorderRef,
    itemProps: portfolioReorderItemProps,
    announcement: portfolioReorderAnnouncement,
  } = usePhotoReorder({
    count: portfolioUrls.length,
    move: (from, to) => setPortfolioUrls((prev) => moveItem(prev, from, to)),
    label: (index) => `Foto ${index + 1} del portfolio`,
  });
  // Lingue parlate (richiesta esplicita dell'utente, filtro "Lingua parlata"
  // in ricerca): "Italiano" precompilato di default alla creazione,
  // rimovibile/estendibile — stesso pattern chip di subTags/servizi.
  const [spokenLanguages, setSpokenLanguages] = useState<string[]>(["Italiano"]);
  const [newLanguage, setNewLanguage] = useState("");
  const [isLanguageFieldFocused, setIsLanguageFieldFocused] = useState(false);
  // Segnali di fiducia dichiarati (CEO, consiglio esperti — CPO: "anni di
  // esperienza, certificazioni, assicurazione RC come campi strutturati"),
  // mai verificati documentalmente — non vanno confusi con `verified`.
  const [yearsOfExperience, setYearsOfExperience] = useState("");
  const [certifications, setCertifications] = useState("");
  // Abilitazioni DM 37/2008 (docs/changelog/2026-11-23-termoidraulico.md).
  const [installerQualifications, setInstallerQualifications] = useState<string[]>([]);
  const [fgasRegistrationNumber, setFgasRegistrationNumber] = useState("");
  const [wasteRegisterNumber, setWasteRegisterNumber] = useState("");
  const [hasLiabilityInsurance, setHasLiabilityInsurance] = useState(false);
  // Conteggio reale di quante volte ogni lingua è già stata inserita da un
  // altro professionista sulla piattaforma (richiesta esplicita dell'utente:
  // "fra i primi 10 risultati non saranno in ordine alfabetico ma in ordine
  // delle più inserite già") — mai un ordine inventato, stesso principio già
  // seguito per il micro-tool prezzi in homepage.
  const [languagePopularity, setLanguagePopularity] = useState<{ name: string; count: number }[]>([]);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  // Profilo non caricato (API in errore): mai il modulo vuoto, che salvato
  // cancellerebbe i dati (docs/CHANGELOG.md §285).
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [profileLoadAttempt, setProfileLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Il campo a cui porta l'errore, se è di un campo del modulo: finché resta
  // sbagliato ha il bordo rosso, corretto l'errore sparisce da solo.
  const [errorField, setErrorField] = useState<ProfileField | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [isUploadingPortfolioPhoto, setIsUploadingPortfolioPhoto] = useState(false);
  const [portfolioPhotoError, setPortfolioPhotoError] = useState<string | null>(null);
  // Posizione + raggi di ingaggio: sezione a parte (EngagementRadiusSection,
  // proprio bottone "Modifica"/"Salva"), non fa parte del form principale
  // sopra. Serve una posizione reale già geocodificata (latitude/longitude
  // diverse da 0,0) per avere senso su una mappa — un professionista che
  // non ha ancora salvato il profilo principale non la vede, coerente con
  // la guardia già in uso per il resto di questa pagina prima che esista un
  // profilo. Spostata sopra al bottone "Salva profilo" del form principale
  // (richiesta esplicita dell'utente), ma resta un salvataggio indipendente.
  const [engagementLocation, setEngagementLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [engagementRadiusKm, setEngagementRadiusKm] = useState(DEFAULT_ENGAGEMENT_RADIUS_KM);
  const [urgentEngagementRadiusKm, setUrgentEngagementRadiusKm] = useState(DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM);
  // I raggi salvati: "Salva profilo" salva anche il raggio se è cambiato (collaudo E-04).
  const [savedRadius, setSavedRadius] = useState({ engagementRadiusKm: DEFAULT_ENGAGEMENT_RADIUS_KM, urgentEngagementRadiusKm: DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM });
  // Da "Cambia la zona" in Oggi o dal link sotto la città: il riquadro
  // compare solo dopo aver caricato il profilo, quando il browser ha già
  // provato a scendere all'àncora (docs/changelog/2026-12-15-zona-di-lavoro-35-km.md).
  const scrolledToRadius = useRef(false);
  useEffect(() => {
    if (!engagementLocation || scrolledToRadius.current || window.location.hash !== "#raggio-di-ingaggio") return;
    scrolledToRadius.current = true;
    requestAnimationFrame(() => document.getElementById("raggio-di-ingaggio")?.scrollIntoView({ block: "start" }));
  }, [engagementLocation]);
  // Vero solo se, al primo caricamento, non esisteva ancora alcun profilo:
  // distingue "questo è il primo salvataggio in assoluto" da "una modifica
  // a un profilo già esistente" — serve a decidere se, dopo il salvataggio,
  // proporre di impostare subito la disponibilità (richiesta esplicita
  // dell'utente, "Verbale Cognitivo" F4.1) invece di tornare direttamente
  // alla dashboard come già accadeva. Default `false` (mai proporre il
  // prompt per un fetch fallito/non ancora tornato).
  const [isFirstProfileSave, setIsFirstProfileSave] = useState(false);
  const [showAgendaPrompt, setShowAgendaPrompt] = useState(false);
  // Dopo il primo salvataggio, se la carta si può già dare: si sceglie il piano (docs/changelog/2026-10-29-piano-in-registrazione.md).
  const [showPlanPrompt, setShowPlanPrompt] = useState(false);
  // "Più tardi" sui popup del primo salvataggio: si resta sul profilo, nel
  // punto in cui si era, per finire di compilarlo. Prima "Più tardi" portava
  // su Oggi a metà del lavoro (docs/changelog/2026-12-15-profilo-resta-sulla-pagina.md).
  const [showContinueNotice, setShowContinueNotice] = useState(false);
  // Esc sui popup del primo salvataggio vale "Più tardi", come il tocco fuori.
  useEffect(() => {
    if (!showAgendaPrompt && !showPlanPrompt) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") stayOnProfile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showAgendaPrompt, showPlanPrompt]);

  // La scritta verde sparisce alla prima modifica o dopo qualche secondo.
  useEffect(() => {
    if (!showContinueNotice) return;
    const timer = window.setTimeout(() => setShowContinueNotice(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showContinueNotice]);

  // Livello toccato su /per-professionisti, portato qui dall'iscrizione
  // (?livello=, docs/changelog/2026-11-02-registrazione-pro-grafica.md):
  // ricordato in cima e passato alla pagina Abbonamento dopo il primo salvataggio.
  const [chosenTier, setChosenTier] = useState<SubscriptionTier | null>(null);
  useEffect(() => {
    // L'indirizzo si legge solo nel browser (nel render del server non c'è).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChosenTier(parseSubscriptionTier(new URLSearchParams(window.location.search).get("livello")));
  }, []);
  // Profilo preparato da un operatore (docs/CHANGELOG.md §170) o dichiarazione
  // cambiata: il profilo entra in ricerca solo quando il professionista salva.
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  // Anteprima del profilo come lo vedono i clienti (docs/CHANGELOG.md §252,
  // richiesta dell'utente): si apre sull'anteprima, il modulo solo con
  // "Modifica profilo". Senza profilo, o da confermare, si parte dal modulo.
  const [mode, setMode] = useState<"preview" | "edit">("edit");
  // Aprendo "Modifica profilo" il fuoco va sul titolo del modulo (E7-08 del
  // controllo dell'8/11): prima restava sul corpo della pagina.
  const editTitleRef = useRef<HTMLHeadingElement>(null);
  const focusEditTitleRef = useRef(false);
  useEffect(() => {
    if (mode !== "edit" || !focusEditTitleRef.current) return;
    focusEditTitleRef.current = false;
    editTitleRef.current?.focus();
  }, [mode]);
  const openEdit = () => {
    focusEditTitleRef.current = true;
    setMode("edit");
  };
  // Da Dati fiscali con "Cambia il nome" (/dashboard/profilo?campo=nome): si
  // apre il modulo con il fuoco sul nome e, salvato, si torna lì
  // (docs/changelog/2026-11-10-nome-societa-privato.md).
  const businessNameInputRef = useRef<HTMLInputElement>(null);
  const backToFiscalRef = useRef(false);
  const [focusBusinessName, setFocusBusinessName] = useState(false);
  useEffect(() => {
    if (!focusBusinessName || mode !== "edit" || isLoadingProfile) return;
    const input = businessNameInputRef.current;
    if (!input) return;
    setFocusBusinessName(false);
    input.scrollIntoView({ block: "center" });
    input.focus({ preventScroll: true });
    input.select();
  }, [focusBusinessName, mode, isLoadingProfile]);
  useEffect(() => {
    if (!focusSectionRef.current || mode !== "edit" || isLoadingProfile) return;
    const target = focusSectionRef.current;
    const section = document.getElementById(target === "profilo-campo-presentazione" ? "profilo-presentazione" : target);
    if (!section) return;
    focusSectionRef.current = null;
    // Sotto l'indice dei riquadri che resta in alto, come "Vai al campo":
    // con scrollIntoView la presentazione finiva sotto l'indice e in vista
    // c'era già "Esperienza e affidabilità" (prova di Luca del 15/12,
    // docs/changelog/2026-12-15-citta-angoli-tondi.md).
    const index = document.querySelector<HTMLElement>("[data-barra-ferma]");
    const indexBottom = index ? (Number.parseFloat(getComputedStyle(index).top) || 0) + index.offsetHeight : 0;
    window.scrollTo({ top: Math.max(0, window.scrollY + section.getBoundingClientRect().top - indexBottom - 16), behavior: "instant" });
    // La presentazione è un campo: ci si mette subito il cursore.
    if (target === "profilo-campo-presentazione") document.getElementById(target)?.focus({ preventScroll: true });
  }, [mode, isLoadingProfile]);
  const [preview, setPreview] = useState<MyProfilePreview | null>(null);
  // Cosa manca per comparire nelle ricerche e inviare preventivi (richiesta
  // dell'utente, docs/CHANGELOG.md §260): i tre passi finché non sono fatti.
  const [verification, setVerification] = useState<MyVerificationStatus | null>(null);
  const subscription = useJourneySubscription(token);
  // "Torna all'anteprima" con modifiche non salvate: stesso popup dei link.
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // "Online" salvato l'ultima volta: spegnendolo si chiede se togliere gli
  // orari online dall'agenda (richiesta dell'utente, docs/CHANGELOG.md §365).
  const [savedRemoteAvailable, setSavedRemoteAvailable] = useState(false);
  const [onlineSlotsPrompt, setOnlineSlotsPrompt] = useState(false);
  const [removingOnlineSlots, setRemovingOnlineSlots] = useState(false);

  // Restituisce la promessa: dopo il primo salvataggio il popup si apre solo
  // con l'anteprima già arrivata, altrimenti la riga sui dati fiscali compariva
  // un secondo dopo e spostava il pulsante sotto il dito
  // (docs/changelog/2026-12-15-profilo-rifiniture.md).
  const loadPreview = useCallback(async () => {
    if (!token) return;
    await Promise.all([
      apiClient
        .getMyProfilePreview(token)
        .then(setPreview)
        .catch(() => setPreview(null)),
      apiClient
        .myVerificationStatus(token)
        .then(setVerification)
        .catch(() => setVerification(null)),
    ]);
  }, [token]);

  // Foto "In controllo": si richiede il profilo qualche volta finché il controllo
  // non finisce. Una foto tolta sparisce anche dal modulo, così non torna con
  // il prossimo salvataggio.
  const pendingKey = portfolioPendingUrls.join("|");
  useEffect(() => {
    if (!token || pendingKey === "") return;
    let tries = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      tries += 1;
      const fresh = await apiClient.getMyProfessionalProfile(token).catch(() => null);
      if (stopped || !fresh) return;
      const pending = pendingKey.split("|");
      const removed = pending.filter((url) => !fresh.portfolioUrls.includes(url));
      if (removed.length > 0) setPortfolioUrls((prev) => prev.filter((url) => !removed.includes(url)));
      const stillPending = fresh.portfolioPendingUrls ?? [];
      if (stillPending.join("|") !== pendingKey) setPortfolioPendingUrls(stillPending);
      else if (tries < 6) timer = setTimeout(() => void check(), 5_000);
    };
    timer = setTimeout(() => void check(), 4_000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [token, pendingKey]);

  /** Riempie il modulo con i dati salvati (al caricamento e quando si annullano le modifiche). */
  function applyProfile(profile: MyProfessionalProfile) {
    setBusinessName(profile.businessName);
    setVerified(profile.verified);
    setCategorySlugs(profile.categorySlugs.filter(isProfessionalCategorySlug));
    setSubTags(profile.subTags);
    setCity(profile.city);
    setAddress(profile.address ?? "");
    setPublicOffice(profile.publicOffice);
    setBio(profile.bio ?? "");
    setRemoteAvailable(profile.remoteAvailable);
    setSavedRemoteAvailable(profile.remoteAvailable);
    setCancellationNoticeHours(isCancellationNoticeHours(profile.cancellationNoticeHours) ? profile.cancellationNoticeHours : DEFAULT_CANCELLATION_NOTICE_HOURS);
    setLateCancelKeepsDeposit(profile.lateCancelKeepsDeposit ?? false);
    setImageUrl(profile.imageUrl);
    setCover({ coverImageUrl: profile.coverImageUrl ?? null, coverPreset: profile.coverPreset ?? null });
    setPortfolioUrls(profile.portfolioUrls);
    setPortfolioPendingUrls(profile.portfolioPendingUrls ?? []);
    setSpokenLanguages(profile.spokenLanguages);
    setYearsOfExperience(profile.yearsOfExperience !== null ? String(profile.yearsOfExperience) : "");
    setCertifications(profile.certifications ?? "");
    setInstallerQualifications(profile.installerQualifications ?? []);
    setFgasRegistrationNumber(profile.fgasRegistrationNumber ?? "");
    setWasteRegisterNumber(profile.wasteRegisterNumber ?? "");
    setHasLiabilityInsurance(profile.hasLiabilityInsurance);
    // 0,0 = comune non ancora geocodificato (stessa convenzione già
    // usata da ResultsMap.tsx): non ha senso mostrare la mappa del
    // raggio di ingaggio centrata sull'oceano davanti all'Africa.
    if (profile.latitude !== 0 || profile.longitude !== 0) {
      setEngagementLocation({ latitude: profile.latitude, longitude: profile.longitude });
    }
    setEngagementRadiusKm(profile.engagementRadiusKm);
    setUrgentEngagementRadiusKm(profile.urgentEngagementRadiusKm);
    setSavedRadius({ engagementRadiusKm: profile.engagementRadiusKm, urgentEngagementRadiusKm: profile.urgentEngagementRadiusKm });
    setServices(
      profile.services.map((service) => ({
        name: service.name,
        priceMin: service.priceMinEurCents !== null ? eurInputValue(service.priceMinEurCents) : "",
        priceMax: service.priceMaxEurCents !== null ? eurInputValue(service.priceMaxEurCents) : "",
        priceUnit: service.priceUnit,
        categorySlug: service.categorySlug ?? null,
      })),
    );
  }

  useEffect(() => {
    apiClient.getLanguagePopularity().then(setLanguagePopularity).catch(() => undefined);
    apiClient.standardServices().then(setStandardServices).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (token) apiClient.searchedServices(token).then(setSearchedServices).catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    // Senza profilo non c'è niente da vedere in anteprima: niente chiamate che rispondono 404
    // (docs/changelog/2026-11-05-prova-utente-nuovo.md). Dopo il primo salvataggio la chiama handleSubmit.
    if (user?.professionalProfileId !== null) {
      loadPreview();
      apiClient
        .myFiscalProfile(token)
        .then((fiscal) => setFiscalEntityType(fiscal?.entityType ?? null))
        .catch(() => undefined);
    }
    apiClient
      .getMyProfessionalProfile(token)
      .then((profile) => {
        setIsFirstProfileSave(!profile);
        setNeedsConfirmation(!!profile && !profile.profileDeclarationAccepted);
        setMode(profile && profile.profileDeclarationAccepted ? "preview" : "edit");
        if (profile && new URLSearchParams(window.location.search).get("campo") === "nome") {
          backToFiscalRef.current = true;
          setMode("edit");
          setFocusBusinessName(true);
        }
        // Da Oggi o dal preventivo: si apre il modulo sulle prestazioni.
        const campo = new URLSearchParams(window.location.search).get("campo");
        if (profile && (campo === "prestazioni" || window.location.hash === "#profilo-prestazioni")) {
          setMode("edit");
          focusSectionRef.current = "profilo-prestazioni";
        }
        // Da Oggi, "Completa il profilo": la foto o la presentazione che mancano.
        if (profile && (campo === "foto" || campo === "presentazione")) {
          setMode("edit");
          focusSectionRef.current = campo === "foto" ? "profilo-identita" : "profilo-campo-presentazione";
        }
        // Primo profilo: parte dalla foto dell'account (quella di Google per
        // chi si è registrato con Google), modificabile come le altre.
        if (!profile && user?.imageUrl) setImageUrl(user.imageUrl);
        // Primo profilo: parte dalle categorie scelte in registrazione.
        if (!profile && user?.signupCategorySlugs?.length) {
          setCategorySlugs(user.signupCategorySlugs.filter(isProfessionalCategorySlug).slice(0, MAX_PROFESSIONAL_CATEGORIES));
        }
        if (profile) applyProfile(profile);
      })
      .catch(() => setProfileLoadFailed(true))
      .finally(() => setIsLoadingProfile(false));
    // Solo al cambio di token (o a "Riprova"): con user?.imageUrl tra le
    // dipendenze, cambiare la foto dell'account ricaricherebbe il profilo e
    // cancellerebbe le modifiche non ancora salvate nel modulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, profileLoadAttempt]);

  /** Torna all'anteprima rimettendo nel modulo i dati salvati. */
  function discardChanges() {
    setConfirmDiscard(false);
    setError(null);
    setErrorField(null);
    setMode("preview");
    window.scrollTo({ top: 0 });
    if (!token) return;
    apiClient
      .getMyProfessionalProfile(token)
      .then((profile) => {
        if (!profile) return;
        applyProfile(profile);
        setSavedSnapshot(null);
      })
      .catch(() => undefined);
  }

  // Modifiche non salvate (richiesta esplicita dell'utente, docs/CHANGELOG.md
  // §136): confronto tra i campi del form principale e com'erano all'ultimo
  // caricamento/salvataggio. Fuori dal confronto la foto profilo (salvata
  // subito dal suo caricamento). Il raggio di ingaggio ora è dentro (collaudo E-04).
  const formSnapshot = JSON.stringify({
    engagementRadiusKm,
    urgentEngagementRadiusKm,
    businessName,
    categorySlugs,
    subTags,
    city,
    address,
    publicOffice,
    bio,
    remoteAvailable,
    cancellationNoticeHours,
    lateCancelKeepsDeposit,
    services: services.map(({ open: _open, fresh: _fresh, ...service }) => service),
    portfolioUrls,
    spokenLanguages,
    yearsOfExperience,
    certifications,
    installerQualifications,
    fgasRegistrationNumber,
    wasteRegisterNumber,
    hasLiabilityInsurance,
  });
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  useEffect(() => {
    // Primo render dopo il caricamento del profilo: i campi contengono già i
    // valori salvati, questo è il punto di partenza.
    if (!isLoadingProfile && savedSnapshot === null) setSavedSnapshot(formSnapshot);
  }, [isLoadingProfile, savedSnapshot, formSnapshot]);
  const isDirty = savedSnapshot !== null && formSnapshot !== savedSnapshot;
  const listaItaliana = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`);
  // Le parti che i clienti guardano di più, ancora vuote dopo il primo salvataggio.
  const missingAfterFirstSave = [
    ...(imageUrl ? [] : ["foto"]),
    ...(bio.trim() ? [] : ["presentazione"]),
    ...(services.some((service) => service.name.trim()) ? [] : ["prestazioni"]),
  ];
  const { pendingHref, cancelLeave } = useUnsavedChangesGuard(isDirty);
  const [isSavingBeforeLeave, setIsSavingBeforeLeave] = useState(false);

  // "Lavoro occasionale": niente lettere del DM 37/2008 (docs/changelog/2026-12-16-imparato-dai-siti-simili.md).
  const isPrivateWorker = (fiscalEntityType ?? user?.signupEntityType ?? null) === "PRIVATE_INDIVIDUAL";
  const companyNameForPrivate = isPrivateWorker && looksLikeCompanyName(businessName);

  // Sagoma e barra di attesa al posto della pagina vuota (docs/changelog/2026-11-10-barra-in-ogni-attesa.md).
  if (isLoading || (token && isLoadingProfile)) return <PageLoading variant="form" />;

  if (token && profileLoadFailed) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
        <YStack width="100%" maxWidth={720}>
          <LoadErrorNotice
            title="Non riusciamo a caricare il tuo profilo"
            onRetry={() => {
              setProfileLoadFailed(false);
              setIsLoadingProfile(true);
              setProfileLoadAttempt((n) => n + 1);
            }}
          />
        </YStack>
      </YStack>
    );
  }

  if (!user || !token) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <YStack width="100%" maxWidth={480} gap="4" alignItems="center">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
            Accedi come professionista
          </Text>
          <Link href="/accedi?redirect=/dashboard/profilo" style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">Accedi</Button>
          </Link>
        </YStack>
      </YStack>
    );
  }

  if (!user.isProfessional) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <YStack width="100%" maxWidth={480} gap="3" alignItems="center">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
            Questa sezione è per i professionisti
          </Text>
          <Text color={brand.grafite70} textAlign="center">
            Il tuo account è registrato come cliente. Per offrire i tuoi servizi, iscriviti come professionista con
            un&apos;altra email.
          </Text>
          <Link href="/registrati?ruolo=professionista" style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">Iscriviti come professionista</Button>
          </Link>
        </YStack>
      </YStack>
    );
  }

  /** Cosa non va in un campo del modulo, null se è a posto. */
  function profileProblem(field: ProfileField): ProfileProblem | null {
    if (field === "nome") {
      if (businessName.trim().length < 2) return { message: "Inserisci il nome della tua attività.", field };
      if (companyNameForPrivate) return { message: "Il nome è quello di una società: da privato senza partita IVA non si può usare.", field };
      return null;
    }
    if (field === "citta") return city.trim() ? null : { message: "Indica la città in cui operi.", field };
    if (field === "categorie") return categorySlugs.length > 0 ? null : { message: NO_CATEGORY_MESSAGE, field };
    if (field === "anni") {
      const years = yearsOfExperience.trim();
      return !years || (/^\d+$/.test(years) && Number(years) <= 80) ? null : { message: "Gli anni di esperienza devono essere un numero tra 0 e 80.", field };
    }
    const service = services[field.serviceIndex];
    const name = service?.name.trim();
    if (!service || !name) return null;
    const min = service.priceMin.trim();
    const max = service.priceMax.trim();
    if (notAPrice(min)) return { message: `Prezzo minimo non valido per "${name}".`, field, price: "min" };
    if (notAPrice(max)) return { message: `Prezzo massimo non valido per "${name}".`, field, price: "max" };
    if (min && max && Number(max.replace(",", ".")) < Number(min.replace(",", "."))) {
      return { message: `Il prezzo massimo deve essere maggiore o uguale al minimo per "${name}".`, field, price: "max" };
    }
    return null;
  }

  function firstProfileProblem(): ProfileProblem | null {
    const fields: ProfileField[] = ["nome", "citta", "categorie", "anni", ...services.map((_, serviceIndex) => ({ serviceIndex }))];
    for (const field of fields) {
      const problem = profileProblem(field);
      if (problem) return problem;
    }
    return null;
  }

  /** Validazione + salvataggio del form principale; `true` se è andato a buon fine. */
  async function saveProfile(): Promise<boolean> {
    setError(null);
    setErrorField(null);
    // Nello stesso ordine della pagina: se manca più di un campo, l'errore
    // porta al primo che si incontra scorrendo.
    const problem = firstProfileProblem();
    if (problem) {
      setErrorField(problem.field);
      if (problem.field === "nome" && companyNameForPrivate) businessNameInputRef.current?.focus();
      return false;
    }
    const cleanedServices = services
      .map((service) => ({
        name: service.name.trim(),
        priceMin: service.priceMin.trim(),
        priceMax: service.priceMax.trim(),
        priceUnit: service.priceUnit,
        categorySlug: serviceCategory(service),
      }))
      .filter((service) => service.name.length > 0);
    // Stesso controllo del server: niente contatti prima del preventivo accettato.
    const contactProblem = profileTextContactMessage([
      { label: "Nome dell'attività", value: businessName },
      { label: "Descrizione", value: bio },
      { label: "Certificazioni", value: certifications },
      ...cleanedServices.map((service) => ({ label: `Prestazione: ${service.name}`, value: service.name })),
      ...spokenLanguages.map((language) => ({ label: "Lingue parlate", value: language })),
    ]);
    if (contactProblem) {
      setError(contactProblem);
      return false;
    }

    setIsSubmitting(true);
    try {
      const savedProfile = await apiClient.upsertMyProfessionalProfile(token as string, {
        // Accettazione implicita: il testo è sopra il bottone e cliccando
        // "Salva profilo" il professionista lo accetta (docs/CHANGELOG.md
        // §159, scelta dell'utente al posto della casella). Il server
        // registra data e versione a ogni salvataggio.
        profileDeclarationAccepted: true,
        businessName: businessName.trim(),
        categorySlugs,
        city: city.trim(),
        address: address.trim() || undefined,
        publicOffice: publicOffice && Boolean(address.trim()),
        ...(addressCoords && address.trim() ? addressCoords : {}),
        subTags: validSubTags(subTags, categorySlugs),
        bio: bio.trim() || undefined,
        remoteAvailable,
        cancellationNoticeHours,
        lateCancelKeepsDeposit,
        // Se l'immagine è stata caricata prima ancora di salvare il resto
        // del profilo (nessuna riga ancora sul server in quel momento), va
        // inclusa qui nel primo salvataggio vero e proprio — vedi nota in
        // professionals.service.ts#updateMyImage.
        imageUrl: imageUrl ?? undefined,
        portfolioUrls,
        spokenLanguages,
        yearsOfExperience: yearsOfExperience.trim() ? Number(yearsOfExperience.trim()) : undefined,
        certifications: certifications.trim() || undefined,
        installerQualifications: validInstallerQualifications(installerQualifications, categorySlugs, isPrivateWorker),
        fgasRegistrationNumber: validFgasNumber(fgasRegistrationNumber, categorySlugs) ?? "",
        wasteRegisterNumber: validWasteRegisterNumber(wasteRegisterNumber, categorySlugs, isPrivateWorker) ?? "",
        hasLiabilityInsurance,
        services: cleanedServices.map((service) => ({
          name: service.name,
          priceMinEurCents: service.priceMin ? Math.round(Number(service.priceMin.replace(",", ".")) * 100) : undefined,
          priceMaxEurCents: service.priceMax ? Math.round(Number(service.priceMax.replace(",", ".")) * 100) : undefined,
          priceUnit: service.priceUnit,
          categorySlug: service.categorySlug,
        })),
      });
      // Il raggio ha il suo indirizzo nell'API: si salva subito dopo il profilo, solo se è cambiato.
      if (engagementRadiusKm !== savedRadius.engagementRadiusKm || urgentEngagementRadiusKm !== savedRadius.urgentEngagementRadiusKm) {
        await apiClient.updateEngagementRadius(token as string, { engagementRadiusKm, urgentEngagementRadiusKm });
        setSavedRadius({ engagementRadiusKm, urgentEngagementRadiusKm });
      }
      // Primo profilo: l'account nel browser deve sapere che ora c'è. Prima
      // Oggi, aperto senza ricaricare, credeva ancora di no e "Completa
      // profilo" riportava qui invece che al passo che manca, i dati fiscali
      // (docs/changelog/2026-11-19-completa-profilo-passo-giusto.md).
      if (user?.professionalProfileId === null) await refreshUser().catch(() => undefined);
      if (isFirstProfileSave) await savePendingCover();
      setPortfolioPendingUrls(savedProfile.portfolioPendingUrls ?? []);
      setSaved(true);
      setSavedRemoteAvailable(remoteAvailable);
      setNeedsConfirmation(false);
      setSavedSnapshot(formSnapshot);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }

  /**
   * Copertina scelta prima del primo salvataggio: ora che il profilo c'è si
   * salva come una scelta normale. Se il controllo rifiuta la foto il profilo
   * resta salvato e sotto la copertina compare il motivo.
   */
  async function savePendingCover() {
    if (!token) return;
    const file = pendingCoverFileRef.current;
    const preset = cover.coverPreset;
    if (!file && !preset) return;
    try {
      const saved = file ? await apiClient.uploadMyCover(token, file) : await apiClient.setMyCoverPreset(token, preset);
      pendingCoverFileRef.current = null;
      setCover(saved);
    } catch (err) {
      pendingCoverFileRef.current = null;
      setCover({ coverImageUrl: null, coverPreset: null });
      setCoverError(`Copertina non salvata: ${err instanceof Error ? err.message : "riprova."}`);
    }
  }

  /**
   * Tocco sull'errore: scorre fino al campo e ci mette il cursore. L'indice in
   * alto segue da solo la parte in vista; una prestazione chiusa si riapre.
   */
  function goToField(problem: ProfileProblem) {
    const target = problem.field;
    let field: HTMLElement | null | undefined;
    if (typeof target === "string") {
      field = document.getElementById(PROFILE_FIELD_ID[target]);
    } else {
      flushSync(() => setServices((prev) => prev.map((service, i) => (i === target.serviceIndex ? { ...service, open: true } : service))));
      const name = services[target.serviceIndex]?.name.trim() ?? "";
      const label = `${problem.price === "min" ? "Prezzo minimo" : "Prezzo massimo"} di ${name} in euro`;
      field = [...document.querySelectorAll<HTMLElement>("#profilo-prestazioni input")].find((input) => input.getAttribute("aria-label") === label);
    }
    if (!field) return;
    const focusable = field.matches("input, textarea, select, button")
      ? field
      : field.querySelector<HTMLElement>("input, button, [role='button'], [role='checkbox'], [tabindex='0']");
    // Il campo appena sotto l'indice che resta in alto: così l'indice segna
    // la sua parte e non quella prima, ancora in vista a metà schermo.
    const index = document.querySelector<HTMLElement>("[data-barra-ferma]");
    const indexBottom = index ? (Number.parseFloat(getComputedStyle(index).top) || 0) + index.offsetHeight : 0;
    const top = window.scrollY + field.getBoundingClientRect().top - indexBottom - 72;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : "smooth" });
    (focusable ?? field).focus({ preventScroll: true });
  }

  async function handleSubmit() {
    const onlineTurnedOff = savedRemoteAvailable && !remoteAvailable;
    if (!(await saveProfile())) return;
    if (onlineTurnedOff && token) {
      const { count } = await apiClient.agendaOnlineSlots(token).catch(() => ({ count: 0 }));
      if (count > 0) {
        setOnlineSlotsPrompt(true);
        return;
      }
    }
    // Solo alla primissima creazione del profilo (richiesta esplicita
    // dell'utente, F4.1): invece di tornare subito alla dashboard,
    // propone di impostare già ora i giorni/le fasce orarie di
    // disponibilità — il momento con la motivazione più alta di tutto
    // il ciclo di vita dell'account, appena dopo essersi iscritti.
    if (isFirstProfileSave) {
      // Il piano con la carta prima degli orari: senza carta, dal lancio il profilo resta in pausa.
      const [sub] = await Promise.all([token ? apiClient.getMySubscription(token).catch(() => null) : null, loadPreview()]);
      if (sub && sub.cardNeeded && sub.checkoutAvailable && sub.trialEndsAt) setShowPlanPrompt(true);
      else setShowAgendaPrompt(true);
    } else if (backToFiscalRef.current) {
      router.push("/dashboard/fiscale");
    } else {
      // Salvato: si torna all'anteprima aggiornata (docs/CHANGELOG.md §252).
      showSavedPreview();
    }
  }

  async function closeOnlineSlotsPrompt(remove: boolean) {
    if (remove && token) {
      setRemovingOnlineSlots(true);
      try {
        await apiClient.removeAgendaOnlineSlots(token);
      } catch {
        setRemovingOnlineSlots(false);
        setError("Orari online non tolti: riprova da Agenda, Orari di lavoro.");
        setOnlineSlotsPrompt(false);
        return;
      }
      setRemovingOnlineSlots(false);
    }
    setOnlineSlotsPrompt(false);
    showSavedPreview();
  }

  /** Chiude i popup del primo salvataggio e lascia il profilo aperto dov'era. */
  function stayOnProfile() {
    // Il primo campo in vista resta dove era: con il profilo salvato la riga
    // "Salva il profilo, poi potrai aggiungere un'immagine di copertina"
    // diventa il riquadro della copertina, ~250 px più alto, e spingeva giù
    // nome e città (prova di Luca, docs/changelog/2026-12-15-profilo-rifiniture.md).
    const anchor = [...document.querySelectorAll<HTMLElement>(".profile-section input, .profile-section textarea")].find((field) => {
      const rect = field.getBoundingClientRect();
      return rect.height > 0 && rect.top >= 0;
    });
    const before = anchor?.getBoundingClientRect().top;
    flushSync(() => {
      setShowAgendaPrompt(false);
      setShowPlanPrompt(false);
      // Il profilo ora c'è: il prossimo salvataggio è una modifica come le altre.
      setIsFirstProfileSave(false);
      setShowContinueNotice(true);
    });
    if (anchor && before !== undefined) window.scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: "instant" });
  }

  function showSavedPreview() {
    loadPreview();
    setMode("preview");
    window.scrollTo({ top: 0 });
  }

  async function handleSaveAndLeave() {
    if (!pendingHref && !confirmDiscard) return;
    const target = pendingHref;
    setIsSavingBeforeLeave(true);
    const ok = await saveProfile();
    setIsSavingBeforeLeave(false);
    if (!ok) return;
    if (target) {
      router.push(target);
    } else {
      setConfirmDiscard(false);
      showSavedPreview();
    }
  }

  function handleLeaveWithoutSaving() {
    if (confirmDiscard && !pendingHref) {
      discardChanges();
      return;
    }
    if (!pendingHref) return;
    const target = pendingHref;
    // Nessun avviso nemmeno dal browser: l'utente ha appena scelto di uscire.
    setSavedSnapshot(formSnapshot);
    router.push(target);
  }

  // Scorciatoia per aggiungere una prestazione senza doverne scrivere il nome
  // da zero: il prezzo (range) resta comunque da compilare a mano — richiesta
  // esplicita dell'utente. Esclude i nomi già aggiunti, confronto case-insensitive.
  // "Consulenza online" si aggiunge alle suggerite della categoria solo se il
  // professionista ha spuntato "Offro anche consulenza online" — richiesta
  // esplicita dell'utente: la spunta da sola attiva il filtro "Online" in
  // ricerca, ma non proponeva ancora la voce corrispondente tra le
  // prestazioni cliccabili.
  // Suggerite per ciascun mestiere scelto (docs/CHANGELOG.md §217), divise
  // per mestiere (richiesta di Luca, docs/changelog/2026-11-05-registrazione-colonna-unica.md).
  // "Consulenza online" va col mestiere principale.
  function suggestedFor(slug: ProfessionalCategorySlug): string[] {
    return [
      // Prima le prestazioni delle abilitazioni spuntate (lettera A → "Certificazione impianto").
      ...new Set([...qualificationServicesFor(installerQualifications, slug), ...(searchedServices[slug] ?? []), ...POPULAR_SERVICES[slug], ...(standardServices[slug] ?? []), ...(remoteAvailable && slug === categorySlugs[0] ? ["Consulenza online"] : [])]),
    ];
  }
  // Mestiere di una prestazione: quello salvato; per le prestazioni di prima
  // (senza mestiere) quello che la suggerisce, altrimenti il principale.
  function serviceCategory(service: { name: string; categorySlug: string | null }): ProfessionalCategorySlug | undefined {
    return serviceCategoryOf(service, categorySlugs, suggestedFor);
  }
  // Traslochi e sgomberi (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md):
  // da privato niente trasporti, sgomberi solo con il numero dell'Albo.
  function movingBlockedNote(name: string, slug: ProfessionalCategorySlug | null): string | null {
    if (!isMovingService({ name, categorySlug: slug }, categorySlugs)) return null;
    const blocked = movingServiceBlocked(name, { isPrivate: isPrivateWorker, wasteRegisterNumber });
    if (!blocked) return null;
    return blocked === "NEEDS_VAT" ? "Serve la partita IVA: quando salvi, questo lavoro viene tolto." : "Serve il numero dell'Albo gestori ambientali: scrivilo qui sopra, altrimenti quando salvi questo lavoro viene tolto.";
  }
  function handleImageFile(file: File) {
    setImageError(null);
    setCropImageSrc(localPreviewUrl(file));
  }

  // L'URL blob va revocato solo qui, dal genitore, quando la modale si
  // chiude (annulla o conferma) — non dentro ImageCropModal con un effetto
  // legato al mount/unmount: in dev React StrictMode monta/smonta/rimonta
  // ogni componente una volta per verificarne gli effetti, e questo
  // revocava l'URL subito dopo la sua creazione, rompendo l'anteprima.
  function closeCropModal() {
    if (cropImageSrc) URL.revokeObjectURL(cropImageSrc);
    setCropImageSrc(null);
  }

  async function handleCropConfirm(blob: Blob) {
    closeCropModal();
    setImageError(null);
    setIsUploadingImage(true);
    try {
      const result = await apiClient.uploadMyProfessionalImage(token as string, blob);
      setImageUrl(result.imageUrl);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "Errore durante il caricamento dell'immagine.");
    } finally {
      setIsUploadingImage(false);
    }
  }

  // Dal file scelto, dalla webcam o dal telefono col codice QR (PhotoPicker,
  // docs/changelog/2026-11-17-piu-foto-dal-telefono.md).
  async function addPortfolioFile(file: File) {
    setPortfolioPhotoError(null);
    setIsUploadingPortfolioPhoto(true);
    try {
      const result = await apiClient.uploadMyPortfolioPhoto(token as string, file, { care: categorySlugs.some(isCareCategory) });
      setPortfolioUrls((prev) => [...prev, result.imageUrl].slice(0, MAX_PORTFOLIO_PHOTOS));
    } catch (err) {
      setPortfolioPhotoError(err instanceof Error ? err.message : "Errore durante il caricamento della foto.");
    } finally {
      setIsUploadingPortfolioPhoto(false);
    }
  }

  // Più foto o video scelti insieme (richiesta di Luca del 18/11,
  // docs/changelog/2026-11-18-luci-ia-solo-con-ia.md): uno alla volta, fino ai posti liberi.
  async function addPortfolioFiles(files: File[]) {
    const kept = files.slice(0, Math.max(0, MAX_PORTFOLIO_PHOTOS - portfolioUrls.length));
    setPortfolioNotice(
      files.length > kept.length
        ? `Si possono aggiungere fino a ${MAX_PORTFOLIO_PHOTOS} foto o video: ne abbiamo ${kept.length === 1 ? "aggiunto 1" : `aggiunti ${kept.length}`}.`
        : null,
    );
    for (const file of kept) await addPortfolioFile(file);
  }

  function removePortfolioPhoto(url: string) {
    setPortfolioUrls((prev) => prev.filter((u) => u !== url));
  }

  // Elenco suggerito per "Lingue parlate" — richiesta esplicita dell'utente:
  // mostrato già a fuoco (non solo dopo aver digitato), ordinato per numero
  // reale di volte in cui quella lingua è già stata inserita da altri
  // professionisti (mai alfabetico), primi 10 risultati. Candidati =
  // l'elenco curato più ogni lingua reale già in uso ma non presente lì
  // (mai perdere un dato reale solo perché non era nella lista statica).
  const languagePopularityMap = new Map(languagePopularity.map((l) => [l.name.toLowerCase(), l.count]));
  const languageCandidates = new Set(CANDIDATE_LANGUAGES);
  for (const l of languagePopularity) languageCandidates.add(l.name);
  const languageQuery = newLanguage.trim().toLowerCase();
  const languageSuggestions = Array.from(languageCandidates)
    .filter((lang) => !spokenLanguages.includes(lang))
    .filter((lang) => !languageQuery || lang.toLowerCase().includes(languageQuery))
    .sort((a, b) => {
      const countDiff = (languagePopularityMap.get(b.toLowerCase()) ?? 0) - (languagePopularityMap.get(a.toLowerCase()) ?? 0);
      if (countDiff !== 0) return countDiff;
      return a.localeCompare(b, "it");
    })
    .slice(0, 10);

  const visibilityStatus = preview ? VISIBILITY_STATUS[preview.visibility] : null;
  const journey = preview && verification && subscription !== undefined ? setupJourney(verification, !!preview.profile.stripeVerified, subscription) : null;
  const identityStep = journey?.find((step) => step.key === "identity") ?? null;
  const paymentsStep = journey?.find((step) => step.key === "payments") ?? null;
  const nextStep = journey ? journeyCurrent(journey) : null;

  // L'errore di un campo vale finché il campo resta sbagliato.
  const fieldError = errorField !== null ? profileProblem(errorField) : null;
  const shownError = errorField !== null ? (fieldError?.message ?? null) : error;
  const invalid = (field: ProfileField) => (fieldError !== null && sameProfileField(fieldError.field, field)) || undefined;
  const invalidPrice =
    fieldError && typeof fieldError.field !== "string" && fieldError.price ? { index: fieldError.field.serviceIndex, which: fieldError.price } : null;

  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4" gap="5">
      {mode === "preview" ? (
        <YStack width="100%" maxWidth={920} gap="5">
          <XStack justifyContent="space-between" alignItems="flex-end" gap="3" flexWrap="wrap">
            <YStack gap="1" flex={1} minWidth={220}>
              <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="8" color={brand.inchiostro}>
                Profilo pubblico
              </Text>
              <Text color={brand.grafite70}>Così ti vedono i clienti su {BRAND.name}.</Text>
            </YStack>
            <Button
              variant="primary"
              icon={<Icon name="pencil" size={16} strokeWidth={2} color="#FFFFFF" />}
              onPress={() => {
                setSaved(false);
                openEdit();
                window.scrollTo({ top: 0 });
              }}
            >
              Modifica profilo
            </Button>
          </XStack>

          {saved ? (
            <XStack alignItems="center" gap="2" padding="3" borderRadius={20} backgroundColor={brand.cianografiaVelo}>
              <Icon name="check" size={16} strokeWidth={2.5} color={brand.cianografiaScuro} />
              <Text fontWeight="700" color={brand.cianografiaScuro}>
                Profilo salvato
              </Text>
            </XStack>
          ) : null}

          {preview && visibilityStatus ? (
            <div className="profile-status">
              <div className={`profile-visibility is-${visibilityStatus.tone}`}>
                <span className="profile-visibility-dot" aria-hidden="true" />
                <span className="profile-visibility-text">{visibilityStatus.label}</span>
                {/* Badge Verificato in breve accanto allo stato (docs/CHANGELOG.md §252). */}
                {verified ? (
                  <span className="profile-verify-chip is-verified" title="Documento d'identità e dati fiscali controllati da noi">
                    <Icon name="badge-check" size={14} strokeWidth={2} color={brand.verificato} />
                    Verificato
                  </span>
                ) : null}
                {preview.visibility === "PUBLIC" ? (
                  <Link href={professionalPath(preview.profile)} target="_blank" className="profile-visibility-link">
                    Apri la pagina pubblica ↗
                  </Link>
                ) : preview.visibility === "NOT_CONFIRMED" ? (
                  <button type="button" className="profile-visibility-link" onClick={openEdit}>
                    Controlla e salva →
                  </button>
                ) : null}
              </div>
              {/* Cosa non può ancora fare, un pallino per ciascuno, e un solo
                  prossimo passo (richieste dell'utente, docs/CHANGELOG.md §260, §262). */}
              {identityStep && identityStep.state !== "done" ? (
                <div className="profile-visibility is-warn">
                  <span className="profile-visibility-dot" aria-hidden="true" />
                  <span className="profile-visibility-text">
                    {identityStep.state === "waiting"
                      ? "Identità in verifica: presto potrai rispondere ai preventivi"
                      : // Nella ricerca compare dopo chi può già rispondere (collaudo E-09).
                        "Non puoi ancora rispondere: finché non verifichi l'identità, nella ricerca compari dopo gli altri"}
                  </span>
                </div>
              ) : null}
              {paymentsStep && paymentsStep.state !== "done" ? (
                <div className="profile-visibility is-warn">
                  <span className="profile-visibility-dot" aria-hidden="true" />
                  <span className="profile-visibility-text">Non puoi ancora ricevere pagamenti online</span>
                </div>
              ) : null}
              {nextStep?.action ? (
                <div className="profile-status-next">
                  <span>
                    <span className="profile-status-next-label">Prossimo passo</span>
                    <span className="profile-status-next-title">{nextStep.title}</span>
                  </span>
                  <Link href={nextStep.action.href} style={{ textDecoration: "none" }}>
                    <Button tabIndex={-1} variant="primary">{nextStep.action.label}</Button>
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="profile-preview-frame">
            <div className="profile-preview-bar">
              <span className="profile-preview-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>
                <Icon name="eye" size={14} strokeWidth={2} color={brand.grafite70} />
                Anteprima
              </span>
            </div>
            {preview ? (
              <Suspense fallback={null}>
                <ProfessionalDetailContent professional={preview.profile} preview />
              </Suspense>
            ) : (
              <YStack padding="6" alignItems="center">
                <Text color={brand.grafite70} textAlign="center">
                  Anteprima non disponibile al momento.
                </Text>
              </YStack>
            )}
          </div>
        </YStack>
      ) : (
      <YStack width="100%" maxWidth={760} gap="5">
        <YStack gap="2">
          {isFirstProfileSave ? null : (
            <button
              type="button"
              className="profile-back-link"
              onClick={() => {
                if (isDirty) setConfirmDiscard(true);
                else discardChanges();
              }}
            >
              <Icon name="chevron-left" size={16} strokeWidth={2} color={brand.cianografiaScuro} />
              Torna all&apos;anteprima
            </button>
          )}
          {isFirstProfileSave ? (
            <span className="profile-welcome-eyebrow">
              <Icon name="check" size={14} strokeWidth={2.6} color={brand.cianografiaScuro} />
              Account creato
            </span>
          ) : null}
          <Text ref={editTitleRef as never} tabIndex={-1} className="step-focus-target" render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="8" color={brand.inchiostro}>
            {isFirstProfileSave ? "Ora il tuo profilo pubblico" : "Modifica profilo"}
          </Text>
          <Text color={brand.grafite70}>
            {isFirstProfileSave
              ? "Per salvarlo servono nome, mestiere e città, il resto puoi aggiungerlo dopo. Per comparire nelle ricerche ti chiediamo poi i dati fiscali."
              : `Queste informazioni sono visibili pubblicamente su ${BRAND.name} e determinano in quali ricerche compari.`}
          </Text>
          {isFirstProfileSave ? (
            <RequiredFieldsProgress
              items={[
                { label: "Nome", done: businessName.trim().length >= 2, sectionId: "profilo-identita" },
                { label: "Mestiere", done: categorySlugs.length > 0, sectionId: "profilo-mestieri" },
                { label: "Città", done: city.trim().length > 0, sectionId: "profilo-identita" },
              ]}
            />
          ) : null}
          {isFirstProfileSave && chosenTier ? (
            <XStack>
              <ChosenPlanChip tier={chosenTier} />
            </XStack>
          ) : null}
        </YStack>

        {/* Indice dei riquadri: la pagina è lunga quasi 9.000 px sul telefono
            (docs/changelog/2026-11-02-registrazione-pro-grafica.md). */}
        <ProfileIndex />

        {needsConfirmation ? (
          <Surface gap="2" borderColor={brand.cianografia} borderWidth={1}>
            <Text fontWeight="700" color={brand.grafite}>
              Controlla i dati e salva il profilo
            </Text>
            {/* Una riga per azione (Luca 23/12/2026, "meno parole" scelta 3, docs/changelog/2026-12-23-meno-parole-sul-sito.md). */}
            <Text color={brand.grafite70} data-riga-breve>
              I clienti non ti vedono ancora. Controlla i dati e premi &quot;Salva profilo&quot; in fondo: da lì ricevi le richieste.
            </Text>
          </Surface>
        ) : null}

        {/* Sezione "Identità" — immagine, nome attività, città/indirizzo
            (spostati qui subito sotto il nome, richiesta esplicita
            dell'utente) e "Verbale Cognitivo" F5.2: pagina lunghissima
            spezzata in blocchi percepibili invece di un unico scroll. */}
        <Surface gap="4" id="profilo-identita" className="profile-section">
          <SectionTitle>Identità</SectionTitle>

          <YStack gap="2">
            <FieldLabel>Immagine profilo</FieldLabel>
            <YStack flexDirection="row" alignItems="center" gap="3">
              <YStack
                width={72}
                height={96}
                borderRadius={12}
                backgroundColor={brand.gesso}
                alignItems="center"
                justifyContent="center"
                overflow="hidden"
                borderWidth={1}
                borderColor={brand.filetto}
              >
                {imageUrl ? (
                  <Image src={imageUrl} alt="" width={72} height={96} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <Camera size={28} strokeWidth={1.5} color={brand.grafite70} />
                )}
              </YStack>
              <YStack gap="1" flex={1} maxWidth={400} alignItems="flex-start">
                <PhotoPicker
                  accept="image/*"
                  disabled={isUploadingImage}
                  onFile={handleImageFile}
                  trigger={(open) => (
                    <Button
                      variant="secondary"
                      size="3"
                      height={40}
                      disabled={isUploadingImage}
                      opacity={isUploadingImage ? 0.6 : 1}
                      onPress={open}
                    >
                      {isUploadingImage ? (
                        <XStack alignItems="center" gap="2">
                          <Text color={brand.grafite} fontWeight="600">
                            Caricamento
                          </Text>
                          <UploadingDots dotSize={4} color={brand.grafite} />
                        </XStack>
                      ) : imageUrl ? (
                        "Cambia immagine"
                      ) : (
                        "Carica immagine"
                      )}
                    </Button>
                  )}
                />
                {imageError ? (
                  <Text color={brand.urgenza} fontSize={13} flexShrink={1}>
                    {imageError}
                  </Text>
                ) : null}
              </YStack>
            </YStack>
          </YStack>

          <YStack gap="2">
            <FieldLabel>Immagine di copertina</FieldLabel>
            <CoverPicker
              token={token as string}
              deferred={isFirstProfileSave}
              onDeferredFile={(file) => {
                pendingCoverFileRef.current = file;
              }}
              externalError={coverError}
              categorySlugs={categorySlugs}
              owner={{
                name: businessName.trim(),
                imageUrl,
                subtitle: [PROFESSIONAL_CATEGORIES.find((category) => category.slug === categorySlugs[0])?.label, city.trim()].filter(Boolean).join(" a "),
              }}
              value={cover}
              onChange={(next) => {
                setCover(next);
                setCoverError(null);
                // Prima del primo salvataggio non c'è un'anteprima da ricaricare.
                if (!isFirstProfileSave) loadPreview();
              }}
            />
          </YStack>

          <YStack gap="2">
            <FieldLabel>Nome attività</FieldLabel>
            <input
              ref={businessNameInputRef}
              id={PROFILE_FIELD_ID.nome}
              aria-label="Nome attività"
              aria-invalid={companyNameForPrivate || invalid("nome")}
              aria-describedby={companyNameForPrivate ? "nome-societa-privato" : undefined}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Es. Rossi Impianti"
              style={companyNameForPrivate || invalid("nome") ? { ...inputStyle, borderColor: brand.urgenza } : inputStyle}
            />
            {companyNameForPrivate ? (
              <Text id="nome-societa-privato" fontSize={13} color={brand.urgenza}>
                Da privato senza partita IVA non si può usare il nome di una società (S.R.L. o simili). Toglila, oppure{" "}
                <Link href="/dashboard/fiscale" style={{ color: brand.cianografiaScuro, fontWeight: 700, textDecoration: "underline" }}>
                  cambia il tipo di attività
                </Link>
                .
              </Text>
            ) : null}
          </YStack>

          <YStack gap="1">
            <FieldLabel>Posizione</FieldLabel>
            {/* Prima diceva "comparirà esattamente lì sulla mappa": non era vero, e "vicino a te" alla prova alla cieca si leggeva come "vicino a chi?"; sulla mappa la posizione è
                spostata di circa 1 km (`publicPosition`), tranne con una sede aperta al pubblico (CLAUDE.md §5.11). */}
            <Text fontSize={13} color={brand.grafite70} data-riga-breve>
              La città è obbligatoria, l&apos;indirizzo è facoltativo.{" "}
              <InfoTip label="dove compari sulla mappa" title="Dove compari sulla mappa">
                La città ti fa trovare nelle ricerche per zona. Se aggiungi l&apos;indirizzo, sulla mappa dei risultati compari vicino a lì, a circa 1 km,
                invece che al centro della città: nessuno vede dove abiti. L&apos;indirizzo preciso si vede solo se hai una sede aperta al pubblico.
              </InfoTip>
            </Text>
          </YStack>

          <YStack gap="2">
            <FieldLabel>Città in cui operi</FieldLabel>
            {/* Bianco con il bordo degli altri campi, come in Account: grigio
                sembrava già scelto o non modificabile
                (docs/changelog/2026-11-19-campi-obbligatori-profilo.md). */}
            <YStack
              className="guided-city guided-city-inline guided-city-round"
              borderWidth={1}
              borderColor={invalid("citta") ? brand.urgenza : brand.bordoCampo}
              borderRadius={10}
              backgroundColor="#ffffff"
            >
              <Autocomplete
                id={PROFILE_FIELD_ID.citta}
                items={comuni?.allItalianCityNames() ?? NO_CITIES}
                getKey={(item) => item}
                getLabel={(item) => item}
                onSelect={setCity}
                value={city}
                onChangeText={setCity}
                aria-label="Città"
                placeholder="Es. Milano"
                size="5"
                minChars={3}
              />
            </YStack>
            {/* La zona di lavoro di partenza si vede subito, non solo in fondo
                alla pagina (docs/changelog/2026-12-15-zona-di-lavoro-35-km.md). */}
            {comuni?.findComuneByName(city) ? (
              <Text fontSize={13} color={brand.grafite70}>
                {`Ricevi le richieste dei clienti fino a ${engagementRadiusKm} km da ${comuni.findComuneByName(city)?.name}. `}
                {token && engagementLocation ? (
                  <a
                    href="#raggio-di-ingaggio"
                    style={{ color: brand.cianografiaScuro, fontWeight: 700, textDecoration: "underline" }}
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById("raggio-di-ingaggio")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    Puoi cambiarlo
                  </a>
                ) : (
                  "Puoi cambiarlo in fondo alla pagina, dopo aver salvato il profilo."
                )}
              </Text>
            ) : null}
          </YStack>

          <YStack gap="2">
            <FieldLabel>Indirizzo preciso (opzionale)</FieldLabel>
            <AddressAutocompleteInput
              ariaLabel="Indirizzo preciso (opzionale)"
              value={address}
              onChange={(value) => {
                setAddress(value);
                setAddressCoords(null);
                setAddressComune(null);
              }}
              onSelect={(selected) => {
                setAddressCoords({ latitude: selected.latitude, longitude: selected.longitude });
                // Città vuota: la si ricava dal comune dell'indirizzo scelto. Città
                // diversa: non la si cambia da sola (decide dove compari nella
                // ricerca), una riga propone di usarla
                // (docs/changelog/2026-12-01-suggerimenti-indirizzo-comune.md).
                const comune = comuni?.findComuneByName(selected.locality ?? "");
                if (!comune) return setAddressComune(null);
                if (!city.trim()) setCity(comune.name);
                setAddressComune(city.trim() && comuni?.findComuneByName(city)?.name !== comune.name ? comune.name : null);
              }}
              placeholder="Es. Via Roma 5, Bari"
              style={inputStyle}
              biasTowards={(() => {
                const comune = comuni?.findComuneByName(city);
                return comune ? { latitude: comune.lat, longitude: comune.lon } : null;
              })()}
            />
            {addressComune && comuni?.findComuneByName(city)?.name !== addressComune ? (
              <XStack role="status" alignItems="center" gap="3" flexWrap="wrap" padding="3" borderRadius={10} backgroundColor={brand.gesso}>
                <Text fontSize={14} color={brand.grafite} flex={1} minWidth={200}>
                  {`L'indirizzo è a ${addressComune}, la città del profilo è ${comuni?.findComuneByName(city)?.name ?? city.trim()}.`}
                </Text>
                <Button
                  variant="secondary"
                  size="3"
                  height={40}
                  onPress={() => {
                    setCity(addressComune);
                    setAddressComune(null);
                  }}
                >
                  {`Usa ${addressComune}`}
                </Button>
              </XStack>
            ) : null}
            <Text fontSize={13} color={brand.grafite70}>
              {publicOffice && address.trim()
                ? "Si vede nel tuo profilo pubblico, con il punto esatto sulla mappa."
                : "Nessuno vede l'indirizzo: sulla mappa compari a circa 1 km da lì."}
            </Text>
          </YStack>
          {/* Solo chi ha un negozio, un laboratorio o un ufficio aperto ai clienti
              mostra l'indirizzo: per chi lavora da casa resta privato
              (docs/changelog/2026-12-01-correzioni-security-review.md). */}
          {address.trim() ? (
            <XStack
              alignItems="center"
              gap="3"
              cursor="pointer"
              onPress={() => setPublicOffice((v) => !v)}
              onKeyDown={keyActivate(() => setPublicOffice((v) => !v))}
              role="checkbox"
              aria-checked={publicOffice}
            >
              <YStack
                width={22}
                height={22}
                borderRadius="2"
                borderWidth={2}
                borderColor={publicOffice ? brand.cianografia : brand.filetto}
                backgroundColor={publicOffice ? brand.cianografia : brand.calce}
                alignItems="center"
                justifyContent="center"
              >
                {publicOffice ? <Icon name="check" size={14} strokeWidth={2} color="white" /> : null}
              </YStack>
              <YStack flex={1} gap="1">
                <Text fontWeight="600" color={brand.grafite}>
                  È una sede aperta al pubblico
                </Text>
                <Text fontSize={13} color={brand.grafite70}>
                  Negozio, laboratorio o ufficio dove i clienti possono venire. Se lavori da casa lasciala vuota.
                </Text>
              </YStack>
            </XStack>
          ) : null}
        </Surface>

        {/* Sezione "Categorie e presentazione" — la Bio si sposta qui,
            subito sotto la scelta delle categorie (richiesta esplicita
            dell'utente), "(opzionale)" tolto dall'etichetta pur restando
            un campo facoltativo lato validazione. */}
        <Surface gap="4" id="profilo-mestieri" className="profile-section">
          <SectionTitle>Categorie e presentazione</SectionTitle>

          <YStack gap="2">
            <FieldLabel>Categorie</FieldLabel>
            <div id={PROFILE_FIELD_ID.categorie} className={invalid("categorie") ? "field-invalid-frame" : undefined}>
              <CategoryMultiPicker value={categorySlugs} onChange={setCategorySlugs} />
            </div>
          </YStack>

          {categorySlugs.length > 0 ? (
            <YStack gap="2">
              <FieldLabel>Specializzazioni</FieldLabel>
              <Text fontSize="2" color={brand.grafite70}>
                Scegli in cosa sei più forte: i clienti ti trovano anche cercando quel lavoro.
              </Text>
              {categorySlugs.map((slug) => (
                <YStack key={slug} gap="2">
                  {categorySlugs.length > 1 ? (
                    <Text fontSize="2" fontWeight="600" color={brand.grafite}>
                      {PROFESSIONAL_CATEGORIES.find((category) => category.slug === slug)?.label}
                    </Text>
                  ) : null}
                  <XStack flexWrap="wrap" gap="2">
                    {categorySubTags(slug).map((tag) => {
                      const selected = subTags.includes(tag);
                      return (
                        <XStack
                          key={tag}
                          alignItems="center"
                          gap="1"
                          minHeight={40}
                          paddingHorizontal="3"
                          borderRadius={999}
                          borderWidth={1}
                          borderColor={selected ? brand.cianografia : brand.filetto}
                          backgroundColor={selected ? brand.cianografiaVelo : brand.calce}
                          cursor="pointer"
                          onPress={() => setSubTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]))}
                          onKeyDown={keyActivate(() => setSubTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag])))}
                          role="checkbox"
                          aria-checked={selected}
                          aria-label={subTagLabel(tag)}
                        >
                          {selected ? <Icon name="check" size={14} color={brand.cianografiaScuro} /> : null}
                          <Text fontSize="3" fontWeight="600" color={selected ? brand.cianografiaScuro : brand.grafite}>
                            {subTagLabel(tag)}
                          </Text>
                        </XStack>
                      );
                    })}
                  </XStack>
                </YStack>
              ))}
            </YStack>
          ) : null}

          <YStack gap="2" id="profilo-presentazione">
            <FieldLabel>Presentazione</FieldLabel>
            <YStack gap="2" padding="3" backgroundColor={brand.gesso} borderRadius="4">
              {/* Chiusi di serie (docs/CHANGELOG.md §349): sei righe sempre
                  aperte prima del campo. */}
              <details className="bio-tips">
                <summary>
                  <Icon name="lightbulb" size={14} color={brand.cianografiaScuro} />
                  Consigli per una bio più professionale
                </summary>
                <YStack gap="1" paddingTop="2">
                  {BIO_TIPS.map((tip) => (
                    <XStack key={tip} gap="2" alignItems="flex-start">
                      <Text fontSize={13} color={brand.cianografiaScuro}>
                        ·
                      </Text>
                      <Text fontSize={13} color={brand.grafite70} flex={1}>
                        {tip}
                      </Text>
                    </XStack>
                  ))}
                </YStack>
              </details>
              {!bio.trim() ? (
                <Text
                  fontSize={13}
                  fontWeight="600"
                  color={brand.cianografiaScuro}
                  alignSelf="flex-start"
                  cursor="pointer"
                  role="button"
                  onPress={() => setBio(BIO_EXAMPLE)}
                >
                  Usa un esempio come punto di partenza
                </Text>
              ) : null}
            </YStack>
            <textarea id="profilo-campo-presentazione" aria-label="Presentazione"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Presenta la tua attività in poche righe."
              rows={4}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </YStack>
        </Surface>

        {/* Segnali di fiducia dichiarati (CEO, consiglio esperti — CPO:
            "anni di esperienza, certificazioni, assicurazione RC come campi
            strutturati", oggi solo testo libero in bio, non filtrabile né
            riconoscibile). Nessuna verifica documentale dietro — stesso
            principio già seguito per le qualifiche professionali nel resto
            del prodotto: autodichiarate, mai confuse con `verified`. */}
        <Surface gap="4" id="profilo-esperienza" className="profile-section">
          <XStack alignItems="center" gap="2">
            <Icon name="shield" size={18} strokeWidth={1.5} color={brand.cianografiaScuro} />
            <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite}>
              Esperienza e affidabilità
            </Text>
          </XStack>
          <Text fontSize={13} color={brand.grafite70}>
            Dati dichiarati da te, mostrati sul tuo profilo pubblico per aiutare i clienti a scegliere.
          </Text>

          <YStack gap="2">
            <Text fontFamily="body" fontSize={16} fontWeight="600" color={brand.grafite}>
              Anni di esperienza
            </Text>
            <input
              id={PROFILE_FIELD_ID.anni}
              aria-label="Anni di esperienza"
              aria-invalid={invalid("anni")}
              type="number"
              min={0}
              max={80}
              value={yearsOfExperience}
              onChange={(e) => setYearsOfExperience(e.target.value)}
              placeholder="Es. 10"
              style={{ ...inputStyle, maxWidth: 160, ...(invalid("anni") ? { borderColor: brand.urgenza } : {}) }}
            />
          </YStack>

          <InstallerQualificationsPicker categorySlugs={categorySlugs} value={installerQualifications} onChange={setInstallerQualifications} isPrivate={isPrivateWorker} />

          {/* Registro F-gas (docs/changelog/2026-11-23-termoidraulico.md): solo per chi tocca il gas di condizionatori e frigoriferi. */}
          {hasFgasCategory(categorySlugs) ? (
            <YStack gap="2">
              <label htmlFor="profilo-fgas">
                <Text fontFamily="body" fontSize={16} fontWeight="600" color={brand.grafite}>
                  Numero di iscrizione al Registro F-gas (facoltativo)
                </Text>
              </label>
              <Text fontSize={13} color={brand.grafite70}>
                Serve per installare o ricaricare condizionatori, pompe di calore e frigoriferi. Lo trovi sul certificato. Sul profilo i clienti
                possono controllarlo sul registro pubblico.
              </Text>
              <input
                id="profilo-fgas"
                value={fgasRegistrationNumber}
                onChange={(e) => setFgasRegistrationNumber(e.target.value)}
                maxLength={FGAS_NUMBER_MAX_LENGTH}
                autoComplete="off"
                placeholder="Numero sul certificato"
                style={{ ...inputStyle, maxWidth: 320 }}
              />
            </YStack>
          ) : null}

          <YStack gap="2">
            <Text fontFamily="body" fontSize={16} fontWeight="600" color={brand.grafite}>
              Certificazioni e qualifiche
            </Text>
            <textarea aria-label="Certificazioni e qualifiche"
              value={certifications}
              onChange={(e) => setCertifications(e.target.value)}
              placeholder={certificationsExample(categorySlugs)}
              rows={2}
              maxLength={500}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </YStack>

          <YStack
                flexDirection="row"
                alignItems="center"
                gap="3"
                cursor="pointer"
                onPress={() => setHasLiabilityInsurance((v) => !v)}
                onKeyDown={keyActivate(() => setHasLiabilityInsurance((v) => !v))}
                role="checkbox"
                aria-checked={hasLiabilityInsurance}
              >
            <YStack
                  width={22}
                  height={22}
                  borderRadius="2"
                  borderWidth={2}
                  borderColor={hasLiabilityInsurance ? brand.cianografia : brand.filetto}
                  backgroundColor={hasLiabilityInsurance ? brand.cianografia : brand.calce}
                  alignItems="center"
                  justifyContent="center"
                  flexShrink={0}
                >
              {hasLiabilityInsurance ? <Icon name="check" size={14} strokeWidth={2} color="white" /> : null}
            </YStack>
            <Text fontWeight="600" color={brand.grafite}>
              Ho un'assicurazione di responsabilità civile professionale (RC)
            </Text>
          </YStack>
          <Text fontSize={13} color={brand.grafite70} data-riga-breve>
            Spuntala solo se la polizza è attiva: compare il bollino &quot;Assicurazione RC dichiarata&quot;.{" "}
            <InfoTip label="assicurazione RC" title="Assicurazione RC">
              Se la spunti, sul tuo profilo e nei risultati compare il bollino &quot;Assicurazione RC dichiarata&quot;, e i clienti che filtrano per
              assicurazione ti trovano. Non la controlliamo noi: la dichiari tu, quindi spuntala solo se la polizza è attiva.
            </InfoTip>
          </Text>
        </Surface>

        <YStack
              flexDirection="row"
              alignItems="center"
              gap="3"
              padding="3"
              backgroundColor={brand.calce}
              borderWidth={1}
              borderColor={brand.filetto}
              borderRadius="4"
              cursor="pointer"
              onPress={() => setRemoteAvailable((v) => !v)}
              onKeyDown={keyActivate(() => setRemoteAvailable((v) => !v))}
              role="checkbox"
              aria-checked={remoteAvailable}
            >
          <YStack
                width={22}
                height={22}
                borderRadius="2"
                borderWidth={2}
                borderColor={remoteAvailable ? brand.cianografia : brand.filetto}
                backgroundColor={remoteAvailable ? brand.cianografia : brand.calce}
                alignItems="center"
                justifyContent="center"
              >
            {remoteAvailable ? <Icon name="check" size={14} strokeWidth={2} color="white" /> : null}
          </YStack>
          <YStack flex={1} gap="1">
            <XStack alignItems="center" gap="2">
              <Icon name="video" size={16} strokeWidth={1.5} color={brand.grafite} />
              <Text fontWeight="600" color={brand.grafite}>
                Offro anche consulenza online
              </Text>
            </XStack>
            <Text fontSize={13} color={brand.grafite70}>
              Compari nella ricerca &quot;Online&quot; della home: i clienti possono contattarti da remoto, ovunque si trovino.
            </Text>
          </YStack>
        </YStack>

        <Surface gap="3" id="profilo-preavviso" className="profile-section">
          <SectionTitle>Preavviso per annullare</SectionTitle>
          <Text fontSize={13} color={brand.grafite70}>
            Se il cliente deve annullare, quanto prima deve avvisarti? È già scelto nei tuoi preventivi e puoi cambiarlo ogni volta.
          </Text>
          <XStack gap="2" flexWrap="wrap">
            {CANCELLATION_NOTICE_OPTIONS.map((hours) => (
              <Chip key={hours} selected={cancellationNoticeHours === hours} onPress={() => setCancellationNoticeHours(hours)}>
                {cancellationNoticeLabel(hours)}
              </Chip>
            ))}
          </XStack>
          {/* Scelta di partenza sull'acconto online, come nel preventivo (Luca, 11/11, docs/changelog/2026-11-11-rosso-solo-errori.md). */}
          <YStack gap="1" role="radiogroup" aria-label="Acconto online se il cliente annulla più tardi">
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              Se annulla più tardi, l&apos;acconto online:
            </Text>
            {[
              { keep: false, label: "Torna sempre al cliente" },
              { keep: true, label: `Resta a me, al massimo il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo` },
            ].map((option) => (
              <label key={String(option.keep)} style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 16, color: brand.grafite, minHeight: 32 }}>
                <input
                  type="radio"
                  name="profilo-acconto-trattenuto"
                  checked={lateCancelKeepsDeposit === option.keep}
                  onChange={() => setLateCancelKeepsDeposit(option.keep)}
                  style={{ accentColor: brand.verificato, width: 22, height: 22, flexShrink: 0, margin: 0 }}
                />
                {option.label}
              </label>
            ))}
            <Text fontSize={13} color={brand.grafite70}>
              Vale solo quando il cliente paga l&apos;acconto online. Il cliente lo legge prima di accettare.
              {!isPrivateWorker ? ` ${WITHDRAWAL_KEEP_DEPOSIT_NOTE}` : ""}
            </Text>
          </YStack>
        </Surface>

        <Surface gap="3" id="profilo-prestazioni" className="profile-section">
          <SectionTitle>Prestazioni offerte</SectionTitle>
          {/* Riga che spiega e prezzo che si apre a richiesta
              (docs/changelog/2026-11-17-prestazioni-veloci.md). */}
          <ServicesEditor
            services={services}
            setServices={setServices}
            invalidPrice={invalidPrice}
            categorySlugs={categorySlugs}
            suggestedFor={suggestedFor}
            serviceCategory={serviceCategory}
            blockedNote={movingBlockedNote}
            groupNote={(slug, blockedNames) =>
              slug === MOVING_CATEGORY ? (
                <MovingServicesNote isPrivate={isPrivateWorker} blockedNames={blockedNames} registerNumber={wasteRegisterNumber} onRegisterNumber={setWasteRegisterNumber} />
              ) : null
            }
            datalistNames={[...new Set([...ALL_SUGGESTED_SERVICES, ...Object.values(standardServices).flatMap((names) => names ?? [])])]}
          />
          {/* Richieste in attesa del mestiere scritto (docs/changelog/2026-11-17-richieste-in-attesa.md). */}
          <WaitingRequestsNearby token={token} city={city} texts={[...services.map((service) => service.name), certifications]} />
        </Surface>

        <Surface gap="3" id="profilo-lingue" className="profile-section">
          <SectionTitle>Lingue parlate</SectionTitle>
          <Text fontSize={13} color={brand.grafite70}>
            Usate dai clienti per filtrare la ricerca (es. &quot;Inglese&quot;, &quot;Francese&quot;).
          </Text>
          <XStack flexWrap="wrap" gap="2">
            {spokenLanguages.map((lang, index) => (
              <XStack
                key={`${lang}-${index}`}
                alignItems="center"
                gap="1"
                paddingHorizontal="3"
                paddingVertical="2"
                borderRadius="10"
                borderWidth={1}
                borderColor={brand.filetto}
                backgroundColor={brand.calce}
              >
                <Text fontSize={16} color={brand.grafite}>
                  {lang}
                </Text>
                {/* Area di tocco 32x32 dentro la pillola, il segno resta piccolo (collaudo L-13). */}
                <XStack
                  width={32}
                  height={32}
                  marginVertical={-6}
                  marginRight={-8}
                  borderRadius="10"
                  alignItems="center"
                  justifyContent="center"
                  cursor="pointer"
                  onPress={() => setSpokenLanguages((prev) => prev.filter((_, i) => i !== index))}
                  role="button"
                  aria-label={`Rimuovi ${lang}`}
                >
                  <X size={13} strokeWidth={2} color={brand.urgenza} />
                </XStack>
              </XStack>
            ))}
          </XStack>
          <YStack position="relative" gap="2">
            <XStack gap="2" alignItems="center">
              <input aria-label="Aggiungi una lingua"
                value={newLanguage}
                onChange={(e) => setNewLanguage(e.target.value)}
                onFocus={() => setIsLanguageFieldFocused(true)}
                onBlur={() => setTimeout(() => setIsLanguageFieldFocused(false), 150)}
                placeholder="Cerca una lingua..."
                style={{ ...smallInputStyle, flex: 1, minWidth: 160 }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  const trimmed = newLanguage.trim();
                  if (trimmed && !spokenLanguages.includes(trimmed)) {
                    setSpokenLanguages((prev) => [...prev, trimmed]);
                  }
                  setNewLanguage("");
                }}
              />
              <Button
                variant="ghost"
                size="3"
                height={40}
                onPress={() => {
                  const trimmed = newLanguage.trim();
                  if (trimmed && !spokenLanguages.includes(trimmed)) {
                    setSpokenLanguages((prev) => [...prev, trimmed]);
                  }
                  setNewLanguage("");
                }}
              >
                + Aggiungi
              </Button>
            </XStack>

            {/* Elenco selezionabile — richiesta esplicita dell'utente: già
                visibile a fuoco, ordinato per quante volte quella lingua è
                già stata inserita da altri professionisti (dato reale), non
                in ordine alfabetico. */}
            {isLanguageFieldFocused && languageSuggestions.length > 0 ? (
              <YStack
                    position="absolute"
                    top="100%"
                    left={0}
                    right={0}
                    marginTop="1"
                    backgroundColor={brand.calce}
                    borderWidth={1}
                    borderColor={brand.filetto}
                    borderRadius="3"
                    overflow="hidden"
                    zIndex={10}
                    shadowColor="rgba(43,32,19,0.1)"
                    shadowRadius={12}
                    shadowOffset={{ width: 0, height: 4 }}
                    shadowOpacity={1}
                  >
                {languageSuggestions.map((lang) => (
                  <XStack
                    key={lang}
                    padding="3"
                    cursor="pointer"
                    backgroundColor={`hover:${brand.gesso}`}
                    onPress={() => {
                                        setSpokenLanguages((prev) => [...prev, lang]);
                                        setNewLanguage("");
                                      }}
                    role="button"
                  >
                    <Text fontSize={16} color={brand.grafite}>
                      {lang}
                    </Text>
                  </XStack>
                ))}
              </YStack>
            ) : null}
          </YStack>
        </Surface>

        <Surface gap="2" id="profilo-portfolio" className="profile-section">
          <SectionTitle>Portfolio</SectionTitle>
          <FieldLabel>{`Foto o video dei lavori svolti (fino a ${MAX_PORTFOLIO_PHOTOS}, opzionale)`}</FieldLabel>
          <Text fontSize={13} color={brand.grafite70}>
            Foto o video reali di lavori terminati: aiutano chi apre il tuo profilo a farsi un&apos;idea concreta di
            cosa sai fare.
          </Text>
          <div ref={portfolioReorderRef} className="portfolio-thumbs">
            {portfolioUrls.map((url, index) => (
              <div
                key={url}
                className={portfolioUrls.length > 1 ? "portfolio-thumb reorder-item" : "portfolio-thumb"}
                {...(portfolioUrls.length > 1 ? portfolioReorderItemProps(index) : {})}
              >
                <MediaPreview url={url} />
                {portfolioPendingUrls.includes(url) ? <span className="portfolio-pending">In controllo</span> : null}
                <YStack
                  position="absolute"
                  top={4}
                  right={4}
                  width={22}
                  height={22}
                  borderRadius={11}
                  backgroundColor="rgba(20,24,30,0.7)"
                  alignItems="center"
                  justifyContent="center"
                  cursor="pointer"
                  onPress={() => removePortfolioPhoto(url)}
                  role="button"
                  aria-label="Rimuovi foto"
                >
                  <X size={13} strokeWidth={2} color="white" />
                </YStack>
              </div>
            ))}
            {portfolioUrls.length < MAX_PORTFOLIO_PHOTOS ? (
              // Come le foto della richiesta: dal telefono Scatta / Video / Galleria, dal
              // computer webcam, "Scatta dal telefono" (più foto di fila) o file.
              <PhotoPicker
                accept="image/*,video/*"
                allowVideo
                maxPhotos={MAX_PORTFOLIO_PHOTOS - portfolioUrls.length}
                disabled={isUploadingPortfolioPhoto}
                onFile={(file) => void addPortfolioFile(file)}
                onFiles={(files) => void addPortfolioFiles(files)}
                className="portfolio-add"
                label="Aggiungi una foto o un video del portfolio"
              >
                {isUploadingPortfolioPhoto ? (
                  <UploadingDots dotSize={7} />
                ) : (
                  <span className="portfolio-add-plus" aria-hidden="true">
                    +
                  </span>
                )}
                <span aria-hidden="true">{isUploadingPortfolioPhoto ? "Caricamento" : "Aggiungi"}</span>
              </PhotoPicker>
            ) : null}
          </div>
          {portfolioUrls.length > 1 ? (
            <Text fontSize={13} color={brand.grafite70}>
              La prima foto è quella che si nota di più. Per cambiare l&apos;ordine, tieni premuta una foto e spostala.
            </Text>
          ) : null}
          {portfolioPendingUrls.some((url) => portfolioUrls.includes(url)) ? (
            <Text fontSize={13} color={brand.grafite70} role="status">
              Le foto &quot;In controllo&quot; i clienti le vedranno appena finisce il controllo automatico, di solito in pochi secondi.
            </Text>
          ) : null}
          <span className="sr-only" aria-live="polite">
            {portfolioReorderAnnouncement}
          </span>
          {portfolioNotice ? (
            <Text fontSize={13} color={brand.grafite70} role="status">
              {portfolioNotice}
            </Text>
          ) : null}
          {portfolioPhotoError ? (
            <Text color={brand.urgenza} fontSize={13}>
              {portfolioPhotoError}
            </Text>
          ) : null}
        </Surface>

        {/* Raggio di ingaggio spostato qui, subito sopra il bottone "Salva
            profilo" (richiesta esplicita dell'utente) — resta un
            salvataggio indipendente (proprio bottone "Modifica"/"Salva",
            §F5.1), ma la vicinanza visiva rende chiaro che sono due azioni
            distinte invece di lasciarlo isolato più in basso nella pagina. */}
        {token && engagementLocation ? (
          <div id="raggio-di-ingaggio" style={{ scrollMarginTop: 150 }}>
          <EngagementRadiusSection
            latitude={engagementLocation.latitude}
            longitude={engagementLocation.longitude}
            engagementRadiusKm={engagementRadiusKm}
            urgentEngagementRadiusKm={urgentEngagementRadiusKm}
            onChange={(radius) => {
              setEngagementRadiusKm(radius.engagementRadiusKm);
              setUrgentEngagementRadiusKm(radius.urgentEngagementRadiusKm);
            }}
            savedEngagementRadiusKm={savedRadius.engagementRadiusKm}
            savedUrgentEngagementRadiusKm={savedRadius.urgentEngagementRadiusKm}
          />
          </div>
        ) : null}

        {saved ? (
          <Text role="status" color={brand.verificato} fontSize={16}>
            Profilo salvato!
          </Text>
        ) : null}

        {/* Una frase corta e il testo intero a un tocco: le 70 parole in un blocco
            non le leggeva nessuno (prova con persone simulate,
            docs/changelog/2026-11-08-prova-persone-simulate.md). Si accetta
            sempre lo stesso testo, PROFILE_DECLARATION_TEXT. */}
        <div className="profile-declaration-note">
          <p>Con &quot;Salva profilo&quot; confermi che i dati sono veri e che puoi fare questi lavori.</p>
          <details>
            <summary>Leggi tutto</summary>
            <p>
              &laquo;{PROFILE_DECLARATION_TEXT}&raquo;{" "}
              <Link href="/termini" target="_blank">
                Leggi i Termini
              </Link>
            </p>
          </details>
        </div>

        {/* Con modifiche non salvate "Salva profilo" resta in fondo allo
            schermo (SaveBar, docs/CHANGELOG.md §349): la pagina è lunga 2.600 px. */}
        {showContinueNotice && !isDirty ? (
          <div className="profile-continue-notice" role="status">
            <Icon name="check" size={16} strokeWidth={2.5} color={brand.cianografiaScuro} />
            Profilo salvato, puoi continuare a completarlo
          </div>
        ) : null}
        <SaveBar
          dirty={isDirty}
          saving={isSubmitting}
          onSave={handleSubmit}
          saveLabel="Salva profilo"
          dirtyLabel={isFirstProfileSave ? "Puoi salvare anche a metà e continuare dopo" : undefined}
          error={shownError}
          onErrorPress={fieldError ? () => goToField(fieldError) : undefined}
        />
      </YStack>
      )}

      {cropImageSrc ? (
        <ImageCropModal imageSrc={cropImageSrc} shape="portrait" onCancel={closeCropModal} onConfirm={handleCropConfirm} />
      ) : null}

      {pendingHref || confirmDiscard ? (
        // Popup "modifiche non salvate" (richiesta esplicita dell'utente,
        // docs/CHANGELOG.md §136): stesso overlay del popup disponibilità
        // qui sotto. Click fuori dal popup = si resta sulla pagina.
        <div
          role="presentation"
          onClick={closeOnBackdrop(() => {
            cancelLeave();
            setConfirmDiscard(false);
          })}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(43,32,19,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 300,
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Modifiche non salvate" style={{ width: "100%", maxWidth: 420 }}>
            <YStack width="100%" backgroundColor={brand.calce} borderRadius="5" padding="5" gap="4">
              <YStack gap="2">
                <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                  Salvare le modifiche?
                </Text>
                <Text fontSize={16} color={brand.grafite70}>
                  {confirmDiscard
                    ? "Hai modificato il tuo profilo senza salvare. Se torni all'anteprima, le modifiche andranno perse."
                    : "Hai modificato il tuo profilo pubblico senza salvare. Se esci ora, le modifiche andranno perse."}
                </Text>
                {error ? (
                  <Text fontSize={16} color={brand.urgenza}>
                    {error}
                  </Text>
                ) : null}
              </YStack>
              {/* Due soli pulsanti, verde e rosso (richiesta esplicita
                  dell'utente); per restare sulla pagina basta toccare fuori
                  dal popup. Il rosso della variante "urgent" qui è usato
                  per l'azione distruttiva (le modifiche vanno perse). */}
              <XStack gap="3" flexWrap="wrap">
                <Button flex={1} variant="primary" onPress={handleSaveAndLeave} disabled={isSavingBeforeLeave}>
                  Salva
                  {isSavingBeforeLeave ? <ButtonWaitBar label="Salvataggio…" /> : null}
                </Button>
                <Button flex={1} variant="urgent" onPress={handleLeaveWithoutSaving} disabled={isSavingBeforeLeave}>
                  {confirmDiscard && !pendingHref ? "Non salvare" : "Esci senza salvare"}
                </Button>
              </XStack>
            </YStack>
          </div>
        </div>
      ) : null}

      {onlineSlotsPrompt ? (
        // Spenta la consulenza online (richiesta dell'utente, docs/CHANGELOG.md
        // §365): gli orari online restano finché non sceglie di toglierli.
        <div
          role="presentation"
          onClick={closeOnBackdrop(() => void closeOnlineSlotsPrompt(false))}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(43,32,19,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 300,
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Orari online in agenda" style={{ width: "100%", maxWidth: 420 }}>
            <YStack width="100%" backgroundColor={brand.calce} borderRadius="5" padding="5" gap="4">
              <YStack gap="2">
                <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                  Togli anche gli orari online?
                </Text>
                <Text fontSize={16} color={brand.grafite70}>
                  Non offri più la consulenza online, ma in agenda ci sono ancora orari con posti online che i clienti possono
                  prenotare. I lavori già fissati restano.
                </Text>
              </YStack>
              <XStack gap="3" flexWrap="wrap">
                <Button flex={1} variant="primary" onPress={() => void closeOnlineSlotsPrompt(true)} disabled={removingOnlineSlots} opacity={removingOnlineSlots ? 0.6 : 1}>
                  {removingOnlineSlots ? "Tolgo..." : "Togli gli orari online"}
                </Button>
                <Button flex={1} variant="ghost" onPress={() => void closeOnlineSlotsPrompt(false)} disabled={removingOnlineSlots}>
                  Lasciali
                </Button>
              </XStack>
            </YStack>
          </div>
        </div>
      ) : null}

      {showPlanPrompt ? (
        <div
          role="presentation"
          onClick={closeOnBackdrop(stayOnProfile)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(43,32,19,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 300,
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Scegli il piano" style={{ width: "100%", maxWidth: 420 }}>
            <YStack width="100%" backgroundColor={brand.calce} borderRadius="5" padding="5" gap="4">
              <YStack gap="2">
                <XStack alignItems="center" gap="2">
                  <Icon name="tag" size={20} color={brand.cianografiaScuro} />
                  <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                    Profilo salvato! Ora scegli il piano
                  </Text>
                </XStack>
                <Text fontSize={16} color={brand.grafite70}>
                  Con Base hai i mesi gratis: aggiungi la carta, oggi paghi 0 €.
                </Text>
              </YStack>
              <Button variant="primary" onPress={() => router.push(chosenTier ? `/dashboard/abbonamento?livello=${chosenTier}#livelli` : "/dashboard/abbonamento#livelli")}>
                {chosenTier ? `Attiva ${subscriptionTierInfo(chosenTier).label}` : "Scegli il piano"}
              </Button>
              <Button variant="ghost" onPress={stayOnProfile}>
                Più tardi
              </Button>
            </YStack>
          </div>
        </div>
      ) : null}

      {showAgendaPrompt ? (
        // Stesso pattern overlay già in uso ovunque nel prodotto
        // (role="dialog", backdrop, stopPropagation) — richiesta esplicita
        // dell'utente: subito dopo il primo salvataggio del profilo,
        // chiedere se impostare già ora giorni/fasce orarie di
        // disponibilità, portando poi ad /dashboard/agenda.
        <div
          role="presentation"
          onClick={closeOnBackdrop(stayOnProfile)}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(43,32,19,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 300,
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Profilo salvato" style={{ width: "100%", maxWidth: 420 }}>
            <YStack width="100%" backgroundColor={brand.calce} borderRadius="5" padding="5" gap="4">
              <YStack gap="2">
                <XStack alignItems="center" gap="2">
                  <Icon name="calendar" size={20} color={brand.cianografiaScuro} />
                  <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                    Profilo salvato!
                  </Text>
                </XStack>
                {missingAfterFirstSave.length > 0 ? (
                  <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                    Ti mancano ancora: {listaItaliana(missingAfterFirstSave)}. I clienti le guardano per scegliere.
                  </Text>
                ) : null}
                <Text fontSize={16} color={brand.grafite70}>
                  {/* Babysitter e Dogsitter: anche sera e domenica (docs/changelog/2026-12-17-babysitter-orari-esatti.md). */}
                  {categorySlugs.some(isCareCategory)
                    ? "Nella tua agenda ci sono già degli orari di partenza: tutti i giorni, 8–13, 14–19 e la sera 19–24. I clienti li"
                    : "Nella tua agenda ci sono già degli orari di partenza: dal lunedì al sabato, 8–13 e 14–20. I clienti li"}
                  vedono sul tuo profilo. {missingAfterFirstSave.length > 0 ? "Puoi controllarli anche dopo." : "Vuoi controllarli adesso?"}
                </Text>
                {preview?.visibility === "FISCAL_DATA_MISSING" ? (
                  <Text fontSize={16} color={brand.grafite70}>
                    Per comparire nelle ricerche manca un passo: i dati fiscali, circa 2 minuti. Li trovi in Oggi.
                  </Text>
                ) : null}
              </YStack>
              {/* Con il profilo ancora a metà il pulsante principale riporta
                  al modulo; gli orari restano a un tocco. */}
              {missingAfterFirstSave.length > 0 ? (
                <XStack gap="3" flexWrap="wrap">
                  <Button variant="primary" onPress={stayOnProfile}>
                    Continua il profilo
                  </Button>
                  <Button variant="ghost" onPress={() => router.push("/dashboard/agenda?tab=orari")}>
                    Controlla gli orari
                  </Button>
                </XStack>
              ) : (
                <XStack gap="3" flexWrap="wrap">
                  <Button variant="primary" onPress={() => router.push("/dashboard/agenda?tab=orari")}>
                    Controlla gli orari
                  </Button>
                  <Button variant="ghost" onPress={stayOnProfile}>
                    Più tardi
                  </Button>
                </XStack>
              )}
            </YStack>
          </div>
        </div>
      ) : null}
    </YStack>
  );
}
