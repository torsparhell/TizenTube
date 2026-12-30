# Feilkoder i TizenTube Tor

TVen viser ett tall, for eksempel «Feil 24». Tallet sier både hva feilen er og hvilken utgave TVen har: hver utgave har sin egen blokk på 20 numre.

| Utgave | Numre | Feilen = nummeret minus |
|---|---|---|
| 1.21 | 1–19 | 0 |
| 1.22 | 21–39 | 20 |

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
| 10 | Synk: den andre TVen er også leder |
| 11 | Synk: virker ikke akkurat nå (annen feil, f.eks. reléet) |
| 19 | Ukjent feil |

## Regel for nye funksjoner
Alle nye TV-funksjoner melder feil gjennom `mods/features/torFeil.js` (`meld(tittel, kode)`). Ny feiltype får nytt nummer 12–18 her og i koden. Hver utgave: øk versjonen i `package.json` (midterste tallet), legg den bakerst i `UTGAVER` og i tabellen. Bygget stopper ellers. Går blokken full, gjøres blokkene større fra neste utgave.
