# Glossario: una parola per ogni momento del lavoro

Collaudo del 29/10, O-03 (docs/changelog/2026-11-02-collaudo-accettazione-e-chiusure.md):
la stessa cosa aveva quattro o cinque nomi diversi. Ogni testo nuovo (pagine,
email, notifiche, PDF) usa queste parole.

| Momento | Parola da usare | Da non usare |
|---|---|---|
| Quello che manda il cliente | **richiesta** | lead, quotazione |
| Quello che manda il professionista | **preventivo** | quotazione, offerta |
| Il cliente accetta il preventivo | **lavoro fissato**, stato **Fissato** | Accettata, Confermata, prenotazione confermata, lavoro ottenuto |
| Giorno e ora del lavoro | **appuntamento** | intervento, prenotazione |
| Il lavoro è fatto | **Lavoro terminato** (pulsante), stato **Terminato** | completato, concluso, finito |
| Il cliente o il professionista rinuncia | **Annulla il lavoro** (pulsante e titolo della finestra) | Annulla appuntamento, Annulla prenotazione, Annulla intervento |
| Recensioni | **lavori fatti tramite il sito** | lavori confermati, prenotazioni confermate |

Restano come decise da Luca: "Elimina richiesta" (§343), "Lavoro occasionale"
per chi non ha partita IVA, e "Lavoro terminato" (è il nome usato nei Termini,
dove vale come accettazione del lavoro).

## Che cos'è il sito

Decisione di Luca del 03/11/2026 (docs/changelog/2026-11-03-piattaforma-di-intermediazione.md).

| Per chi | Parola da usare | Da non usare |
|---|---|---|
| Clienti | **servizio**, **sito** ("trova un professionista vicino a te") | software, app gestionale |
| Professionisti | **piattaforma**, con **strumenti inclusi** (agenda, preventivi, promemoria, documenti) | software a pagamento, programma, licenza |
| Termini, privacy, fatture | **piattaforma di intermediazione online**, **servizio di intermediazione** | software (da solo) |
| La trattenuta del 7% | **commissione** (Termini e fatture), **trattenuta** (pagine del professionista) | provvigione, finché il commercialista non risponde (domanda 87) |
| Chi fa il lavoro | **il professionista**, **i professionisti iscritti** | i nostri professionisti, il nostro idraulico |

## I soldi

Decisione di Luca del 01/12/2026 ("Bloccati" non si capiva, docs/changelog/2026-12-01-estratto-chiaro.md)
e prova di quadratura del 02/12/2026 (docs/changelog/2026-12-02-documenti-quadratura.md).
Vale per estratto, fatture, ricevute, foglio di calcolo, email, notifiche e
pagine. Le parole vietate le ferma `pnpm lint` (`apps/web/scripts/controlla-glossario.mjs`);
le pagine e le email che legge solo l'Admin possono usare "bloccato" con il
commento `glossario: ok`.

| Momento | Parola da usare | Da non usare |
|---|---|---|
| Il cliente paga con la carta sul sito | **pagamento online**, **pagato online** | pagato con Stripe, incasso elettronico |
| Il cliente paga in contanti, bonifico o POS | **pagamento diretto**, **pagato direttamente** | pagato a mano, fuori piattaforma |
| Pagato online, il cliente non ha ancora confermato che il lavoro è terminato | **In attesa** ("arrivano sul tuo conto quando il cliente conferma che il lavoro è terminato") | Bloccati, congelati, trattenuti |
| I soldi pagati con la carta aspettano la conferma | **"Come funziona"** accanto ai modi con la carta e la frase "Il professionista riceve… solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato" | Pagamento protetto, acconto protetto, garanzia (Luca 17/12/2026) |
| Il cliente dice che il lavoro è fatto | **conferma che il lavoro è terminato** | conferma il lavoro, a lavoro confermato (si leggono "accetta il preventivo") |
| Il cliente conferma (o passano 7 giorni) | **Sbloccato**, "parte il bonifico" | liberato, accreditato, Pagato a te |
| Il più basso dei due prezzi di un preventivo "da-a" (su cui si calcola l'acconto) | **prezzo più basso** ("20% del prezzo più basso del preventivo") | prezzo minimo, il minimo del preventivo (resta solo come nome del campo quando il professionista scrive i due prezzi) |
| Il professionista dice che ha finito | **segna il lavoro come terminato** (pulsante "Lavoro terminato") | chiude il lavoro, chiudi il lavoro |
| Il lavoro non si fa più | **lavoro annullato**, "annulla il lavoro", "riaprire il lavoro" (pulsante "Annulla il lavoro"; lo blocca `controlla-glossario.mjs`) | appuntamento annullato (sembrava "solo quel giorno") |
| I soldi arrivano in banca | **In banca**, **Arrivati sul tuo conto** | payout, versamento |
| Prima parte e resto del prezzo | **acconto** e **saldo** | anticipo, caparra (ha un altro significato legale) |
| Acconto online e resto in contanti | **acconto online con saldo diretto** | pagamento misto |
| La nostra parte, 7% + IVA | **trattenuta** (pagine e estratto), **commissione** (Termini e fatture) | provvigione, fee |
| La trattenuta torna indietro | **trattenuta restituita**, documento **nota di credito** | storno, rimborso della commissione |
| Soldi resi al cliente | **Rimborso al cliente** | refund, restituzione |
| Il cliente contesta l'addebito con la banca | **contestazione in banca** (aperta, vinta, persa) | chargeback, disputa |
| Riferimento di un lavoro su ogni documento | **Codice lavoro** `L-XXXXXX` | ID, numero pratica |
| Totale del mese | **In tutto incassi** (online + diretti, meno le trattenute) | utile, guadagno ("netto" solo per ritenuta d'acconto e DAC7) |
| Abbonamento restituito | **Rimborso dell'abbonamento** | storno |

## Etichette sulle schede delle richieste

Controllo della comprensione delle pagine del 17/12/2026
(docs/changelog/2026-12-17-pagine-che-si-capiscono.md): un'etichetta dice
uno stato, mai un'azione, e chi legge deve capire a chi tocca.

| Momento | Parola da usare | Da non usare |
|---|---|---|
| Il cliente propone un'altra data per il preventivo (lato professionista) | stato **Altra data dal cliente**, passo "Il cliente propone un'altra data" | Modifica richiesta (è il nome del pulsante del cliente per cambiare la richiesta) |
| Lo stesso, lato cliente | stato **Hai proposto un'altra data**, nella scheda **In attesa** (tocca al professionista) | In attesa di conferma, dentro "Da rispondere" |
| Quando serve, scelto dal cliente | scelta **Entro 7 giorni** (come conta il codice, `timingForPreferredDate`); sulle schede **Serve entro 7 giorni**, **Serve con calma**, solo finché la richiesta aspetta e senza un giorno scelto | "In settimana" (letto anche come "dal lunedì al venerdì", prova alla cieca 22/12), "Per questa settimana", "entro pochi giorni" |
| Richiesta scelta dal cliente insieme ad altri | **Per te e altri 2** | Scelto tra 3 (sembrava "hai vinto tra 3") |
| Cliente arrivato dal link personale | **Dal tuo link · non conta nei lavori** | fuori abbonamento (sembrava "si paga a parte") |
| Lavori terminati nel mese | contati dal giorno di "Lavoro terminato" | dall'ultima modifica del lavoro |
| Profilo iscritto da meno di 30 giorni (home e profilo) | bollino **Da poco sul sito** (`BADGE_INFO.newProfile.title`; prima "Iscritto da poco", al maschile anche per le donne) | Nuovo, Iscritto da poco |
| Segno sul profilo (Verificato, Pagamenti online, RC dichiarata…) | **bollino** ("il bollino Verificato") | badge (lo blocca `controlla-glossario.mjs`) |

## Righe sempre visibili e "i"

Scelta di Luca del 17/12/2026 (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md):
le spiegazioni sotto voci, pulsanti, bollini e campi stanno su tre livelli.

| Livello | Cosa ci va | Come |
|---|---|---|
| **A, sempre visibile** | soldi, tempi, obblighi, chi vede i dati, e quello che la legge vuole prima di pagare o impegnarsi | una riga, **al massimo 20 parole**, con `data-riga-breve` sull'elemento: la prova `e2e/tests/spiegazioni-dietro-la-i.spec.ts` la conta |
| **B, nella "i"** | il "come funziona", i consigli, i perché | `InfoTip` di `@professionisti/ui`, un componente solo in tutto il sito: si apre col tocco o con Invio, mai passando col mouse |
| **C, pagina completa** | regole intere, casi particolari | link "Scopri di più" dentro la "i" (`moreHref`) o pagina di aiuto |

Mai nella "i" una cifra, una scadenza o un obbligo che serve prima di pagare:
quella riga resta scritta. La "i" non si mette dentro un pulsante o un
interruttore (un pulsante dentro un pulsante non si usa con la tastiera).
