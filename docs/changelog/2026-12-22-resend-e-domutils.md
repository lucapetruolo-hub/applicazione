# Resend 6 e domutils 4: le PR tornano a passare osv-scanner

**Richiesta**: il 22/12/2026, dalle 18:50 UTC, osv-scanner blocca ogni PR per
cinque avvisi su `domutils` 3.2.2 (GHSA-42h4-gpjh-8xhf, GHSA-5pwf-qwq7-cwxj,
GHSA-f3vc-4w2g-4762, GHSA-pvqx-4ghw-x6gp, GHSA-qx47-vpjg-465w): lentezza e
blocchi con HTML costruito apposta. Corretti solo dalla 4.1.0, nessuna
correzione per la 3.

**Decisione**: aggiornare chi la porta, nessuna eccezione in `osv-scanner.toml`.

- `resend` da 4.8.0 a 6.45.0 (API): la 6 non porta più `@react-email/render`
  e `html-to-text`, che non usavamo (l'HTML e il testo delle email li
  scriviamo noi). Con loro escono `domutils`, `htmlparser2` e `deepmerge`
  dall'API: 9 librerie in meno nel lockfile (da 1.586 a 1.577).
- `css-select` 7.0.0 al posto della 5 con un override: la porta
  `react-native-svg`, che anche nell'ultima versione chiede la 5, solo nella
  parte `react-native-svg/css` che né il sito né l'app usano.
- L'eccezione su `deepmerge` resta (la usano strumenti di sviluppo), ma il
  motivo non cita più le email: l'API non la usa più.

**Trovato nel frattempo**: con una chiave sbagliata Resend risponde
`validation_error` con stato 401, non `invalid_api_Key`. L'avviso "Resend non
manda le email" quindi non partiva. Ora `resendProblemAlert` guarda anche lo
stato 401. Il 403 da solo non avvisa: è anche la risposta a un indirizzo non
ammesso finché manca il dominio.

**Verifica**: osv-scanner 2.0.2 in locale "No issues found";
`email-invio.test.ts` controlla cosa parte verso Resend (testo, intestazioni,
allegati .ics e PDF), con esito uguale sulla 4.8.0 e sulla 6.45.0; API avviata
con Node 26.15.0 e chiamata vera a Resend con una chiave finta (rifiutata, senza
eccezioni); `inlineStyles` di `react-native-svg/css` provata con `css-select` 7.
Non provato: un invio vero con la chiave di produzione.
