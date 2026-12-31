// Tor: direct connection between two TVs on the home network.
// The relay is only used to exchange the two connection notes at the start.
const LAN_IPS = ['192.168.68.58', '192.168.68.59'];
const ASK_LIMIT = 70000; // the relay holds a wait for about 50 s; longer means the line is dead
// Room 1 is the two equal TVs. Room 2 is for a TV that only follows.
export const PAIR = 1, FOLLOW = 2;

// The browser hides its address as "<random>.local", which TVs may not be able to look up.
// Offer the known home addresses with the same port as well; wrong ones are simply ignored.
export function addLanAddresses(sdp, ips = LAN_IPS) {
    return sdp.split('\r\n').reduce((lines, line) => {
        lines.push(line);
        const parts = line.split(' ');
        if (line.indexOf('a=candidate:') === 0 && /\.local$/.test(parts[4])) {
            ips.forEach(ip => {
                const copy = parts.slice();
                copy[4] = ip;
                lines.push(copy.join(' '));
            });
        }
        return lines;
    }, []).join('\r\n');
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function ask(relay, body) {
    // Plain text body: no extra permission call from the browser.
    let timer;
    const limit = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Object.assign(new TypeError('relay svarer ikke'), { network: true })), ASK_LIMIT);
    });
    try {
        const reply = await Promise.race([
            fetch(relay, { method: 'POST', body: JSON.stringify(body) }).catch(e => { e.network = true; throw e; }),
            limit
        ]);
        const data = await reply.json();
        if (!reply.ok) throw new Error(data.error || `feil ${reply.status}`);
        return data;
    } finally {
        clearTimeout(timer);
    }
}

async function gathered(pc) {
    for (let i = 0; i < 30 && pc.iceGatheringState !== 'complete'; i++) await sleep(100);
    return addLanAddresses(pc.localDescription.sdp, window.torEgneIp ? [window.torEgneIp] : LAN_IPS);
}

const newPeer = () => new RTCPeerConnection({ iceServers: [] });
const notFound = () => Object.assign(new Error('fant ikke den andre TVen på nettet'), { kode: 8 });

const opened = (channel) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(notFound()), 20000);
    const done = () => { clearTimeout(timer); resolve(channel); };
    if (channel.readyState === 'open') done(); else channel.onopen = done;
});

async function answerOffer(pc, relay, offer, r) {
    const incoming = new Promise(resolve => { pc.ondatachannel = (e) => resolve(e.channel); });
    await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await ask(relay, { a: 'answer', r, s: offer.s, sdp: await gathered(pc) });
    const channel = await Promise.race([incoming, sleep(20000)]);
    if (!channel) throw notFound();
    return opened(channel);
}

function need() {
    if (typeof RTCPeerConnection === 'undefined') throw Object.assign(new Error('TVen støtter ikke direkte kobling'), { kode: 9 });
}

const link = (pc, channel) => ({ channel, close: () => pc.close() });

// Offer a connection and wait. Resolves with a link, with 'replaced' if another TV offered
// after us, or null when we no longer want one.
async function offer(relay, r, stillWanted) {
    const pc = newPeer();
    let keep = false;
    try {
        const channel = pc.createDataChannel('synk');
        await pc.setLocalDescription(await pc.createOffer());
        const s = Math.random().toString(36).slice(2, 12) + 'x00000';
        let reply = await ask(relay, { a: 'offer', r, s, sdp: await gathered(pc) });
        while (!reply.sdp && !reply.replaced && stillWanted()) reply = await ask(relay, { a: 'wait', r, s });
        if (!reply.sdp) return reply.replaced ? 'replaced' : null;
        await pc.setRemoteDescription({ type: 'answer', sdp: reply.sdp });
        await opened(channel);
        keep = true;
        return link(pc, channel);
    } finally {
        if (!keep) pc.close();
    }
}

// Take the other TV's offer if there is one (the relay waits about 50 s for it).
async function take(relay, r) {
    const found = await ask(relay, { a: 'take', r });
    if (!found.sdp) return null;
    const pc = newPeer();
    let keep = false;
    try {
        const channel = await answerOffer(pc, relay, found, r);
        keep = true;
        return link(pc, channel);
    } finally {
        if (!keep) pc.close();
    }
}

// The two equal TVs do the same: offer. The one whose offer gets replaced takes the other's.
// Never gives up while wanted.
export async function connect(relay, stillWanted) {
    need();
    while (stillWanted()) {
        const mine = await offer(relay, PAIR, stillWanted);
        if (mine !== 'replaced') return mine;
        const theirs = await take(relay, PAIR);
        if (theirs) return theirs;
    }
    return null;
}

// The following TV only offers, the others only take, so two equal TVs never meet in this room.
export async function follow(relay, stillWanted) {
    need();
    while (stillWanted()) {
        const mine = await offer(relay, FOLLOW, stillWanted);
        if (mine !== 'replaced') return mine;
        await sleep(2000);
    }
    return null;
}

export async function host(relay, stillWanted) {
    need();
    while (stillWanted()) {
        const theirs = await take(relay, FOLLOW);
        if (theirs) return theirs;
        await sleep(1000);
    }
    return null;
}
