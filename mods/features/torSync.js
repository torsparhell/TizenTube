// Tor: show the same video at the same place on two TVs.
import { configRead } from "../config.js";
import resolveCommand from "../resolveCommand.js";
import { showToast } from "../ui/ytUI.js";
import { decide } from "./torSyncLogic.js";

const RELAY = 'https://oqdjxiokzjepznvhbvkn.supabase.co/functions/v1/tv-synk';
let openedAt = 0;
let seekedAt = 0;
let changedRate = false;
let failures = 0;
let warned = false;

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

async function tick() {
    const mode = configRead('torSync');
    // Ask less often when nothing is playing, to spare the Supabase quota.
    let wait = 4000;
    if (mode && mode !== 'off') {
        try {
            if (mode === 'leader') {
                const me = own();
                if (me.videoId && me.video) {
                    if (!me.video.paused) wait = 1000;
                    const sent = await fetch(`${RELAY}?v=${me.videoId}&t=${me.time}&p=${me.video.paused ? 1 : 0}&n=${Date.now()}`);
                    if (!sent.ok) throw new Error(`feil ${sent.status}`);
                }
            } else {
                const started = Date.now();
                const reply = await fetch(`${RELAY}?n=${started}`);
                const leader = await reply.json();
                if (leader.error) throw new Error(leader.error);
                follow(leader, (Date.now() - started) / 2);
                if (leader.videoId && leader.age < 5000 && !leader.paused) wait = 1000;
            }
            failures = 0;
            warned = false;
        } catch (e) {
            console.warn('[TorSync]', e);
            if (++failures >= 5 && !warned) {
                warned = true;
                showToast('Synk', `Får ikke kontakt: ${e.message}`);
            }
        }
    }
    setTimeout(tick, wait);
}

tick();
