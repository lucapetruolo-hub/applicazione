import type { Metadata } from "next";
import Link from "next/link";
import { LegalList, LegalPage, LegalSummary } from "@/components/LegalPage";
import { BABYSITTER_PAY_GUIDE_LINK, BABYSITTER_PAY_GUIDE_PATH, BRAND, INPS_DOMESTIC_WORK_URL, LIBRETTO_FAMIGLIA } from "@professionisti/shared";

export const metadata: Metadata = {
  title: BABYSITTER_PAY_GUIDE_LINK,
  description: "Libretto Famiglia, contratto di lavoro domestico o fattura: come pagare in regola una babysitter, in parole semplici.",
  alternates: { canonical: BABYSITTER_PAY_GUIDE_PATH },
};

const eur = (value: number) => `${value.toLocaleString("it-IT")} €`;

const linkStyle = { color: "inherit", fontWeight: 600, textDecoration: "underline" } as const;

/**
 * "Come pagare in regola la babysitter" (proposta 11 scelta da Luca il
 * 17/12/2026, docs/changelog/2026-12-17-babysitter-casellario-in-regola.md):
 * come su Le Cicogne, Sitly e Babysits, chi prende una babysitter è lui il
 * datore di lavoro, non il sito. Numeri del Libretto Famiglia da
 * `LIBRETTO_FAMIGLIA` (scheda INPS aggiornata il 12/03/2025).
 */
export default function BabysitterInRegolaPage() {
  return (
    <LegalPage
      title={BABYSITTER_PAY_GUIDE_LINK}
      updatedAt="17 dicembre 2026"
      intro={
        <LegalSummary
          points={[
            "La babysitter la paghi tu, e tocca a te metterla in regola: il sito non è il suo datore di lavoro.",
            `Per poche ore l'anno (fino a ${eur(LIBRETTO_FAMIGLIA.maxSameFamilyPerYearEur)} alla stessa persona): Libretto Famiglia dell'INPS.`,
            "Se lavora per te in modo stabile o supera quella cifra: contratto di lavoro domestico.",
            "Se la babysitter ha la partita IVA, ti fa la fattura e non devi fare altro.",
          ]}
        />
      }
      sections={[
        {
          heading: "1. Per poche ore: Libretto Famiglia",
          body: (
            <>
              È il modo più semplice per qualche sera, anche in giorni fissi, finché restate nei limiti qui sotto. Vi registrate tutte e due
              sul sito dell&apos;INPS: tu come famiglia, la babysitter per essere pagata. Compri dall&apos;INPS dei titoli da{" "}
              {eur(LIBRETTO_FAMIGLIA.voucherEur)}: ogni titolo paga al massimo un&apos;ora, quindi per ogni ora ne serve almeno uno. Su ogni
              titolo alla babysitter arrivano {eur(LIBRETTO_FAMIGLIA.netToWorkerEur)}, il resto paga i contributi per la pensione e
              l&apos;assicurazione contro gli infortuni. Finito il lavoro, e comunque entro il 3 del mese dopo, scrivi sul sito dell&apos;INPS
              chi ha lavorato, quante ore e quanto le dai; l&apos;INPS la paga entro il 15 del mese dopo. Si può usare solo come famiglia, non
              per un&apos;attività.
            </>
          ),
          after: (
            <LegalList
              items={[
                {
                  title: "Limiti in un anno",
                  rows: [
                    ["Dalla stessa famiglia alla stessa babysitter", eur(LIBRETTO_FAMIGLIA.maxSameFamilyPerYearEur)],
                    ["Alla babysitter, da tutte le famiglie", eur(LIBRETTO_FAMIGLIA.maxPerWorkerPerYearEur)],
                    ["Da una famiglia, a tutte le persone", eur(LIBRETTO_FAMIGLIA.maxPerFamilyPerYearEur)],
                  ],
                },
              ]}
            />
          ),
        },
        {
          heading: "2. Se lavora per te in modo stabile: contratto di lavoro domestico",
          body: (
            <>
              Se la babysitter lavora per te in modo stabile, con giorni e orari che decidi tu, o se superi i limiti del Libretto Famiglia,
              per la legge è una lavoratrice domestica e tu sei il suo datore di lavoro. Va assunta con il contratto collettivo del lavoro domestico: comunichi l&apos;assunzione all&apos;INPS entro
              il giorno prima che cominci (online, con l&apos;app INPS o al telefono) e paghi i contributi ogni tre mesi. Ti possono aiutare un
              patronato (un ufficio gratuito di assistenza, per esempio quelli dei sindacati), un&apos;associazione delle famiglie datrici di lavoro o un consulente del lavoro.{" "}
              <a href={INPS_DOMESTIC_WORK_URL} target="_blank" rel="noopener noreferrer" style={linkStyle}>
                Come si fa, sul sito dell&apos;INPS
              </a>
              .
            </>
          ),
        },
        {
          heading: "3. Se ha la partita IVA: la fattura",
          body: "Una babysitter con la partita IVA lavora in proprio: ti fa la fattura per ogni lavoro o ogni mese e pensa lei a tasse e contributi. Se invece sul suo profilo c'è scritto \"Privato\", non ha la partita IVA.",
        },
        {
          heading: "4. La ricevuta per lavoro occasionale",
          body: "Chi non ha la partita IVA può farti una ricevuta solo per un lavoro di una volta, in cui decide lei come organizzarsi. Se torna da te più volte, o fa gli orari che decidi tu, la ricevuta non basta: usa il Libretto Famiglia o il contratto.",
        },
        {
          heading: `5. Cosa fa ${BRAND.name}`,
          body: (
            <>
              {BRAND.name} mette in contatto famiglie e babysitter: non è il datore di lavoro, non sceglie chi lavora e non fa le pratiche
              INPS. Il prezzo e gli orari li decidete voi. Prima di affidare i bambini chiedi un incontro di conoscenza e, al primo incontro,
              guarda il documento d&apos;identità e il certificato del casellario giudiziale (il foglio del tribunale che dice se una persona
              ha condanne penali; la babysitter lo chiede all&apos;ufficio del casellario della Procura): sul profilo vedi se dichiara
              di averlo. Le regole complete sono nei{" "}
              <Link href="/termini" style={linkStyle}>
                Termini di Servizio
              </Link>
              .
            </>
          ),
        },
        {
          heading: "6. Fonti",
          body: (
            <>
              Scheda INPS{" "}
              <a href={LIBRETTO_FAMIGLIA.infoUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
                &quot;Libretto Famiglia&quot;
              </a>{" "}
              e scheda INPS{" "}
              <a href={INPS_DOMESTIC_WORK_URL} target="_blank" rel="noopener noreferrer" style={linkStyle}>
                &quot;Formalizzare l&apos;assunzione di un lavoratore domestico&quot;
              </a>
              . Queste informazioni sono una guida generale: per il tuo caso chiedi a un patronato o a un consulente del lavoro.
            </>
          ),
        },
      ]}
    />
  );
}
