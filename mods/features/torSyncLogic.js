// Tor: two-way sync. While connected neither TV is in charge: whoever last did something (new
// video, pause, seek, restart, stop) sets the shared state, and both follow it. That TV is also
// the clock the other adjusts to. When they (re)connect, the TV that has been playing without
// interruption the longest decides where they continue.
const LOAD_LIMIT = 15000; // how long a video may take to open
const QUIET = 4000;       // after opening for the other TV: our own jumps are not a user action
const GONE = 1500;        // off the watch page this long = stopped
const DRIFT_SEEK_GAP = 5000;
const FAR_GAP = 1500;     // far off (e.g. YouTube resumed at an old position): fix it sooner

export function createPeer(id) {
    let state = { n: 0, by: '', videoId: null, paused: false };
    let prev = null, pending = null, played = false, reached = false;
    let goneSince = 0, quietUntil = 0, driftSeekAt = 0, changedRate = false;
    let lead = 0, measure = false; // a slow TV lands behind after a seek: aim that much ahead
    let boss = null, joined = false; // who decides at the moment of connecting
    let forced = 0; // state number made by "sync again": follow it exactly

    const publish = (videoId, paused) => { state = { n: state.n + 1, by: id, videoId, paused }; };
    const remember = (now, s) => { prev = { videoId: s.videoId, time: s.time, paused: s.paused, at: now }; };

    function arrived(now, s) {
        pending = null; reached = !!s.videoId; played = false; quietUntil = now + QUIET;
    }

    // Look at our own player. Anything that changed here was done on this TV.
    function observe(now, s) {
        if (s.hidden) { prev = null; goneSince = 0; return; }
        if (!joined) { remember(now, s); return; }
        if (pending) {
            if (pending.videoId === s.videoId) { arrived(now, s); remember(now, s); return; }
            const elsewhere = s.videoId && s.videoId !== pending.from;
            if (!elsewhere && now < pending.until) return;
            pending = null;
            if (elsewhere) { publish(s.videoId, false); reached = true; played = false; }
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

    function message(s, run) {
        return {
            v: 3, from: id, boss, run: run || 0, mine: s.videoId || null, force: forced === state.n,
            n: state.n, by: state.by, videoId: state.videoId, paused: state.paused,
            time: s.videoId && s.videoId === state.videoId ? s.time : null
        };
    }

    // Take our own player as the shared state.
    function take(now, s, above) {
        state = { n: Math.max(state.n, above) + 1, by: id, videoId: s.videoId, paused: s.paused };
        pending = null; reached = true; played = !s.paused; goneSince = 0; quietUntil = 0;
        remember(now, s);
    }

    // First messages on a new connection. One of the two picks the boss, so they cannot disagree.
    function join(now, m, s, run) {
        if (!boss) {
            if (m.boss) boss = m.boss;
            else if (id < m.from) {
                const mine = !!s.videoId, theirs = !!m.mine;
                boss = (mine !== theirs ? mine : (run || 0) >= m.run) ? id : m.from;
            } else return;
        }
        if (boss === id) {
            joined = true;
            if (s.videoId) take(now, s, m.n);
        } else if ((m.n > 0 && m.by === boss) || (m.boss === boss && !m.mine && !s.videoId)) joined = true;
    }

    function force(now, s) {
        if (!joined || !s.videoId) return false;
        take(now, s, state.n);
        forced = state.n;
        return true;
    }

    const newer = (m) => m.n > state.n || (m.n === state.n && m.by > state.by);

    function open(now, s) {
        pending = { videoId: state.videoId, from: s.videoId, until: now + LOAD_LIMIT };
        return { type: state.videoId ? 'open' : 'stop', videoId: state.videoId };
    }

    // Call observe() first, then this. Returns what to do with our player.
    function receive(now, m, s, run) {
        if (!m || m.v !== 3) return { type: 'none' };
        if (!joined) {
            join(now, m, s, run);
            if (!joined || boss === id) return { type: 'none' };
        }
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
            const seek = m.time !== null && Math.abs(m.time - s.time) > (m.force ? 0.2 : 0.7);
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

    return { observe, receive, message, applied, force, state: () => state };
}

// How long this TV has been playing without interruption (ms). Changing video in a list, ads
// and pausing do not break it; restart, lost network, stalling or leaving the video do.
const BREAK_AFTER = 15000;

export function createStreak() {
    let since = null, goodAt = 0, last = null, tickAt = 0;
    const reset = () => { since = null; };
    function tick(now, s, online) {
        if (!online || (tickAt && now - tickAt > 10000)) reset(); // no network, or the TV slept
        const moving = !!s.videoId && !s.paused && !s.hidden && !!last && last.videoId === s.videoId && s.time !== last.time;
        if (moving) { goodAt = now; if (since === null) since = now; }
        else if (s.videoId && s.paused && !s.hidden) goodAt = now;
        else if (now - goodAt > BREAK_AFTER) reset();
        last = s; tickAt = now;
    }
    return { tick, reset, run: (now) => since === null ? 0 : now - since };
}

// A TV that only follows (the LG). The host sends what its own player does; we copy it.
export function createFollower() {
    let pending = null, seenVideo = null, goneSince = 0, seekAt = 0, lead = 0, measure = false, forceSeen = null;
    const none = { type: 'none' };

    function force() { seekAt = 0; }

    function receive(now, m, s) {
        if (!m || m.v !== 3 || !m.host || s.hidden) return none;
        if (forceSeen !== null && m.f !== forceSeen) seekAt = 0;
        forceSeen = m.f;
        if (!m.videoId) {
            if (!seenVideo) return none;
            if (!goneSince) goneSince = now;
            if (now - goneSince < GONE) return none;
            seenVideo = null; pending = null;
            return s.videoId ? { type: 'stop', videoId: null } : none;
        }
        goneSince = 0;
        seenVideo = m.videoId;
        if (s.videoId !== m.videoId) {
            if (pending && pending.videoId === m.videoId && now < pending.until) return none;
            pending = { videoId: m.videoId, until: now + LOAD_LIMIT };
            seekAt = 0;
            return { type: 'open', videoId: m.videoId };
        }
        pending = null;
        const diff = m.time - s.time;
        const off = Math.abs(diff);
        let seekTo = null;
        if (measure && now - seekAt >= 2500) {
            measure = false;
            if (off < 4) lead = Math.max(0, Math.min(3, lead + diff));
        }
        if (off > 0.7 && now - seekAt >= (off > 5 ? FAR_GAP : DRIFT_SEEK_GAP)) {
            seekAt = now;
            seekTo = m.time + (m.paused ? 0 : lead);
            measure = !m.paused;
        }
        const rate = seekTo !== null || m.paused || off < 0.15 || off > 0.7 ? 1 : diff > 0 ? 1.05 : 0.95;
        return { type: 'set', paused: m.paused, seekTo, rate };
    }

    return { receive, force };
}
