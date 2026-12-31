// Tor: ett tall sier både utgave og feil: utgaven uten punktum, så feilnummeret.
// «Feil 1224» = TV 1.22, feil 4. Ingen liste å holde ved like; øk midterste tall ved hver utgave.
import { version } from "../../package.json";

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
    10: 'Den andre TVen er også leder', // brukes ikke etter 1.31
    11: 'Synk virker ikke akkurat nå',
    12: 'TV-hjelpeprogrammet er en gammel utgave. Slå TVen helt av og på',
    19: 'Ukjent feil'
};

export function TorFeil(kode, detalj) {
    const feil = new Error(KODER[kode]);
    feil.kode = kode;
    feil.detalj = detalj;
    return feil;
}

export function sisteFeil() {
    try { return JSON.parse(localStorage.getItem('torFeil')); } catch (e) { return null; }
}

// Egen boks: YouTubes egen melding forsvinner for fort, og tiden der kan ikke styres
const VISES_MS = 25000;
const VERSJON_MS = 6000;
let boks = null, skjul = null;
function vis(overskrift, tekst, ms = tekst.length > 500 ? 90000 : VISES_MS) {
    if (!boks) {
        boks = document.createElement('div');
        boks.style.cssText = 'position:fixed;top:6vh;right:5vw;max-width:90vw;max-height:90vh;overflow:hidden;white-space:pre-line;word-break:break-word;z-index:2147483647;background:rgba(15,15,15,.95);color:#fff;border-radius:1vw;padding:1.2vw 1.6vw;font:1.3vw/1.3 Roboto,sans-serif;pointer-events:none';
        boks.appendChild(document.createElement('div')).style.cssText = 'font-size:2.2vw;font-weight:700;margin-bottom:.4vw';
        boks.appendChild(document.createElement('div'));
    }
    boks.firstChild.textContent = overskrift;
    boks.lastChild.textContent = tekst;
    document.body.appendChild(boks);
    clearTimeout(skjul);
    skjul = setTimeout(() => boks.remove(), ms);
}

export function meld(tittel, kode, detalj) {
    if (!KODER[kode]) kode = 19;
    const nummer = version.split('.').slice(0, 2).join('') + kode;
    try { localStorage.setItem('torFeil', JSON.stringify({ kode, nummer, detalj, versjon: VERSJON, tid: Date.now() })); } catch (e) { /* husker den ikke */ }
    vis(`Feil ${nummer}`, `${tittel}: ${KODER[kode]}` + (detalj ? `\n\n${detalj}` : '') + `\n\nTizenTube Tor ${VERSJON}`);
}

// Utgaven vises når en video starter, så han ser hva TVen har
let forrige = null;
setInterval(() => {
    const id = location.hash.indexOf('/watch') !== -1 ? document.querySelector('.html5-video-player')?.getVideoData?.()?.video_id : null;
    if (id && id !== forrige) vis(`TizenTube Tor ${VERSJON}`, '', VERSJON_MS);
    forrige = id;
}, 1000);
