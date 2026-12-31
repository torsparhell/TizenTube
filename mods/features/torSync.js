// Tor: the same video at the same place on two TVs. Either TV can pick, pause, seek, restart and
// stop. An LG TV can tag along: it only follows one of them.
import { configRead, configWrite } from "../config.js";
import resolveCommand from "../resolveCommand.js";
import { showToast } from "../ui/ytUI.js";
import { createPeer, createFollower, createStreak } from "./torSyncLogic.js";
import { connect, follow, host } from "./torSyncLink.js";
import { meld } from "./torFeil.js";

const RELAY = 'https://oqdjxiokzjepznvhbvkn.supabase.co/functions/v1/tv-synk';
const IS_FOLLOWER = /Web0S|webOS\.TV/.test(navigator.userAgent);
const TELL_AFTER = 5 * 60000; // then say once that the other TV is missing (we keep looking)
let changedRate = false;
const streak = createStreak();
let forcedUntil = 0; // "sync again" pressed while not connected: we decide when we are
let forces = 0;
let pressed = null; // what "sync again" does on the live connection
let followerPressed = null;

const onWatch = () => location.hash.indexOf('/watch') !== -1;

function own() {
    const player = document.querySelector('.html5-video-player');
    const video = document.querySelector('video');
    const videoId = onWatch() && video ? player?.getVideoData?.()?.video_id || null : null;
    return {
        video, videoId, time: video ? video.currentTime : 0, paused: video ? video.paused : true,
        ended: video ? video.ended : false, duration: video ? video.duration || 0 : 0,
        hidden: document.visibilityState === 'hidden'
    };
}

function play(video) {
    const promise = video.play();
    if (promise && promise.catch) promise.catch(e => console.warn('[TorSync]', e));
}

function act(action, me) {
    if (action.type === 'open') {
        if (/^[\w-]{11}$/.test(action.videoId)) resolveCommand({ watchEndpoint: { videoId: action.videoId } });
    } else if (action.type === 'stop') {
        if (!onWatch()) return;
        if (me.video) me.video.pause();
        resolveCommand({ signalAction: { signal: 'HISTORY_BACK' } });
        setTimeout(() => { if (onWatch()) location.hash = '#/'; }, 1500);
    } else if (action.type === 'set' && me.video) {
        if (action.seekTo !== null) me.video.currentTime = action.seekTo;
        if (action.paused && !me.video.paused) me.video.pause();
        if (!action.paused && me.video.paused && !me.video.ended) play(me.video);
        if (action.rate !== 1 || changedRate) {
            me.video.playbackRate = action.rate;
            changedRate = action.rate !== 1;
        }
    }
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const mode = () => {
    const value = configRead('torSync');
    return !value || value === 'off' ? 'off' : 'on';
};

const seniority = (now) => now < forcedUntil ? 1e15 : streak.run(now);

function apply(action) {
    if (action.type === 'none') return false;
    act(action, own());
    return true;
}

// Keeps a connection alive: sends what `outgoing` gives and hands messages to `incoming`.
// Returns when it drops or sync is turned off. Costs no relay calls.
async function pump(link, incoming, outgoing) {
    let heardAt = Date.now();
    let closed = false;
    link.channel.onclose = () => { closed = true; };
    link.channel.onmessage = (e) => {
        heardAt = Date.now();
        incoming(Date.now(), JSON.parse(e.data));
    };
    let sentAt = 0;
    let version = '';
    while (!closed && mode() === 'on' && Date.now() - heardAt < 10000) {
        const next = outgoing(Date.now());
        // Send at once when something happened, else twice a second.
        if (link.channel.readyState === 'open' && (next.key !== version || Date.now() - sentAt >= 500)) {
            version = next.key;
            sentAt = Date.now();
            link.channel.send(JSON.stringify(next.message));
        }
        await sleep(200);
    }
    link.close();
}

function restoreRate() {
    const video = document.querySelector('video');
    if (changedRate && video) { video.playbackRate = 1; changedRate = false; }
}

// The connection between the two equal TVs.
async function runPair(link) {
    const peer = createPeer(Math.random().toString(36).slice(2, 10));
    pressed = () => peer.force(Date.now(), own());
    await pump(link, (now, m) => {
        const me = own();
        peer.observe(now, me); // our own latest press must count before the other TV's message
        if (me.hidden) return;
        if (apply(peer.receive(now, m, me, seniority(now)))) peer.applied(now, own());
    }, (now) => {
        const me = own();
        peer.observe(now, me);
        const state = peer.state();
        return { key: state.n + state.by, message: peer.message(me, seniority(now)) };
    });
    pressed = null;
    restoreRate();
}

// Samsung side of the connection to a following TV: just tell it what our player does.
async function runHost(link) {
    await pump(link, () => {}, () => {
        const me = own();
        const message = { v: 3, host: true, videoId: me.videoId, paused: me.paused, time: me.time, f: forces };
        return { key: [me.videoId, me.paused, forces].join(), message };
    });
}

async function runFollower(link) {
    const follower = createFollower();
    followerPressed = () => follower.force();
    await pump(link, (now, m) => apply(follower.receive(now, m, own())),
        () => ({ key: '', message: { v: 3 } }));
    followerPressed = null;
    restoreRate();
}

// Find the other TV, run the connection, and start over. Never gives up.
async function keepLinked(find, run, name, quiet) {
    let missingSince = Date.now();
    let told = false;
    let failures = 0;
    for (;;) {
        if (mode() === 'off') {
            missingSince = Date.now();
            told = false;
            await sleep(1000);
            continue;
        }
        // One message per absence, and none at all from the side that just listens for the LG.
        const tell = (code, detail) => {
            if (quiet || told) return;
            told = true;
            meld('Synk', code, detail);
        };
        const nag = setTimeout(() => tell(8), Math.max(0, missingSince + TELL_AFTER - Date.now()));
        try {
            const link = await find(RELAY, () => mode() === 'on');
            clearTimeout(nag);
            if (link) {
                failures = 0;
                told = false;
                showToast('Synk', name);
                await run(link);
                missingSince = Date.now();
                if (mode() === 'on') tell(7);
                told = false;
            }
        } catch (e) {
            clearTimeout(nag);
            console.warn('[TorSync]', e);
            if (e.network) streak.reset();
            if (e.kode === 9) { tell(9); return; }
            if (++failures === 3) tell(e.kode || 11, e.detalj || `${e.name}: ${String(e.message).slice(0, 120)}`);
        }
        await sleep(Math.min(3000 * (failures + 1), 15000));
    }
}

function resync() {
    if (mode() !== 'on') return showToast('Synk', 'Slå på synk først');
    if (followerPressed) { followerPressed(); return showToast('Synk', 'Synker på nytt'); }
    if (IS_FOLLOWER) return showToast('Synk', 'Leter etter den andre TVen');
    if (!own().videoId) return showToast('Synk', 'Start en video først');
    forces++;
    if (pressed && pressed()) return showToast('Synk', 'Den andre TVen følger denne');
    forcedUntil = Date.now() + 120000;
    showToast('Synk', 'Kobler til. Denne TVen bestemmer');
}

function main() {
    const saved = configRead('torSync');
    if (saved === 'leader' || saved === 'follow') configWrite('torSync', 'on');
    setInterval(() => streak.tick(Date.now(), own(), navigator.onLine !== false), 1000);
    window.addEventListener('tor-resync', resync);
    if (IS_FOLLOWER) keepLinked(follow, runFollower, 'Følger den andre TVen');
    else {
        keepLinked(connect, runPair, 'Koblet til den andre TVen');
        keepLinked(host, runHost, 'LG-TVen følger med', true);
    }
}

main();
