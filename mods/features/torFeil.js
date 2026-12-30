// Tor: faste feilkoder. Alle egne funksjoner melder feil herfra, så «TV 1.21 · feil 4» sier både
// hva som skjedde og hvilken versjon TVen har. Koder gjenbrukes aldri. Lista står også i FEILKODER.md.
import { version } from "../../package.json";
import { showToast } from "../ui/ytUI.js";

export const VERSJON = version.replace(/\.0$/, '');

export const KODER = {
    1: 'TV-tjenesten svarer ikke. Slå TVen helt av og på',
    2: 'Fant ikke PC-en. Kjør «Koble til TV» på den',
    3: 'PC-en svarer ikke',
    4: 'PC-en avviste koden. Kjør «Koble til TV» på den',
    5: 'PC-en svarte med en feil',
    6: 'Modellen på PC-en ga et ugyldig svar',
    7: 'Mistet den andre TVen, prøver igjen',
    8: 'Fant ikke den andre TVen',
    9: 'TVen støtter ikke direkte kobling',
    10: 'Den andre TVen er også leder',
    11: 'Synk virker ikke akkurat nå',
    99: 'Ukjent feil'
};

export function TorFeil(kode) {
    const feil = new Error(KODER[kode]);
    feil.kode = kode;
    return feil;
}

export function sisteFeil() {
    try { return JSON.parse(localStorage.getItem('torFeil')); } catch (e) { return null; }
}

export function meld(tittel, kode) {
    if (!KODER[kode]) kode = 99;
    try { localStorage.setItem('torFeil', JSON.stringify({ kode, versjon: VERSJON, tid: Date.now() })); } catch (e) { /* husker den ikke */ }
    showToast(`TV ${VERSJON} · feil ${kode}`, `${tittel}: ${KODER[kode]}`);
}
