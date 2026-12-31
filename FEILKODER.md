# Feilkoder i TizenTube Tor

TVen viser ett tall, for eksempel «Feil 1224»: de tre første sifrene er utgaven (1.22), resten er feilen (4).

| Kode | Betyr |
|---|---|
| 1 | TV-tjenesten svarer ikke. Slå TVen helt av og på (tjenesten på selve TVen) |
| 2 | Fant ikke PC-en («Koble til TV» er ikke kjørt eller vinduet er lukket) |
| 3 | PC-en svarer ikke (av, sover eller ny adresse) |
| 4 | PC-en avviste koden |
| 5 | PC-en svarte med en annen feil |
| 6 | Modellen på PC-en ga et ugyldig svar |
| 7 | Synk: mistet den andre TVen |
| 8 | Synk: fant ikke den andre TVen |
| 9 | Synk: TVen støtter ikke direkte kobling |
| 10 | Synk: den andre TVen er også leder (brukes ikke etter 1.31) |
| 11 | Synk: virker ikke akkurat nå (annen feil, f.eks. reléet) |
| 12 | TV-hjelpeprogrammet er en gammel utgave (svarer 404) |
| 19 | Ukjent feil |

Under tallet viser TVen detaljer: hvilket program og hvilken adresse den prøvde, og hva som kom tilbake.

LG-utgaven (mappen `webos/`) bruker de samme kodene. Der er «TV-hjelpeprogrammet» tjenesten i LG-appen.

## Regel for nye funksjoner
Alle nye TV-funksjoner melder feil gjennom `mods/features/torFeil.js` (`meld(tittel, kode, detalj)`, alltid med detalj). Ny feil får nytt nummer her og i koden. Et nummer gjenbrukes eller endrer aldri betydning. Øk det midterste tallet i versjonen i `package.json` ved hver utgave.

## Ved hver utgave: nye filnavn
jsDelivr holder på gamle kopier, også etter tømming. Etter bygging: kopier `dist/userScript.js` til `dist/userScript-<utgave>.js`, lag `dist/service-<utgave>.js` med `node service/pakk.cjs` (legger på rapporten på port 8086), og pek `main` og `serviceFile` i `package.json` på dem. Tøm jsDelivr for `package.json` (spør Tor først), og sjekk at de nye filene kommer ut med riktig utgave før TVen startes på nytt.
