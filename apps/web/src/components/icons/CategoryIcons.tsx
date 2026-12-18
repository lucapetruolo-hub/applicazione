import type { JSX, SVGProps } from "react";
import type { ProfessionalCategorySlug } from "@professionisti/shared";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base(props: IconProps) {
  const { size = 24, ...rest } = props;
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...rest,
  };
}

function Idraulico(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9 3a3 3 0 0 0-3 3v1a3 3 0 0 0 1.5 2.6V15a3.5 3.5 0 0 0 7 0V9.6A3 3 0 0 0 16 7V6a3 3 0 0 0-3-3H9Z" />
      <path d="M6 7h6" />
      <path d="M12.5 18.5 21 21" />
    </svg>
  );
}

function Elettricista(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" strokeLinejoin="round" />
    </svg>
  );
}

function Imbianchino(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="4" width="12" height="5" rx="1.3" />
      <path d="M7 9v3.5a1.5 1.5 0 0 0 1.5 1.5H9a1.5 1.5 0 0 1 1.5 1.5V21" />
      <circle cx="10.5" cy="19.5" r="1.5" />
    </svg>
  );
}

/**
 * Flacone spray. Prima una spatola che, grande al posto della foto, sembrava
 * una matita "modifica" (prova alla cieca del 18/12/2026,
 * docs/changelog/2026-12-18-quattro-dubbi-dei-lettori.md).
 */
function Pulizie(props: IconProps) {
  return (
    <svg {...base(props)} data-icon="pulizie-spray">
      <path d="M7 3h6.5l2.5 2.5" />
      <path d="M9 3v3" />
      <path d="M8 6h4v3" />
      <path d="M7.5 9h5a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a3 3 0 0 1 3-3Z" />
      <path d="M19 3.5h.01" />
      <path d="M21 6h.01" />
      <path d="M19 8.5h.01" />
    </svg>
  );
}

function Giardiniere(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 21c0-6 2-9 7-11-1 6-3 9-7 11Z" strokeLinejoin="round" />
      <path d="M12 21c0-7-2.5-10.5-8-12.5 1 6.5 3.5 10.5 8 12.5Z" strokeLinejoin="round" />
      <path d="M12 13v8" />
    </svg>
  );
}

function Traslochi(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z" strokeLinejoin="round" />
      <path d="M3 8.5V16l9 4.5 9-4.5V8.5" />
      <path d="M12 13v7.5" />
    </svg>
  );
}

function Fabbro(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12 20 3" />
      <path d="M16 7l3 3" />
      <path d="M18.5 4.5 20 6" />
    </svg>
  );
}

function Climatizzazione(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2v20M4.2 6l15.6 12M4.2 18 19.8 6" />
      <path d="m8.5 4 3.5 3 3.5-3M8.5 20l3.5-3 3.5 3M4.6 9.3l1 3.7-3.7 1M18.1 13l3.7 1-1 3.7M2 12.9l3.7-1M22 11.1l-3.7 1" />
    </svg>
  );
}

function Muratore(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 21 15 10l2-2 3 3-2 2L7 24" strokeLinejoin="round" />
      <path d="m13 8 3 3" />
      <rect x="3" y="3" width="7" height="4.5" rx="0.6" />
      <rect x="3" y="10.5" width="3.2" height="4.5" rx="0.6" />
    </svg>
  );
}

function Falegname(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 13.5 13.5 3l7.5 7.5L10.5 21Z" strokeLinejoin="round" />
      <path d="m14 8.5-8 8" />
      <circle cx="8.5" cy="15.5" r="0.6" fill="currentColor" />
      <circle cx="10.3" cy="13.7" r="0.6" fill="currentColor" />
      <circle cx="12.1" cy="11.9" r="0.6" fill="currentColor" />
    </svg>
  );
}

function TuttoFare(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="10" width="18" height="10" rx="1.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M3 14h18" />
    </svg>
  );
}

function Dogsitter(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="16" r="3.5" />
      <circle cx="5.5" cy="10.5" r="2" />
      <circle cx="9.5" cy="6" r="2" />
      <circle cx="14.5" cy="6" r="2" />
      <circle cx="18.5" cy="10.5" r="2" />
    </svg>
  );
}

function Babysitter(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 10h.01M15 10h.01" strokeWidth={2.4} />
      <path d="M9.5 14.5a3.5 3.5 0 0 0 5 0" />
      <path d="M12 3.5c1.5 0 2 1.2 1.2 2" />
    </svg>
  );
}

function Elettrodomestici(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
      <path d="M4 7h16" />
      <path d="M7.5 4.75h.01M10.5 4.75h.01" strokeWidth={2.4} />
      <circle cx="12" cy="14" r="4.5" />
      <path d="M9.5 14.5c1-.8 2-.8 2.5 0s1.5.8 2.5 0" />
    </svg>
  );
}

function TendeDaSole(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 4h18" />
      <path d="M4 4v16M20 4v16" />
      <path d="M4 7l2 7h12l2-7" />
      <path d="M6 14c1 1.5 2 1.5 3 0 1 1.5 2 1.5 3 0 1 1.5 2 1.5 3 0 1 1.5 2 1.5 3 0" />
    </svg>
  );
}

// Finestra a due ante con il davanzale (docs/changelog/2026-12-15-mestiere-infissi.md).
function Infissi(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="2.5" width="15" height="17" rx="1.5" />
      <path d="M12 2.5v17M4.5 11h15" />
      <path d="M3 21.5h18" />
      <path d="M10 8.5v1.5M14 8.5v1.5" strokeWidth={2.2} />
    </svg>
  );
}

// Antenna TV a pettine sul palo, con le onde del segnale
// (docs/changelog/2026-12-16-mestiere-antennista.md).
function Antennista(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 9.5v12" />
      <path d="M6 9.5h12" />
      <path d="M7.5 9.5v3M10.5 9.5v3M13.5 9.5v3M16.5 9.5v3" />
      <path d="M9 21.5h6" />
      <path d="M9 5.5a4 4 0 0 1 6 0" />
      <path d="M6.5 3a7.5 7.5 0 0 1 11 0" />
    </svg>
  );
}

const CATEGORY_ICONS: Record<ProfessionalCategorySlug, (props: IconProps) => JSX.Element> = {
  idraulico: Idraulico,
  elettricista: Elettricista,
  imbianchino: Imbianchino,
  pulizie: Pulizie,
  giardiniere: Giardiniere,
  traslochi: Traslochi,
  fabbro: Fabbro,
  climatizzazione: Climatizzazione,
  muratore: Muratore,
  falegname: Falegname,
  tuttofare: TuttoFare,
  elettrodomestici: Elettrodomestici,
  "tende-da-sole": TendeDaSole,
  infissi: Infissi,
  antennista: Antennista,
  dogsitter: Dogsitter,
  babysitter: Babysitter,
};

// Colori presi dai materiali dei mestieri (rame, ottone, ardesia, salvia,
// legno, mattone...) al posto della tavolozza di serie di Tailwind, uno dei
// segni dei siti fatti con l'IA (docs/CHANGELOG.md §305). Testo sul fondo
// sempre sopra 5:1.
export const CATEGORY_ACCENT: Record<ProfessionalCategorySlug, { bg: string; fg: string }> = {
  idraulico: { bg: "#E2ECF4", fg: "#1F5E8C" },
  elettricista: { bg: "#F7ECD2", fg: "#8A5A00" },
  imbianchino: { bg: "#F6E3D9", fg: "#A3441F" },
  pulizie: { bg: "#DFEEEE", fg: "#325F54" },
  giardiniere: { bg: "#E8EFD9", fg: "#4F6B1E" },
  traslochi: { bg: "#EFE6DF", fg: "#6B4E3D" },
  fabbro: { bg: "#E5E8EC", fg: "#3F4A55" },
  climatizzazione: { bg: "#DDEFF0", fg: "#1D6A73" },
  muratore: { bg: "#F3E1DC", fg: "#8C3B2E" },
  falegname: { bg: "#F2E6D8", fg: "#7A4A1F" },
  tuttofare: { bg: "#E9E5F3", fg: "#5B4B8A" },
  // Acciaio smaltato degli elettrodomestici.
  elettrodomestici: { bg: "#DDE3EC", fg: "#34496B" },
  // Tela da tenda color sabbia.
  "tende-da-sole": { bg: "#F1E3C8", fg: "#6E4E14" },
  // Vetro e telaio grigio-azzurro degli infissi.
  infissi: { bg: "#E0EAEE", fg: "#2F5563" },
  // Bronzo e cachi dei pali e delle staffe da tetto.
  antennista: { bg: "#ECE8DA", fg: "#565031" },
  dogsitter: { bg: "#F8E6D6", fg: "#9A4E12" },
  babysitter: { bg: "#F6E1E8", fg: "#A13D5E" },
};

export function CategoryIcon({ slug, size = 24, color }: { slug: string; size?: number; color?: string }) {
  const Cmp = CATEGORY_ICONS[slug as ProfessionalCategorySlug];
  if (!Cmp) return null;
  return <Cmp size={size} style={color ? { color } : undefined} />;
}
