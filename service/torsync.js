// Tor: sync between two TVs. The leader's page reports to its own service,
// the follower's service fetches that over the LAN.
const http = require('http');

module.exports = function torSync(app, port) {
    let state = null;
    let receivedAt = 0;

    app.get('/tor/put', (req, res) => {
        state = { videoId: String(req.query.v || ''), time: Number(req.query.t) || 0, paused: req.query.p === '1' };
        receivedAt = Date.now();
        res.json({ ok: true });
    });

    // age is measured on the leader's own clock, so the TV clocks need not agree.
    app.get('/tor/state', (req, res) => {
        res.json(state ? Object.assign({ age: Date.now() - receivedAt }, state) : {});
    });

    app.get('/tor/follow', (req, res) => {
        const leader = String(req.query.leader || '');
        if (!/^192\.168\.\d{1,3}\.\d{1,3}$|^127\.0\.0\.1$/.test(leader)) return res.status(400).json({});
        let done = false;
        const reply = (body) => {
            if (done) return;
            done = true;
            res.json(body);
        };
        const request = http.get({ host: leader, port: Number(req.query.port) || port, path: '/tor/state' }, (r) => {
            let data = '';
            r.on('data', (chunk) => { data += chunk; });
            r.on('end', () => {
                try { reply(JSON.parse(data)); } catch (e) { reply({ error: 'bad reply' }); }
            });
        });
        request.on('error', () => reply({ error: 'no contact' }));
        request.setTimeout(2000, () => { request.abort(); reply({ error: 'timeout' }); });
    });
}
