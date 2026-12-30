// Tor: lager dist/service-<utgave>.js = liten rapport-tjener + dist/service.js. Kjør: node service/pakk.cjs
// Rapporten leses fra en maskin hjemme: http <TV-adressen>:8086. Den virker selv om resten krasjer.
const fs = require('fs');
const path = require('path');
const rot = path.join(__dirname, '..');
const versjon = require(path.join(rot, 'package.json')).version;
const utgave = versjon.split('.').slice(0, 2).join('');

// Må være gammel JavaScript (ES5): noen TV-er har Node 4.4.
const rapport = `'use strict';
var torRapport = { versjon: '${versjon}', node: '', startet: new Date().toISOString(), lastet: false, feil: [] };
function torNoter(hvor, e) {
    if (torRapport.feil.length < 20) torRapport.feil.push(hvor + ': ' + String((e && e.stack) || e).slice(0, 600));
}
try {
    torRapport.node = process.version;
    process.on('uncaughtException', function (e) { torNoter('etter start', e); });
} catch (e) { torNoter('process', e); }
try {
    var torTjener = require('http').createServer(function (req, res) {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
        res.end(JSON.stringify(torRapport, null, 1));
    });
    torTjener.on('error', function (e) { torNoter('rapport-port 8086', e); });
    torTjener.listen(8086);
} catch (e) { torNoter('rapport', e); }
`;

const kode = fs.readFileSync(path.join(rot, 'dist/service.js'), 'utf8');
fs.writeFileSync(path.join(rot, `dist/service-${utgave}.js`),
    `${rapport}try {\n(function () {\n${kode}\n})();\n    torRapport.lastet = true;\n} catch (e) {\n    torNoter('oppstart', e);\n    throw e;\n}\n`);
console.log(`dist/service-${utgave}.js`);
