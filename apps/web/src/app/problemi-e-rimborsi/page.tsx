import type { Metadata } from "next";
import Link from "next/link";
import { LegalList, LegalPage, LegalSummary } from "@/components/LegalPage";
import {
  BAD_WORK_REPORT_DAYS,
  BALANCE_AUTO_CHARGE_WAIT_HOURS,
  BRAND,
  CLIENT_TO_DO_WORDS,
  JOB_ISSUE_PRO_REPLY_HOURS,
  NO_SHOW_REPORT_DAYS,
  ONLINE_RELEASE_DAYS,
  ONLINE_RELEASE_RULE,
  PAYMENT_MODE_NAME,
} from "@professionisti/shared";

export const metadata: Metadata = {
  title: "Problemi e rimborsi",
  description: `Cosa succede su ${BRAND.name} se un lavoro va storto: annullamenti, professionista che non si presenta, lavoro fatto male, rimborsi e garanzia.`,
  alternates: { canonical: "/problemi-e-rimborsi" },
};

/**
 * Una sola pagina che spiega cosa fare quando qualcosa va storto, in ordine
 * di tempo (richiesta di Luca del 30/10/2026, docs/changelog/2026-10-30-collaudo-soldi-online.md):
 * le Domande frequenti e "Segnala un problema" rimandano qui con un'ancora.
 * Il testo che vale resta nei Termini (punti 5 e 6).
 */
export default function ProblemiERimborsiPage() {
  return (
    <LegalPage
      title="Problemi e rimborsi"
      updatedAt="22 dicembre 2026"
      intro={
        <LegalSummary
          points={[
            `Prima del lavoro puoi annullare: l'acconto pagato online ti torna, salvo che annulli dentro il preavviso indicato nel preventivo.`,
            `Se il professionista non si presenta o il lavoro non va bene, segnalalo entro ${BAD_WORK_REPORT_DAYS} giorni e prima di confermare che è terminato.`,
            `Se hai pagato online e non vi accordate decide il nostro team e, se hai ragione, ti rimborsa il professionista.`,
            "Dopo i 7 giorni puoi ancora scrivere al professionista: niente rimborso dal sito, ma resta la garanzia di legge.",
          ]}
        />
      }
      sections={[
        {
          // Dove porta l'etichetta dei preventivi (scelta di Luca del 17/12/2026,
          // docs/changelog/2026-12-17-pagamento-protetto.md). Solo quello che il sito fa già:
          // mai "garanzia" del sito né una cifra promessa.
          // Il 17/12/2026 Luca ha tolto il nome "Pagamento protetto": resta la spiegazione, col titolo di solo fatto
          // (docs/changelog/2026-12-17-percentuali-e-sette-giorni.md).
          id: "pagamento-online",
          heading: "Come funziona il pagamento online",
          // Riscritta a punti dopo la prova con chi non conosce il sito (Luca, 17/12/2026,
          // docs/changelog/2026-12-17-pagamento-protetto-limiti.md): in un solo paragrafo non si
          // capiva cosa succede al settimo giorno, né cosa NON è compreso.
          // La stessa frase di tutto il sito: "solo quando confermi" da solo era smentito due righe sotto
          // (lettura a freddo, docs/changelog/2026-12-17-percentuali-e-sette-giorni.md).
          body: `In una riga: paghi con la carta sul sito. ${ONLINE_RELEASE_RULE} Il sito a te non costa nulla.`,
          after: (
            <LegalList
              items={[
                {
                  title: "Cosa succede ai soldi",
                  rows: [
                    ["Quando paghi", "Quello che paghi con la carta il professionista non lo può incassare subito: lo riceve quando confermi che il lavoro è terminato."],
                    ["Se non confermi", `${ONLINE_RELEASE_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato i soldi passano a lui, se nel frattempo non hai segnalato un problema.`],
                    // Il resto che parte da solo sulla stessa carta: prima lo diceva solo la finestra "Accetta", e chi
                    // apriva "Come funziona" non lo trovava (prova alla cieca e Luca, 20/12/2026,
                    // docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md). Stesse regole di `autoChargeBalance`
                    // e `balanceChargeWaitsForClient`. Dopo la prova alla cieca: "il resto" di che cosa (l'acconto), 48 ore
                    // da quando e cosa succede stando zitti, con le parole di `quoteAutoBalanceHint`.
                    [
                      "Il resto, a lavoro finito",
                      `Se hai scelto "${PAYMENT_MODE_NAME.ONLINE}", quando accetti paghi l'acconto scritto nel preventivo. A lavoro finito il resto lo prendiamo dalla stessa carta, se il prezzo finale non supera il massimo del preventivo che hai accettato e non ci sono voci che nel preventivo non c'erano. Un esempio, con un preventivo da 120 a 160 €: se il prezzo finale è 120 €, prendiamo subito il resto; se è più alto, per esempio 150 €, prima ti scriviamo il prezzo e aspettiamo ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore. Se ti va bene non devi fare nulla e dopo le ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore prendiamo il resto; se non ti va bene, entro le ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore scegli "${CLIENT_TO_DO_WORDS.problem}" e non prendiamo nulla finché la segnalazione è aperta.`,
                    ],
                    // Sopra il massimo niente addebito automatico (`autoChargeBalance` in BookingsService):
                    // Luca, 20/12/2026, lo vuole qui dentro e non nella finestra "Accetta", già lunga
                    // (docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
                    // "Decidi tu se pagare la differenza": quale differenza, e se dico no? (prova alla cieca e Luca, 21/12/2026,
                    // docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md). Resta da pagare il prezzo finale meno il già
                    // pagato (`balanceDueEurCents`), non solo la parte sopra il massimo; con una segnalazione aperta i soldi
                    // restano fermi (`releaseDueAt` sospeso); senza pagamento né segnalazione, allo sblocco il professionista riceve
                    // il già pagato e il saldo resta dovuto (`balanceUnpaidAt`, Termini punto 5).
                    [
                      "Se il prezzo finale supera il preventivo",
                      `Sopra il prezzo massimo del preventivo che hai accettato, o con voci che nel preventivo non c'erano, non prendiamo nulla da soli dalla tua carta. Ti scriviamo il conto: il prezzo finale meno quello che hai già pagato. Se sei d'accordo, paghi tu il resto dalla scheda del lavoro. Se non lo sei, scegli "${CLIENT_TO_DO_WORDS.problem}": non prendiamo nulla e i soldi già pagati restano fermi: il professionista non li riceve finché non trovate un accordo o non decide il nostro team, dopo aver sentito entrambi. Se non paghi e non segnali nulla, ${ONLINE_RELEASE_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato i soldi che hai già pagato passano a lui, e il resto rimane da pagare: te lo ricordiamo per email e ti scrive il nostro team.`,
                    ],
                    [
                      "Se qualcosa va storto",
                      // Gli stessi 7 giorni di "Se non confermi", con le stesse parole: "dalla fine del lavoro" sembrava
                      // un altro termine (`jobIssueTypesAllowed`: 7 giorni da `professionalCompletedAt`, finché il cliente
                      // non conferma; Luca, 20/12/2026).
                      `Finché non hai confermato, hai gli stessi ${ONLINE_RELEASE_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato, o dalla fine dell'appuntamento se non si è presentato, per aprire la scheda del lavoro, in Le mie richieste, e scegliere "${CLIENT_TO_DO_WORDS.problem}". I soldi restano fermi finché la segnalazione non è chiusa. Se non vi accordate decide il nostro team dopo aver sentito entrambi e, se hai ragione, ti torna tutto o una parte di quello che hai pagato online.`,
                    ],
                  ],
                },
                {
                  title: "I limiti",
                  rows: [
                    ["Non è una garanzia sul lavoro", "Del lavoro risponde il professionista. Il sito non paga danni e non ti rimborsa più di quello che hai pagato online."],
                    ["Non vale per i soldi dati al professionista", `Quello che paghi direttamente a lui non passa dal sito. Se scegli "acconto con la carta, il resto direttamente a lui", vale solo per l'acconto.`],
                    ["Non vale dopo", `Dopo la tua conferma, o passati i ${ONLINE_RELEASE_DAYS} giorni senza segnalazioni, i soldi sono del professionista e il sito non può più rimborsarti.`],
                    ["Se annulli all'ultimo", "Se annulli con meno preavviso di quello scritto nel preventivo, il professionista può tenere l'acconto, ma solo se l'ha scritto nel preventivo: lo leggi prima di accettare."],
                  ],
                },
              ]}
            />
          ),
        },
        {
          id: "prima-del-lavoro",
          heading: "Prima del lavoro: annullare",
          body: (
            <>
              Puoi annullare il lavoro dalla sua scheda fino all&apos;orario d&apos;inizio. Se hai pagato un acconto online ti torna per
              intero sulla carta, ripreso dal conto del professionista. Solo se annulli dentro il preavviso scritto nel preventivo (per esempio 24 o 48
              ore prima) e il professionista ha scelto di trattenerlo, l&apos;acconto resta a lui: lo vedi prima di accettare. Se annulla il
              professionista, l&apos;acconto ti torna sempre. Un lavoro annullato si riapre solo se siete d&apos;accordo entrambi. Se sei un
              consumatore hai anche il diritto di recesso (<Link href="/termini#recesso">Termini, punto 11</Link>).
            </>
          ),
        },
        {
          // Regole del 18/11 (docs/changelog/2026-11-19-whatsapp-nelle-scritte.md, voce T5): stesse dei Termini.
          id: "cambiare-data",
          heading: "Prima del lavoro: cambiare data o finire prima",
          body: `Dopo l'accettazione tu e il professionista potete proporre un'altra data dalla scheda del lavoro: finché l'altro non accetta resta la data fissata, e senza risposta prima dell'appuntamento la proposta scade. Se è il professionista a chiederti per primo di spostare, finché la sua proposta aspetta la tua risposta puoi annullare senza perdere l'acconto, anche dentro il preavviso. Se il professionista segna il lavoro come terminato prima del giorno fissato, ti chiediamo "Il lavoro è già finito?": si chiude solo dopo la tua conferma.`,
        },
        {
          id: "non-si-presenta",
          heading: "Il giorno dell'appuntamento: il professionista non si presenta",
          body: `Dalla fine dell'appuntamento, entro ${NO_SHOW_REPORT_DAYS} giorni, apri la scheda del lavoro e scegli "${CLIENT_TO_DO_WORDS.problem}". Il professionista ha ${JOB_ISSUE_PRO_REPLY_HOURS} ore per risponderti; se hai pagato online e la segnalazione è accolta ti rimborsiamo quanto pagato. Con un tasto mandi la stessa richiesta ad altri professionisti della zona.`,
        },
        {
          id: "lavoro-fatto-male",
          heading: `Nei ${BAD_WORK_REPORT_DAYS} giorni: il lavoro non va bene`,
          body: `Hai ${BAD_WORK_REPORT_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato per segnalarlo, con almeno una foto, finché non confermi anche tu che è terminato: la conferma vale come accettazione del lavoro. Il professionista ha ${JOB_ISSUE_PRO_REPLY_HOURS} ore per risponderti in chat e proporti una soluzione, per esempio tornare a sistemare o restituirti una parte del prezzo: se te la propone online, la accetti con un tocco e il rimborso parte subito. Se hai pagato online e non vi accordate, o se lui non risponde, decide il nostro team dopo aver sentito entrambi, entro 2 giorni lavorativi da quando ha tutte le versioni: se ti serve qualche foto o informazione in più te la chiediamo, e hai 72 ore per rispondere. Se hai ragione ti rimborsiamo tutto, metà o una parte di quanto pagato, secondo la gravità. In questi giorni i soldi pagati online restano fermi e il professionista non li riceve.`,
        },
        {
          // Dopo una segnalazione respinta il cliente non ha un ricorso sul sito (c'è solo per il professionista):
          // le strade che restano, fuori dal sito (Luca, 22/12/2026,
          // docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md). L'email della decisione porta qui.
          id: "se-non-sei-d-accordo",
          heading: "Se non sei d'accordo con la nostra decisione",
          body: "Sul sito la segnalazione è chiusa, ma la nostra decisione non toglie nessun tuo diritto. Fuori dal sito puoi cercare un accordo con il professionista, chiedere una mediazione (un mediatore vi aiuta ad accordarvi), farti aiutare da un'associazione dei consumatori o andare dal giudice. Foto e chat restano nella scheda del lavoro: servono come prova.",
        },
        {
          id: "dopo-i-7-giorni",
          heading: `Dopo i ${BAD_WORK_REPORT_DAYS} giorni o dopo la conferma`,
          body: `I soldi pagati online passano al professionista ${BAD_WORK_REPORT_DAYS} giorni dopo che ha segnato il lavoro come terminato, o prima se confermi che è terminato: da quel momento non possiamo più rimborsarti né decidere noi. Puoi però ancora segnalare un difetto, per 2 anni, da "Segnala un problema", nel menu della scheda del lavoro: descrivi il problema con le foto e il professionista lo riceve in chat. Per legge il professionista risponde comunque dei difetti del suo lavoro, e conviene segnalarli appena li scopri perché la legge fissa termini brevi: il messaggio in chat resta scritto, con la data. Se non vi accordate chiudi la segnalazione dalla scheda del lavoro: puoi lasciare la recensione o, se l'avevi già lasciata, aggiornarla una volta. Resta sempre possibile rivolgersi a un organismo di mediazione, a un'associazione dei consumatori o al giudice.`,
        },
        {
          id: "pagamento-diretto",
          heading: "Se hai pagato direttamente il professionista",
          body: "Con il pagamento diretto non teniamo soldi e non decidiamo: ti mettiamo in contatto con il professionista in chat per trovare un accordo, e puoi sempre lasciare la recensione. Per avere la nostra assistenza e il rimborso scegli il pagamento online quando accetti il preventivo.",
        },
        {
          id: "banca",
          heading: "Contestare il pagamento con la tua banca",
          body: "Puoi sempre contestare un pagamento con carta presso la tua banca, ma ti conviene prima segnalare il problema qui: la segnalazione è più veloce e la banca chiede comunque le prove. Durante una contestazione i soldi restano fermi finché la banca non decide.",
        },
        {
          id: "regole",
          heading: "Le regole complete",
          body: (
            <>
              Questa pagina è una spiegazione semplice: le regole che valgono sono nei <Link href="/termini">Termini di Servizio</Link>, punti 5
              (pagamenti) e 6 (segnalazioni). Per qualunque dubbio <Link href="/contatti">scrivici</Link>.
            </>
          ),
        },
      ]}
    />
  );
}
