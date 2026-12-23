import type { Metadata } from "next";
import Link from "next/link";
import { LegalList, LegalPage, LegalSummary } from "@/components/LegalPage";
import {
  BAD_WORK_REPORT_DAYS,
  BALANCE_AUTO_CHARGE_WAIT_HOURS,
  BRAND,
  CLIENT_TO_DO_WORDS,
  JOB_CONTENT_RETENTION_MONTHS,
  JOB_ISSUE_PRO_REPLY_HOURS,
  NO_SHOW_REPORT_DAYS,
  ONLINE_RELEASE_DAYS,
  ONLINE_RELEASE_RULE,
  MAX_KEPT_DEPOSIT_PERCENT,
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
      updatedAt="23 dicembre 2026"
      intro={
        <LegalSummary
          points={[
            `Prima del lavoro puoi annullare. Con chi ha la partita IVA, se annulli nei primi 14 giorni l'acconto pagato online ti torna tutto, tranne che per babysitter e traslochi.`,
            `Con chi ha il bollino "Privato", o passati i 14 giorni, se avvisi troppo tardi il professionista può tenerne una parte.`,
            `Se il professionista non si presenta o il lavoro non va bene, segnalalo entro ${BAD_WORK_REPORT_DAYS} giorni e prima di confermare che è terminato.`,
            `Se hai pagato online e non vi accordate decide il nostro team e, se hai ragione, ti rimborsa il professionista.`,
            "Dopo i 7 giorni puoi ancora scrivere al professionista: niente rimborso dal sito, ma restano i tuoi diritti di legge. Avvisalo per iscritto appena scopri il difetto.",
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
                  ],
                },
                // Tre casi staccati, una riga l'uno, con lo stesso esempio: in un paragrafo solo era "un muro senza a
                // capo" e 48 ore e 7 giorni si confondevano (prova alla cieca e scelta 107 di Luca del 22/12/2026,
                // docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md). Le regole sono quelle di prima
                // (docs/changelog/2026-12-20-scritte-pagamenti-*.md, 2026-12-22-scritte-pagamenti-*-giro.md).
                {
                  title: "Il resto, a lavoro finito (esempio: preventivo da 120 a 160 €)",
                  rows: [
                    ["Come si paga", `Se hai scelto "${PAYMENT_MODE_NAME.ONLINE}", quando accetti paghi l'acconto scritto nel preventivo. A lavoro finito il resto lo prendiamo dalla stessa carta, in uno di questi tre modi.`],
                    ["Prezzo finale di 120 €, il più basso", "Prendiamo subito il resto dalla carta."],
                    [
                      "Prezzo finale di 150 €, sotto il massimo",
                      `Prima ti scriviamo il prezzo e aspettiamo ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore. Se ti va bene non devi fare nulla e dopo le ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore prendiamo il resto. Se non ti va bene, entro le ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore scegli "${CLIENT_TO_DO_WORDS.problem}" e non prendiamo nulla finché la segnalazione è aperta.`,
                    ],
                    [
                      "Prezzo finale di 200 €, sopra il massimo, o voci che nel preventivo non c'erano",
                      `Non prendiamo nulla da soli dalla tua carta. Ti scriviamo il conto: il prezzo finale meno quello che hai già pagato. Se sei d'accordo, paghi tu il resto dalla scheda del lavoro. Se non lo sei, scegli "${CLIENT_TO_DO_WORDS.problem}".`,
                    ],
                    [
                      "Se non paghi e non segnali nulla",
                      `${ONLINE_RELEASE_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato i soldi che hai già pagato passano a lui, e il resto rimane da pagare: te lo ricordiamo per email e ti scrive il nostro team.`,
                    ],
                  ],
                },
                {
                  title: "Se qualcosa va storto",
                  rows: [
                    ["Entro quando", `Finché non hai confermato, hai ${ONLINE_RELEASE_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato, o dalla fine dell'appuntamento se non si è presentato.`],
                    ["Cosa fai", `Apri la scheda del lavoro, in Le mie richieste, e scegli "${CLIENT_TO_DO_WORDS.problem}".`],
                    ["I soldi già pagati", "Restano fermi: il professionista non li riceve finché non trovate un accordo o non decide il nostro team, dopo aver sentito entrambi."],
                    ["Se hai ragione", "Ti torna tutto o una parte di quello che hai pagato online."],
                  ],
                },
                {
                  title: "I limiti",
                  rows: [
                    ["Non è una garanzia sul lavoro", "Del lavoro risponde il professionista. Il sito non paga danni e non ti rimborsa più di quello che hai pagato online."],
                    ["Non vale per i soldi dati al professionista", `Quello che paghi direttamente a lui non passa dal sito. Se scegli "acconto con la carta, il resto direttamente a lui", vale solo per l'acconto.`],
                    ["Non vale dopo", `Dopo la tua conferma, o passati i ${ONLINE_RELEASE_DAYS} giorni senza segnalazioni, i soldi sono del professionista e il sito non può più rimborsarti.`],
                    ["Se annulli all'ultimo", `Se avvisi troppo tardi il professionista può tenere una parte dell'acconto: mai più del ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo. Con la partita IVA non può farlo nei primi 14 giorni, tranne che per babysitter e traslochi: vedi "Quando l'acconto ti torna".`],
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
              Puoi annullare il lavoro dalla sua scheda fino all&apos;orario d&apos;inizio. Quello che hai pagato online ti torna sulla
              carta, tranne nel caso scritto sotto. Un lavoro annullato si riapre solo se siete d&apos;accordo entrambi.
            </>
          ),
          after: (
            <LegalList
              items={[
                {
                  title: "Quando l'acconto ti torna",
                  rows: [
                    ["Con chi ha la partita IVA, nei primi 14 giorni da quando accetti", "Ti torna sempre tutto, anche se annulli un'ora prima. Per legge puoi ripensarci: si chiama diritto di recesso. Premi \"Recedi dal contratto qui\" nella tua richiesta."],
                    ["Se il lavoro è già iniziato, nei 14 giorni", "Puoi fermarlo con lo stesso pulsante. Paghi solo la parte già fatta, che scrive il professionista: se hai pagato di più online, la differenza ti torna sulla carta."],
                    ["Dopo i 14 giorni", `Ti torna tutto se avvisi in tempo, cioè prima del preavviso scritto nel preventivo (per esempio 24 ore). Se avvisi più tardi, il professionista può tenere al massimo il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo. Può farlo solo se l'ha scritto nel preventivo: lo leggi prima di accettare.`],
                    ["Se annulla il professionista", "Ti torna sempre tutto."],
                    ["Chi non ha i 14 giorni", 'Chi sceglie un professionista con il bollino "Privato", una babysitter o un trasloco con la data fissata. Lì vale da subito la regola "Dopo i 14 giorni".'],
                  ],
                },
              ]}
            />
          ),
        },
        {
          // Regole del 18/11 (docs/changelog/2026-11-19-whatsapp-nelle-scritte.md, voce T5): stesse dei Termini.
          id: "cambiare-data",
          heading: "Prima del lavoro: cambiare data o finire prima",
          body: "Dopo l'accettazione tu e il professionista potete proporre un'altra data dalla scheda del lavoro.",
          after: (
            <LegalList
              items={[
                {
                  title: "Come funziona",
                  rows: [
                    ["Finché l'altro non accetta", "Resta la data fissata. Senza risposta prima dell'appuntamento la proposta scade."],
                    ["Se è il professionista a chiederti di spostare", "Finché la sua proposta aspetta la tua risposta puoi annullare senza perdere l'acconto, anche dentro il preavviso."],
                    ["Se il professionista segna il lavoro come terminato prima del giorno fissato", 'Ti chiediamo "Il lavoro è già finito?": si chiude solo dopo la tua conferma.'],
                  ],
                },
              ]}
            />
          ),
        },
        {
          id: "non-si-presenta",
          heading: "Il giorno dell'appuntamento: il professionista non si presenta",
          body: `Dalla fine dell'appuntamento, entro ${NO_SHOW_REPORT_DAYS} giorni, apri la scheda del lavoro e scegli "${CLIENT_TO_DO_WORDS.problem}". Il professionista ha ${JOB_ISSUE_PRO_REPLY_HOURS} ore per risponderti; se hai pagato online e la segnalazione è accolta ti rimborsiamo quanto pagato. Con un tasto mandi la stessa richiesta ad altri professionisti della zona.`,
        },
        {
          id: "lavoro-fatto-male",
          heading: `Nei ${BAD_WORK_REPORT_DAYS} giorni: il lavoro non va bene`,
          body: `Hai ${BAD_WORK_REPORT_DAYS} giorni dopo che il professionista ha segnato il lavoro come terminato per segnalarlo, con almeno una foto, finché non confermi anche tu che è terminato: la conferma vale come accettazione del lavoro. Quindi controllalo prima.`,
          after: (
            <LegalList
              items={[
                {
                  title: "Dopo la segnalazione",
                  rows: [
                    ["Il professionista", `Ha ${JOB_ISSUE_PRO_REPLY_HOURS} ore per risponderti in chat e proporti una soluzione, per esempio tornare a sistemare o restituirti una parte del prezzo. Se te la propone online, la accetti con un tocco e il rimborso parte subito.`],
                    ["Se non vi accordate", "Se hai pagato online, o se lui non risponde, decide il nostro team dopo aver sentito entrambi, entro 2 giorni lavorativi da quando ha tutte le versioni."],
                    ["Se ci serve altro", "Ti chiediamo qualche foto o informazione in più: hai 72 ore per rispondere."],
                    ["Se hai ragione", "Ti rimborsiamo tutto, metà o una parte di quanto pagato, secondo la gravità."],
                    ["I soldi, in questi giorni", "Quelli pagati online restano fermi e il professionista non li riceve."],
                  ],
                },
              ]}
            />
          ),
        },
        {
          // Dopo una segnalazione respinta il cliente non ha un ricorso sul sito (c'è solo per il professionista):
          // le strade che restano, fuori dal sito (Luca, 22/12/2026,
          // docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md). L'email della decisione porta qui.
          id: "se-non-sei-d-accordo",
          heading: "Se non sei d'accordo con la nostra decisione",
          body: `Sul sito la segnalazione è chiusa, ma la nostra decisione non toglie nessun tuo diritto. Fuori dal sito puoi cercare un accordo con il professionista, chiedere una mediazione (un mediatore vi aiuta ad accordarvi), farti aiutare da un'associazione dei consumatori o andare dal giudice. Foto e chat restano nella scheda del lavoro per ${JOB_CONTENT_RETENTION_MONTHS} mesi: servono come prova.`,
        },
        {
          id: "dopo-i-7-giorni",
          heading: `Dopo i ${BAD_WORK_REPORT_DAYS} giorni o dopo la conferma`,
          body: `I soldi pagati online passano al professionista ${BAD_WORK_REPORT_DAYS} giorni dopo che ha segnato il lavoro come terminato, o prima se confermi che è terminato: da quel momento non possiamo più rimborsarti né decidere noi.`,
          after: (
            <LegalList
              items={[
                {
                  title: "Cosa puoi fare ancora",
                  rows: [
                    ["Segnalare un difetto", 'Per 2 anni, da "Segnala un problema", nel menu della scheda del lavoro: descrivi il problema con le foto e il professionista lo riceve in chat.'],
                    ["Cosa dice la legge", "I 7 giorni valgono solo per chiedere il rimborso al sito. Il professionista risponde comunque dei difetti nascosti, quelli che non potevi vedere a lavoro finito."],
                    ["Quando avvisarlo", "Appena scopri il difetto, e per iscritto: a volte la legge ti dà solo 8 giorni da quando lo scopri. Il messaggio in chat resta scritto, con la data."],
                    ["Se non vi accordate", "Chiudi la segnalazione dalla scheda del lavoro: puoi lasciare la recensione o, se l'avevi già lasciata, aggiornarla una volta."],
                    ["Fuori dal sito", "Resta sempre possibile rivolgersi a un organismo di mediazione, a un'associazione dei consumatori o al giudice."],
                  ],
                },
              ]}
            />
          ),
        },
        {
          id: "pagamento-diretto",
          heading: "Se hai pagato direttamente il professionista",
          body: "Con il pagamento diretto non teniamo soldi e non decidiamo: ti mettiamo in contatto con il professionista in chat per trovare un accordo, e puoi sempre lasciare la recensione. Se vuoi che esaminiamo noi un problema e possiamo farti rimborsare, scegli il pagamento online quando accetti il preventivo.",
        },
        {
          id: "banca",
          heading: "Contestare il pagamento con la tua banca",
          body: "Puoi sempre contestare un pagamento con carta presso la tua banca, ma ti conviene prima segnalare il problema qui: la segnalazione è più veloce e la banca chiede comunque le prove. Se contesti il pagamento con la banca, sospendiamo la nostra decisione finché la banca non decide. Intanto i soldi restano fermi.",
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
