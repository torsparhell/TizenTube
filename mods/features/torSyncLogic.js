// Tor: two-way sync. Neither TV is in charge. Whoever last did something (new video, pause,
// seek, restart, stop) sets the shared state, and both TVs follow it. The TV that did it
// is also the clock the other one adjusts to, until someone does something else.
const LOAD_LIMIT = 15000; // how long a video may take to open
const QUIET = 4000;       // after opening for the other TV: our own jumps are not a user action
const GONE = 1500;        // off the watch page this long = stopped
const DRIFT_SEEK_GAP = 5000;
const FAR_GAP = 1500;     // far off (e.g. YouTube resumed at an old position): fix it sooner

export function createPeer(id) {
    let state = { n: 0, by: '', videoId: null, paused: false };
    let prev = null, first = true, pending = null, played = false, reached = false;
    let goneSince = 0, quietUntil = 0, driftSeekAt = 0, changedRate = false;
    let lead = 0, measure = false; // a slow TV lands behind after a seek: aim that much ahead

    const publish = (videoId, paused) => { state = { n: state.n + 1, by: id, videoId, paused }; };
    const remember = (now, s) => { prev = { videoId: s.videoId, time: s.time, paused: s.paused, at: now }; };

    function arrived(now, s) {
        pending = null; reached = !!s.videoId; played = false; quietUntil = now + QUIET;
    }

    // Look at our own player. Anything that changed here was done on this TV.
    function observe(now, s) {
        if (s.hidden) { prev = null; goneSince = 0; return; }
        if (pending) {
            if (pending.videoId === s.videoId) { arrived(now, s); remember(now, s); return; }
            const elsewhere = s.videoId && s.videoId !== pending.from;
            if (!elsewhere && now < pending.until) return;
            pending = null;
            if (elsewhere) { publish(s.videoId, false); reached = true; played = false; }
            remember(now, s);
            return;
        }
        if (first) {
            first = false;
            if (s.videoId) { publish(s.videoId, s.paused); reached = true; played = true; }
            remember(now, s);
            return;
        }
        if (!prev) { remember(now, s); return; }
        if (!s.videoId) {
            if (reached && state.videoId) {
                if (!goneSince) goneSince = now;
                else if (now - goneSince >= GONE) { publish(null, false); reached = false; played = false; goneSince = 0; }
            }
            remember(now, s);
            return;
        }
        goneSince = 0;
        if (s.videoId !== prev.videoId) {
            // Coming back to the shared video, or picking a new one.
            if (s.videoId !== state.videoId || !reached) publish(s.videoId, false);
            reached = true; played = !s.paused; quietUntil = 0;
            remember(now, s);
            return;
        }
        if (s.videoId === state.videoId) {
            const atEnd = s.ended || (s.duration > 0 && s.time > s.duration - 2);
            const delta = s.time - prev.time;
            const jumped = delta < -1.5 || delta > (now - prev.at) / 1000 * 1.1 + 1.5;
            if (played && jumped && now >= quietUntil) publish(s.videoId, s.paused);
            else if (played && s.paused !== prev.paused && s.paused !== state.paused && !atEnd) publish(s.videoId, s.paused);
        }
        if (!s.paused) played = true;
        remember(now, s);
    }

    function message(s) {
        return {
            v: 2, from: id, n: state.n, by: state.by, videoId: state.videoId, paused: state.paused,
            time: s.videoId && s.videoId === state.videoId ? s.time : null
        };
    }

    const newer = (m) => m.n > state.n || (m.n === state.n && m.by > state.by);

    function open(now, s) {
        pending = { videoId: state.videoId, from: s.videoId, until: now + LOAD_LIMIT };
        return { type: state.videoId ? 'open' : 'stop', videoId: state.videoId };
    }

    // Call observe() first, then this. Returns what to do with our player.
    function receive(now, m, s) {
        if (!m || m.v !== 2) return { type: 'none' };
        if (newer(m)) {
            const sameVideo = m.videoId === state.videoId;
            state = { n: m.n, by: m.by, videoId: m.videoId, paused: m.paused };
            goneSince = 0;
            if (pending && pending.videoId === state.videoId) return { type: 'none' };
            pending = null;
            if (!sameVideo) reached = false;
            if (state.videoId !== s.videoId) { reached = false; return open(now, s); }
            reached = !!state.videoId;
            if (!state.videoId) return { type: 'none' };
            const seek = m.time !== null && Math.abs(m.time - s.time) > 0.7;
            if (seek) { driftSeekAt = now; measure = !state.paused; }
            return { type: 'set', paused: state.paused, seekTo: seek ? m.time + (state.paused ? 0 : lead) : null, rate: 1 };
        }
        // Same state: adjust to the TV that made it.
        if (m.n !== state.n || m.by !== state.by || m.from !== state.by || pending || !state.videoId) return { type: 'none' };
        if (s.videoId !== state.videoId) return reached || m.time === null ? { type: 'none' } : open(now, s);
        if (m.time === null) return { type: 'none' };
        const diff = m.time - s.time;
        const off = Math.abs(diff);
        let seekTo = null;
        if (measure && now - driftSeekAt >= 2500) { // what was left over after the last seek
            measure = false;
            if (off < 4) {
                const better = Math.max(0, Math.min(3, lead + diff));
                if (off > 0.7 && Math.abs(better - lead) > 0.3) driftSeekAt = 0; // try again right away
                lead = better;
            }
        }
        if (off > 0.7 && now - driftSeekAt >= (off > 5 ? FAR_GAP : DRIFT_SEEK_GAP)) {
            driftSeekAt = now;
            seekTo = m.time + (state.paused ? 0 : lead);
            measure = !state.paused;
        }
        const rate = seekTo !== null || state.paused || Math.abs(diff) < 0.15 || Math.abs(diff) > 0.7 ? 1 : diff > 0 ? 1.05 : 0.95;
        const set = { type: 'set', paused: state.paused, seekTo, rate };
        if (rate !== 1) changedRate = true;
        return set;
    }

    // Call after acting, so that our own change is not mistaken for the user's.
    function applied(now, s) {
        if (!pending) remember(now, s);
    }

    return { observe, receive, message, applied, state: () => state };
}
