import type { MissingTrade } from "./missingTrades";
import type { ProfessionalCategorySlug } from "./categories";
import { serviceFromWords } from "./problemServiceWords";
import { normalizeProblemText, type ProblemMatch, type ProblemOutOfService, type ProblemQuestion, type ProblemSafety } from "./problemLabels";

/**
 * Dal problema descritto al mestiere ("Cosa è successo?", docs/CHANGELOG.md
 * §392, thread "Proporre i professionisti dalla descrizione del problema").
 * Primo strato: un dizionario di parole, istantaneo e senza servizi esterni.
 * Decide da solo gli avvisi di sicurezza (mai l'intelligenza artificiale) e
 * dice quando ha anche un minimo dubbio (`confident: false`): lì il server
 * chiede all'intelligenza artificiale (decisione dell'utente del 27/10).
 * Confini tra mestieri dal DM 37/2008 (analisi/abbinamento-problema/
 * regole-etichette.md). Banco di prova: `test-data/banco-problemi.csv`.
 */

type Weights = Partial<Record<ProfessionalCategorySlug, number>>;
type Rule = { words: readonly string[]; weights: Weights };

// Ogni parola vale come inizio di parola ("rubinett" trova "rubinetto" e
// "rubinetti"); più parole separate da spazio vanno scritte vicine così.
const RULES: readonly Rule[] = [
  // Idraulico (DM 37/2008 lettera d)
  { words: ["idraulic"], weights: { idraulico: 5 } },
  { words: ["rubinett", "miscelator", "monocomando", "flessibil", "sifon", "piletta", "sanitrit", "autoclave", "passo rapido"], weights: { idraulico: 3 } },
  { words: ["wc", "water", "sciacquon", "bidet", "vaschetta", "cassetta wc", "cassetta del wc", "cassetta incassata", "tirare l acqua", "tiro l acqua"], weights: { idraulico: 3 } },
  { words: ["scaric", "intasat", "otturat", "ingorg", "stur", "disostru", "disgorg", "rigurgit", "gorgogli", "fogna", "fognatur", "pozzett", "scorre lento", "lento a scaricare"], weights: { idraulico: 3 } },
  { words: ["lavandin", "lavell", "lavabo", "acquaio", "pilozza", "doccia", "vasca", "sanitari", "soffione", "deviator doccia", "deviatore vasca"], weights: { idraulico: 2 } },
  { words: ["tubo", "tubi", "tubaz", "tubatur", "perdita d acqua", "perde acqua", "perde", "perdit", "gocciol", "allagat", "allagament", "pressione dell acqua", "pressione acqua", "poca pressione", "bassa pressione", "contatore dell acqua", "contatore acqua", "valvola", "acqua fredda"], weights: { idraulico: 2 } },
  { words: ["puzza di fogna", "odore di fogna", "puzza", "cattivo odore"], weights: { idraulico: 1 } },

  // Elettricista (lettera a)
  { words: ["elettricist"], weights: { elettricista: 5 } },
  { words: ["salvavit", "differenzial", "magnetotermic", "quadro elettric", "quadretto", "impianto elettric", "salta la corrente", "salta corrente", "saltata la corrente", "va via la corrente", "senza corrente", "manca la corrente", "corrente"], weights: { elettricista: 3 } },
  { words: ["presa", "prese", "interruttor", "lampadar", "plafonier", "punti luce", "punto luce", "faretto", "faretti", "illuminazion", "luce", "luci ", "dimmer", "crepuscolar", "temporizzator", "invertitor", "cavi elettric", "cavo elettric", "fili elettric", "filo volante", "fili", "contatore", "domotic", "casa smart", "presa smart", "prese smart", "lampadine smart", "lampadina smart"], weights: { elettricista: 3 } },
  { words: ["citofon", "videocitofon", "campanell", "apriporta", "cicalin"], weights: { elettricista: 3 } },
  // Tapparella col motore: impianto elettrico (DM 37/2008), poi il
  // serramentista (miglioria scelta da Luca il 16/12/2026,
  // docs/changelog/2026-12-16-falegname-e-parquet.md).
  { words: ["tapparella elettrica", "tapparelle elettriche", "tapparella motorizzata", "tapparelle motorizzate", "motore della tapparella", "motore delle tapparelle", "motore tapparella", "motore tapparelle", "tapparella con il motore", "tapparelle con il motore"], weights: { elettricista: 6, infissi: 2 } },
  { words: ["fotocellul", "automazion", "cancello elettric", "cancello automatic", "motore", "motorizzat", "motorino", "telecomando", "elettric"], weights: { elettricista: 2 } },
  { words: ["ventilatore da soffitto", "ventilatore a soffitto", "ventilator", "fotocellul", "cancello elettric", "cancello automatic", "impianto allagato", "gruppo di continuita", "gruppo continuita", "elettroserratur"], weights: { elettricista: 5 } },
  { words: ["scossa", "scintill", "bruciat"], weights: { elettricista: 3 } },
  // Fotovoltaico, accumulo e ricarica dell'auto: impianti elettrici (lettera a),
  // nessun mestiere a sé (richiesta di Luca, docs/changelog/2026-11-06-fotovoltaico.md).
  // Niente "inverter" da solo: lo sono anche i condizionatori.
  { words: ["fotovoltaic", "pannelli solari", "pannello solare", "pannelli solare", "impianto solare", "batteria di accumulo", "batterie di accumulo", "batteria d accumulo", "sistema di accumulo", "wallbox", "wall box", "colonnina di ricarica", "colonnina per la ricarica", "colonnina ricarica", "ricarica auto elettric", "ricarica dell auto", "ricaricare l auto", "ricaricare la macchina", "auto elettrica"], weights: { elettricista: 6 } },

  // Climatizzazione e caldaie (lettere c, e)
  { words: ["caldai", "bruciator", "riscaldament", "termostat", "cronotermostat", "valvola di zona", "fan coil", "pompa di calore"], weights: { climatizzazione: 4 } },
  // Camini, canne fumarie e stufe: specializzazione di Climatizzazione e
  // caldaie (scelta di Luca del 15/12/2026, prima "fuori servizio":
  // docs/changelog/2026-12-16-falegname-e-parquet.md). "Camino" da solo no:
  // costruirne uno è del muratore.
  { words: ["spazzacamin", "canna fumaria", "canne fumarie", "camino fa fumo", "camino che fa fumo", "camino tira", "camino non tira", "fuliggine", "stufa a pellet", "stufe a pellet", "stufa pellet", "stufa a legna", "stufe a legna", "pellet", "termostufa", "termostufe", "termocamin"], weights: { climatizzazione: 10 } },
  { words: ["scarico condensa", "scarico della condensa", "tubo condensa", "monossid", "impianto canalizzato", "canalizzat"], weights: { climatizzazione: 6 } },
  { words: ["condizionator", "climatizzator", "clima", "split", "pinguino", "aria fredda", "non raffredda", "vmc"], weights: { climatizzazione: 4 } },
  { words: ["condensa"], weights: { climatizzazione: 1, muratore: 1, imbianchino: 1 } },
  { words: ["termosifon", "radiator", "calorifer", "scaldasalviett", "valvole termostatich"], weights: { climatizzazione: 2, idraulico: 2 } },
  { words: ["acqua calda", "scaldabagn", "scaldin", "boiler", "boilerin", "scaldaacqua", "accumulo"], weights: { climatizzazione: 3, idraulico: 2 } },
  { words: ["gas", "gpl", "metano", "fornell", "piano cottura", "fiamma"], weights: { climatizzazione: 2, idraulico: 2 } },
  // Solare termico: scalda l'acqua, non fa corrente. Vince sui "pannelli solari" dell'elettricista.
  { words: ["solare termico", "pannelli solari termici", "pannello solare termico", "pannelli solari per l acqua calda", "pannelli solari per acqua calda", "collettori solari", "collettore solare"], weights: { climatizzazione: 10, idraulico: 8 } },

  // Muratore e ristrutturazioni
  { words: ["murator", "impresa edile", "ditta edile", "ristruttur", "rifare il bagno", "rifacimento", "demoli", "opere murarie"], weights: { muratore: 5 } },
  { words: ["crepa", "crepe", "cavillatur", "intonac", "piastrell", "mattonell", "fughe", "massetto", "sottofondo", "solaio", "tramezz", "cartongesso", "controsoffitt", "muretto", "muro di cinta", "facciata", "cappotto", "efflorescenz", "vespaio", "foratoni", "laterizi", "cemento", "calcestruzz", "gres", "klinker", "vetrocemento", "nicchia", "tracce", "traccia", "rasare", "rasatura"], weights: { muratore: 3 } },
  { words: ["cappotto termico", "isolamento a cappotto", "fare il cappotto"], weights: { muratore: 6 } },
  // Grondaie e pluviali (anche intasati): muratore, non idraulico
  // (docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md).
  { words: ["grondai", "pluvial", "canale di gronda", "canali di gronda"], weights: { muratore: 6 } },
  { words: ["infiltraz", "infiltazion", "impermeabilizz", "impermebilizz", "lastrico", "terrazz", "balcon", "poggiolo", "guaina", "comignolo", "grondai", "pluvial", "umidita", "risalita", "bocche di lupo", "sgretol"], weights: { muratore: 3 } },
  // Tetti (tra le ricerche più frequenti su Google, analisi/servizi-piu-cercati.md).
  // "luci " parola intera nella riga dell'elettricista: "lucidare il marmo" non è una luce.
  // Marmo, levigatura e lucidatura: muratore, poi pulizie; il parquet resta al
  // falegname (docs/changelog/2026-11-17-marmo-al-muratore.md).
  { words: ["marmo", "marmi", "marmett"], weights: { muratore: 3, pulizie: 1 } },
  { words: ["levigar", "levigatur", "lucidar", "lucidatur"], weights: { muratore: 1, pulizie: 1 } },
  { words: ["tetto", "tetti", "tegol", "coppi", "copertura del tetto", "rifare il tetto", "rifacimento del tetto", "lucernai", "abbaino"], weights: { muratore: 4 } },
  { words: ["muro", "muri", "parete", "pareti", "soffitto", "pavimento", "pavimentaz", "marciapied", "camino", "colonne", "buco nel muro", "foro nel muro"], weights: { muratore: 2 } },

  // Imbianchino
  { words: ["imbianchin", "pittor", "tinteggi", "imbianc", "pittur", "pitturare", "ridipinger", "dipinger", "vernic", "riverniciar", "sverniciar", "idropittura", "smalto", "colore", "carta da parati", "parati", "stucco veneziano", "bucciato", "sfoglia", "scrostat", "aloni gialli", "dare il bianco", "ridato il bianco", "stuccat", "ditate", "manate"], weights: { imbianchino: 4 } },
  { words: ["muffa", "antimuffa"], weights: { imbianchino: 4, muratore: 2 } },
  { words: ["macchia", "macchie"], weights: { imbianchino: 1 } },

  // Pulizie
  { words: ["pulizi", "pulire", "pulisca", "pulit", "puluzie", "sporc", "spolver", "sanificaz", "igienizz", "donna delle pulizie", "signora delle pulizie", "colf", "domestica", "stirar", "stiro", "stiratur", "aspirapolver", "lavare", "lavaggio", "smacchi", "aloni", "guano", "calcare", "fine cantiere", "fine lavori", "post ristrutturazione", "termine della ristrutturazione", "terminato la ristrutturazione", "dopo la ristrutturazione", "impresa di pulizie"], weights: { pulizie: 4 } },
  // Pulire i pannelli solari è delle pulizie, non dell'elettricista.
  { words: ["pulizia pannell", "pulizia dei pannell", "pulizia del pannell", "pulizia impianto fotovoltaic", "pulizia dell impianto fotovoltaic", "pulire i pannell", "pulire pannell", "lavaggio pannell", "lavaggio dei pannell", "lavare i pannell"], weights: { pulizie: 10 } },
  // Divani, tappeti e materassi da lavare, piscine da pulire
  // (docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md).
  { words: ["pulizia divan", "pulizia del divan", "lavaggio divan", "lavaggio del divan", "lavare il divan", "pulire il divan", "pulizia tappet", "lavaggio tappet", "pulizia materass", "igienizzazione materass", "lavare i tappet"], weights: { pulizie: 6 } },
  { words: ["pulizia completa", "pulizia accurata", "pulizia approfondita", "pulizia dettagliata", "pulizia a fondo", "pulire a fondo", "sporcata", "squadra di pulizie"], weights: { pulizie: 6 } },

  // Giardiniere
  // Ingombranti da smaltire: Traslochi e sgomberi (domanda A all'avvocato
  // sull'Albo gestori ambientali); piscina da pulire: giardiniere
  // (docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md).
  { words: ["ingombrant", "smaltire", "smaltimento mobili", "smaltimento di mobili", "discarica", "isola ecologica"], weights: { traslochi: 6 } },
  { words: ["pulizia piscin", "pulizia della piscin", "manutenzione piscin", "manutenzione della piscin", "pulire la piscin", "piscina verde", "acqua della piscina"], weights: { giardiniere: 6 } },
  { words: ["giardinier", "giardino", "prato", "erba", "siepe", "siepi", "potar", "potatur", "albero", "alberi", "pianta", "piante", "fiori", "aiuol", "irrigaz", "irrigator", "tagliaerba", "rasaerba", "sfalci", "ceppo", "radici", "terreno", "terriccio", "sacchi di terra", "vanga", "rastrell", "orto", "lumache", "concim", "foglie", "ibiscus", "fioriera"], weights: { giardiniere: 4 } },
  { words: ["recinzion", "staccionat"], weights: { giardiniere: 2, fabbro: 2 } },

  // Traslochi
  { words: ["trasloc", "traslocar", "traslochi", "trasferiment", "trasferisc", "trasferend"], weights: { traslochi: 5 } },
  { words: ["trasport", "furgon", "facchin", "scatol", "imball", "autoscala", "montacarichi", "stoccar", "deposito", "carico", "scaricare", "portare al", "piano senza ascensore", "senza ascensore", "con ascensore", "sgomber", "svuotar", "svuota cantin", "svuotacantin", "svuota appartament", "svuota casa", "svuota soffitt"], weights: { traslochi: 3 } },
  { words: ["spostare", "portare", "ritirare", "consegnat"], weights: { traslochi: 1 } },
  { words: ["scarico della merce", "per lo scarico", "carico e scarico", "carico e lo scarico", "lo scarico ci", "scarico dal furgone"], weights: { traslochi: 6 } },
  { words: ["materass", "letto matrimoniale", "divano", "divani", "madia", "madie", "piano terra", "piano rialzato", "trasportabil", "parcheggio", "settimo piano", "nono piano", "terzo piano"], weights: { traslochi: 2 } },

  // Fabbro
  { words: ["fabbro"], weights: { fabbro: 5 } },
  { words: ["serratur", "cilindr", "chiave", "chiavi", "mandate", "doppia mappa", "porta blindata", "blindat", "chiuso fuori", "chiusa fuori", "rimasto fuori", "rimasta fuori", "apertura porta", "aprire la porta", "furto", "scasso"], weights: { fabbro: 4 } },
  { words: ["cancell", "inferriat", "grata", "grate", "ringhier", "ferro", "saldat", "zinc", "serranda", "saracinesca", "basculante", "persiana in alluminio", "persiana alluminio", "turbovit"], weights: { fabbro: 3 } },
  { words: ["cardin", "maniglia"], weights: { fabbro: 1, falegname: 1 } },

  // Falegname
  // Parquet e laminato: specializzazione del Falegname e parquet (scelta di
  // Luca del 15/12/2026, docs/changelog/2026-12-16-falegname-e-parquet.md).
  // Il lavoro sul parquet vince su "pavimento" del muratore e su "levigare"
  // del marmo; "parquet" da solo resta debole, perché c'è anche in tante
  // richieste di pulizie ("2 stanze in parquet").
  { words: ["levigare il parquet", "levigatura del parquet", "levigatura parquet", "levigare parquet", "lamare il parquet", "lamatura", "lamare parquet", "laminato", "listoni", "pavimento flottante", "pavimento in legno", "pavimenti in legno", "posa del parquet", "posa parquet", "posare il parquet", "posare parquet", "parquet nuovo", "parquet rovinat", "parquet graffiat", "parquet rigat", "parquet gonfi", "parquet sollevat", "parquet che si alza", "parquet che si sta alzando", "parquet che scricchiola", "parquet scricchiol", "parquet posato", "trattamento parquet", "trattamento del parquet", "verniciatura del parquet", "verniciare il parquet", "oliare il parquet"], weights: { falegname: 8 } },
  { words: ["falegnam", "legno", "parquet", "parchet", "compensato", "mdf", "osb", "intarsi", "restaur", "su misura", "scrigno", "porta scorrevole", "porte scorrevoli", "anta scorrevole", "casetta in legno", "sedia", "tavolo", "tavolino", "como", "cassetti", "cassetto"], weights: { falegname: 3 } },

  // Infissi e serramenti (scelta di Luca del 15/12/2026,
  // docs/changelog/2026-12-15-mestiere-infissi.md): finestre, persiane e
  // porte vanno prima al serramentista; in legno ("legno" qui sopra) passa
  // avanti il falegname. Porta blindata bloccata o serratura: resta il fabbro.
  { words: ["vasistas", "persiane", "persiana", "infissi", "infisso", "serramenti", "serramento", "finestra", "finestre", "portafinestra", "porta finestra", "porte finestre", "cassonetto", "lucernari", "scuri "], weights: { infissi: 3, falegname: 2 } },
  { words: ["in pvc", "in alluminio", "taglio termico", "vetrocamera", "doppio vetro", "doppi vetri", "triplo vetro", "porte interne", "porta interna", "spiffer", "bonus infissi", "ecobonus"], weights: { infissi: 3 } },
  { words: ["porta blindata nuova", "nuova porta blindata", "installare una porta blindata", "installare la porta blindata", "montare una porta blindata", "sostituire la porta blindata", "cambiare la porta blindata", "tapparelle nuove", "nuove tapparelle", "sostituire le tapparell", "cambiare le tapparell", "sostituzione tapparell", "sostituzione delle tapparell"], weights: { infissi: 8 } },
  // Battiscopa: di solito in ceramica o marmo, si rimette con la colla del
  // muratore; in legno ("legno" qui sopra) passa avanti il falegname (giro di
  // prova del 17/11, docs/changelog/2026-11-17-ricerca-home-in-attesa.md).
  { words: ["battiscopa", "zoccolino", "zoccolini"], weights: { muratore: 2, falegname: 1 } },
  // "ante " parola intera: "antenna" non è un'anta (docs/changelog/2026-11-17-richieste-in-attesa.md).
  { words: ["porta", "porte", "anta", "ante ", "cerniere", "armadio", "armadi", "mobile", "mobili", "cucina"], weights: { falegname: 1, tuttofare: 1 } },

  // Tutto Fare
  { words: ["tuttofare", "tutto fare", "piccoli lavori", "piccoli interventi", "piccole riparazioni", "lavoretti", "lavori manuali"], weights: { tuttofare: 5 } },
  { words: ["montare", "montaggio", "montarli", "smontare", "ikea", "pax", "kallax", "mensol", "appendere", "appendiabiti", "quadri", "tende", "tenda", "bastone", "tasselli", "trapano", "fissare", "fissaggio", "ganci", "staffa", "tv a muro", "scarpiera", "libreria", "zanzarier", "tapparell", "box doccia", "fermapersiana", "dondolo", "scolapiatti", "pensili"], weights: { tuttofare: 3 } },

  // Dogsitter
  { words: ["dog sitter", "dogsitter", "pet sitter", "cane", "cani", "cagnolin", "cagnetta", "cucciol", "bassott", "maltes", "barboncin", "meticcio", "pastore tedesco", "jack russell", "segugio", "staffordshire", "stafforshire", "passeggiat", "portare a spasso", "portare fuori", "far uscire il cane", "far scendere", "pensione per cani", "stallo", "gatto", "gatti", "croccantini"], weights: { dogsitter: 5 } },

  // Elettrodomestici: i guasti (installarli resta a idraulico, elettricista e
  // Tutto Fare). Il guasto con l'elettrodomestico nominato lo aggiunge sotto
  // `matchProblem` (richiesta di Luca, docs/changelog/2026-11-06-mestiere-elettrodomestici.md).
  { words: ["elettrodomestic"], weights: { elettrodomestici: 4 } },

  // Tende da sole e zanzariere (prima "fuori servizio"). Le zanzariere le
  // monta anche il Tutto Fare: con poche parole vince chi lo fa di mestiere.
  { words: ["tende da sole", "tenda da sole", "pergotend", "tende a bracci", "tenda a bracci", "tende da balcone", "tenda da balcone", "tende da esterno", "tenda da esterno", "tenda a caduta", "tende a caduta", "cappottina", "telo della tenda", "telo tenda", "tendalin"], weights: { "tende-da-sole": 12 } },
  { words: ["zanzarier"], weights: { "tende-da-sole": 8 } },

  // Antennista con antifurto e videosorveglianza (scelta di Luca del 15/12/2026,
  // docs/changelog/2026-12-16-mestiere-antennista.md; prima "fuori servizio").
  // Pesi alti: "presa tv" non è una presa dell'elettricista. "Telecamera" più
  // bassa, perché c'è anche nel videocitofono.
  { words: ["antenn", "parabol", "canali tv", "canali della tv", "non prende i canali", "non prende tutti i canali", "non prende piu i canali", "digitale terrestre", "decoder", "segnale tv", "segnale della tv", "presa tv", "presa della tv", "presa d antenna", "centralino tv", "satellitar"], weights: { antennista: 12 } },
  { words: ["antifurto", "allarme", "allarmi", "sirena", "sensori di movimento", "sensore di movimento", "videosorveglianz", "impianto di sicurezza", "dvr", "nvr"], weights: { antennista: 10 } },
  { words: ["telecamer"], weights: { antennista: 6 } },
  // Il videocitofono con la telecamera resta dell'elettricista; il rilevatore
  // di fumo o di gas non è un antifurto (lì decide l'IA).
  { words: ["videocitofon"], weights: { elettricista: 4 } },
  { words: ["allarme fumo", "allarme del fumo", "allarme antincendio", "rilevatore di fumo", "rilevatori di fumo", "rilevatore fumo", "rilevatore di gas", "rilevatore gas", "allarme gas", "allarme del gas"], weights: { elettricista: 12 } },

  // Babysitter
  { words: ["baby sitter", "babysitter", "babysitting", "tata", "neonat", "asilo", "uscita da scuola", "uscita dalla scuola", "prendere a scuola", "prenderli a scuola", "compiti", "ragazza alla pari", "tagesmutter"], weights: { babysitter: 5 } },
  { words: ["bambin", "bimb", "nonni"], weights: { babysitter: 3 } },
  { words: ["figlio", "figlia", "figli"], weights: { babysitter: 2 } },
];

/**
 * Nomi dei mestieri che il sito non usa come categoria ma che la gente
 * scrive: "termoidraulico" sono due categorie, "stagnino" è l'idraulico
 * (richiesta di Luca, docs/changelog/2026-11-04-nomi-dei-mestieri.md). Un nome
 * di mestiere dice già chi serve: niente domanda, niente intelligenza
 * artificiale, e con più categorie la prima è quella scritta per prima qui.
 */
export const TRADE_NAMES: readonly { words: readonly string[]; categories: readonly ProfessionalCategorySlug[] }[] = [
  { words: ["termoidraulic", "termo idraulic"], categories: ["idraulico", "climatizzazione"] },
  { words: ["stagnin"], categories: ["idraulico"] },
  { words: ["installatore fotovoltaic", "installatori fotovoltaic", "installatore di fotovoltaic", "installatore di impianti fotovoltaic", "installatore impianti fotovoltaic", "installatore di pannelli solari", "installatore pannelli solari", "installatori di pannelli solari", "installatore di pannelli fotovoltaic", "installatore pannelli fotovoltaic", "fotovoltaicist", "installatore wallbox", "installatore di wallbox"], categories: ["elettricista"] },
  { words: ["caldaist", "frigorist", "condizionatorist", "climatizzatorist", "manutentore caldai", "tecnico caldai"], categories: ["climatizzazione"] },
  { words: ["impiantist"], categories: ["idraulico", "elettricista", "climatizzazione"] },
  { words: ["piastrellist", "cartongessist", "capomastro", "pavimentist", "lattonier"], categories: ["muratore"] },
  { words: ["pittore edile", "tinteggiator", "decorator"], categories: ["imbianchino"] },
  { words: ["fabbri ", "fabbro ferraio", "carpenteria metallica"], categories: ["fabbro"] },
  { words: ["ebanist", "mobilier", "parquettist", "posatore di parquet", "posatore parquet", "parchettist"], categories: ["falegname"] },
  { words: ["spazzacamin", "fumist", "stufist", "tecnico stufe", "tecnico delle stufe", "tecnico stufa", "tecnico della stufa"], categories: ["climatizzazione"] },
  { words: ["serramentist", "infissist", "posatore di infissi", "posatore infissi", "posatori di infissi", "installatore di infissi", "installatore infissi", "installatore di serramenti", "installatore di porte blindate"], categories: ["infissi"] },
  { words: ["tapparellist"], categories: ["tuttofare", "infissi"] },
  { words: ["antennist", "installatore di antenne", "installatore antenne", "installatore di parabole", "installatore antifurto", "installatore di antifurto", "installatore di allarmi", "installatore allarmi", "tecnico antifurto", "tecnico dell antifurto", "installatore di videosorveglianza", "installatore di telecamere"], categories: ["antennista"] },
  { words: ["giardinagg", "manutenzione del verde", "manutentore del verde", "vivaist", "potator"], categories: ["giardiniere"] },
  { words: ["traslocator", "sgomberator"], categories: ["traslochi"] },
  { words: ["handyman", "factotum", "manutentore", "uomo di fatica", "montator"], categories: ["tuttofare"] },
  { words: ["petsitter", "dog walker", "dogwalker", "dog-sitter"], categories: ["dogsitter"] },
  { words: ["bambinaia", "baby-sitter"], categories: ["babysitter"] },
  { words: ["tendist", "tendaggi", "installatore di tende", "installatore tende", "montatore di tende da sole"], categories: ["tende-da-sole"] },
  { words: ["tecnico elettrodomestic", "tecnico di elettrodomestic", "tecnico per elettrodomestic", "tecnico lavatric", "tecnico della lavatric", "tecnico frigorifer", "tecnico del frigorifer", "tecnico lavastovigli", "tecnico della lavastovigli", "riparatore", "riparatori", "tecnico per la lavatric", "tecnico per il frigo", "tecnico per la lavastovigli", "tecnico per l asciugatric", "tecnico per il forno", "assistenza elettrodomestic", "centro assistenza", "assistenza tecnica"], categories: ["elettrodomestici"] },
];

/**
 * Lavori che il dizionario non decide mai da solo (vedi `confident`): amianto
 * ed eternit (ditte iscritte all'Albo gestori ambientali), la toelettatura e
 * il veterinario (mestieri che il sito non ha). Portare il cane dal
 * veterinario resta del Dogsitter
 * (docs/changelog/2026-12-22-confini-mestieri-di-cura.md).
 */
const ALWAYS_ASK_WORDS = ["amianto", "eternit", "toelett"];
const ALWAYS_ASK_UNLESS: readonly { words: readonly string[]; unless: readonly string[] }[] = [
  { words: ["veterinari"], unless: ["accompagn", "portar", "porti ", "porta il", "porta la"] },
];

type OutRule = { words: readonly string[]; kind: ProblemOutOfService };

// Guasti degli elettrodomestici: solo con un verbo da guasto o di riparazione,
// e vanno al mestiere Elettrodomestici (prima erano "fuori servizio").
// Installarli o collegarli resta all'idraulico, all'elettricista o al Tutto Fare.
// Marche solo se non fanno anche caldaie (niente Ariston, Bosch, Vaillant).
const APPLIANCE_BRANDS = ["candy", "whirlpool", "hotpoint", "indesit", "electrolux", "smeg", "beko", "miele", "zoppas", "hoover", "aeg"];
const APPLIANCES = [...APPLIANCE_BRANDS, "lavatric", "lavastovigli", "lavapiatti", "frigo", "frigorifer", "congelator", "freezer", "asciugatric", "microonde", "forno", "piano a induzione", "piastra induzione", "piano induzione", "purificator", "aspirapolvere", "elettrodomestic", "cappa aspirante"];
const APPLIANCE_FAULT = ["non scarica", "non parte", "non si accende", "non funziona", "non lava", "non raffredda", "non congela", "non asciuga", "non scalda", "si blocca", "errore", "codice", "rumor", "fa scattare", "fumo", "ghiacci", "spegnerla", "lava male", "pompa", "ventola", "temperatur", "instabilit", "non mi scarica", "non aspira", "non carica", "non si apre", "ripar", "aggiust", "guast", "rotto", "rotta", "si e rott", "assistenza", "non va", "perde acqua", "acqua per terra", "acqua a terra", "si spegne", "non centrifuga", "oblo", "guarnizion", "resistenz", "scheda elettronica"];
/**
 * Televisore guasto: Elettrodomestici, mai l'antennista se non si parla di
 * segnale o canali (docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md).
 */
const TV_WORDS = ["tv", "televisor", "televisione", "smart tv"];
const TV_SIGNAL = ["antenn", "parabol", "canali", "canale", "segnale", "decoder", "digitale terrestre", "presa", "satellitar", "sky", "a muro", "staffa", "appendere", "fissare"];
/** Punti di un guasto con l'elettrodomestico nominato: vince su "scarico" o "perde" dell'idraulico. */
const APPLIANCE_FAULT_POINTS = 10;
/** Punti dell'elettrodomestico nominato con un pericolo elettrico ("bruciato"): secondo dopo l'elettricista. */
const APPLIANCE_SAFETY_POINTS = 5;

const OUT_RULES: readonly OutRule[] = [
  { words: ["blatte", "scarafagg", "topi", "ratti", "disinfest", "derattizz", "tarme", "termiti", "vespe", "calabroni", "cimici"], kind: "disinfestazione" },
  { words: ["pozzo nero", "spurg", "fossa biologica", "fossa settica", "autospurgo"], kind: "spurghi" },
  { words: ["vetraio", "vetro rotto", "vetro si e rotto", "si rompe un vetro", "vetro rotto", "riparare un vetro", "cambiare il vetro"], kind: "vetraio" },
  { words: ["ascensore bloccato", "ascensore fermo", "ascensore rotto", "ascensore non", "ascensore guasto", "montascale"], kind: "ascensori" },
  { words: ["badant", "persona anziana", "assistenza anzian", "di 80 anni", "di 90 anni", "autosufficient"], kind: "badante" },
];

// Avvisi di sicurezza: un avviso in più su una frase innocua va bene, uno in
// meno no (100% sul banco di prova).
const SAFETY_RULES: readonly { kind: ProblemSafety; test: (t: string) => boolean }[] = [
  {
    kind: "monossido",
    test: (t) => /\smonossid|\sfiamma gialla|\s(camino|stufa|caminetto)\s(\w+\s){0,4}fumo|\s(caldaia|stufa)\s(\w+\s){0,3}(fa|emette|esce|fanno)\s(\w+\s){0,2}fumo|\sfumo\s(\w+\s){0,2}(dalla |della )?caldaia|\sodore (di |acre di )?fuliggine/.test(t),
  },
  {
    kind: "gas",
    test: (t) =>
      /\s(odore|puzza|sento|sente|sentire|perdita|perdite|fuga|fughe|fuoriuscita)\s(\w+\s){0,3}gas\s/.test(t) && !/condizionator|climatizzator|refrigerant|\sclima\s|split/.test(t),
  },
  {
    kind: "acqua-elettrico",
    test: (t) =>
      // "Quando piove" e "umido" vicino a una presa contano come acqua (collaudo del 29/10/2026, M-11).
      (/\s(acqua|bagnat|allagat|alluvion|infiltraz|inondat|piov|pioggia|umid|gocciol)/.test(t) && /\s(prese?\s|presa\s|presa elettric|quadro|impianto elettric|ciabatt|interruttor|senza corrente|corrente\s)/.test(t)) ||
      /\simpianto allagato/.test(t),
  },
  {
    kind: "elettrico",
    test: (t) =>
      (/\sscintill/.test(t) && !/\s(fiamma|accension|piezo|bruciatore)/.test(t)) ||
      // Quadro o interruttori allentati, caldi o che ronzano (banco foto del 13/11, decisione di Luca).
      /\s(quadro|interruttor\w*|salvavita|magnetotermic\w*)\s(\w+\s){0,4}(allentat|si muov|traballa|scald|scotta|ronz|sfrigol|crepit)/.test(t) ||
      /\s(scossa|bruciat|plastica fusa|fumo dalla presa|fumo dal quadro|fumo e)|\s(odore|puzza)\s(\w+\s){0,6}(presa|prese|interrut|quadro|scatola)|\s(cavo|filo|cavi|presa|spina)\s(\w+\s){0,3}(si scald|scotta|fuma)|\sfa fumo|\sfuma\s/.test(t),
  },
];

type Pair = readonly [ProfessionalCategorySlug, ProfessionalCategorySlug];

// Domande per le coppie ambigue più frequenti del banco di prova
// (analisi/abbinamento-problema/fase1-numeri.md). Una sola domanda, risposte
// cliccabili; il mestiere proposto si può sempre cambiare.
const GAS_QUESTION: ProblemQuestion = {
  id: "gas",
  text: "Dove senti l'odore di gas?",
  answers: [
    { label: "Vicino alla caldaia o allo scaldabagno", category: "climatizzazione" },
    { label: "In cucina o vicino ai tubi del gas", category: "idraulico" },
  ],
};

/**
 * `topic`: la domanda parte solo se il testo parla di quell'argomento (una
 * domanda sull'acqua solo se c'è acqua, umidità o una perdita); `unless`: parole
 * che la rendono fuori luogo (docs/changelog/2026-11-13-domanda-acqua-calda.md).
 */
const WATER_TOPIC = ["acqua", "umid", "muffa", "macchi", "infiltra", "perd", "gocciol", "condensa", "bagnat", "piov", "pioggia", "allag"];
const QUESTIONS: readonly { pairs: readonly Pair[]; question: ProblemQuestion; topic?: readonly string[]; unless?: readonly string[] }[] = [
  {
    pairs: [["idraulico", "muratore"], ["imbianchino", "muratore"], ["idraulico", "imbianchino"]],
    topic: WATER_TOPIC,
    question: {
      id: "macchia",
      text: "Da dove sembra arrivare l'acqua o l'umidità?",
      answers: [
        { label: "Da un tubo, un bagno o la casa di sopra", category: "idraulico" },
        { label: "Da fuori, quando piove", category: "muratore" },
        { label: "È muffa, senza perdite", category: "imbianchino" },
      ],
    },
  },
  {
    pairs: [["climatizzazione", "idraulico"]],
    // Un condizionatore che perde acqua non c'entra con chi scalda l'acqua.
    topic: [...WATER_TOPIC, "caldai", "scaldabagn", "boiler", "riscaldament", "termosifon", "calorifer", "scald", "fredd", "calda"],
    unless: ["condizionator", "climatizzator", "split", "aria condizionata"],
    question: {
      id: "acqua-calda",
      text: "Che cosa scalda l'acqua o la casa?",
      answers: [
        { label: "Una caldaia o uno scaldabagno a gas", category: "climatizzazione" },
        { label: "Uno scaldabagno elettrico", category: "idraulico" },
        { label: "Il problema è nei tubi o nei rubinetti", category: "idraulico" },
      ],
    },
  },
  {
    pairs: [["tuttofare", "falegname"], ["falegname", "fabbro"], ["tuttofare", "fabbro"]],
    question: {
      id: "porte-tapparelle",
      text: "Cosa non va?",
      answers: [
        { label: "La serratura o la chiave", category: "fabbro" },
        { label: "Il legno: la porta o la finestra struscia, non chiude", category: "falegname" },
        { label: "Va solo sistemata o montata", category: "tuttofare" },
      ],
    },
  },
  {
    pairs: [["tuttofare", "elettricista"], ["elettricista", "fabbro"], ["falegname", "elettricista"]],
    question: {
      id: "motore",
      text: "Funziona con la corrente?",
      answers: [
        { label: "Sì: motore, luce, interruttore o telecomando", category: "elettricista" },
        { label: "No, è solo da sistemare o montare", category: "tuttofare" },
      ],
    },
  },
  // Le tre qui sotto: coppie dubbie del banco di prova ancora senza domanda
  // (docs/changelog/2026-11-09-domande-preventivo.md).
  {
    pairs: [["climatizzazione", "elettricista"]],
    question: {
      id: "caldaia-corrente",
      text: "Che cosa non funziona?",
      answers: [
        { label: "La caldaia, il climatizzatore o la pompa di calore", category: "climatizzazione" },
        { label: "Lo scaldabagno o lo scaldasalviette elettrico", category: "idraulico" },
        { label: "Prese, luci, quadro o corrente", category: "elettricista" },
      ],
    },
  },
  {
    pairs: [["idraulico", "tuttofare"]],
    topic: [...WATER_TOPIC, "tub", "scaric", "rubinett", "lavatric", "lavastovigli", "lavandin", "lavell", "sifon", "bagn", "docc", "vasca", "wc", "water", "sigill", "silicon"],
    question: {
      id: "perde-acqua",
      text: "Perde acqua o vanno collegati dei tubi?",
      answers: [
        { label: "Sì, perde o vanno collegati i tubi", category: "idraulico" },
        { label: "No, va solo montato o sigillato", category: "tuttofare" },
      ],
    },
  },
  {
    pairs: [["fabbro", "giardiniere"]],
    question: {
      id: "recinzione",
      text: "Di che recinzione si tratta?",
      answers: [
        { label: "In ferro o metallo, o un cancello", category: "fabbro" },
        { label: "Rete, legno o siepe", category: "giardiniere" },
      ],
    },
  },
  {
    pairs: [["traslochi", "tuttofare"]],
    question: {
      id: "trasporto",
      text: "Serve anche portare le cose da un posto all'altro?",
      answers: [
        { label: "Sì, servono trasporto o facchini", category: "traslochi" },
        { label: "No, solo da montare o sistemare in casa", category: "tuttofare" },
      ],
    },
  },
];

// Tarate sul mucchio di lavoro: con questi valori il dizionario non ha mai
// sbagliato quando si diceva sicuro (286 su 287); tutto il resto, circa
// metà delle descrizioni, passa all'intelligenza artificiale.
const CONFIDENT_MIN = 4;
/** Punti di un nome di mestiere: abbastanza da restare primo con poche altre parole. */
const TRADE_POINTS = 8;
const CONFIDENT_GAP = 5;

function containsWord(text: string, word: string): boolean {
  return text.includes(` ${word}`);
}

export function matchProblem(description: string): ProblemMatch {
  const text = normalizeProblemText(description);
  const scores = new Map<ProfessionalCategorySlug, number>();
  const add = (slug: ProfessionalCategorySlug, points: number) => scores.set(slug, (scores.get(slug) ?? 0) + points);
  for (const rule of RULES) {
    // Più parole dello stesso gruppo contano di più, fino al doppio: una
    // descrizione lunga con "mensole, ganci, tenda, trapano" è del Tutto Fare.
    const hits = rule.words.filter((word) => containsWord(text, word)).length;
    if (hits === 0) continue;
    for (const [slug, weight] of Object.entries(rule.weights) as [ProfessionalCategorySlug, number][]) add(slug, weight * Math.min(hits, 2));
  }
  // Il nome più lungo vince: "manutentore caldaie" è il caldaista, non il Tutto Fare.
  const trade = TRADE_NAMES.flatMap((entry) => entry.words.filter((word) => containsWord(text, word)).map((word) => ({ word, entry })))
    .sort((a, b) => b.word.length - a.word.length)[0]?.entry;
  trade?.categories.forEach((slug, index) => add(slug, TRADE_POINTS - index));
  const applianceFault =
    APPLIANCES.some((word) => containsWord(text, word)) && APPLIANCE_FAULT.some((word) => containsWord(text, word));
  if (applianceFault) add("elettrodomestici", APPLIANCE_FAULT_POINTS);
  const tvFault =
    !applianceFault &&
    TV_WORDS.some((word) => containsWord(text, word)) &&
    APPLIANCE_FAULT.some((word) => containsWord(text, word)) &&
    !TV_SIGNAL.some((word) => containsWord(text, word));
  if (tvFault) add("elettrodomestici", APPLIANCE_FAULT_POINTS);
  const safety = SAFETY_RULES.find((rule) => rule.test(text))?.kind ?? null;
  // Un pericolo indica anche chi deve intervenire (DM 37/2008).
  if (safety === "gas") {
    add("idraulico", 4);
    add("climatizzazione", 4);
  } else if (safety === "monossido") {
    add("climatizzazione", 6);
  } else if (safety === "elettrico" || safety === "acqua-elettrico") {
    add("elettricista", 6);
    // "Odore di bruciato dal forno": prima l'elettricista con l'avviso, poi
    // il tecnico dell'elettrodomestico come seconda scelta
    // (docs/changelog/2026-11-30-regole-admin-e-dizionario.md).
    if (!applianceFault && APPLIANCES.some((word) => containsWord(text, word))) add("elettrodomestici", APPLIANCE_SAFETY_POINTS);
  }
  const categories = [...scores.entries()]
    .map(([slug, score]) => ({ slug, score }))
    .sort((a, b) => b.score - a.score);

  const outOfService: ProblemOutOfService | null = OUT_RULES.find((rule) => rule.words.some((word) => containsWord(text, word)))?.kind ?? null;

  // Un lavoro che nessun mestiere fa ("ho le blatte in cucina"): niente
  // mestieri deboli presi da parole di contorno.
  if (outOfService !== null && (categories[0]?.score ?? 0) < CONFIDENT_MIN) categories.length = 0;

  const [first, second] = categories;
  let question: ProblemQuestion | null = null;
  if (trade) {
    // Chi scrive il nome del mestiere sa già chi gli serve.
  } else if (safety === "gas" && first && second && second.score >= first.score / 2) {
    // Con il gas la domanda dell'acqua calda non c'entra: conta dove si sente l'odore.
    question = GAS_QUESTION;
  } else if (first && second && second.score >= first.score / 2) {
    question =
      QUESTIONS.find(
        (entry) =>
          entry.pairs.some(([a, b]) => (a === first.slug && b === second.slug) || (a === second.slug && b === first.slug)) &&
          (!entry.topic || entry.topic.some((word) => containsWord(text, word))) &&
          !entry.unless?.some((word) => containsWord(text, word)),
      )?.question ?? null;
  }

  // Sicuro solo se un mestiere stacca nettamente gli altri e non c'è niente
  // che lo contraddica: ogni altro caso passa all'intelligenza artificiale.
  // Amianto, eternit, toelettatura e veterinario li decide sempre l'IA
  // (ALWAYS_ASK_WORDS, docs/changelog/2026-12-20-confini-tra-mestieri.md).
  const alwaysAsk =
    ALWAYS_ASK_WORDS.some((word) => containsWord(text, word)) ||
    ALWAYS_ASK_UNLESS.some((rule) => rule.words.some((word) => containsWord(text, word)) && !rule.unless.some((word) => containsWord(text, word)));
  const confident =
    !alwaysAsk &&
    ((trade !== undefined && outOfService === null) ||
    (first !== undefined && first.score >= CONFIDENT_MIN && (second === undefined || first.score - second.score >= CONFIDENT_GAP) && outOfService === null && question === null));

  const service = first && outOfService === null ? serviceFromWords(text, first.slug) : null;

  return { categories, safety, outOfService, question, confident, service };
}

/**
 * Parole delle prestazioni troppo generiche per dire che il lavoro è proprio
 * quello: "riparazione" c'è in metà delle prestazioni.
 */
const GENERIC_SERVICE_WORDS = new Set([
  "riparazione", "riparazioni", "sostituzione", "sostituzioni", "installazione", "installazioni", "manutenzione",
  "intervento", "interventi", "lavori", "lavoro", "servizio", "servizi", "pronto", "urgente", "urgenze", "casa",
  "domicilio", "montaggio", "smontaggio", "pulizia", "pulizie", "controllo", "verifica", "nuovo", "nuova",
  "completo", "completa", "piccoli", "piccole", "ordinaria", "straordinaria", "impianto", "impianti",
]);

function significantWords(text: string): string[] {
  return normalizeProblemText(text)
    .trim()
    .split(" ")
    .filter((word) => word.length >= 4);
}

/** Stessa parola anche al plurale o con un'altra desinenza: "rubinetto" e "rubinetti", "scarico" e "scarichi". */
function sameWord(a: string, b: string): boolean {
  const stem = Math.min(a.length, b.length, 7) - 1;
  if (stem >= 5) return a.slice(0, stem) === b.slice(0, stem);
  // Parole corte: cambia solo l'ultima lettera ("luce" e "luci", non "lucidatura").
  return a.length === b.length && a.slice(0, -1) === b.slice(0, -1);
}

/**
 * La prestazione del professionista che corrisponde alla descrizione del
 * problema, da mettere in evidenza nei risultati e per mettere prima chi la
 * fa (docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md): almeno
 * una parola non generica in comune ("Il rubinetto perde" e "Sostituzione
 * rubinetto"). A parità vince quella con più parole in comune.
 */
export function serviceMatchingProblem<T extends { name: string }>(services: readonly T[], description: string): T | undefined {
  const words = significantWords(description);
  // "La lavatrice non scarica" è lavoro per chi offre "Riparazione elettrodomestici".
  const text = normalizeProblemText(description);
  if (APPLIANCES.some((word) => containsWord(text, word))) words.push("elettrodomestici");
  if (words.length === 0) return undefined;
  let best: { service: T; score: number } | undefined;
  for (const service of services) {
    const own = significantWords(service.name).filter((word) => !GENERIC_SERVICE_WORDS.has(word));
    const score = own.filter((word) => words.some((other) => sameWord(word, other))).length;
    if (score > 0 && (!best || score > best.score)) best = { service, score };
  }
  return best?.service;
}


/** Pagina admin "Mestieri richiesti". */
export type ProblemWordAdmin = { id: string; word: string; categorySlug: string | null; outOfService: string | null; serviceName: string | null };
/** Richieste di preventivo con la categoria proposta dalla descrizione: tenuta o cambiata. */
export type ProblemSuggestionOutcomes = {
  total: number;
  kept: number;
  /** Tenuta, ma con altre categorie aggiunte. */
  keptWithOthers: number;
  changed: number;
  /** Le sostituzioni più frequenti: proposta → scelta. */
  changes: { from: string; to: string; count: number }[];
};

/** Richieste mandate a più mestieri insieme e da chi arrivano i preventivi (docs/changelog/2026-11-19-preventivo-piu-mestieri.md). */
export type ProblemMultiTradeOutcomes = {
  /** Invii con almeno due mestieri. */
  sends: number;
  /** Preventivi dal primo mestiere. */
  quotesFirst: number;
  /** Preventivi dagli altri mestieri. */
  quotesOthers: number;
  /** Invii in cui hanno risposto solo gli altri mestieri. */
  onlyOthers: number;
};

/** Esito della domanda all'IA per una ricerca dubbia (docs/changelog/2026-11-12-attesa-ia-5-secondi.md). */
export type AiOutcome = "ok" | "tardi" | "errore" | "tetto";
/** Risposte dell'IA nelle ricerche dubbie: arrivate, tardive, errori, oltre il limite del giorno. */
export type AiSpeed = { asked: number; ok: number; late: number; failed: number; capped: number; medianMs: number | null };

export type ProblemMatchAdminOverview = {
  /** Ultimi 30 giorni; i mestieri contano il primo proposto. */
  lastMonth: {
    total: number;
    safety: number;
    ai: number;
    none: number;
    byCategory: { key: string; count: number }[];
    byOutOfService: { key: string; count: number }[];
    /**
     * Ricerche non capite raggruppate per testo, le più frequenti prima: i
     * mestieri che mancano al sito (docs/changelog/2026-11-04-avviso-caldaie.md).
     */
    missing: { text: string; count: number }[];
    /** Mestieri che il sito non ha, per nome e zona (docs/changelog/2026-11-11-mestieri-che-mancano.md). */
    missingTrades: MissingTrade[];
    suggestions: ProblemSuggestionOutcomes;
    /** Ultimi 30 giorni: invii a più mestieri. */
    multiTrade: ProblemMultiTradeOutcomes;
    /** Ultimi 7 giorni. */
    aiSpeed: AiSpeed;
    /** Ricerche con foto di oggi sul tetto di tutto il sito (docs/changelog/2026-11-13-difese-ricerca-con-foto.md). */
    photosToday: { enabled: boolean; used: number; limit: number };
    /**
     * Cliente che lascia il primo mestiere proposto per un altro, le coppie più
     * frequenti prima: solo da leggere, l'IA non impara da sola
     * (docs/changelog/2026-11-12-haiku-senza-ragionamento.md).
     */
    choiceSwitches: { proposed: string | null; chosen: string; count: number }[];
    /** Proposte dell'IA segnalate dai clienti, le più recenti prima (docs/changelog/2026-11-13-segnala-risposta-ia.md). */
    reports: { id: string; text: string; categories: string[]; service: string | null; reason: string; note: string | null; reportedAt: string }[];
  };
  descriptions: {
    id: string;
    text: string;
    city: string | null;
    categories: string[];
    safety: string | null;
    outOfService: string | null;
    missingTrade: string | null;
    source: string;
    createdAt: string;
  }[];
  words: ProblemWordAdmin[];
};
export type ServiceNamesAdminOverview = {
  minProfessionals: number;
  /** Tutti i nomi standard, per "Unisci a…". */
  suggested: readonly string[];
  /** "Prestazioni per mestiere" (§388). */
  categories: {
    slug: string;
    label: string;
    /** `id` solo per quelle aggiunte dall'admin (si possono togliere). */
    standard: { name: string; id: string | null; professionalCount: number }[];
    handwritten: { name: string; variants: string[]; professionalCount: number }[];
    /** Più cercate dai clienti negli ultimi 90 giorni (dal lancio), con quanti professionisti le offrono. */
    searched: { name: string; searchCount: number; professionalCount: number }[];
    /** Professionisti del mestiere (non di prova, non eliminati), per la quota minima. */
    professionalTotal: number;
  }[];
  aliases: { key: string; canonical: string }[];
};
/**
 * Quota minima dei professionisti del mestiere che deve scrivere a mano una
 * prestazione perché diventi "da suggerire", oltre a `minProfessionals`:
 * con 2.000 idraulici, 3 sono rumore (Luca, 16/12/2026,
 * docs/changelog/2026-12-16-soglie-da-approvare.md).
 */
export const HANDWRITTEN_SUGGEST_MIN_SHARE = 0.05;
/** Una prestazione scritta a mano è da valutare: abbastanza professionisti e abbastanza quota del mestiere. */
export function handwrittenWorthSuggesting(professionalCount: number, minProfessionals: number, professionalTotal: number): boolean {
  return professionalCount >= minProfessionals && professionalCount >= HANDWRITTEN_SUGGEST_MIN_SHARE * professionalTotal;
}
/**
 * Lavoro cercato tanto ma offerto da pochi: almeno 5 ricerche e più del
 * doppio dei professionisti che lo offrono (Admin › Mestieri richiesti).
 */
export function fewProfessionalsForSearches(searchCount: number, professionalCount: number): boolean {
  return searchCount >= 5 && searchCount > 2 * professionalCount;
}
export type StandardServiceAdmin = { id: string; categorySlug: string; name: string };
/** Prestazioni standard aggiunte dall'admin, per categoria (`GET /service-names/standard`). */
export type StandardServicesByCategory = Partial<Record<string, string[]>>;
/** Pagina admin "Richieste da seguire". */
export type ProblemTakeoverAdmin = {
  id: string;
  description: string;
  city: string | null;
  outOfService: string | null;
  missingTrade: string | null;
  /** Possibile pericolo nella descrizione (gas, corrente...), come in Da fare. */
  safety: ProblemSafety | null;
  /** Mestiere più probabile secondo il dizionario, quando non è un lavoro fuori servizio. */
  likelyCategory: string | null;
  /** Chi ha premuto "Prendo io". */
  claimedBy: { id: string; name: string } | null;
  status: "OPEN" | "DONE";
  createdAt: string;
  handledAt: string | null;
  client: { name: string | null; email: string | null; phone: string | null };
};
