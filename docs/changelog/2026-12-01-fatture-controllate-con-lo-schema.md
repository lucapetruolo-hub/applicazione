# Fatture elettroniche controllate con lo schema ufficiale dell'Agenzia

**Richiesta** (Luca, 01/12/2026, thread "Emettere fatture elettroniche ai
professionisti"): controllare che le nostre fatture rispettino le regole
della fatturazione elettronica (XML FatturaPA, invio via SdI, scarti,
contenuti). Il controllo punto per punto ha dato tutto in regola; Luca ha
detto sì alle due migliorie proposte.

**Decisioni**
- **Prova con lo schema ufficiale**: `apps/api/src/accounting/fatturapa-schema.test.ts`
  costruisce le nostre fatture come le fa il sito e le passa a `xmllint` con
  lo schema ordinario FatturaPA 1.2.4 dell'Agenzia, scaricato il 01/12/2026
  da fatturapa.gov.it (`fatturapa-xsd/Schema_VFPR12_v1.2.4.xsd`, con accanto
  lo schema della firma del W3C che importa, così niente rete durante la
  prova). Casi: TD24 delle trattenute con più righe e un rimborso, TD04
  collegata alla PEC per una società con caratteri speciali, TD01
  dell'abbonamento con codice destinatario e riga di sconto. Una prima prova
  controlla che lo schema scarti davvero un file sbagliato. In CI un passo
  installa `xmllint` se manca.
- **Prima fattura vera**: punto 14 della checklist di lancio, controllare
  l'esito e il campo del trasmittente (`IdTrasmittente`), che in produzione
  Openapi potrebbe volere diverso dalla sandbox.

**Verifica**: le 4 prove passano; cambiando `TipoDocumento` in un valore che
non esiste la prova fallisce con l'errore di xmllint.
