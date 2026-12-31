// Tor: bygger LG-utgaven (webos/app/webOSUserScripts/userScript.js). Kjøres av webos/build.sh.
import { string } from 'rollup-plugin-string';
import terser from '@rollup/plugin-terser';
import getBabelOutputPlugin from '@rollup/plugin-babel';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import json from '@rollup/plugin-json';

export default {
    input: 'webos/entry.js',
    output: {
        file: '../webos/build/userScript.js',
        format: 'iife',
        // Skriptet legges inn på alle sider appen åpner: kjør bare på YouTube, og først når siden har en body.
        banner: "(function(){if(window!==window.top||!/(^|\\.)youtube\\.com$/.test(location.hostname))return;function torStart(){",
        footer: "}if(document.body)torStart();else document.addEventListener('DOMContentLoaded',torStart);})();"
    },
    plugins: [
        json(),
        string({ include: '**/*.css' }),
        nodeResolve({ browser: true, preferBuiltins: false }),
        commonjs({ include: [/node_modules/, /mods/], transformMixedEsModules: true }),
        getBabelOutputPlugin({
            babelHelpers: 'bundled',
            presets: [['@babel/preset-env', { targets: 'Chrome 38' }]]
        }),
        terser({ ecma: '5', mangle: true }),
        replace({ '\uFFFF': '\u0000', preventAssignment: true })
    ]
};
