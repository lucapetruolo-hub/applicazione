# Quartiere sulle schede senza il prefisso amministrativo (22/12/2026)

**Richiesta (Luca, 22/12/2026, foto da telefono):** dopo la ricerca su Roma la
scheda diceva "Quartiere XXXIII Lido di Ostia Ponente · a 24 km dal centro di
Roma". "È giusto così?"

**Decisione:** no. Google per Ostia dà come `neighborhood` il nome ufficiale
con il numero del quartiere davanti. `cleanCityAreaName`
(`apps/api/src/geocoding/city-area.service.ts`) toglie "Quartiere/Zona/
Municipio/… + numero" (cifre o numeri romani MAIUSCOLI, così "Quartiere Il
Borgo" resta) e lascia "Lido di Ostia Ponente". Si usa al salvataggio e anche
quando si mostrano i nomi già salvati, così i profili già fatti si correggono
senza chiedere di nuovo a Google e senza migrazione.

**Verifica:** prove in `city-area.service.test.ts` con la risposta vera di
Google; prova alla cieca con due lettori nuovi (cliente e muratore): entrambi
capiscono che è la zona e non l'indirizzo. Il dubbio "24 km sembrano tanti"
riguarda la scelta già presa di tenere "dal centro di <città>" (20/12), non
questa modifica.

**Miglioria provata e NON fatta (Luca 22/12 "Effettua miglioria"):** togliere i
km con il quartiere ("Lido di Ostia Ponente (Roma)"). Alla prova alla cieca due
lettori nuovi (cliente e muratore) hanno preso la scheda senza km per un errore
o un profilo incompleto, e il cliente la metteva in fondo perché le altre
schede dicevano "a 3 km". Va peggio di prima, quindi i km restano: "Lido di
Ostia Ponente · a 24 km dal centro di Roma".
