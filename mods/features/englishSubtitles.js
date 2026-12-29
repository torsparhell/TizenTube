// Tor: always start a video with English subtitles.
// Order: the creator's own English track, else (spoken English) the automatic
// English track, else another track auto-translated to English.
import { configRead } from "../config.js";

const ENGLISH = { languageCode: 'en', languageName: 'English' };
const isEnglish = (track) => /^en(-|$)/.test(track.languageCode || '');
const isAutomatic = (track) => track.kind === 'asr';

export function pickEnglishTrack(tracks) {
    const own = tracks.filter(t => !isAutomatic(t));
    const automatic = tracks.filter(isAutomatic);
    const direct = own.find(isEnglish) || automatic.find(isEnglish);
    if (direct) return direct;

    const source = own.find(t => t.is_translateable !== false) || automatic[0];
    return source ? { ...source, translationLanguage: ENGLISH } : null;
}

let player = null;
let lastVideoId = null;
let timer = null;

function apply(videoId, attempt) {
    if (!configRead('enableEnglishSubtitles') || player.getVideoData()?.video_id !== videoId) return;

    let tracks = [];
    try {
        player.loadModule('captions');
        tracks = player.getOption('captions', 'tracklist', { includeAsr: true }) || [];
    } catch (e) {
        console.warn('[EnglishSubtitles] tracklist failed:', e);
    }

    const track = pickEnglishTrack(tracks);
    if (track) {
        player.setOption('captions', 'track', track);
    } else if (attempt < 20) {
        // The track list often arrives a little after playback starts.
        timer = setTimeout(() => apply(videoId, attempt + 1), 500);
    }
}

function onStateChange() {
    const videoId = player.getVideoData?.()?.video_id;
    if (!videoId || videoId === lastVideoId || !player.getPlayerStateObject?.()?.isPlaying) return;
    // Once per video, so turning subtitles off by hand is respected.
    lastVideoId = videoId;
    clearTimeout(timer);
    apply(videoId, 0);
}

function attach() {
    player = document.querySelector('.html5-video-player');
    if (!player) return setTimeout(attach, 100);
    player.addEventListener('onStateChange', onStateChange);
    onStateChange();
}

attach();
