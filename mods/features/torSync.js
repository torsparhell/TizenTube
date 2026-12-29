// Tor: show the same video at the same place on two TVs.
import { configRead } from "../config.js";
import resolveCommand from "../resolveCommand.js";
import { showToast } from "../ui/ytUI.js";
import { decide } from "./torSyncLogic.js";
import { connect } from "./torSyncLink.js";

const RELAY = 'https://oqdjxiokzjepznvhbvkn.supabase.co/functions/v1/tv-synk';
let openedAt = 0;
let seekedAt = 0;
let changedRate = false;

function own() {
    const player = document.querySelector('.html5-video-player');
    const video = document.querySelector('video');
    const onWatch = location.hash.indexOf('/watch') !== -1;
    const videoId = onWatch ? player?.getVideoData?.()?.video_id : null;
    return { video, videoId, time: video ? video.currentTime : 0 };
}

function follow(leader, delayMs) {
    const me = own();
    const action = decide(leader, me, delayMs);
    if (action.type === 'open') {
        if (!/^[\w-]{11}$/.test(action.videoId)) return;
        if (Date.now() - openedAt < 8000) return;
        openedAt = Date.now();
        resolveCommand({ watchEndpoint: { videoId: action.videoId } });
    } else if (action.type === 'follow' && me.video) {
        if (action.paused && !me.video.paused) me.video.pause();
        if (!action.paused && me.video.paused) me.video.play();
        if (action.seekTo !== null && Date.now() - seekedAt > 3000) {
            seekedAt = Date.now();
            me.video.currentTime = action.seekTo;
        }
        if (action.rate !== 1 || changedRate) {
            me.video.playbackRate = action.rate;
            changedRate = action.rate !== 1;
        }
    }
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const mode = () => configRead('torSync') || 'off';
const roleOf = (value) => value === 'off' ? null : value === 'leader' ? 'leader' : 'follower';

// Runs until the connection drops or the setting is changed. Costs no relay calls.
async function run(link, startMode) {
    let heardAt = Date.now();
    let closed = false;
    link.channel.onclose = () => { closed = true; };
    link.channel.onmessage = (e) => {
        heardAt = Date.now();
        const message = JSON.parse(e.data);
        if (roleOf(startMode) === 'follower' && message.videoId) follow(Object.assign({ age: 0 }, message), 0);
    };
    while (!closed && mode() === startMode && Date.now() - heardAt < 10000) {
        const me = roleOf(startMode) === 'leader' ? own() : {};
        if (link.channel.readyState === 'open') {
            link.channel.send(JSON.stringify(me.videoId && me.video
                ? { videoId: me.videoId, time: me.video.currentTime, paused: me.video.paused } : {}));
        }
        await sleep(500);
    }
    link.close();
    const video = document.querySelector('video');
    if (changedRate && video) { video.playbackRate = 1; changedRate = false; }
}

async function main() {
    let givenUpFor = null; // stop asking the relay until the setting is changed or the app restarts
    let failures = 0;
    for (;;) {
        const current = mode();
        if (current === 'off' || current === givenUpFor) {
            if (current === 'off') givenUpFor = null;
            await sleep(1000);
            continue;
        }
        givenUpFor = null;
        try {
            const link = await connect(roleOf(current), RELAY, () => mode() === current);
            if (link) {
                failures = 0;
                showToast('Synk', 'Koblet til den andre TVen');
                await run(link, current);
                if (mode() === current) showToast('Synk', 'Mistet den andre TVen, prøver igjen');
            } else if (mode() === current) {
                givenUpFor = current;
                showToast('Synk', 'Fant ikke den andre TVen. Slå synk av og på for å prøve igjen');
            }
        } catch (e) {
            console.warn('[TorSync]', e);
            showToast('Synk', e.message);
            if (++failures >= 3) { givenUpFor = current; failures = 0; }
        }
        await sleep(3000);
    }
}

main();
