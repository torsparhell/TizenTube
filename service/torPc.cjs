// Tor: veien fra TV-appen til Lokal KI på PC-en hjemme. Appen (https) når bare TVen selv; tjenesten snakker videre.
const http = require('http');
const os = require('os');

const PORT = 9943;
const HJEMME = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}(\.\d{1,3}){1,2}$/;

function send(ip, path, kode, body, timeout, done) {
    let svart = false;
    const ferdig = (status, tekst) => { if (!svart) { svart = true; done(status, tekst); } };
    // Noen TV-er har Node 4.4, der Buffer.from(tekst) kaster og river med seg hele tjenesten.
    // eslint-disable-next-line node/no-deprecated-api
    const data = new Buffer(body || '{}', 'utf8');
    const headers = { 'content-type': 'application/json', 'content-length': data.length, 'x-lokalki': '1' };
    if (kode) headers['x-lokalki-kode'] = kode;
    const req = http.request({ host: ip, port: PORT, path, method: 'POST', headers }, (res) => {
        const biter = [];
        res.on('data', (b) => biter.push(b));
        res.on('end', () => ferdig(res.statusCode, Buffer.concat(biter).toString('utf8')));
    });
    req.setTimeout(timeout, () => { req.abort(); ferdig(0, ''); });
    req.on('error', () => ferdig(0, ''));
    req.end(data);
}

// Spør alle adressene i hjemmenettet om å få koden. Bare PC-en med et åpent «Koble til TV»-vindu svarer.
function finn(done) {
    const nett = os.networkInterfaces();
    const starter = [];
    Object.keys(nett).forEach((navn) => nett[navn].forEach((a) => {
        if ((a.family === 'IPv4' || a.family === 4) && !a.internal && HJEMME.test(a.address)) starter.push(a.address.replace(/\d+$/, ''));
    }));
    let igjen = starter.length * 254;
    let funnet = false;
    if (!igjen) return done(null, starter);
    starter.forEach((start) => {
        for (let i = 1; i < 255; i++) {
            const ip = start + i;
            send(ip, '/tv/par', null, null, 2500, (status, tekst) => {
                igjen--;
                if (!funnet && status === 200) {
                    try {
                        const kode = JSON.parse(tekst).kode;
                        if (kode) { funnet = true; return done({ ip, kode }); }
                    } catch (e) { /* ikke Lokal KI */ }
                }
                if (!funnet && !igjen) done(null, starter);
            });
        }
    });
}

module.exports = function torPc(app) {
    app.get('/tor/status', (req, res) => res.json({ tor: true, node: process.version }));
    app.post('/tor/:hva', (req, res) => {
        // Bare appen på denne TVen, ikke andre på nettet.
        const fra = req.connection.remoteAddress || '';
        if (!/^(::1|(::ffff:)?127\.)/.test(fra)) return res.status(403).end();
        const hva = req.params.hva;
        const biter = [];
        let lengde = 0;
        req.on('data', (b) => { lengde += b.length; if (lengde > 200000) req.destroy(); else biter.push(b); });
        const svar = () => {
            if (hva === 'finn') return finn((pc, lette) => res.json(pc || { lette }));
            const ip = String(req.query.ip || '');
            if ((hva !== 'retting' && hva !== 'slipp') || !HJEMME.test(ip)) return res.status(404).end();
            send(ip, '/tv/' + hva, String(req.query.kode || ''), Buffer.concat(biter).toString('utf8'), 240000,
                (status, tekst) => res.status(status || 504).type('application/json').send(tekst || '{}'));
        };
        // En feil her skal gi et svar, aldri stoppe tjenesten.
        req.on('end', () => {
            try { svar(); } catch (e) { console.log(e); res.status(500).end(); }
        });
    });
};
