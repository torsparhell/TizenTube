// Tor: hjelpeprogrammet i LG-appen. Gjør det samme som service/torPc.cjs på Samsung.
// Må være gammel JavaScript (ES5): webOS 3 og 4 har Node 0.12.
'use strict';
var http = require('http');
var os = require('os');
var Service = require('webos-service'); // følger med TVen

var PORT = 9943;
var HJEMME = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}(\.\d{1,3}){1,2}$/;

function bytes(tekst) {
    // eslint-disable-next-line node/no-deprecated-api
    try { return Buffer.from(tekst, 'utf8'); } catch (e) { return new Buffer(tekst, 'utf8'); }
}

function send(ip, path, kode, body, timeout, done) {
    var svart = false;
    var tid = null;
    function ferdig(status, tekst) {
        if (svart) return;
        svart = true;
        clearTimeout(tid);
        done(status, tekst);
    }
    var data = bytes(body || '{}');
    var headers = { 'content-type': 'application/json', 'content-length': data.length, 'x-lokalki': '1' };
    if (kode) headers['x-lokalki-kode'] = kode;
    var req = http.request({ host: ip, port: PORT, path: path, method: 'POST', headers: headers }, function (res) {
        var biter = [];
        res.on('data', function (b) { biter.push(b); });
        res.on('end', function () { ferdig(res.statusCode, Buffer.concat(biter).toString('utf8')); });
    });
    tid = setTimeout(function () { ferdig(0, ''); req.abort(); }, timeout);
    req.on('error', function () { ferdig(0, ''); });
    req.end(data);
}

function egneAdresser() {
    var nett = os.networkInterfaces();
    var funnet = [];
    Object.keys(nett).forEach(function (navn) {
        nett[navn].forEach(function (a) {
            if ((a.family === 'IPv4' || a.family === 4) && !a.internal && HJEMME.test(a.address)) funnet.push(a.address);
        });
    });
    return funnet;
}

// Spør alle adressene i hjemmenettet om å få koden. Bare PC-en med et åpent «Koble til TV»-vindu svarer.
function finn(done) {
    var starter = egneAdresser().map(function (ip) { return ip.replace(/\d+$/, ''); });
    var igjen = starter.length * 254;
    var funnet = false;
    if (!igjen) return done(null, starter);
    starter.forEach(function (start) {
        function spor(ip) {
            send(ip, '/tv/par', null, null, 2500, function (status, tekst) {
                igjen--;
                if (!funnet && status === 200) {
                    try {
                        var kode = JSON.parse(tekst).kode;
                        if (kode) { funnet = true; return done({ ip: ip, kode: kode }); }
                    } catch (e) { /* ikke Lokal KI */ }
                }
                if (!funnet && !igjen) done(null, starter);
            });
        }
        for (var i = 1; i < 255; i++) spor(start + i);
    });
}

var service = new Service('com.tor.tizentube.service');

function svar(message, status, tekst) {
    message.respond({ returnValue: true, status: status, tekst: tekst });
}

// En feil skal gi et svar, aldri stoppe tjenesten.
function metode(navn, gjor) {
    service.register(navn, function (message) {
        try {
            gjor(message, message.payload || {});
        } catch (e) {
            message.respond({ returnValue: false, errorCode: 1, errorText: String((e && e.message) || e) });
        }
    });
}

metode('ip', function (message) { message.respond({ returnValue: true, ip: egneAdresser() }); });

metode('finn', function (message) {
    finn(function (pc, lette) { svar(message, 200, JSON.stringify(pc || { lette: lette })); });
});

['retting', 'slipp'].forEach(function (hva) {
    metode(hva, function (message, p) {
        var ip = String(p.ip || '');
        if (!HJEMME.test(ip)) return svar(message, 404, '');
        send(ip, '/tv/' + hva, String(p.kode || ''), String(p.body || '{}').slice(0, 200000), 240000,
            function (status, tekst) { svar(message, status || 504, tekst || '{}'); });
    });
});
