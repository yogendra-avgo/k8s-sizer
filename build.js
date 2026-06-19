#!/usr/bin/env node
'use strict';

const fs   = require('fs');
const path = require('path');

const srcDir  = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');

if (!fs.existsSync(distDir)) fs.mkdirSync(distDir);

function build() {
    try {
        let html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

        // Inline <link rel="stylesheet" href="..."> tags
        html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) => {
            const css = fs.readFileSync(path.join(srcDir, href), 'utf8');
            return `<style>\n${css}\n</style>`;
        });

        // Collect all <script src="..."></script> tags, remove them, inject combined inline script
        const scriptPaths = [];
        html = html.replace(/<script src="([^"]+)"><\/script>\n?/g, (_, src) => {
            scriptPaths.push(path.join(srcDir, src));
            return '';
        });

        const combinedJs = scriptPaths.map(p => fs.readFileSync(p, 'utf8')).join('\n\n');
        // Use a function replacement to prevent $ special patterns ($', $`, $&) from
        // being interpreted — the JS contains literal '$' characters (e.g. cost strings).
        const inlineScript = `<script>\n${combinedJs}\n</script>\n</body>`;
        html = html.replace('</body>', () => inlineScript);

        const outPath = path.join(distDir, 'index.html');
        fs.writeFileSync(outPath, html, 'utf8');
        const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
        console.log(`[${new Date().toLocaleTimeString()}] Built ${path.relative(__dirname, outPath)} (${kb} KB)`);

        const outPath2 = path.join(__dirname, 'index.html');
        fs.writeFileSync(outPath2, html, 'utf8');
        console.log(`[${new Date().toLocaleTimeString()}] Built ${path.relative(__dirname, outPath2)} (${kb} KB)`);
    } catch (err) {
        console.error('Build error:', err.message);
    }
}

build();

if (process.argv.includes('--watch')) {
    console.log(`Watching ${path.relative(__dirname, srcDir)}/ for changes…`);
    let debounce;
    fs.watch(srcDir, { recursive: true }, (_, filename) => {
        clearTimeout(debounce);
        debounce = setTimeout(() => {
            console.log(`  changed: ${filename}`);
            build();
        }, 50);
    });
}
