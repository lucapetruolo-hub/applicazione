# Confini tra mestieri vicini

Chi fa cosa quando due mestieri si toccano. Fonte unica per il dizionario
(`packages/shared/src/problemMatch.ts`) e per le istruzioni dell'IA
("Confini di legge" e "Casi frequenti" in
`apps/api/src/problem-match/problem-match.service.ts`).

Ogni riga è una prova automatica (`packages/shared/src/problemMatch.test.ts`):
il dizionario dà il mestiere della riga, oppure ha un dubbio e passa all'IA.
Mai sicuro sul mestiere sbagliato. Una riga nuova si aggiunge qui; la prova la
legge da sola. "—" = nessun mestiere del sito.

| Frase di prova | Mestiere | Non è | Perché |
|---|---|---|---|
| Il motore della tapparella elettrica non va | elettricista | infissi | Motore e comandi sono impianto elettrico (DM 37/2008 lettera a); Infissi per la tapparella in sé (Luca 16/12). |
| La tapparella manuale è bloccata | tuttofare | infissi | Cinghia e rullo sono una piccola riparazione; Infissi se va sostituita. |
| Sostituire le tapparelle vecchie con nuove | infissi | tuttofare | Tapparelle nuove sono serramenti (Luca 15/12). |
| Automazione del cancello che non si apre | elettricista | fabbro | Automazione di cancelli = impianto elettrico (DM 37/2008); il fabbro fa il cancello, non il motore. |
| Il citofono non suona | elettricista | antennista | Citofono e videocitofono restano all'elettricista (Luca 16/12). |
| Installare l'antifurto in casa | antennista | elettricista | Impianti elettronici, DM 37/2008 lettera b (Luca 15/12). |
| Mettere le telecamere di videosorveglianza | antennista | elettricista | Come l'antifurto (Luca 15/12). |
| La TV non prende i canali, problema di antenna | antennista | elettrodomestici | Segnale, canali, antenna e prese TV = antennista. |
| Il televisore non si accende | elettrodomestici | antennista | Un televisore guasto è un elettrodomestico (Luca 17/12, supera "Tecnico TV"). |
| Cambiare la caldaia a gas | climatizzazione | idraulico | Caldaie = Climatizzazione e caldaie (23/11). |
| Il tubo del gas del piano cottura | idraulico | climatizzazione | Tubi del gas e piano cottura = idraulico; la caldaia a gas = climatizzazione. |
| Pulire la canna fumaria del camino | climatizzazione | muratore | Pulizia di camini e canne fumarie = Climatizzazione, con spazzacamino (Luca 15/12). |
| Rifare il comignolo che fa entrare acqua | muratore | climatizzazione | Costruire o rifare camino e comignolo è muratura (Luca 16/12). |
| Manutenzione della stufa a pellet | climatizzazione | tuttofare | Stufe a pellet e a legna = Climatizzazione (Luca 15/12). |
| Posare il parquet in soggiorno | falegname | muratore | Parquet = Falegname e parquet, non un mestiere a sé (Luca 15/12). |
| Levigare il parquet | falegname | pulizie | Come la posa del parquet. |
| Cambiare le finestre in PVC | infissi | falegname | Finestre in PVC e alluminio = Infissi; in legno prima il falegname. |
| Installare una porta blindata nuova | infissi | fabbro | Porte blindate nuove = Infissi (Luca 15/12). |
| La porta blindata non si apre, serratura bloccata | fabbro | infissi | Serrature e aperture = fabbro. |
| La porta di legno gratta sul pavimento | falegname | infissi | Porte di legno da sistemare = falegname. |
| Montare un armadio Ikea | tuttofare | falegname | Montaggio mobili = tuttofare, poi falegname. |
| Montare le zanzariere | tende-da-sole | tuttofare | Zanzariere = Tende da sole e zanzariere, poi tuttofare. |
| Grondaie intasate da pulire | muratore | pulizie | Grondaie e pluviali = muratore (Luca 17/12). |
| Portare in discarica un vecchio divano | traslochi | pulizie | Ingombranti = Traslochi e sgomberi (Luca 17/12). |
| Lavare il divano e i tappeti | pulizie | traslochi | Lavare divani, tappeti e materassi = pulizie (Luca 17/12). |
| La lavatrice non scarica | elettrodomestici | idraulico | Elettrodomestico guasto = Elettrodomestici. |
| Collegare la lavastoviglie nuova | idraulico | elettrodomestici | Installare un elettrodomestico è idraulico o elettricista. |
| Muffa sulle pareti della camera | imbianchino | muratore | Muffa = imbianchino, poi muratore. |
| Macchia di umido sul soffitto | idraulico | imbianchino | Umido e infiltrazioni = idraulico, poi muratore. |
| Svuotare la cantina | traslochi | pulizie | Sgomberi = Traslochi e sgomberi (Luca 15/12). |
| Portare a spasso il cane | dogsitter | babysitter | Dogsitter e petsitter. |
| Rimuovere il tetto in eternit | — | — | Servono ditte iscritte all'Albo gestori ambientali: nessun mestiere del sito (Luca 17/12). Il dizionario non decide mai da solo. |
| Rifoderare il divano | — | — | Tappezziere: nessun mestiere del sito (Luca 17/12). |
| Serve qualcuno che tenga mio figlio stasera | babysitter | — | Bambini da tenere a casa = Babysitter, con l'ora esatta di inizio e fine (Luca 17/12). |
| Aiuto con i compiti per mio figlio | babysitter | — | "Uscita da scuola e compiti" è una prestazione della Babysitter. |
| Pulire casa e badare ai bambini | pulizie | babysitter | Due lavori diversi: il dizionario ha un dubbio e decide l'IA; la babysitter non fa le pulizie. |
| Lezioni di nuoto per bambini | — | babysitter | Istruttore sportivo: nessun mestiere del sito; la babysitter accompagna, non insegna. |
| Assistenza a mia madre anziana di notte | — | babysitter | Badante: fuori servizio (assistenza ad anziani), non Babysitter. |
| Dar da mangiare al gatto mentre sono in vacanza | dogsitter | — | Gatti e altri animali = Dogsitter e petsitter (Luca 17/12). |
| Pensione per il cane ad agosto | dogsitter | — | Pensione per cani = Dogsitter, con la dichiarazione facoltativa delle autorizzazioni (Luca 17/12). |
| Educatore per il cane che tira al guinzaglio | dogsitter | — | Educazione del cane = Dogsitter e petsitter (Luca 17/12). |
| Portare il cane dal veterinario | dogsitter | — | "Accompagnamento dal veterinario" è una prestazione del Dogsitter. |
| Il cane sta male, serve il veterinario | — | dogsitter | Veterinario: nessun mestiere del sito; il dizionario non decide mai da solo. |
| Toelettatura del cane | — | dogsitter | Toelettatore: nessun mestiere del sito; il dizionario non decide mai da solo. |

Scritta il 20/12/2026, righe di Babysitter e Dogsitter aggiunte il 22/12 (punto 1 della versione profonda dei mestieri mancanti, "sì" di Luca del 15/12 e del 20/12), docs/changelog/2026-12-20-confini-tra-mestieri.md.
