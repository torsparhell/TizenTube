// Tor: direct connection between two TVs on the home network.
// The relay is only used to exchange the two connection notes at the start.
const LAN_IPS = ['192.168.68.58', '192.168.68.59'];
const MAX_WAITS = 6; // each wait is held open for about 50 s by the relay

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
    const reply = await fetch(relay, { method: 'POST', body: JSON.stringify(body) });
    const data = await reply.json();
    if (!reply.ok) throw new Error(data.error || `feil ${reply.status}`);
    return data;
}

async function gathered(pc) {
    for (let i = 0; i < 30 && pc.iceGatheringState !== 'complete'; i++) await sleep(100);
    return addLanAddresses(pc.localDescription.sdp);
}

// Resolves with an open channel, or null when the other TV never showed up.
export async function connect(role, relay, stillWanted) {
    if (typeof RTCPeerConnection === 'undefined') throw Object.assign(new Error('TVen støtter ikke direkte kobling'), { kode: 9 });
    const pc = new RTCPeerConnection({ iceServers: [] });
    const opened = (channel) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Object.assign(new Error('fant ikke den andre TVen på nettet'), { kode: 8 })), 20000);
        const done = () => { clearTimeout(timer); resolve(channel); };
        if (channel.readyState === 'open') done(); else channel.onopen = done;
    });
    try {
        let channel;
        if (role === 'leader') {
            channel = pc.createDataChannel('synk');
            await pc.setLocalDescription(await pc.createOffer());
            const s = Math.random().toString(36).slice(2, 12) + 'x00000'.slice(0, 6);
            let answer = await ask(relay, { a: 'offer', s, sdp: await gathered(pc) });
            for (let i = 1; !answer.sdp; i++) {
                if (answer.replaced) throw Object.assign(new Error('den andre TVen er også leder'), { kode: 10 });
                if (i >= MAX_WAITS || !stillWanted()) { pc.close(); return null; }
                answer = await ask(relay, { a: 'wait', s });
            }
            await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
            await opened(channel);
        } else {
            const incoming = new Promise(resolve => { pc.ondatachannel = (e) => resolve(e.channel); });
            let offer = {};
            for (let i = 0; !offer.sdp; i++) {
                if (i >= MAX_WAITS || !stillWanted()) { pc.close(); return null; }
                offer = await ask(relay, { a: 'take' });
            }
            await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
            await pc.setLocalDescription(await pc.createAnswer());
            await ask(relay, { a: 'answer', s: offer.s, sdp: await gathered(pc) });
            channel = await Promise.race([incoming, sleep(20000)]);
            if (!channel) throw Object.assign(new Error('fant ikke den andre TVen på nettet'), { kode: 8 });
            await opened(channel);
        }
        return { channel, close: () => pc.close() };
    } catch (e) {
        pc.close();
        throw e;
    }
}
