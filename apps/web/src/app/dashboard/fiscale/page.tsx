"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button, Field, Icon, Surface, Text, XStack, YStack, brand, Badge, radiusDoc, type IconName } from "@professionisti/ui";
import type { ProfessionalFiscalProfile, FiscalVerificationStatus } from "@professionisti/api-client";
import {
  birthDateFromCodiceFiscale,
  checkFiscalId,
  invoiceRecipientText,
  isValidCodiceFiscale,
  normalizePartitaIva,
  fiscalFieldErrors,
  parseInvoiceRecipient,
  sexFromCodiceFiscale,
  taxIdCheckMessage,
  type MyVerificationStatus,
  type TaxIdKind,
  FISCAL_RESIDENCE_ABROAD_MESSAGE,
  COMPANY_NAME_FOR_PRIVATE_MESSAGE,
  looksLikeCompanyName,
  displayPersonName,
  entityTypeChangeBlockedMessage,
  entityTypeChangeClosesVat,
  entityTypeChangeNeedsClosure,
  entityTypeChangeNeedsNewStripeAccount,
  entityTypeChangeNotice,
  STRIPE_COMPANY_CHANGE_MESSAGE,
} from "@professionisti/shared";
import { apiClient } from "@/lib/apiClient";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { ProfileMissingNotice, isProfileMissingError } from "@/components/ProfileMissingNotice";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { loadFormSchemas, usePreloadFormSchemas } from "@/lib/formSchemasLazy";
import { useStepFocus } from "@/lib/useStepFocus";
import { JourneyProgress, journeyCurrent, setupJourney, useJourneySubscription } from "@/components/verification/SetupJourney";
import { FiscoArea } from "@/components/fisco/FiscoArea";
import { AddressAutocompleteInput } from "@/components/AddressAutocompleteInput";
import { ConsentCheckbox } from "@/components/ConsentCheckbox";
import { FiscalWhyModal } from "@/components/verification/FiscalWhyModal";
import { ItalianDateInput } from "@/components/ItalianDateInput";
import { PageLoading } from "@/components/PageLoading";
import { ButtonWaitBar } from "@/components/WaitBar";
import { useComuni } from "@/lib/comuniLazy";
import { useBirthPlaceLookup } from "@/lib/birthPlaceLazy";

const isPersonType = (type: string) => type === "PRIVATE_INDIVIDUAL" || type === "SOLE_PROPRIETOR";

/**
 * Dati scritti e non ancora salvati (collaudo 0-04): ricaricando la pagina
 * prima si perdevano senza avviso. Restano solo nella scheda del browser
 * (sessionStorage, si cancella chiudendola) e si tolgono appena si salva;
 * codici fiscali e data di nascita no (`draftFields`).
 */
const FISCAL_DRAFT_KEY = "dati-fiscali-bozza";
type FiscalDraft = {
  entityType: string;
  fields: Record<string, string>;
  repFields: { firstName: string; lastName: string; role: string };
  abroad: boolean;
  chargesVat: boolean | null;
  invoiceRecipient: string;
  formStep: 1 | 2;
};

/**
 * Nella bozza mai codici fiscali, data e luogo di nascita né codici fiscali
 * esteri (CodeQL, dati personali in chiaro nel browser): si riscrivono, il
 * resto torna. Campi elencati uno per uno, così un campo nuovo resta fuori
 * finché non lo si aggiunge qui.
 */
function draftFields(f: Record<string, string>): Record<string, string> {
  return {
    fiscalFirstName: f.fiscalFirstName ?? "",
    fiscalLastName: f.fiscalLastName ?? "",
    businessName: f.businessName ?? "",
    legalForm: f.legalForm ?? "",
    vatNumber: f.vatNumber ?? "",
    businessRegistrationNumber: f.businessRegistrationNumber ?? "",
    leiCode: f.leiCode ?? "",
    taxResidenceCountry: f.taxResidenceCountry ?? "",
    fiscalIdIssuingCountry: f.fiscalIdIssuingCountry ?? "",
    registeredStreet: f.registeredStreet ?? "",
    registeredHouseNumber: f.registeredHouseNumber ?? "",
    registeredCity: f.registeredCity ?? "",
    registeredPostalCode: f.registeredPostalCode ?? "",
    registeredProvince: f.registeredProvince ?? "",
    registeredCountry: f.registeredCountry ?? "",
  };
}

function readFiscalDraft(userId: string): FiscalDraft | null {
  try {
    const raw = window.sessionStorage.getItem(FISCAL_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string; draft?: FiscalDraft };
    return parsed.userId === userId && parsed.draft ? parsed.draft : null;
  } catch {
    return null;
  }
}

function writeFiscalDraft(userId: string, draft: FiscalDraft | null) {
  try {
    if (draft) window.sessionStorage.setItem(FISCAL_DRAFT_KEY, JSON.stringify({ userId, draft }));
    else window.sessionStorage.removeItem(FISCAL_DRAFT_KEY);
  } catch {
    // Archivio del browser non disponibile (navigazione privata): si va avanti senza.
  }
}

function birthDateFromCf(value: string | undefined): string | null {
  const cf = (value ?? "").trim().toUpperCase();
  return isValidCodiceFiscale(cf) ? birthDateFromCodiceFiscale(cf) : null;
}

function formatBirthDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}

// Solo le 4 varianti semantiche fisse di Badge (CLAUDE.md §10: "rosso solo
// su urgenza, verde solo su verificato" — mai un colore libero), non un
// quinto colore inventato per lo stato fiscale.
const VERIFICATION_LABEL: Record<FiscalVerificationStatus, { label: string; variant: "verificato" | "urgente" | "nuovo" }> = {
  UNVERIFIED: { label: "Non ancora verificato", variant: "nuovo" },
  PENDING_VERIFICATION: { label: "In attesa di verifica", variant: "nuovo" },
  VERIFIED: { label: "Verificato", variant: "verificato" },
  REJECTED: { label: "Verifica rifiutata", variant: "urgente" },
  REQUIRES_UPDATE: { label: "Dati da aggiornare", variant: "urgente" },
};

type EntityType = "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR" | "BUSINESS";

const ENTITY_TYPE_ICONS: Record<EntityType, IconName> = { PRIVATE_INDIVIDUAL: "user-round", SOLE_PROPRIETOR: "briefcase", BUSINESS: "building-2" };
// Stesse parole della registrazione.
const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  PRIVATE_INDIVIDUAL: "Privato, senza Partita IVA",
  SOLE_PROPRIETOR: "Con Partita IVA",
  BUSINESS: "Azienda",
};

function isEntityType(value: string | null | undefined): value is EntityType {
  return value === "PRIVATE_INDIVIDUAL" || value === "SOLE_PROPRIETOR" || value === "BUSINESS";
}

// Etichette esatte, identiche a quelle mostrate sopra ogni campo del form
// sotto — usate per tradurre un errore di validazione in un messaggio che
// nomina il campo giusto, invece del generico messaggio Zod grezzo (es.
// "String must contain at most 2 character(s)") che il backend
// (ZodValidationPipe) restituirebbe altrimenti tale e quale.
const FISCAL_FIELD_LABELS: Record<string, string> = {
  entityType: "Tipo di attività",
  fiscalFirstName: "Nome",
  fiscalLastName: "Cognome",
  fiscalCodiceFiscale: "Codice fiscale",
  dateOfBirth: "Data di nascita",
  placeOfBirth: "Luogo di nascita (Comune e Provincia)",
  countryOfBirth: "Paese di nascita (ISO, es. IT)",
  businessName: "Ragione sociale / Nome dell'attività",
  legalForm: "Forma giuridica",
  vatNumber: "Partita IVA",
  businessRegistrationNumber: "Numero di iscrizione al Registro delle Imprese (REA / CCIAA)",
  leiCode: "Codice LEI",
  additionalEuStates: "Stati membri UE aggiuntivi con stabile organizzazione",
  taxResidenceCountry: "Paese di residenza fiscale (ISO, es. IT)",
  foreignTin: "TIN estero",
  fiscalIdIssuingCountry: "Stato di rilascio del codice fiscale / NIF / P.IVA (ISO, es. IT)",
  registeredStreet: "Via / Piazza",
  registeredHouseNumber: "Numero civico",
  registeredCity: "Città",
  registeredPostalCode: "CAP",
  registeredProvince: "Provincia",
  registeredCountry: "Paese (ISO, es. IT)",
  representative: "Legale rappresentante",
  "representative.firstName": "Nome del legale rappresentante",
  "representative.lastName": "Cognome del legale rappresentante",
  "representative.codiceFiscale": "Codice fiscale del legale rappresentante",
  "representative.role": "Ruolo del legale rappresentante",
};

// Stesso aspetto dei campi `Field` per i campi nativi (suggerimenti di Google, calendario).
const addressInputStyle = {
  width: "100%",
  height: 50,
  boxSizing: "border-box" as const,
  padding: "0 12px",
  borderRadius: radiusDoc,
  border: `1px solid ${brand.bordoCampo}`,
  background: brand.calce,
  fontSize: 16,
  fontFamily: "inherit",
  color: brand.grafite,
};

/** Perché ora non si può passare a quel tipo, e dove andare. */
function TypeRefusal({ text, stripe }: { text: string; stripe: boolean }) {
  return (
    <XStack gap="2" padding="3" borderRadius={20} backgroundColor={brand.gesso} alignItems="flex-start" role="alert">
      <XStack flexShrink={0} paddingTop="1">
        <Icon name="info" size={18} strokeWidth={2} color={brand.grafite70} />
      </XStack>
      <YStack flex={1} gap="2" minWidth={0}>
        <Text fontSize={16} color={brand.grafite}>
          {text}
        </Text>
        <Link href={stripe ? "/contatti" : "/dashboard/richieste"} style={{ color: brand.cianografiaScuro, fontWeight: 700, textDecoration: "underline", alignSelf: "flex-start" }}>
          {stripe ? "Scrivici" : "Vai a Richieste e lavori"}
        </Link>
      </YStack>
    </XStack>
  );
}

function fiscalFieldLabel(path: readonly PropertyKey[]): string {
  return FISCAL_FIELD_LABELS[path.map(String).join(".")] ?? FISCAL_FIELD_LABELS[String(path[0] ?? "")] ?? "Un campo";
}

/**
 * Dati fiscali del professionista (persona fisica/impresa) + onboarding
 * Stripe Connect — CLAUDE.md §88. Pagina separata da /dashboard/profilo
 * (dati pubblici): stessa separazione rigorosa già applicata lato backend
 * (ProfessionalFiscalProfile non è mai incluso in alcun endpoint pubblico).
 *
 * NESSUN dato qui è mai obbligatorio per usare la piattaforma — coerente
 * con il principio esplicito della specifica "MANOVIA" ("il software non
 * deve mai decidere se una persona ha bisogno di una partita IVA"): questa
 * pagina raccoglie i dati necessari per la rendicontazione fiscale DAC7 e
 * per attivare i pagamenti tramite Manovia (Stripe Connect), ma un
 * professionista può continuare a lavorare con pagamenti diretti (fuori
 * piattaforma) senza compilarla.
 */
export default function DashboardFiscalePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <DashboardFiscaleContent />
    </Suspense>
  );
}

function DashboardFiscaleContent() {
  // Elenco dei comuni e codici catastali scaricati dopo la pagina (docs/changelog/2026-12-10-comuni-dopo-la-pagina.md).
  const comuni = useComuni(true);
  const birthPlace = useBirthPlaceLookup();
  const { user, token, isLoading } = useAuth();
  usePreloadFormSchemas();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Tipo scelto in registrazione (o via ?entityType= dai vecchi link a
  // /dashboard/tipo-attivita), mai già salvato: un account appena creato non ha ancora un ProfessionalProfile
  // (creato solo al primo salvataggio di /dashboard/profilo), quindi
  // ProfessionalFiscalProfile — che vi si aggancia 1:1 — non può esistere
  // prima di allora. Il picker qui sotto arriva solo PRE-selezionato
  // (stato locale, non ancora persistito); il salvataggio vero avviene solo
  // al click su "Salva dati fiscali", quando il messaggio d'errore guida
  // esplicitamente verso /dashboard/profilo se non ancora completato.
  // Senza parametro vale il tipo scelto in registrazione (docs/CHANGELOG.md §243).
  const prefillEntityType = searchParams.get("entityType") ?? user?.signupEntityType ?? null;
  const [prefillApplied, setPrefillApplied] = useState(false);

  const [profile, setProfile] = useState<ProfessionalFiscalProfile | null | undefined>(undefined);
  // Dati non caricati (API in errore): mai il modulo vuoto, come se non ci
  // fossero dati salvati (docs/CHANGELOG.md §285).
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [profileMissing, setProfileMissing] = useState(false);
  const [profileLoadAttempt, setProfileLoadAttempt] = useState(0);
  const [entityType, setEntityType] = useState<"PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR" | "BUSINESS" | "">("");
  // Tipo già deciso: quello salvato, altrimenti quello della registrazione.
  const lockedEntityType: EntityType | null = isEntityType(profile?.entityType)
    ? profile.entityType
    : isEntityType(prefillEntityType)
      ? prefillEntityType
      : null;
  const [fields, setFields] = useState<Record<string, string>>({});
  // Dichiarazione richiesta esplicitamente dall'utente al salvataggio:
  // pre-spuntata solo se già accettata in un salvataggio precedente (stesso
  // `useEffect` che carica il profilo sotto) — un professionista che ha
  // già dichiarato non deve ri-confermarlo ad ogni singola modifica, il
  // testo resta comunque sempre visibile accanto al bottone "Salva".
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  // IVA nelle sue fatture e codice destinatario o PEC (docs/CHANGELOG.md §378).
  const [chargesVat, setChargesVat] = useState<boolean | null>(null);
  const [invoiceRecipient, setInvoiceRecipient] = useState("");
  const [vatSaving, setVatSaving] = useState(false);
  const [vatBlurred, setVatBlurred] = useState(false);
  const [changingType, setChangingType] = useState(false);
  // Spunta "Ho chiuso la partita IVA" di chi torna privato (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
  const [vatClosed, setVatClosed] = useState(false);
  // Tipo toccato ma che ora non si può scegliere: sotto ai pulsanti si dice perché.
  const [refusedType, setRefusedType] = useState<EntityType | null>(null);
  const [additionalEuStatesText, setAdditionalEuStatesText] = useState("");
  const [repFields, setRepFields] = useState<{ firstName: string; lastName: string; codiceFiscale: string; role: string }>({
    firstName: "",
    lastName: "",
    codiceFiscale: "",
    role: "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  // Verifica in 3 passi (docs/CHANGELOG.md §253): si ricarica a ogni salvataggio.
  const [verification, setVerification] = useState<MyVerificationStatus | null>(null);
  const [verificationKey, setVerificationKey] = useState(0);
  const subscription = useJourneySubscription(token);
  // Modulo in due passi, uno alla volta (docs/CHANGELOG.md §262): 1 i tuoi
  // dati, 2 l'indirizzo. `editing` riapre il modulo da dati già completi.
  const [formStep, setFormStep] = useState<1 | 2>(1);
  // Fuoco sul titolo della parte nuova (docs/changelog/2026-10-30-tastiera.md, collaudo L-06).
  const [editing, setEditing] = useState(false);
  const formStepTitleRef = useStepFocus<HTMLHeadingElement>(`${editing ? "modifica" : "vista"}-${formStep}`); // anche aprendo "Modifica" (E7-08)
  const [abroad, setAbroad] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  // Bozza ripresa dopo un ricaricamento (collaudo 0-04): `loadedDraft` è com'erano i dati salvati.
  const [draftChecked, setDraftChecked] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [loadedDraft, setLoadedDraft] = useState<string | null>(null);
  const currentDraft: FiscalDraft = {
    entityType,
    fields: draftFields(fields),
    repFields: { firstName: repFields.firstName, lastName: repFields.lastName, role: repFields.role },
    abroad,
    chargesVat,
    invoiceRecipient,
    formStep,
  };
  const currentDraftJson = JSON.stringify(currentDraft);

  // La città del profilo: i suggerimenti dell'indirizzo partono da lì (collaudo 0-03).
  const [profileCity, setProfileCity] = useState<string | null>(null);
  // Il nome del profilo pubblico: da privato non può essere quello di una
  // società, e lo si dice subito al passo 1, non al salvataggio dell'indirizzo
  // (docs/changelog/2026-11-10-nome-societa-privato.md).
  const [profileName, setProfileName] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    apiClient
      .getMyProfessionalProfile(token)
      .then((p) => {
        setProfileCity(p?.city ?? null);
        setProfileName(p?.businessName ?? null);
      })
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    apiClient
      .myVerificationStatus(token)
      .then(setVerification)
      .catch(() => setVerification(null));
  }, [token, verificationKey]);
  // "In verifica" → esito del controllo di codice fiscale e partita IVA senza
  // ricaricare; si rilegge solo lo stato, mai il modulo che si sta compilando
  // (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md).
  const refreshVerification = useCallback(() => setVerificationKey((key) => key + 1), []);
  useLiveRefresh(refreshVerification, Boolean(token));

  useEffect(() => {
    if (!token) return;
    apiClient
      .myFiscalProfile(token)
      .then((data) => {
        setProfile(data);
        if (data) {
          setEntityType(data.entityType ?? "");
          setFields({
            fiscalFirstName: data.fiscalFirstName ?? "",
            fiscalLastName: data.fiscalLastName ?? "",
            fiscalCodiceFiscale: data.fiscalCodiceFiscale ?? "",
            dateOfBirth: data.dateOfBirth ? data.dateOfBirth.slice(0, 10) : "",
            placeOfBirth: data.placeOfBirth ?? "",
            countryOfBirth: data.countryOfBirth ?? "",
            businessName: data.businessName ?? "",
            legalForm: data.legalForm ?? "",
            vatNumber: data.vatNumber ?? "",
            businessRegistrationNumber: data.businessRegistrationNumber ?? "",
            leiCode: data.leiCode ?? "",
            taxResidenceCountry: data.taxResidenceCountry ?? "",
            foreignTin: data.foreignTin ?? "",
            fiscalIdIssuingCountry: data.fiscalIdIssuingCountry ?? "",
            registeredStreet: data.registeredStreet ?? "",
            registeredHouseNumber: data.registeredHouseNumber ?? "",
            registeredCity: data.registeredCity ?? "",
            registeredPostalCode: data.registeredPostalCode ?? "",
            registeredProvince: data.registeredProvince ?? "",
            registeredCountry: data.registeredCountry ?? "",
          });
          setAdditionalEuStatesText((data.additionalEuStates ?? []).join(", "));
          setAbroad(!!data.taxResidenceCountry && data.taxResidenceCountry.toUpperCase() !== "IT");
          setDeclarationAccepted(!!data.fiscalDeclarationAcceptedAt);
          setChargesVat(data.chargesVat ?? null);
          setInvoiceRecipient(invoiceRecipientText(data.sdiRecipientCode, data.pecEmail));
          if (data.representative) {
            setRepFields({
              firstName: data.representative.firstName,
              lastName: data.representative.lastName,
              codiceFiscale: data.representative.codiceFiscale ?? "",
              role: data.representative.role ?? "",
            });
          }
        } else {
          setProfile(null);
        }
      })
      .catch((err) => {
        if (isProfileMissingError(err)) setProfileMissing(true);
        else setProfileLoadFailed(true);
      });
  }, [token, profileLoadAttempt]);

  // Applica la categoria scelta nella schermata precedente una sola volta
  // (mai su ogni render/refetch), e mai sovrascrivendo un entityType già
  // salvato per davvero — solo quando il profilo non ne aveva ancora uno.
  // Durante il render, appena il profilo è arrivato.
  if (!prefillApplied && profile !== undefined) {
    setPrefillApplied(true);
    if (!profile?.entityType && (prefillEntityType === "PRIVATE_INDIVIDUAL" || prefillEntityType === "SOLE_PROPRIETOR" || prefillEntityType === "BUSINESS")) {
      setEntityType(prefillEntityType);
    }
  }

  // Dopo il caricamento (e il tipo della registrazione): si riprende la bozza, se c'è.
  if (!draftChecked && prefillApplied && profile !== undefined && user) {
    setDraftChecked(true);
    setLoadedDraft(currentDraftJson);
    const draft = readFiscalDraft(user.id);
    if (draft && JSON.stringify(draft) !== currentDraftJson) {
      setEntityType(isEntityType(draft.entityType) ? draft.entityType : "");
      setFields((current) => ({ ...current, ...draftFields(draft.fields) }));
      setRepFields((current) => ({ ...current, firstName: draft.repFields.firstName, lastName: draft.repFields.lastName, role: draft.repFields.role }));
      setAbroad(draft.abroad);
      setChargesVat(draft.chargesVat);
      setInvoiceRecipient(draft.invoiceRecipient);
      setFormStep(draft.formStep);
      setEditing(true);
      setDraftRestored(true);
    }
  }

  const userId = user?.id;
  useEffect(() => {
    if (!draftChecked || !userId || loadedDraft === null) return;
    writeFiscalDraft(userId, currentDraftJson === loadedDraft ? null : (JSON.parse(currentDraftJson) as FiscalDraft));
  }, [draftChecked, userId, loadedDraft, currentDraftJson]);

  function discardDraft() {
    if (userId) writeFiscalDraft(userId, null);
    setDraftRestored(false);
    setDraftChecked(false);
    setLoadedDraft(null);
    setEditing(false);
    setFormStep(1);
    setProfileLoadAttempt((n) => n + 1);
  }

  useEffect(() => {
    if (!isLoading && !user) router.replace("/accedi?redirect=/dashboard/fiscale");
    if (!isLoading && user && !user.isProfessional) router.replace("/dashboard");
  }, [isLoading, user, router]);

  // I pagamenti online hanno la loro scheda (docs/changelog/2026-10-28-fisco-e-pagamenti-schede.md):
  // i vecchi indirizzi (l'ancora in fondo a questa pagina e il ritorno da
  // Stripe, nelle email e nei link già in giro) portano lì.
  const stripeReturn = searchParams.get("stripeConnect");
  useEffect(() => {
    if (stripeReturn) router.replace(`/dashboard/fiscale/pagamenti?stripeConnect=${encodeURIComponent(stripeReturn)}`);
    else if (window.location.hash === "#pagamenti-online") router.replace("/dashboard/fiscale/pagamenti");
  }, [stripeReturn, router]);

  function setField(key: string, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  // Passaggio tra privato, partita IVA e azienda da dati già salvati: le
  // regole sono in entityTypeChange.ts, le stesse che rifà il server.
  const savedType: EntityType | null = isEntityType(profile?.entityType) ? profile.entityType : null;
  const typeRefusal = (type: string): string | null => {
    if (profile?.stripeConnectAccountId && entityTypeChangeNeedsNewStripeAccount(savedType, type)) return STRIPE_COMPANY_CHANGE_MESSAGE;
    const blockers = profile?.typeChangeBlockers ?? [];
    return blockers.length > 0 && entityTypeChangeNeedsClosure(savedType, type) ? entityTypeChangeBlockedMessage(blockers) : null;
  };
  const typeNotice = profile?.fiscalDataCompleteAt ? entityTypeChangeNotice(savedType, entityType || null, chargesVat) : null;
  const asksVatClosed = !!profile?.vatNumber && entityTypeChangeClosesVat(savedType, entityType || null);

  async function handleSave() {
    if (!token) return;
    // Prima "Salva" restava spento senza dire perché (collaudo L-07).
    if (!declarationAccepted) {
      setSaveError("Spunta «Confermo che i dati sono corretti» per salvare.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    const payload = {
      entityType: entityType || undefined,
      fiscalFirstName: fields.fiscalFirstName || undefined,
      fiscalLastName: fields.fiscalLastName || undefined,
      fiscalCodiceFiscale: fields.fiscalCodiceFiscale || undefined,
      dateOfBirth: (isPersonType(entityType) && birthDateFromCf(fields.fiscalCodiceFiscale)) || fields.dateOfBirth || undefined,
      placeOfBirth: fields.placeOfBirth || undefined,
      countryOfBirth: fields.countryOfBirth || undefined,
      businessName: fields.businessName || undefined,
      legalForm: fields.legalForm || undefined,
      vatNumber: fields.vatNumber || undefined,
      businessRegistrationNumber: fields.businessRegistrationNumber || undefined,
      leiCode: fields.leiCode || undefined,
      additionalEuStates: additionalEuStatesText
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
      // In Italia il paese è sempre IT: niente campi da compilare.
      taxResidenceCountry: abroad ? fields.taxResidenceCountry?.toUpperCase() || undefined : "IT",
      foreignTin: fields.foreignTin || undefined,
      fiscalIdIssuingCountry: abroad ? fields.taxResidenceCountry?.toUpperCase() || undefined : "IT",
      registeredStreet: fields.registeredStreet || undefined,
      registeredHouseNumber: fields.registeredHouseNumber || undefined,
      registeredCity: fields.registeredCity || undefined,
      registeredPostalCode: fields.registeredPostalCode || undefined,
      registeredProvince: fields.registeredProvince || undefined,
      registeredCountry: abroad ? fields.taxResidenceCountry?.toUpperCase() || undefined : "IT",
      representative:
        entityType === "BUSINESS" && repFields.firstName && repFields.lastName
          ? { firstName: repFields.firstName.trim(), lastName: repFields.lastName.trim(), codiceFiscale: repFields.codiceFiscale.trim() || undefined, role: repFields.role || undefined }
          : undefined,
      // Mai `false`: il bottone "Salva" resta disabilitato finché la
      // casella non è spuntata (vedi sotto), quindi questo ramo invia
      // sempre `true` quando raggiunto.
      fiscalDeclarationAccepted: declarationAccepted || undefined,
      vatClosedConfirmed: (asksVatClosed && vatClosed) || undefined,
      chargesVat: entityType === "SOLE_PROPRIETOR" && chargesVat !== null ? chargesVat : undefined,
      invoiceRecipient: entityType === "SOLE_PROPRIETOR" || entityType === "BUSINESS" ? invoiceRecipient.trim() : undefined,
    };

    // Validato qui con la STESSA `professionalFiscalProfileSchema` già usata
    // dal server (ZodValidationPipe, unica fonte di verità): un payload che
    // supera questo controllo non può più essere rifiutato dal server per lo
    // stesso motivo — nessun messaggio Zod grezzo arriva mai fino all'utente,
    // sostituito con il nome esatto del campo (stessa etichetta del form
    // sopra) e il motivo in italiano.
    // Schema scaricato al primo tocco (formSchemasLazy.ts); se non arriva
    // decide il server.
    const parsed = (await loadFormSchemas())?.professionalFiscalProfileSchema.safeParse(payload);
    if (parsed && !parsed.success) {
      const issue = parsed.error.issues[0];
      if (!issue) {
        setSaveError("Alcuni dati inseriti non sono validi.");
        setSaving(false);
        return;
      }
      const label = fiscalFieldLabel(issue.path);
      let reason: string;
      switch (issue.code) {
        case "too_big": {
          const tooBig = issue;
          reason =
            tooBig.origin === "array"
              ? `puoi indicarne al massimo ${tooBig.maximum}.`
              : tooBig.maximum === 2
                ? "deve essere un codice a 2 lettere (es. IT), non il nome esteso del paese."
                : `non può superare ${tooBig.maximum} caratteri.`;
          break;
        }
        case "too_small": {
          const tooSmall = issue;
          reason = tooSmall.minimum === 1 ? "è obbligatorio." : `deve contenere almeno ${tooSmall.minimum} caratteri.`;
          break;
        }
        default:
          reason = "non è valido.";
      }
      setSaveError(`${label}: ${reason}`);
      setSaving(false);
      return;
    }

    try {
      const updated = await apiClient.updateMyFiscalProfile(token, parsed?.data ?? payload);
      setProfile(updated);
      setVatClosed(false);
      setChangingType(false);
      setRefusedType(null);
      // Salvati: la bozza non serve più, e quanto salvato è il nuovo punto di partenza.
      if (userId) writeFiscalDraft(userId, null);
      setLoadedDraft(JSON.stringify({ ...currentDraft, formStep: 1 }));
      setDraftRestored(false);
      setSaveSuccess(true);
      setEditing(false);
      setFormStep(1);
      setVerificationKey((k) => k + 1);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Impossibile salvare i dati fiscali.");
    } finally {
      setSaving(false);
    }
  }

  // Risposta veloce dal riepilogo, per chi aveva già compilato i dati prima
  // della domanda sull'IVA (docs/CHANGELOG.md §378).
  async function saveChargesVat(value: boolean) {
    if (!token) return;
    setVatSaving(true);
    try {
      const updated = await apiClient.updateMyFiscalProfile(token, { chargesVat: value });
      setProfile(updated);
      setChargesVat(value);
    } catch {
      // Resta la domanda: si può riprovare.
    } finally {
      setVatSaving(false);
    }
  }

  // Senza IBAN si apre prima il passo dell'IBAN, poi si va su Stripe.
  const holderName =
    entityType === "BUSINESS" ? (fields.businessName ?? "") : [fields.fiscalFirstName, fields.fiscalLastName].filter(Boolean).join(" ");

  if (profileMissing) {
    return <ProfileMissingNotice text="Serve un profilo completo (nome attività, categoria, città) prima di inserire i dati fiscali." />;
  }

  if (profileLoadFailed) {
    return (
      <FiscoArea tab="fiscale" heading="Dati fiscali">
        <LoadErrorNotice
          title="Non riusciamo a caricare i tuoi dati"
          onRetry={() => {
            setProfileLoadFailed(false);
            setProfileLoadAttempt((n) => n + 1);
          }}
        />
      </FiscoArea>
    );
  }

  if (isLoading || profile === undefined) {
    // Stessa larghezza della pagina caricata: niente salto di lato (CLS, docs/CHANGELOG.md §334).
    return (
      <FiscoArea tab="fiscale" heading="Dati fiscali">
        <YStack gap="3" aria-busy>
          <YStack height={72} borderRadius="3" backgroundColor={brand.gesso} />
          <YStack height={200} borderRadius="3" backgroundColor={brand.gesso} />
        </YStack>
      </FiscoArea>
    );
  }

  const adminVerification = VERIFICATION_LABEL[profile?.verificationStatus ?? "UNVERIFIED"];
  const issuingCountry = abroad ? fields.taxResidenceCountry : "IT";
  // La data di nascita si legge dal codice fiscale italiano (richiesta
  // dell'utente, docs/CHANGELOG.md §272): si chiede a mano solo a chi
  // risiede all'estero e non ha un codice fiscale italiano valido.
  const cfValue = (fields.fiscalCodiceFiscale ?? "").trim().toUpperCase();
  const cfBirthDate = isValidCodiceFiscale(cfValue) ? birthDateFromCodiceFiscale(cfValue) : null;
  const askBirthDate = abroad && !cfBirthDate;
  const cfBirthPlace = cfBirthDate && birthPlace ? birthPlace(cfValue) : null;
  // Controlli in tempo reale, gli stessi che rifà il server al salvataggio
  // (docs/CHANGELOG.md §253): forma, e coerenza del codice fiscale con nome,
  // cognome e data di nascita.
  const cfCheck = checkFiscalId(fields.fiscalCodiceFiscale ?? "", issuingCountry, "codiceFiscale");
  const pivaCheck = checkFiscalId(fields.vatNumber ?? "", issuingCountry, "vatNumber");
  const liveErrors = fiscalFieldErrors({
    entityType: entityType || null,
    fiscalIdIssuingCountry: issuingCountry,
    fiscalFirstName: fields.fiscalFirstName,
    fiscalLastName: fields.fiscalLastName,
    fiscalCodiceFiscale: fields.fiscalCodiceFiscale,
    dateOfBirth: cfBirthDate ?? (/^\d{4}-\d{2}-\d{2}$/.test(fields.dateOfBirth ?? "") ? fields.dateOfBirth : null),
    vatNumber: fields.vatNumber,
    businessRegistrationNumber: fields.businessRegistrationNumber,
    representative: repFields,
  });
  const liveError = (field: string) => liveErrors.find((e) => e.field === field)?.message;
  // Esito della verifica per il valore salvato (non per uno appena cambiato).
  const officialCheck = (kind: TaxIdKind, value: string | undefined) => {
    const check = profile?.taxIdChecks?.find((c) => c.kind === kind);
    if (!check || check.value !== (value ?? "").trim().toUpperCase().replace(/[\s-]/g, "")) return { error: undefined, hint: undefined };
    if (check.status === "INVALID") return { error: taxIdCheckMessage(check), hint: undefined };
    return { error: undefined, hint: taxIdCheckMessage(check) };
  };
  const cfOfficial = officialCheck("CODICE_FISCALE", fields.fiscalCodiceFiscale);
  const vatOfficial = officialCheck("PARTITA_IVA", fields.vatNumber);
  // Partita IVA: niente indicazioni mentre si scrive, solo "corretta" o "non
  // corretta" (richiesta di Luca, docs/changelog/2026-11-05-registrazione-colonna-unica.md).
  // Il giudizio arriva a 11 cifre o quando si esce dal campo.
  const vatNormalized = normalizePartitaIva(fields.vatNumber ?? "");
  const vatJudged = vatNormalized.length > 0 && (vatBlurred || vatNormalized.length >= 11);
  const vatWrong = !!pivaCheck.message;
  const recipientCheck = parseInvoiceRecipient(invoiceRecipient);
  const recipientError = recipientCheck.ok ? undefined : recipientCheck.error;
  const hasLiveErrors = liveErrors.length > 0 || !!cfCheck.message || (vatWrong && vatJudged);

  // Solo i dati che servono davvero (richiesta dell'utente, docs/CHANGELOG.md
  // §262): quelli per la verifica di codice fiscale, P.IVA e identità e quelli
  // che la DAC7 chiede per ciascun tipo. Il luogo di nascita serve solo a chi
  // non ha un codice fiscale italiano.
  const filled = (key: string) => (fields[key] ?? "").trim().length > 0;
  const isPerson = entityType === "PRIVATE_INDIVIDUAL" || entityType === "SOLE_PROPRIETOR";
  const step1Missing: string[] = [];
  if (isPerson) {
    if (!filled("fiscalFirstName")) step1Missing.push("Nome");
    if (!filled("fiscalLastName")) step1Missing.push("Cognome");
    if (!filled("fiscalCodiceFiscale") && !(abroad && filled("foreignTin"))) step1Missing.push("Codice fiscale");
    if (askBirthDate && !/^\d{4}-\d{2}-\d{2}$/.test(fields.dateOfBirth ?? "")) step1Missing.push("Data di nascita");
    if (entityType === "SOLE_PROPRIETOR" && (!filled("vatNumber") || (vatWrong && !vatJudged))) step1Missing.push("Partita IVA");
    if (entityType === "SOLE_PROPRIETOR" && chargesVat === null) step1Missing.push("IVA nelle fatture");
  } else if (entityType === "BUSINESS") {
    if (!filled("businessName")) step1Missing.push("Ragione sociale");
    if (!filled("vatNumber") || (vatWrong && !vatJudged)) step1Missing.push("Partita IVA");
    if (!abroad && !filled("businessRegistrationNumber")) step1Missing.push("Numero REA");
    if (!repFields.firstName.trim() || !repFields.lastName.trim()) step1Missing.push("Legale rappresentante");
  } else {
    step1Missing.push("Tipo");
  }
  // Una bozza di prima può avere un tipo che ora non si può scegliere.
  const entityTypeRefusal = typeRefusal(entityType);
  if (asksVatClosed && !vatClosed) step1Missing.push("conferma di aver chiuso la partita IVA");
  if (abroad && !filled("taxResidenceCountry")) step1Missing.push("Paese");
  const step2Missing = ["registeredStreet", "registeredPostalCode", "registeredCity"].filter((key) => !filled(key));
  // Provincia in sigla di 2 lettere (richiesta dell'utente, docs/CHANGELOG.md §263).
  if (!abroad && !/^[A-Z]{2}$/.test(fields.registeredProvince ?? "")) step2Missing.push("registeredProvince");

  const companyNameConflict = entityType === "PRIVATE_INDIVIDUAL" && looksLikeCompanyName(profileName);
  const step1Blocked = step1Missing.length > 0 || hasLiveErrors || companyNameConflict || !!entityTypeRefusal;

  const fiscalComplete = verification?.fiscalDataComplete ?? false;
  const toFix = verification?.taxIdState === "TO_FIX";
  const showForm = editing || !fiscalComplete || toFix;
  const steps = verification && subscription !== undefined ? setupJourney(verification, !!profile?.stripeChargesEnabled, subscription) : null;
  const nextStep = steps ? journeyCurrent(steps) : null;
  // Prima la carta, poi i dati fiscali (checklist del lancio punto 5bis,
  // docs/changelog/2026-12-11-dati-fiscali-dopo-la-carta.md): il server li
  // rifiuta finché la carta si può dare e manca, quindi qui niente modulo.
  const cardFirst = !fiscalComplete && nextStep?.key === "plan" && nextStep.action ? nextStep : null;
  const typeLabel = isEntityType(entityType) ? ENTITY_TYPE_LABELS[entityType] : null;
  const invalidChecks = (verification?.taxIdChecks ?? []).filter((check) => check.status === "INVALID");

  const cfField = (
    <Field
      label={abroad ? "Codice fiscale italiano (se ce l'hai)" : "Codice fiscale"}
      aria-label="Codice fiscale"
      value={fields.fiscalCodiceFiscale ?? ""}
      onChangeText={(v) => setField("fiscalCodiceFiscale", v.toUpperCase())}
      autoCapitalize="characters"
      error={cfCheck.message ?? liveError("fiscalCodiceFiscale") ?? cfOfficial.error}
      hint={cfOfficial.hint}
    />
  );
  const vatField = (
    <Field
      label="Partita IVA"
      aria-label="Partita IVA"
      value={fields.vatNumber ?? ""}
      onChangeText={(v) => setField("vatNumber", v)}
      onBlur={() => setVatBlurred(true)}
      inputMode="numeric"
      error={vatJudged && vatWrong ? "La partita IVA non è corretta." : vatOfficial.error}
      success={vatJudged && !vatWrong && !vatOfficial.error && !vatOfficial.hint ? "Partita IVA corretta" : undefined}
      hint={vatJudged && !vatWrong ? vatOfficial.hint : undefined}
    />
  );

  return (
    <FiscoArea
      tab="fiscale"
      heading="Dati fiscali"
      headingExtra={
        // "Verificati" solo se ogni dato è stato trovato davvero: un numero
        // giusto nella forma ma non nel registro non è verificato (collaudo 0-02).
        !showForm && verification?.taxIdState === "OK" && verification.taxIdChecks.every((check) => check.status === "VALID") ? (
          <Badge variant="verificato">Verificati</Badge>
        ) : !showForm && verification?.taxIdState === "CHECKING" ? (
          <Badge variant="nuovo">In verifica</Badge>
        ) : undefined
      }
    >
      {whyOpen ? <FiscalWhyModal onClose={() => setWhyOpen(false)} /> : null}
      <YStack gap="5">
        {steps ? <JourneyProgress steps={steps} here="fiscal" /> : null}

        {/* Esito della revisione manuale dell'admin (area Finanza), solo se c'è qualcosa da fare. */}
        {profile && (profile.verificationStatus === "REJECTED" || profile.verificationStatus === "REQUIRES_UPDATE") ? (
          <YStack gap="1">
            <XStack alignItems="center" gap="2">
              <Badge variant={adminVerification.variant}>{adminVerification.label}</Badge>
            </XStack>
            {profile.verificationNote ? (
              <Text fontSize={16} color={brand.urgenza}>
                {profile.verificationNote}
              </Text>
            ) : null}
          </YStack>
        ) : null}

        {cardFirst?.action ? (
          <Surface gap="3" borderLeftWidth={4} borderLeftColor={brand.cianografia}>
            <Text render="h2" margin={0} fontFamily="heading" fontWeight="800" fontSize="6" color={brand.inchiostro}>
              Prima la carta, poi i dati fiscali
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              {cardFirst.text} Appena la carta è salvata torni qui: servono circa 2 minuti.
            </Text>
            <Link href={cardFirst.action.href} style={{ textDecoration: "none", alignSelf: "flex-start" }}>
              <Button tabIndex={-1} variant="primary">{cardFirst.action.label}</Button>
            </Link>
          </Surface>
        ) : showForm ? (
          <Surface gap="4">
            <YStack gap="1">
              {/* Niente "Parte N di 2" sotto "Passo N di 3": due contatori uno dentro l'altro confondevano (docs/changelog/2026-11-08-prova-persone-simulate.md). */}
              <Text ref={formStepTitleRef as never} render="h2" tabIndex={-1} className="step-focus-target" margin={0} fontFamily="heading" fontWeight="800" fontSize="6" color={brand.inchiostro}>
                {formStep === 1 ? (entityType === "BUSINESS" ? "Dati dell'azienda" : "I tuoi dati") : entityType === "BUSINESS" ? "Sede legale" : "Indirizzo di residenza"}
              </Text>
              {formStep === 1 ? (
                <Text fontSize={16} color={brand.grafite70}>
                  {/* Con partita IVA o azienda la legge vuole che il cliente sappia chi esegue il lavoro (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */}
                  {entityType === "PRIVATE_INDIVIDUAL"
                    ? "Non li vede nessun cliente."
                    : entityType === "BUSINESS"
                      ? "Chi riceve un tuo preventivo vede solo nome, partita IVA, sede, telefono ed email."
                      : "Chi riceve un tuo preventivo vede solo nome, partita IVA, città, telefono ed email."}{" "}
                  <Text
                    render="button"
                    fontSize={16}
                    fontWeight="700"
                    color={brand.cianografiaScuro}
                    textDecorationLine="underline"
                    cursor="pointer"
                    backgroundColor="transparent"
                    borderWidth={0}
                    padding={0}
                    onPress={() => setWhyOpen(true)}
                  >
                    Perché li chiediamo
                  </Text>
                </Text>
              ) : null}
            </YStack>

            {draftRestored ? (
              <XStack gap="2" padding="3" borderRadius={20} backgroundColor={brand.cianografiaVelo} alignItems="center" flexWrap="wrap" role="status">
                <Icon name="rotate-ccw" size={16} strokeWidth={2} color={brand.cianografiaScuro} />
                <Text flex={1} minWidth={200} fontSize={16} color={brand.grafite}>
                  Abbiamo ripreso i dati che avevi scritto. Salvali per non perderli.
                </Text>
                <button type="button" className="fiscal-link-button" onClick={discardDraft}>
                  Ricomincia
                </button>
              </XStack>
            ) : null}

            {toFix && formStep === 1 && invalidChecks.length > 0 ? (
              <XStack gap="2" padding="3" borderRadius={20} backgroundColor={brand.urgenzaVelo} alignItems="flex-start" role="alert">
                <Icon name="triangle-alert" size={18} strokeWidth={2} color={brand.urgenza} />
                <Text flex={1} fontSize={16} color={brand.grafite}>
                  {invalidChecks.map(taxIdCheckMessage).join(" ")}
                </Text>
              </XStack>
            ) : null}

            {companyNameConflict || saveError === COMPANY_NAME_FOR_PRIVATE_MESSAGE ? (
              <YStack gap="3" padding="3" borderRadius={20} backgroundColor={brand.urgenzaVelo} role="alert">
                <XStack gap="2" alignItems="flex-start">
                  <Icon name="triangle-alert" size={18} strokeWidth={2} color={brand.urgenza} />
                  <Text flex={1} fontSize={16} color={brand.grafite}>
                    Il nome del tuo profilo{profileName ? <>, <Text fontSize={16} fontWeight="700" color={brand.grafite}>{profileName}</Text>,</> : null} è quello di una società: da privato senza partita IVA non si può usare.
                  </Text>
                </XStack>
                <XStack gap="2" flexWrap="wrap">
                  <Link href="/dashboard/profilo?campo=nome" style={{ textDecoration: "none" }}>
                    <Button tabIndex={-1} variant="primary">Cambia il nome</Button>
                  </Link>
                  <Button
                    variant="secondary"
                    onPress={() => {
                      setChangingType(true);
                      setFormStep(1);
                      setSaveError(null);
                    }}
                  >
                    Ho la partita IVA
                  </Button>
                </XStack>
              </YStack>
            ) : null}

            {formStep === 1 ? (
              <YStack gap="3">
                {/* Tipo già scelto alla registrazione (o salvato): si mostra con
                    "Cambia" (richiesta di Luca, docs/changelog/2026-11-05-registrazione-colonna-unica.md). */}
                {lockedEntityType && !changingType ? (
                  <XStack alignSelf="flex-start" gap="2" alignItems="center" paddingHorizontal="3" paddingVertical="1-5" borderRadius={999} backgroundColor={brand.gesso}>
                    {/* Stesse icone della registrazione. */}
                    <Icon name={ENTITY_TYPE_ICONS[isEntityType(entityType) ? entityType : lockedEntityType]} size={15} strokeWidth={2} color={brand.grafite70} />
                    <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                      {ENTITY_TYPE_LABELS[isEntityType(entityType) ? entityType : lockedEntityType]}
                    </Text>
                    <button type="button" className="plan-chip-change is-large" onClick={() => setChangingType(true)}>
                      Cambia
                    </button>
                  </XStack>
                ) : (
                  <YStack gap="2">
                    <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                      Come lavori?
                    </Text>
                    <XStack gap="2" flexWrap="wrap">
                      {(Object.keys(ENTITY_TYPE_LABELS) as EntityType[]).map((type) => (
                        <Button key={type} variant={entityType === type ? "primary" : "secondary"} aria-pressed={entityType === type} onPress={() => {
                          if (typeRefusal(type)) {
                            setRefusedType(type);
                            return;
                          }
                          setRefusedType(null);
                          setVatClosed(false);
                          setEntityType(type);
                          setChangingType(false);
                        }}>
                          {ENTITY_TYPE_LABELS[type]}
                        </Button>
                      ))}
                    </XStack>
                    <Text fontSize={16} color={brand.grafite70}>
                      Ditta individuale o forfettario: &quot;Con Partita IVA&quot;. Società: &quot;Azienda&quot;.
                    </Text>
                  </YStack>
                )}

                {entityTypeRefusal || (changingType && refusedType) ? (
                  <TypeRefusal text={entityTypeRefusal ?? typeRefusal(refusedType ?? "") ?? ""} stripe={entityTypeRefusal === STRIPE_COMPANY_CHANGE_MESSAGE || typeRefusal(refusedType ?? "") === STRIPE_COMPANY_CHANGE_MESSAGE} />
                ) : null}

                {typeNotice && !changingType && !entityTypeRefusal ? (
                  <YStack gap="2" padding="3" borderRadius={20} backgroundColor={brand.cianografiaVelo} role="status">
                    <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                      Cosa cambia quando salvi
                    </Text>
                    <ul className="fiscal-type-changes">
                      {typeNotice.changes.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <Text fontSize={16} color={brand.grafite}>
                      {typeNotice.stays} Vale solo quando premi &quot;Salva&quot;, nella prossima schermata.
                    </Text>
                    <button
                      type="button"
                      className="fiscal-link-button"
                      onClick={() => {
                        setEntityType(savedType ?? "");
                        setVatClosed(false);
                      }}
                    >
                      Non cambiare
                    </button>
                  </YStack>
                ) : null}

                {asksVatClosed && !changingType && !entityTypeRefusal ? (
                  <ConsentCheckbox checked={vatClosed} onToggle={() => setVatClosed((v) => !v)}>
                    <Text fontSize={16} color={brand.grafite}>
                      Ho chiuso la partita IVA
                    </Text>
                  </ConsentCheckbox>
                ) : null}

                {isPerson ? (
                  <>
                    <XStack gap="3" flexWrap="wrap">
                      <YStack flex={1} flexBasis={0} minWidth={200}>
                        <Field label="Nome" aria-label="Nome" autoComplete="given-name" value={fields.fiscalFirstName ?? ""} onChangeText={(v) => setField("fiscalFirstName", v)} />
                      </YStack>
                      <YStack flex={1} flexBasis={0} minWidth={200}>
                        <Field label="Cognome" aria-label="Cognome" autoComplete="family-name" value={fields.fiscalLastName ?? ""} onChangeText={(v) => setField("fiscalLastName", v)} />
                      </YStack>
                    </XStack>
                    {cfField}
                    {cfBirthDate ? (
                      // Quello che dice il codice fiscale, così chi l'ha scritto vede subito se è il suo (§272).
                      <Text fontSize={16} color={brand.grafite70}>
                        Dal codice fiscale: {sexFromCodiceFiscale(cfValue) === "F" ? "nata" : "nato"} il{" "}
                        <Text fontSize={16} fontWeight="700" color={brand.grafite}>{formatBirthDate(cfBirthDate)}</Text>
                        {cfBirthPlace === "abroad" ? (
                          " all'estero"
                        ) : cfBirthPlace ? (
                          <>
                            {" a "}
                            <Text fontSize={16} fontWeight="700" color={brand.grafite}>{`${cfBirthPlace.name} (${cfBirthPlace.province})`}</Text>
                          </>
                        ) : null}
                      </Text>
                    ) : null}
                    {/* Calendario del telefono o del browser (docs/CHANGELOG.md §263). */}
                    {askBirthDate ? (
                      <YStack gap="2">
                        <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
                          Data di nascita
                        </Text>
                        <ItalianDateInput
                          ariaLabel="Data di nascita"
                          value={fields.dateOfBirth ?? ""}
                          max={new Date().toISOString().slice(0, 10)}
                          onChange={(next) => setField("dateOfBirth", next)}
                          style={{ ...addressInputStyle, borderColor: liveError("dateOfBirth") ? brand.urgenza : brand.bordoCampo }}
                        />
                        {liveError("dateOfBirth") ? (
                          <Text fontSize={16} color={brand.urgenza}>
                            {liveError("dateOfBirth")}
                          </Text>
                        ) : null}
                      </YStack>
                    ) : null}
                    {entityType === "SOLE_PROPRIETOR" ? (
                      <>
                        {vatField}
                        <YStack gap="2">
                          <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                            Nelle tue fatture applichi l&apos;IVA?
                          </Text>
                          <XStack gap="2" flexWrap="wrap">
                            <Button variant={chargesVat === true ? "primary" : "secondary"} aria-pressed={chargesVat === true} onPress={() => setChargesVat(true)}>
                              Sì
                            </Button>
                            <Button variant={chargesVat === false ? "primary" : "secondary"} aria-pressed={chargesVat === false} onPress={() => setChargesVat(false)}>
                              No
                            </Button>
                          </XStack>
                          <Text fontSize={16} color={brand.grafite70}>
                            No se sei nel regime forfettario. Serve a mostrare bene i prezzi ai clienti.
                          </Text>
                        </YStack>
                      </>
                    ) : null}
                  </>
                ) : null}

                {entityType === "BUSINESS" ? (
                  <>
                    <Field label="Ragione sociale" aria-label="Ragione sociale" value={fields.businessName ?? ""} onChangeText={(v) => setField("businessName", v)} />
                    {vatField}
                    <Field
                      label={abroad ? "Numero nel registro delle imprese (se ce l'hai)" : "Numero REA"}
                      aria-label={abroad ? "Numero nel registro delle imprese" : "Numero REA"}
                      value={fields.businessRegistrationNumber ?? ""}
                      onChangeText={(v) => setField("businessRegistrationNumber", v.toUpperCase())}
                      autoCapitalize="characters"
                      placeholder={abroad ? undefined : "es. LT-123456"}
                      hint={liveError("businessRegistrationNumber") || abroad ? undefined : "Lo trovi nella visura camerale, es. LT-123456."}
                      error={liveError("businessRegistrationNumber")}
                    />
                    <YStack gap="1" marginTop="2">
                      <Text fontSize={16} fontWeight="800" color={brand.grafite}>
                        Legale rappresentante
                      </Text>
                      <Text fontSize={16} color={brand.grafite70}>
                        Questa persona farà la verifica dell&apos;identità.
                      </Text>
                    </YStack>
                    <XStack gap="3" flexWrap="wrap">
                      <YStack flex={1} flexBasis={0} minWidth={200}>
                        <Field label="Nome" aria-label="Nome del legale rappresentante" value={repFields.firstName} onChangeText={(v) => setRepFields((p) => ({ ...p, firstName: v }))} />
                      </YStack>
                      <YStack flex={1} flexBasis={0} minWidth={200}>
                        <Field label="Cognome" aria-label="Cognome del legale rappresentante" value={repFields.lastName} onChangeText={(v) => setRepFields((p) => ({ ...p, lastName: v }))} />
                      </YStack>
                    </XStack>
                    <Field
                      label="Codice fiscale"
                      aria-label="Codice fiscale del legale rappresentante"
                      value={repFields.codiceFiscale}
                      onChangeText={(v) => setRepFields((p) => ({ ...p, codiceFiscale: v.toUpperCase() }))}
                      autoCapitalize="characters"
                      error={liveError("representative.codiceFiscale")}
                    />
                  </>
                ) : null}

                {/* Fuori dall'Italia: paese e codice fiscale estero (DAC7). */}
                {entityType ? (
                  abroad ? (
                    <YStack gap="3" padding="3" borderRadius={20} backgroundColor={brand.gesso}>
                      <Field
                        label={entityType === "BUSINESS" ? "Paese della sede (sigla, es. FR)" : "Paese di residenza fiscale (sigla, es. FR)"}
                        aria-label="Paese di residenza fiscale"
                        value={fields.taxResidenceCountry ?? ""}
                        onChangeText={(v) => setField("taxResidenceCountry", v.toUpperCase().slice(0, 2))}
                        autoCapitalize="characters"
                      />
                      <Field label="Codice fiscale estero" aria-label="Codice fiscale estero" value={fields.foreignTin ?? ""} onChangeText={(v) => setField("foreignTin", v)} />
                      {isPerson && !filled("fiscalCodiceFiscale") ? (
                        <Field label="Luogo di nascita" aria-label="Luogo di nascita" value={fields.placeOfBirth ?? ""} onChangeText={(v) => setField("placeOfBirth", v)} />
                      ) : null}
                      {/* Collaudo dell'08/11/2026, E5-04: detto qui, prima di provare ad attivarli. */}
                      <Text fontSize={15} color={brand.grafite70}>
                        {FISCAL_RESIDENCE_ABROAD_MESSAGE}
                      </Text>
                      <button type="button" className="fiscal-link-button" onClick={() => setAbroad(false)}>
                        Sono in Italia
                      </button>
                    </YStack>
                  ) : (
                    <button type="button" className="fiscal-link-button" onClick={() => setAbroad(true)}>
                      {entityType === "BUSINESS" ? "La sede è fuori dall'Italia?" : "Risiedi fuori dall'Italia?"}
                    </button>
                  )
                ) : null}

                <XStack gap="3" alignItems="center" flexWrap="wrap" marginTop="2">
                  <Button variant="primary" disabled={step1Blocked} opacity={step1Blocked ? 0.45 : 1} onPress={() => setFormStep(2)}>
                    Avanti
                  </Button>
                  {editing && fiscalComplete && !toFix ? (
                    <Button variant="secondary" onPress={() => setEditing(false)}>
                      Annulla
                    </Button>
                  ) : null}
                  {step1Missing.length > 0 ? (
                    <Text fontSize={16} color={brand.grafite70}>
                      Manca: {step1Missing.join(", ")}.
                    </Text>
                  ) : hasLiveErrors ? (
                    <Text fontSize={16} color={brand.urgenza}>
                      Correggi i campi in rosso.
                    </Text>
                  ) : null}
                </XStack>
              </YStack>
            ) : (
              <YStack gap="3">
                <XStack gap="3" flexWrap="wrap">
                  <YStack flex={3} flexBasis={0} minWidth={180}>
                    {abroad ? (
                      <Field label="Via o piazza" aria-label="Via o piazza" value={fields.registeredStreet ?? ""} onChangeText={(v) => setField("registeredStreet", v)} />
                    ) : (
                      // Suggerimenti di Google mentre si scrive: la scelta compila
                      // anche civico, CAP, comune e provincia (docs/CHANGELOG.md §263).
                      <YStack gap="2">
                        <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
                          Via o piazza
                        </Text>
                        <AddressAutocompleteInput
                          value={fields.registeredStreet ?? ""}
                          onChange={(v) => setField("registeredStreet", v)}
                          onSelect={(selected) => {
                            const comune = selected.locality ? comuni?.findComuneByName(selected.locality) : undefined;
                            setFields((prev) => ({
                              ...prev,
                              registeredStreet: selected.street ?? selected.address,
                              registeredHouseNumber: selected.houseNumber ?? prev.registeredHouseNumber ?? "",
                              registeredPostalCode: selected.postalCode ?? prev.registeredPostalCode ?? "",
                              registeredCity: comune?.name ?? selected.locality ?? prev.registeredCity ?? "",
                              registeredProvince: selected.province ?? comune?.province ?? prev.registeredProvince ?? "",
                            }));
                          }}
                          ariaLabel={entityType === "BUSINESS" ? "Indirizzo della sede legale" : "Indirizzo di residenza"}
                          biasTowards={(() => {
                            const comune = comuni?.findComuneByName(fields.registeredCity || profileCity || "");
                            return comune ? { latitude: comune.lat, longitude: comune.lon } : null;
                          })()}
                          placeholder="Inizia a scrivere"
                          style={addressInputStyle}
                        />
                      </YStack>
                    )}
                  </YStack>
                  <YStack flex={1} flexBasis={0} minWidth={80}>
                    <Field label="Civico" aria-label="Numero civico" value={fields.registeredHouseNumber ?? ""} onChangeText={(v) => setField("registeredHouseNumber", v)} />
                  </YStack>
                </XStack>
                <XStack gap="3" flexWrap="wrap">
                  <YStack flex={1} flexBasis={0} minWidth={80}>
                    <Field label="CAP" aria-label="CAP" value={fields.registeredPostalCode ?? ""} onChangeText={(v) => setField("registeredPostalCode", v)} inputMode={abroad ? undefined : "numeric"} />
                  </YStack>
                  <YStack flex={2} flexBasis={0} minWidth={100}>
                    <Field
                      label="Comune"
                      aria-label="Comune"
                      value={fields.registeredCity ?? ""}
                      onChangeText={(v) => {
                        // La provincia si ricava dal comune (elenco ISTAT), si può comunque correggere.
                        const comune = abroad ? undefined : comuni?.findComuneByName(v);
                        setFields((prev) => ({ ...prev, registeredCity: v, ...(comune ? { registeredProvince: comune.province } : {}) }));
                      }}
                    />
                  </YStack>
                  {abroad ? null : (
                    <YStack width={72} flexShrink={0}>
                      <Field
                        label="Prov."
                        aria-label="Provincia (sigla)"
                        value={fields.registeredProvince ?? ""}
                        onChangeText={(v) => setField("registeredProvince", v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))}
                        autoCapitalize="characters"
                        maxLength={2}
                        placeholder="RM"
                      />
                    </YStack>
                  )}
                </XStack>

                {entityType === "SOLE_PROPRIETOR" || entityType === "BUSINESS" ? (
                  <Field
                    label="Codice destinatario o PEC (facoltativo)"
                    aria-label="Codice destinatario o PEC"
                    value={invoiceRecipient}
                    onChangeText={setInvoiceRecipient}
                    autoCapitalize="none"
                    placeholder="es. M5UXCR1"
                    hint={recipientError ? undefined : "Per ricevere le nostre fatture. Lo trovi nel tuo programma delle fatture."}
                    error={recipientError}
                  />
                ) : null}

                <XStack
                    alignItems="flex-start"
                    gap="2"
                    marginTop="2"
                    cursor="pointer"
                    onPress={() => {
                                      setDeclarationAccepted((v) => !v);
                                      setSaveError(null);
                                    }}
                  >
                  {/* La casella è il quadratino, la scritta il suo nome: il link
                      ai Termini non sta dentro la casella (docs/changelog/2026-10-30-tastiera.md). */}
                  <YStack
                      role="checkbox"
                      aria-checked={declarationAccepted}
                      aria-labelledby="fiscal-declaration-label"
                      onPress={(e: { stopPropagation: () => void }) => {
                                          e.stopPropagation();
                                          setDeclarationAccepted((v) => !v);
                                          setSaveError(null);
                                        }}
                      width={20}
                      height={20}
                      marginTop={1}
                      borderRadius="1"
                      borderWidth={2}
                      borderColor={declarationAccepted ? brand.cianografia : brand.filetto}
                      backgroundColor={declarationAccepted ? brand.cianografia : brand.calce}
                      alignItems="center"
                      justifyContent="center"
                      flexShrink={0}
                    >
                    {declarationAccepted ? <Icon name="check" size={13} strokeWidth={2.5} color="white" /> : null}
                  </YStack>
                  <Text fontSize={16} color={brand.grafite}>
                    <span id="fiscal-declaration-label">Confermo che i dati sono corretti.</span>{" "}
                    <Link href="/termini" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }} onClick={(e) => e.stopPropagation()}>
                      Termini
                    </Link>
                  </Text>
                </XStack>

                <XStack gap="3" alignItems="center" flexWrap="wrap" marginTop="2">
                  <Button variant="secondary" onPress={() => setFormStep(1)}>
                    Indietro
                  </Button>
                  <Button
                    variant="primary"
                    onPress={handleSave}
                    disabled={saving || step2Missing.length > 0 || hasLiveErrors || !!recipientError || companyNameConflict}
                    opacity={!saving && (step2Missing.length > 0 || hasLiveErrors || !!recipientError || companyNameConflict) ? 0.45 : 1}
                  >
                    Salva
                    {saving ? <ButtonWaitBar label="Salvataggio…" /> : null}
                  </Button>
                </XStack>
                {/* Il controllo della partita IVA può durare qualche secondo (collaudo 0-06). */}
                {saving ? (
                  <Text fontSize={16} color={brand.grafite70} role="status">
                    {entityType === "PRIVATE_INDIVIDUAL"
                      ? "Stiamo controllando il codice fiscale: pochi secondi."
                      : entityType === "BUSINESS"
                        ? "Stiamo controllando la partita IVA: pochi secondi."
                        : "Stiamo controllando codice fiscale e partita IVA: pochi secondi."}
                  </Text>
                ) : null}
                {saveError && saveError !== COMPANY_NAME_FOR_PRIVATE_MESSAGE ? (
                  <Text fontSize={16} color={brand.urgenza} role="alert">
                    {saveError}
                    {/* Un account appena registrato non ha ancora un profilo
                        pubblico (da cui dipende quello fiscale). */}
                    {saveError === "Completa prima il tuo profilo professionista." ? (
                      <>
                        {" "}
                        <Link href="/dashboard/profilo" style={{ color: brand.cianografiaScuro, fontWeight: 700, textDecoration: "underline" }}>
                          Vai al tuo profilo pubblico →
                        </Link>
                      </>
                    ) : null}
                  </Text>
                ) : null}
              </YStack>
            )}
          </Surface>
        ) : (
          <>
            {/* Dati già completi: un riepilogo e il prossimo passo, nient'altro. */}
            <Surface gap="3">
              <XStack alignItems="center" justifyContent="space-between" gap="3" flexWrap="wrap">
                {/* Il titolo "Dati fiscali" e il badge stanno in cima alla scheda (FiscoArea): qui il tipo e "Modifica". */}
                {typeLabel ? <Text color={brand.grafite70}>{typeLabel}</Text> : <Text color={brand.grafite70}>I tuoi dati</Text>}
                <button
                  type="button"
                  className="fiscal-link-button"
                  onClick={() => {
                    setSaveSuccess(false);
                    setFormStep(1);
                    setEditing(true);
                  }}
                >
                  Modifica
                </button>
              </XStack>
              {saveSuccess ? (
                <XStack role="status" alignItems="center" gap="2">
                  <Icon name="check" size={16} strokeWidth={2.5} color={brand.verificato} />
                  <Text fontWeight="700" color={brand.verificato}>
                    Salvati
                  </Text>
                </XStack>
              ) : null}
              <YStack gap="1">
                <Text fontWeight="700" color={brand.grafite}>
                  {entityType === "BUSINESS" ? fields.businessName : holderName}
                </Text>
                <Text color={brand.grafite70}>
                  {[
                    isPerson ? fields.fiscalCodiceFiscale : null,
                    fields.vatNumber ? `P.IVA ${fields.vatNumber}` : null,
                    entityType === "BUSINESS" && fields.businessRegistrationNumber ? `REA ${fields.businessRegistrationNumber}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                {/* Chi fa la verifica dell'identità per l'azienda (collaudo E-06). */}
                {entityType === "BUSINESS" && (repFields.firstName || repFields.lastName) ? (
                  <Text color={brand.grafite70}>
                    Legale rappresentante: {displayPersonName([repFields.firstName, repFields.lastName].filter(Boolean).join(" "))}
                  </Text>
                ) : null}
                <Text color={brand.grafite70}>
                  {[[fields.registeredStreet, fields.registeredHouseNumber].filter(Boolean).join(" "), [fields.registeredPostalCode, fields.registeredCity, fields.registeredProvince ? `(${fields.registeredProvince})` : null].filter(Boolean).join(" ")]
                    .filter(Boolean)
                    .join(", ")}
                </Text>
                {entityType === "SOLE_PROPRIETOR" && chargesVat !== null ? (
                  <Text color={brand.grafite70}>{chargesVat ? "Applichi l'IVA nelle fatture" : "Fatture senza IVA (forfettario)"}</Text>
                ) : null}
                {invoiceRecipient ? <Text color={brand.grafite70}>{invoiceRecipient.includes("@") ? `PEC ${invoiceRecipient}` : `Codice destinatario ${invoiceRecipient}`}</Text> : null}
              </YStack>
              {/* Chi aveva compilato i dati prima della domanda (§378): una risposta, senza riaprire il modulo. */}
              {entityType === "SOLE_PROPRIETOR" && chargesVat === null ? (
                <YStack gap="2" padding="3" borderRadius={20} backgroundColor={brand.gesso}>
                  <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                    Nelle tue fatture applichi l&apos;IVA?
                  </Text>
                  <Text fontSize={16} color={brand.grafite70}>
                    No se sei nel regime forfettario. Serve a mostrare bene i prezzi ai clienti.
                  </Text>
                  <XStack gap="2">
                    <Button variant="secondary" disabled={vatSaving} onPress={() => void saveChargesVat(true)}>
                      Sì
                    </Button>
                    <Button variant="secondary" disabled={vatSaving} onPress={() => void saveChargesVat(false)}>
                      No
                    </Button>
                  </XStack>
                </YStack>
              ) : null}
            </Surface>

            {nextStep?.key === "identity" && nextStep.action ? (
              <Surface gap="3" borderLeftWidth={4} borderLeftColor={brand.cianografia}>
                <Text fontSize={13} fontWeight="700" letterSpacing={0.5} textTransform="uppercase" color={brand.grafite70}>
                  Prossimo passo
                </Text>
                <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                  {nextStep.title}
                </Text>
                <Text color={brand.grafite70}>{nextStep.text}</Text>
                <Link href={nextStep.action.href} style={{ textDecoration: "none", alignSelf: "flex-start" }}>
                  <Button tabIndex={-1} variant="primary">{nextStep.action.label}</Button>
                </Link>
              </Surface>
            ) : null}

            {/* Pagamenti online, fatture e compensi al fisco: le altre schede in cima (FiscoArea). */}
          </>
        )}
      </YStack>
    </FiscoArea>
  );
}
