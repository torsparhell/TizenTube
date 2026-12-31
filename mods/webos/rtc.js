// Tor: LG (webOS 3 og 4). Direktekoblingen mellom TVene heter noe annet og bruker tilbakekall
// i gamle nettlesere. Gir den samme form som i nye, så synk-koden er lik på alle TVer.
if (typeof window.RTCPeerConnection === 'undefined' && typeof window.webkitRTCPeerConnection === 'function') {
    const Old = window.webkitRTCPeerConnection;
    window.RTCPeerConnection = function (config) {
        const pc = new Old(config);
        ['createOffer', 'createAnswer'].forEach(name => {
            const original = pc[name];
            pc[name] = () => new Promise((ok, no) => original.call(pc, ok, no));
        });
        ['setLocalDescription', 'setRemoteDescription'].forEach(name => {
            const original = pc[name];
            pc[name] = (description) => new Promise((ok, no) => original.call(pc, new window.RTCSessionDescription(description), ok, no));
        });
        return pc;
    };
}
