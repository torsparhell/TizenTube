// Tor: LG (webOS). Appen på TVen snakker med sitt eget lille hjelpeprogram (webos/service) gjennom
// TVens interne meldingsvei (PalmServiceBridge). Hjelpeprogrammet snakker videre med PC-en.
import { TorFeil } from '../features/torFeil.js';

const SERVICE = 'luna://com.tor.tizentube.service/';
const WAIT = { finn: 30000, retting: 250000, slipp: 20000, ip: 8000 };
const active = []; // holdes her så en ventende forespørsel ikke ryddes bort

function luna(method, params) {
    return new Promise((ok, no) => {
        if (typeof window.PalmServiceBridge !== 'function') return no(new Error('TVen har ingen PalmServiceBridge'));
        const bridge = new window.PalmServiceBridge();
        const done = () => { clearTimeout(timer); active.splice(active.indexOf(bridge), 1); };
        const timer = setTimeout(() => { done(); bridge.cancel?.(); no(new Error(`ingen svar fra ${method} på ${WAIT[method] / 1000} s`)); }, WAIT[method]);
        bridge.onservicecallback = (text) => {
            done();
            let answer;
            try { answer = JSON.parse(text); } catch (e) { return no(new Error('uforståelig svar: ' + String(text).slice(0, 100))); }
            if (!answer || answer.returnValue === false) return no(new Error(`${answer?.errorCode ?? ''} ${answer?.errorText ?? 'avvist'}`.trim()));
            ok(answer);
        };
        active.push(bridge);
        try { bridge.call(SERVICE + method, JSON.stringify(params)); } catch (e) { done(); no(e); }
    });
}

// Brukes av torCaptions i stedet for hjelpeprogrammet på Samsung. Samme stier og samme svar.
window.torTvTjeneste = async (path, body) => {
    const parts = path.split('?');
    const what = parts[0].replace('/tor/', '');
    const query = new URLSearchParams(parts[1] || '');
    let answer;
    try {
        answer = await luna(what, { ip: query.get('ip') || '', kode: query.get('kode') || '', body: body || '{}' });
    } catch (e) {
        throw TorFeil(1, `TV-hjelpeprogrammet på LG-TVen (${what}): ${String(e.message).slice(0, 200)}`);
    }
    const text = answer.tekst || '{}';
    return {
        status: answer.status, ok: answer.status >= 200 && answer.status < 300,
        text: () => Promise.resolve(text), json: () => Promise.resolve().then(() => JSON.parse(text))
    };
};

// TVens egen adresse tas med i synk-koblingen. Uten den virker synk likevel så lenge LG-en når Samsung-TVen.
async function findOwnAddress(tries) {
    try {
        window.torEgneIp = ((await luna('ip', {})).ip || [])[0]; // én tekst, se torSyncLink.js
    } catch (e) {
        console.warn('[TorLG]', e);
        if (tries > 1) setTimeout(() => findOwnAddress(tries - 1), 10000);
    }
}
findOwnAddress(3);
