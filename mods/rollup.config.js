import { readFileSync } from 'node:fs';
import { string } from 'rollup-plugin-string';
import terser from '@rollup/plugin-terser';
import getBabelOutputPlugin from '@rollup/plugin-babel';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import json from '@rollup/plugin-json';

// Tor: ny utgave må ha sin egen blokk med feilnumre
const les = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const utgave = JSON.parse(les('../package.json')).version.replace(/\.\d+$/, '');
if (!les('./features/torFeil.js').match(/UTGAVER = \[(.*)\]/)[1].endsWith(`'${utgave}'`)) throw new Error(`Legg ${utgave} bakerst i UTGAVER i torFeil.js`);

export default {
    input: "userScript.js",
    output: { file: "../dist/userScript.js", format: "iife" },
    plugins: [
        json(),
        string({
            include: "**/*.css",
        }),
        nodeResolve({
            browser: true,
            preferBuiltins: false,
        }),
        commonjs({
            include: [/node_modules/, /mods/],
            transformMixedEsModules: true,
        }),
        getBabelOutputPlugin({
            babelHelpers: 'bundled',
            presets: [
                ['@babel/preset-env', {
                    targets: 'Chrome 47',
                }],
            ],
        }),
        terser({
            ecma: '5',
            mangle: true,
        }),
        replace({
            '\uFFFF': '\u0000',
        })
    ]
};