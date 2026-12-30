import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import babel from '@rollup/plugin-babel';
import replace from '@rollup/plugin-replace';
import json from '@rollup/plugin-json';
import fs from 'fs';

// Custom Rollup plugin to inject XML content
function injectXmlContent() {
    return {
        name: 'inject-xml-content',
        renderChunk(code) {

            const pattern = /var\s+(\w+)_TEMPLATE\s+=\s+fs\$3\.readFileSync\(__dirname\s+\+\s+'\/\.\.\/xml\/([^']+)'\s*,\s*'utf8'\);/g;

            const modifiedCode = code.replace(pattern, (match, varName, fileName) => {
                const xmlContent = fs.readFileSync(`node_modules/@patrickkfkan/peer-dial/xml/${fileName}`, 'utf8');
                return `var ${varName}_TEMPLATE = ${JSON.stringify(xmlContent)};`;
            });

            return { code: modifiedCode, map: null };
        }
    };
}

// Tor: «depd» (bare varsler om utdaterte funksjoner) leser kallstabelen på en måte som krasjer
// hele tjenesten når TizenBrew kjører den i en egen sandkasse (Node 12.4 på QN85A). Byttes med en tom utgave.
function utenDepd() {
    const ID = '\0uten-depd';
    return {
        name: 'uten-depd',
        resolveId(kilde) { return kilde === 'depd' ? ID : null; },
        load(id) {
            return id === ID ? 'export default function depd() { function varsle() {} varsle.function = function (fn) { return fn; }; varsle.property = function () {}; return varsle; }' : null;
        }
    };
}

export default {
    input: 'service.js',
    output: {
        file: '../dist/service.js',
        format: 'cjs'
    },
    plugins: [
        utenDepd(),
        injectXmlContent(),
        replace({
            'Gate.prototype.await = function await(callback)': 'Gate.prototype.await = function(callback)',
            'Async.prototype.await = function await(callback)': 'Async.prototype.await = function (callback)',
                // samme krasj som depd: stabelen kan være tekst i TizenBrews sandkasse
                "return util.format('%s:%d:%d', stack.getFileName(), stack.getLineNumber(), stack.getColumnNumber());":
                    "return stack && stack.getFileName ? util.format('%s:%d:%d', stack.getFileName(), stack.getLineNumber(), stack.getColumnNumber()) : 'ukjent';",
            delimiters: ['', ''],
        }),
        resolve(),
        json(),
        commonjs({ requireReturnsDefault: (id) => id === '\0uten-depd' }),
        babel({
            babelHelpers: 'bundled',
            presets: ['@babel/preset-env']
        })
    ]
};