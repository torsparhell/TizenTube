# Feilkoder i TizenTube Tor

TVen viser alltid versjon og kode sammen, for eksempel «TV 1.21 · feil 4». Versjonen og siste feil står også øverst i TizenTube-innstillingene.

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
| 99 | Ukjent feil |

## Regel for nye funksjoner
Alle nye TV-funksjoner melder feil gjennom `mods/features/torFeil.js` (`meld(tittel, kode)`). Ny feil får nytt nummer her og i koden. Et nummer gjenbrukes eller endrer aldri betydning. Øk versjonen i `package.json` ved hver utgave.
