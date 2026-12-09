"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  allItalianCityNames,
  subscriptionTierInfo,
  type AdminFounders,
  operatorProfileInviteSchema,
  type PendingProfileInvite,
  type ProfessionalCategorySlug,
  type ProfileInviteLink,
  waitingInviteBio,
} from "@professionisti/shared";
import { Autocomplete, Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { AdminCard, AdminPageHeader, errorMessage, formatAdminDate } from "@/components/admin/adminUi";
import { SkeletonTableRows } from "@/components/Skeleton";
import { CategoryMultiPicker } from "@/components/CategoryMultiPicker";
import { SubscriptionOfferCard } from "@/components/admin/SubscriptionOfferCard";
import { WithoutCardCard } from "@/components/admin/WithoutCardCard";

const EMPTY_FORM = { email: "", name: "", surname: "", phone: "", businessName: "", city: "", bio: "" };

/** Valore facoltativo: stringa vuota → assente, così zod non lo valida. */
function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Profili creati al telefono da un operatore (docs/CHANGELOG.md §170): il
 * profilo resta fuori dalla ricerca finché il professionista non apre il
 * link, sceglie la password e conferma la dichiarazione dal proprio profilo.
 */
export default function AdminProfessionistiPage() {
  const { token, user } = useAuth();
  const [form, setForm] = useState(EMPTY_FORM);
  // Da 1 a 3 categorie, come nella registrazione (docs/CHANGELOG.md §217).
  const [categorySlugs, setCategorySlugs] = useState<ProfessionalCategorySlug[]>([]);
  const [saving, setSaving] = useState(false);
  // Un doppio clic non deve creare due volte lo stesso profilo.
  const submittingRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [link, setLink] = useState<ProfileInviteLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState<PendingProfileInvite[] | null>(null);
  // Quando è arrivato l'elenco: i link scaduti si contano da quel momento.
  const [pendingLoadedAt, setPendingLoadedAt] = useState(0);
  const [listError, setListError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Riga con "Elimina" premuto una volta: serve la conferma.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // Link aperto da "Mostra il link" (nessuna email inviata ora).
  const [linkViewed, setLinkViewed] = useState(false);

  // Arrivo da "Richieste in attesa" › "Invita un professionista"
  // (docs/changelog/2026-11-17-invito-precompilato.md): comune e mestiere già
  // scritti. Il mestiere va nella presentazione perché è lì che le richieste in
  // attesa lo cercano: si può cambiare, ma senza la parola non arrivano.
  const [fromWaiting, setFromWaiting] = useState<{ trade: string; city: string } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trade = (params.get("mestiere") ?? "").trim().slice(0, 60);
    const city = (params.get("citta") ?? "").trim().slice(0, 80);
    if (!trade && !city) return;
    // Lettura dell'indirizzo una volta sola all'apertura, come in GuidedRequestForm.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFromWaiting({ trade, city });
    setForm((current) => ({
      ...current,
      city: city || current.city,
      bio: trade && !current.bio ? waitingInviteBio(trade) : current.bio,
    }));
  }, []);

  // Primi 100 professionisti dell'offerta di lancio (docs/CHANGELOG.md §363).
  const [founders, setFounders] = useState<AdminFounders | null>(null);
  const [foundersError, setFoundersError] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    apiClient
      .adminListFounders(token)
      .then(setFounders)
      .catch((err) => setFoundersError(errorMessage(err)));
  }, [token]);

  const loadPending = useCallback(() => {
    if (!token) return;
    apiClient
      .adminListProfileInvites(token)
      .then((rows) => {
        setPending(rows);
        setPendingLoadedAt(Date.now());
      })
      .catch((err) => setListError(errorMessage(err)));
  }, [token]);

  useEffect(loadPending, [loadPending]);

  function update(field: keyof typeof EMPTY_FORM, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function submit() {
    if (!token || submittingRef.current) return;
    const parsed = operatorProfileInviteSchema.safeParse({
      email: form.email.trim(),
      name: form.name.trim(),
      surname: optional(form.surname),
      phone: optional(form.phone),
      businessName: form.businessName.trim(),
      categorySlugs,
      city: form.city.trim(),
      bio: optional(form.bio),
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Controlla i dati inseriti.");
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      const created = await apiClient.adminCreateProfileInvite(token, parsed.data);
      setLink(created);
      setLinkViewed(false);
      setCopied(false);
      setForm(EMPTY_FORM);
      setCategorySlugs([]);
      loadPending();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  async function viewLink(userId: string) {
    if (!token) return;
    setBusyId(userId);
    setListError(null);
    try {
      setLink(await apiClient.adminViewProfileInviteLink(token, userId));
      setLinkViewed(true);
      setCopied(false);
      loadPending();
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(userId: string) {
    if (!token) return;
    setBusyId(userId);
    setListError(null);
    try {
      await apiClient.adminDeleteProfileInvite(token, userId);
      setConfirmDeleteId(null);
      if (link?.userId === userId) setLink(null);
      loadPending();
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <YStack gap="4">
      <AdminPageHeader
        title="Profili da confermare"
        description="Crea il profilo di un professionista mentre sei al telefono con lui. Gli arriva un link per la password e i dati. Fino ad allora non è nella ricerca."
      />
      {/* Offerta dei mesi gratis con gli iscritti (docs/changelog/2026-10-29-offerta-mesi-gratis.md). */}
      {token ? <SubscriptionOfferCard token={token} adminRoles={user?.adminRoles ?? []} /> : null}
      {token ? <WithoutCardCard token={token} /> : null}
      {founders ? (
        // Quanti dei primi 100 ci sono già (§363). Sul sito non si scrive più "primi 100":
        // i mesi gratis valgono per tutti (docs/changelog/2026-12-09-offerta-per-chi-si-iscrive-ora.md).
        <Text color={brand.grafite}>
          Primi 100 professionisti: <Text fontWeight="700">{founders.taken} su {founders.total}</Text>. Non compare sul sito.{" "}
          <a href="#fondatori" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
            Vedi l&apos;elenco
          </a>
        </Text>
      ) : null}

      {link ? (
        <AdminCard highlight>
          <YStack gap="2">
            <Text fontWeight="700" color={brand.grafite}>
              Link per {link.businessName}
            </Text>
            <Text fontSize={14} color={brand.grafite70}>
              {linkViewed
                ? `Copialo e mandalo a ${link.email} (per esempio su WhatsApp).`
                : link.emailSent
                  ? `Lo abbiamo mandato anche per email a ${link.email}.`
                  : `L'email non è partita: copia il link e mandalo tu a ${link.email} (per esempio su WhatsApp).`}{" "}
              Vale fino al {formatAdminDate(link.expiresAt)} e si usa una volta sola.
            </Text>
            <XStack gap="2" flexWrap="wrap" alignItems="center">
              <input aria-label="Link da mandare al professionista" className="admin-input" style={{ flex: 1, minWidth: 260 }} readOnly value={link.inviteUrl} onFocus={(e) => e.target.select()} />
              <Button size="3" onPress={copyLink}>
                {copied ? "Copiato" : "Copia link"}
              </Button>
            </XStack>
          </YStack>
        </AdminCard>
      ) : null}

      <AdminCard>
        {/* Il Button di Tamagui è un <button> senza type: dentro un <form>
            un clic fa partire sia onPress sia il submit del form, cioè due
            creazioni dello stesso profilo (la seconda risponde "Esiste già un
            account"). L'invio passa solo da onPress, come in /registrati. */}
        <form onSubmit={(event: FormEvent) => event.preventDefault()}>
          <YStack gap="3">
            <Text fontWeight="700" color={brand.grafite}>
              Nuovo profilo
            </Text>
            {fromWaiting ? (
              <Text fontSize="2" color={brand.grafite70} role="status">
                Dalle richieste in attesa{fromWaiting.trade ? `: ${fromWaiting.trade}` : ""}
                {fromWaiting.city ? ` a ${fromWaiting.city}` : ""}. Il mestiere è già nella presentazione. Lascialo: così le richieste gli arrivano da sole.
              </Text>
            ) : null}
            <XStack gap="2" flexWrap="wrap">
              <input aria-label="Nome" className="admin-input" style={{ flex: 1, minWidth: 200 }} placeholder="Nome *" value={form.name} onChange={(e) => update("name", e.target.value)} />
              <input aria-label="Cognome" className="admin-input" style={{ flex: 1, minWidth: 200 }} placeholder="Cognome" value={form.surname} onChange={(e) => update("surname", e.target.value)} />
            </XStack>
            <XStack gap="2" flexWrap="wrap">
              <input aria-label="Email"
                className="admin-input"
                style={{ flex: 1, minWidth: 200 }}
                type="email"
                placeholder="Email *"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
              />
              <input aria-label="Telefono"
                className="admin-input"
                style={{ flex: 1, minWidth: 200 }}
                type="tel"
                placeholder="Telefono"
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
              />
            </XStack>
            <XStack gap="2" flexWrap="wrap">
              <input aria-label="Nome dell'attività"
                className="admin-input"
                style={{ flex: 1, minWidth: 200 }}
                placeholder="Nome dell'attività *"
                value={form.businessName}
                onChange={(e) => update("businessName", e.target.value)}
              />
            </XStack>
            <YStack gap="1">
              <Text fontSize="2" fontWeight="700" color={brand.grafite70}>
                Categorie * (fino a 3 scelte)
              </Text>
              <CategoryMultiPicker value={categorySlugs} onChange={setCategorySlugs} />
            </YStack>
            <YStack>
              <Autocomplete
                items={allItalianCityNames()}
                getKey={(item) => item}
                getLabel={(item) => item}
                onSelect={(value) => update("city", value)}
                value={form.city}
                onChangeText={(value) => update("city", value)}
                placeholder="Comune * (scrivi almeno 3 lettere)"
                size="4"
                minChars={3}
              />
            </YStack>
            <textarea aria-label="Presentazione"
              className="admin-input"
              rows={3}
              placeholder="Presentazione (se vuoi: il professionista potrà cambiarla)"
              value={form.bio}
              onChange={(e) => update("bio", e.target.value)}
            />
            {formError ? <Text color={brand.urgenza}>{formError}</Text> : null}
            <XStack>
              <Button variant="primary" size="4" disabled={saving} onPress={() => void submit()}>
                {saving ? "Creazione…" : "Crea profilo e link"}
              </Button>
            </XStack>
          </YStack>
        </form>
      </AdminCard>

      <YStack gap="2">
        <Text fontWeight="700" color={brand.grafite}>
          In attesa di conferma
        </Text>
        {listError ? <Text color={brand.urgenza}>{listError}</Text> : null}
        {pending === null && !listError ? (
          <SkeletonTableRows rows={3} cols={4} />
        ) : pending && pending.length === 0 ? (
          <Text color={brand.grafite70}>Nessun profilo in attesa.</Text>
        ) : pending ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Attività</th>
                  <th>Email</th>
                  <th>Categorie e comune</th>
                  <th>Creato il</th>
                  <th>Link valido fino al</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pending.map((row) => (
                  <tr key={row.userId}>
                    <td>{row.businessName}</td>
                    <td>{row.email}</td>
                    <td>
                      {row.categoryLabel}, {row.city}
                    </td>
                    <td>{formatAdminDate(row.createdAt)}</td>
                    <td>
                      {row.lastLinkExpiresAt && new Date(row.lastLinkExpiresAt).getTime() > pendingLoadedAt
                        ? formatAdminDate(row.lastLinkExpiresAt)
                        : "Scaduto"}
                    </td>
                    <td>
                      <XStack gap="2" flexWrap="wrap">
                        {confirmDeleteId === row.userId ? (
                          <>
                            <Button size="2" backgroundColor={brand.urgenza} disabled={busyId === row.userId} onPress={() => remove(row.userId)}>
                              {busyId === row.userId ? "…" : "Conferma eliminazione"}
                            </Button>
                            <Button variant="secondary" size="2" onPress={() => setConfirmDeleteId(null)}>
                              Annulla
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button variant="secondary" size="2" disabled={busyId === row.userId} onPress={() => viewLink(row.userId)}>
                              {busyId === row.userId ? "…" : "Mostra il link"}
                            </Button>
                            <Button variant="secondary" size="2" onPress={() => setConfirmDeleteId(row.userId)}>
                              Elimina
                            </Button>
                          </>
                        )}
                      </XStack>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </YStack>

      <YStack gap="2" id="fondatori" style={{ scrollMarginTop: 96 }}>
        <Text fontWeight="700" color={brand.grafite}>
          {founders ? `Offerta di lancio: ${founders.taken} posti presi su ${founders.total}` : "Offerta di lancio"}
        </Text>
        <Text color={brand.grafite70}>
          I primi {founders?.total ?? 100} professionisti con il profilo completo, solo per noi: il sito non lo scrive. I mesi gratis li dà l&apos;offerta qui sopra, a tutti.
        </Text>
        {foundersError ? <Text color={brand.urgenza}>{foundersError}</Text> : null}
        {founders === null && !foundersError ? (
          <SkeletonTableRows rows={3} cols={5} />
        ) : founders && founders.rows.length === 0 ? (
          <Text color={brand.grafite70}>Ancora nessun posto preso.</Text>
        ) : founders ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>N.</th>
                  <th>Attività</th>
                  <th>Email</th>
                  <th>Comune</th>
                  <th>Iscritto il</th>
                  <th>Gratis fino al</th>
                  <th>Livello scelto</th>
                </tr>
              </thead>
              <tbody>
                {founders.rows.map((row) => (
                  <tr key={row.number}>
                    <td>{row.number}</td>
                    <td>{row.deleted ? `${row.businessName} (account chiuso)` : row.businessName}</td>
                    <td>{row.email}</td>
                    <td>{row.city}</td>
                    <td>{formatAdminDate(row.joinedAt)}</td>
                    <td>{row.freeUntil ? formatAdminDate(row.freeUntil) : "Parte al lancio"}</td>
                    <td>{row.tier ? subscriptionTierInfo(row.tier).label : "Nessuno"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </YStack>
    </YStack>
  );
}
