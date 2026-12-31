// Tor: the same video at the same place on two TVs. Either TV can pick, pause, seek, restart and stop.
import { configRead, configWrite } from "../config.js";
import resolveCommand from "../resolveCommand.js";
import { showToast } from "../ui/ytUI.js";
import { createPeer } from "./torSyncLogic.js";
import { connect } from "./torSyncLink.js";
import { meld } from "./torFeil.js";

const RELAY = 'https://oqdjxiokzjepznvhbvkn.supabase.co/functions/v1/tv-synk';
let changedRate = false;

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

// Runs until the connection drops or sync is turned off. Costs no relay calls.
async function run(link) {
    const peer = createPeer(Math.random().toString(36).slice(2, 10));
    let heardAt = Date.now();
    let closed = false;
    link.channel.onclose = () => { closed = true; };
    link.channel.onmessage = (e) => {
        heardAt = Date.now();
        const now = Date.now();
        const me = own();
        peer.observe(now, me); // our own latest press must count before the other TV's message
        if (me.hidden) return;
        const action = peer.receive(now, JSON.parse(e.data), me);
        if (action.type === 'none') return;
        act(action, me);
        peer.applied(now, own());
    };
    let sentAt = 0;
    let version = '';
    while (!closed && mode() === 'on' && Date.now() - heardAt < 10000) {
        const me = own();
        peer.observe(Date.now(), me);
        const state = peer.state();
        const latest = state.n + state.by;
        // Send at once when something happened, else twice a second.
        if (link.channel.readyState === 'open' && (latest !== version || Date.now() - sentAt >= 500)) {
            version = latest;
            sentAt = Date.now();
            link.channel.send(JSON.stringify(peer.message(me)));
        }
        await sleep(200);
    }
    link.close();
    const video = document.querySelector('video');
    if (changedRate && video) { video.playbackRate = 1; changedRate = false; }
}

async function main() {
    const saved = configRead('torSync');
    if (saved === 'leader' || saved === 'follow') configWrite('torSync', 'on');
    let givenUp = false; // stop asking the relay until a new video is opened or the setting is changed
    let watched = null;
    let told = false;
    let failures = 0;
    for (;;) {
        const videoId = own().videoId;
        if (videoId && videoId !== watched) givenUp = false;
        if (videoId) watched = videoId;
        if (mode() === 'off') { givenUp = false; told = false; }
        if (mode() === 'off' || givenUp) {
            await sleep(1000);
            continue;
        }
        try {
            const link = await connect(RELAY, () => mode() === 'on');
            if (link) {
                failures = 0;
                told = false;
                showToast('Synk', 'Koblet til den andre TVen');
                await run(link);
                if (mode() === 'on') meld('Synk', 7);
            } else if (mode() === 'on') {
                givenUp = true;
                if (!told) { told = true; meld('Synk', 8); }
            }
        } catch (e) {
            console.warn('[TorSync]', e);
            meld('Synk', e.kode || 11, e.detalj || `${e.name}: ${String(e.message).slice(0, 120)}`);
            if (++failures >= 3) { givenUp = true; failures = 0; }
        }
        await sleep(3000);
    }
}

main();
