// Tor: automatisk engelsk teksting rettes av Lokal KI på PC-en hjemme (samme regler som «Tors verktøy»).
// Teksten vises i et eget felt; uten PC, eller med annen teksting, er YouTube som før.
import { configRead } from "../config.js";
import { showToast } from "../ui/ytUI.js";
import { TorFeil, meld } from "./torFeil.js";
import { startHjelper } from "./torTjeneste.js";
import { buildCues, findCue, analyzeFix } from "./torCaptionsCore.js";
import { SYSTEM, SCHEMA, buildUserPrompt, parseJson } from "./torCaptionsPrompt.js";

// Tallet 127.0.0.1 først: eldre Samsung-nettlesere sperrer «http://localhost» fra en https-side, men ikke tallet
const SERVICE = ['http://127.0.0.1:8085', 'http://localhost:8085', 'http://127.0.0.1:8095', 'http://localhost:8095'];
const CHUNK = 40;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const S = { videoId: null, cues: [], gen: 0, ready: false };
const captured = new Map(); // video -> teksten spilleren selv hentet
const told = {};

function toast(key, text) {
    if (!told[key]) { told[key] = true; showToast('Tekstretting', text); }
}

// ---------- Fang opp tekstingen spilleren henter ----------
function keep(address, text) {
    try {
        const url = new URL(address, location.href);
        if (url.pathname !== '/api/timedtext' || url.searchParams.get('tlang') || url.searchParams.get('kind') !== 'asr') return;
        if (!/^en(-|$)/.test(url.searchParams.get('lang') || '') || !text) return;
        captured.clear();
        captured.set(url.searchParams.get('v'), text);
    } catch (e) { /* ikke en adresse */ }
}

const open = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (method, address) {
    if (String(address).indexOf('/api/timedtext') !== -1) {
        this.addEventListener('load', () => {
            try {
                if (this.responseType === 'arraybuffer') keep(address, new TextDecoder().decode(this.response));
                else keep(address, this.responseType === 'json' ? JSON.stringify(this.response) : this.responseText);
            } catch (e) { console.warn('[TorCaptions]', e); }
        });
    }
    return open.apply(this, arguments);
};

// ---------- Veien til PC-en ----------
let service = null;

// Svarer ingen, sier vi hva hver adresse gjorde: ingen lytter, sperret, eller gammelt hjelpeprogram
const frist = (p, ms) => Promise.race([p, new Promise((_, nei) => setTimeout(() => nei(new Error('ingen svar på ' + ms / 1000 + ' s')), ms))]);
const kort = (e) => String((e && (e.message || e.name)) || e).slice(0, 80);

async function diagnose(base, error) {
    const where = base.replace('http://', '');
    try {
        // «no-cors» lykkes når noe lytter, selv om nettleseren ikke får lese svaret
        await frist(fetch(base + '/tor/status', { mode: 'no-cors' }), 4000);
        return `${where}: noe lytter, men svaret stoppes (${kort(error)})`;
    } catch (e) {
        return `${where}: ingen kontakt (${kort(e)})`;
    }
}

let hjelper = null; // ett startforsøk per gang appen kjører, delt av alle som venter

async function call(path, body, igjen) {
    if (window.torTvTjeneste) return window.torTvTjeneste(path, body); // LG: se mods/webos/bro.js
    const failed = [];
    let old = null;
    for (const base of service ? [service] : SERVICE) {
        try {
            const reply = await fetch(base + path, { method: 'POST', body: body || '{}' });
            // 404 uten innhold: noe annet svarer på porten, eller et hjelpeprogram uten veien til PC-en
            if (reply.status === 404) { old = `${base.replace('http://', '')}: HTTP 404 på ${path.split('?')[0]}`; continue; }
            service = base;
            return reply;
        } catch (e) { failed.push([base, e]); }
    }
    service = null;
    if (old) throw TorFeil(12, old);
    if (!igjen) {
        if (!hjelper) hjelper = startHjelper();
        await hjelper;
        return call(path, body, true);
    }
    const lines = await Promise.all(failed.map(([base, e]) => diagnose(base, e)));
    throw TorFeil(1, 'TV-hjelpeprogrammet:\n' + lines.join('\n') + '\n\n' + await hjelper);
}

function savedPc() {
    try { return JSON.parse(localStorage.getItem('torTv')); } catch (e) { return null; }
}

async function findPc() {
    const pc = await (await call('/tor/finn')).json();
    if (!pc.kode) {
        searched = pc.lette && pc.lette.length ? `Lette fra TVen i ${pc.lette.map(n => n + 'x').join(', ')}, ingen PC svarte på port 9943` : 'TVen fant ikke noe hjemmenett å lete i';
        return null;
    }
    try { localStorage.setItem('torTv', JSON.stringify(pc)); } catch (e) { /* husker den ikke */ }
    return pc;
}

const address = (what, pc) => `/tor/${what}?ip=${encodeURIComponent(pc.ip)}&kode=${encodeURIComponent(pc.kode)}`;
let used = null;
let searched = '';

async function correct(body) {
    let pc = savedPc() || await findPc();
    if (!pc) throw TorFeil(2, searched);
    let reply = await call(address('retting', pc), body);
    if (reply.status === 504 || reply.status === 403) { // PC-en har fått ny adresse eller kode
        pc = await findPc() || pc;
        reply = await call(address('retting', pc), body);
    }
    if (!reply.ok) {
        const answer = await reply.text().then(t => t.slice(0, 120), () => '');
        throw TorFeil(reply.status === 504 ? 3 : reply.status === 403 ? 4 : 5, `PC ${pc.ip}:9943 /tv/retting: HTTP ${reply.status} ${answer}`);
    }
    used = pc;
    let answer = '';
    try { answer = (await reply.json()).tekst || ''; return parseJson(answer); } catch (e) { throw TorFeil(6, `PC ${pc.ip}: «${answer.slice(0, 100)}» (${kort(e)})`); }
}

function release() {
    if (used) call(address('slipp', used)).catch(() => {});
    used = null;
}

// ---------- Retting ----------
async function run(videoId, player, text) {
    const gen = ++S.gen;
    const cues = buildCues(text);
    if (!cues.length) return;
    S.cues = cues;
    S.ready = false;
    const details = (player.getPlayerResponse?.() || {}).videoDetails || {};
    const meta = { title: details.title, author: details.author, description: details.shortDescription, keywords: details.keywords };
    const video = document.querySelector('video');
    const current = Math.max(0, findCue(cues, (video ? video.currentTime : 0) * 1000));
    const starts = [];
    for (let a = 0; a < cues.length; a += CHUNK) starts.push(a);
    const first = Math.floor(current / CHUNK);
    let terms = [];
    try {
        for (const a of starts.slice(first).concat(starts.slice(0, first))) {
            if (gen !== S.gen) return;
            const lines = cues.slice(a, a + CHUNK).map((c, i) => ({ i: a + i, text: c.text }));
            const result = await correct(JSON.stringify({ system: SYSTEM, bruker: buildUserPrompt({ meta, lines, terms, lang: 'en' }, 600), skjema: SCHEMA }));
            if (gen !== S.gen) return;
            for (const fix of result.fixes) {
                if (fix.i >= a && fix.i < a + CHUNK && cues[fix.i] && analyzeFix(cues[fix.i].text, fix.text)) cues[fix.i].fixed = fix.text;
            }
            terms = terms.concat(result.terms.filter(t => terms.indexOf(t) === -1)).slice(-80);
            S.ready = true;
            toast('ok', 'Undertekstene rettes på PC-en');
        }
    } catch (e) {
        console.warn('[TorCaptions]', e);
        const kode = e.kode || 99;
        if (kode === 1 || !told[kode]) { told[kode] = true; meld('Tekstretting', kode, e.detalj || `${e.name}: ${kort(e)}`); }
    }
    release();
}

// ---------- Visning ----------
let box = null;
let style = null;

function show(player, text) {
    if (!style) {
        style = document.createElement('style');
        document.head.appendChild(style);
    }
    const css = text === null ? '' : '.ytp-caption-window-container{visibility:hidden!important}';
    if (style.textContent !== css) style.textContent = css;
    if (!box || box.parentNode !== player) {
        if (box) box.remove();
        box = document.createElement('div');
        box.style.cssText = 'position:absolute;left:10%;right:10%;bottom:8%;text-align:center;z-index:60;pointer-events:none;font-size:2.4vw;line-height:1.35;color:#fff';
        box.appendChild(document.createElement('span'));
        box.firstChild.style.cssText = 'background:rgba(0,0,0,.75);padding:0 .3em';
        player.appendChild(box);
    }
    box.style.display = text ? '' : 'none';
    if (box.firstChild.textContent !== (text || '')) box.firstChild.textContent = text || '';
}

// Bare når den engelske tekstingen står på, så av-knappen virker som før.
function englishOn(player) {
    const track = player.getOption?.('captions', 'track');
    return !!track && /^en(-|$)/.test(track.languageCode || '') && !track.translationLanguage;
}

async function main() {
    let startedFor = null;
    let waitingSince = 0;
    let fetched = null;
    for (;;) {
        await sleep(200);
        const player = document.querySelector('.html5-video-player');
        if (!player) continue;
        const videoId = location.hash.indexOf('/watch') !== -1 ? player.getVideoData?.()?.video_id : null;
        if (videoId !== S.videoId) {
            S.videoId = videoId;
            S.gen++;
            S.cues = [];
            S.ready = false;
            startedFor = null;
            waitingSince = Date.now();
            release();
        }
        if (!videoId || !configRead('enableTorCaptions')) {
            if (box) show(player, null);
            continue;
        }
        if (startedFor !== videoId) {
            const tracks = player.getPlayerResponse?.()?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
            // Skaperens egen engelske teksting trenger ingen retting.
            const own = tracks.some(t => t.kind !== 'asr' && /^en(-|$)/.test(t.languageCode || ''));
            const automatic = tracks.find(t => t.kind === 'asr' && /^en(-|$)/.test(t.languageCode || ''));
            if (automatic && !own && englishOn(player)) {
                if (captured.has(videoId)) {
                    startedFor = videoId;
                    run(videoId, player, captured.get(videoId));
                } else if (Date.now() - waitingSince > 5000 && fetched !== videoId) {
                    // Spilleren hentet den på en annen måte: hent den selv, én gang.
                    fetched = videoId;
                    fetch(automatic.baseUrl + '&fmt=json3').then(r => r.text()).then(text => { if (text) captured.set(videoId, text); }).catch(() => {});
                }
            }
        }
        if (S.ready && englishOn(player)) {
            const video = document.querySelector('video');
            const ms = video ? video.currentTime * 1000 : 0;
            const cue = S.cues[findCue(S.cues, ms)];
            show(player, cue && ms < cue.end ? cue.fixed || cue.text : '');
        } else if (box) {
            show(player, null);
        }
    }
}

main();
