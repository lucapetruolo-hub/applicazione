# 10/12/2026 — Client dell'API diviso: l'Admin in un file suo

**Richiesta** (Luca, thread "Riportare in piedi il sito", 10/12): "Effettua le
due migliorie e unisci ogni volta che lo ritieni". Seconda miglioria: dividere
il client dell'API (`packages/api-client`, ~125 KB di sorgente) che ogni
pagina scaricava per intero.

**Decisione**: il taglio netto e sicuro è quello dell'Admin. I 163 metodi
`admin*` (su 449) passano in `packages/api-client/src/admin.ts`
(`createAdminApiClient`, entrata `@professionisti/api-client/admin`); il
collegamento comune (indirizzo, intestazioni, errori, file) è
`createTransport` in `client.ts`, usato da entrambi. Nel sito
`src/lib/adminApiClient.ts` crea il client dell'Admin con la stessa
configurazione (`apiClientConfig`) e le pagine e i componenti dell'Admin
usano `adminApiClient.admin…`. Il pacchetto dichiara `sideEffects: false`.
Non si divide oltre (professionista/cliente): i metodi sono intrecciati fra
le pagine e il guadagno per pezzo sarebbe simile a questo, con molte più
modifiche.

**Verifica**: build di prima e di dopo misurate a turno con lo stesso server
riavviato (JS scaricato, non compresso): home 1601 → 1580 KB, cerca 1308 →
1287, Oggi del professionista 1543 → 1522, Le mie richieste 2029 → 2008;
pagina Admin uguale. Nessun errore nella console su home, cerca, Oggi, Agenda,
Messaggi, accesso e Admin. Client Admin provato contro l'API locale (403 a un
non amministratore, come prima). tsc ed eslint puliti, test del client 9/9.
