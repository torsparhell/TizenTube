// Tor: svarer ikke TV-hjelpeprogrammet, spør vi TizenBrew hva den vet og ber den starte det.
// TizenBrew lytter på 127.0.0.1:8081 (WebSocket). 4 = modullista, 6 = start tjeneste, 7 = status, 8 = feil.
const MODUL = 'torsparhell/TizenTube';
const vent = (ms) => new Promise(ok => setTimeout(ok, ms));
const kort = (e) => String((e && (e.message || e.name)) || e).slice(0, 200);

function koble(adresse) {
    return new Promise((ok, nei) => {
        const ws = new WebSocket(adresse);
        const tid = setTimeout(() => nei(new Error('ingen svar på 5 s')), 5000);
        ws.onopen = () => { clearTimeout(tid); ok(ws); };
        ws.onerror = () => { clearTimeout(tid); nei(new Error('kunne ikke koble til')); };
    });
}

function spor(ws, type, payload) {
    return new Promise((ok, nei) => {
        const tid = setTimeout(() => nei(new Error('ingen svar på spørsmål ' + type)), 10000);
        ws.onmessage = (m) => {
            let svar;
            try { svar = JSON.parse(m.data); } catch (e) { return; }
            if (svar.type === 8) { clearTimeout(tid); nei(new Error('TizenBrew: ' + JSON.stringify(svar.payload))); }
            if (svar.type === type) { clearTimeout(tid); ok(svar.payload); }
        };
        ws.send(JSON.stringify({ type, payload }));
    });
}

const tjenester = (liste) => (liste || []).filter(t => t.name !== 'wsConn')
    .map(t => `${t.name}${t.hasCrashed ? ' KRASJET ' + JSON.stringify(t.error) : ' startet'}`).join(', ') || 'ingen';

// Rapporten hjelpeprogrammet selv gir på port 8086
async function rapport() {
    try {
        const r = await Promise.race([fetch('http://127.0.0.1:8086/'), vent(4000).then(() => { throw new Error('ingen svar på 4 s'); })]);
        const d = await r.json();
        return `Rapport (8086): ${d.versjon}, Node ${d.node}, ${d.lastet ? 'lastet' : 'IKKE lastet'}\n${(d.feil || []).join('\n').slice(0, 900) || 'ingen feil meldt'}`;
    } catch (e) {
        return `Rapport (8086): ingen kontakt (${kort(e)}) – programfila er ikke kjørt`;
    }
}

// Ber TizenBrew starte hjelpeprogrammet. Gir tilbake tekstlinjer om alt som skjedde.
export async function startHjelper() {
    const linjer = [];
    let ws = null;
    try {
        ws = await koble('ws://127.0.0.1:8081');
        linjer.push('TizenBrew (8081): kontakt');
        const moduler = await spor(ws, 4, true) || [];
        linjer.push('Moduler: ' + moduler.map(m => `${m.fullName} ${m.version || '?'} → ${m.serviceFile || 'uten hjelpeprogram'}`).join('; '));
        linjer.push('Før: ' + tjenester(await spor(ws, 7)));
        const vaar = moduler.filter(m => String(m.fullName).indexOf(MODUL) !== -1 && m.serviceFile)[0];
        if (!vaar) {
            linjer.push('Fant ikke TizenTube Tor med hjelpeprogram i lista, kan ikke starte det');
        } else {
            ws.send(JSON.stringify({ type: 6, payload: vaar }));
            linjer.push('Ba om start av ' + vaar.serviceFile);
            await vent(8000);
            linjer.push('Etter: ' + tjenester(await spor(ws, 7)));
        }
    } catch (e) {
        linjer.push('TizenBrew (8081): ' + kort(e));
    }
    if (ws) ws.close();
    linjer.push(await rapport());
    return linjer.join('\n');
}
