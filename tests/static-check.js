#!/usr/bin/env node
/**
 * Static structural verification for k8s-sizer/index.html
 *
 * Checks: presence of all key elements, functions, CSS classes, JS brace
 * balance, and critical function logic.  No browser required.
 *
 * Usage: node tests/static-check.js  (or: task k8s-sizer:test)
 */

const fs = require('fs');
const path = require('path');

const HTML_PATH = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

let passed = 0;
let failed = 0;

function check(name, condition) {
    if (condition) {
        console.log(`  ✅  ${name}`);
        passed++;
    } else {
        console.error(`  ❌  ${name}`);
        failed++;
    }
}

// ──────────────────────────────────────────────
// 1. Multi-cluster state & functions
// ──────────────────────────────────────────────
console.log('\n── Multi-Cluster State & CRUD ──');
check('let clusters = []',                  html.includes('let clusters = []'));
check('let activeClusterId = null',         html.includes('let activeClusterId = null'));
check('let clusterResults = {}',            html.includes('let clusterResults = {}'));
check('function createBlankCluster(',       html.includes('function createBlankCluster('));
check('function saveActiveCluster()',       html.includes('function saveActiveCluster()'));
check('function addCluster()',              html.includes('function addCluster()'));
check('function deleteCluster(',            html.includes('function deleteCluster('));
check('function renameCluster(',            html.includes('function renameCluster('));
check('function switchCluster(',            html.includes('function switchCluster('));
check('function renderClusterSidebar()',    html.includes('function renderClusterSidebar()'));
check('function updateClusterHeading()',    html.includes('function updateClusterHeading()'));
check('function _fullRerender()',           html.includes('function _fullRerender()'));

// ──────────────────────────────────────────────
// 2. Sidebar HTML
// ──────────────────────────────────────────────
console.log('\n── Sidebar HTML ──');
check('aside.cluster-sidebar',              html.includes('<aside class="cluster-sidebar'));
check('#cluster-list ul',                   html.includes('id="cluster-list"'));
check('+ New button -> addCluster()',       html.includes('onclick="addCluster()"'));
check('.sidebar-header',                    html.includes('class="sidebar-header"'));
check('.sidebar-title',                     html.includes('sidebar-title'));

// ──────────────────────────────────────────────
// 3. Pool settings — cost field
// ──────────────────────────────────────────────
console.log('\n── Cost per Node Field ──');
check('#costPerNode input exists',          html.includes('id="costPerNode"'));
check('costPerNode saved in pool state',    html.includes("pool.settings.costPerNode = document.getElementById('costPerNode')"));
check('costPerNode loaded from pool',       html.includes("document.getElementById('costPerNode').value = pool.settings.costPerNode"));
check('costPerNode in createBlankCluster',  html.includes('costPerNode: '));

// ──────────────────────────────────────────────
// 4. CSV export (scoped)
// ──────────────────────────────────────────────
console.log('\n── Scoped CSV Export ──');
check('function exportWorkloadsCSV(',       html.includes('function exportWorkloadsCSV('));
check("cluster-level export button",        html.includes("exportWorkloadsCSV('cluster')"));
check("pool-level export button in table",  html.includes("exportWorkloadsCSV('pool'"));
check("namespace-level export in table",    html.includes("exportWorkloadsCSV('namespace'"));
check('CSV header row in export',           html.includes("'Cluster,Node Pool,Namespace,Name,Type,Replicas,CPU(m),RAM(Mi),ImageSize(Mi),Storage(Gi)'"));
check('decodeURIComponent used in export',  html.includes('decodeURIComponent('));

// ──────────────────────────────────────────────
// 5. Help dialog
// ──────────────────────────────────────────────
console.log('\n── Help Dialog ──');
check('#helpDialog dialog element',         html.includes('id="helpDialog"'));
check('.help-fab button',                   html.includes('class="help-fab'));
check('dialog.showModal() call',            html.includes('showModal()'));
check('dialog close button',               html.includes("helpDialog').close()"));
check('Help: Getting Started section',      html.includes('Getting Started'));
check('Help: Multiple Clusters section',    html.includes('Multiple Clusters'));
check('Help: Node Pools section',           html.includes('Node Pools'));
check('Help: Platform Services section',    html.includes('Platform Services'));
check('Help: Workloads section',            html.includes('Workloads'));
check('Help: Templates & CSV section',      html.includes('Templates'));
check('Help: Reading Results section',      html.includes('Reading the Results'));
check('Help: Export / Import section',      html.includes('Export / Import'));
check('Help: Save as PDF section',          html.includes('Save as PDF'));

// ──────────────────────────────────────────────
// 6. Results: comparison table + grand total
// ──────────────────────────────────────────────
console.log('\n── Comparison Table & Grand Total ──');
check('function buildComparisonTable()',    html.includes('function buildComparisonTable()'));
check('clusterResults stored per cluster',  html.includes('clusterResults[activeClusterId]'));
check('Cross-Cluster Comparison heading',   html.includes('Cross-Cluster Comparison'));
check('.grand-total-panel CSS',             html.includes('grand-total-panel'));
check('.grand-total-grid CSS',              html.includes('grand-total-grid'));
check('.grand-total-stat CSS',              html.includes('grand-total-stat'));
check('— not yet calculated fallback',      html.includes('not yet calculated'));
check('totalNodes accumulator',             html.includes('totNodes'));
check('totalVcpu accumulator',              html.includes('totVcpu'));
check('totalRam accumulator',               html.includes('totRam'));
check('Cost column conditional in table',   html.includes('anyHasCost'));
check('poolResults per-pool breakdown',     html.includes('poolResultsList'));
check('addonNames in results',              html.includes('addonNames'));

// ──────────────────────────────────────────────
// 7. Export / Import — multi-cluster schema
// ──────────────────────────────────────────────
console.log('\n── Export / Import ──');
check('exportJSON writes version 2',        html.includes('version: 2'));
check('exportJSON saves all clusters',      html.includes('version: 2, activeClusterId, clusters'));
check('importJSON checks version === 2',    html.includes("state.version === 2"));
check('importJSON backward-compat wrap',    html.includes('Legacy single-cluster'));
check('importJSON wraps old pools array',   html.includes("state.pools || []"));
check('importJSON ensures costPerNode',     html.includes('costPerNode === undefined'));

// ──────────────────────────────────────────────
// 8. Print / PDF
// ──────────────────────────────────────────────
console.log('\n── Print / PDF ──');
check('@media print block',                 html.includes('@media print'));
check('.no-print CSS rule',                 html.includes('.no-print'));
check('window.print() on PDF button',       html.includes('window.print()'));
check('break-before: page for clusters',    html.includes('break-before: page'));
check('Sidebar has no-print class',         html.includes('class="cluster-sidebar no-print"'));
check('#resultsPanel visible on print',     !html.includes('#resultsPanel { display: none }'));
check('.help-fab hidden on print',          html.includes('.help-fab { display: none'));

// ──────────────────────────────────────────────
// 9. Workload table grouping
// ──────────────────────────────────────────────
console.log('\n── Workload Table Grouping ──');
check('.pool-group-header CSS',             html.includes('pool-group-header'));
check('.ns-group-header CSS',               html.includes('ns-group-header'));
check('Pool group header rendered',         html.includes("class=\"pool-group-header\""));
check('NS group header rendered',           html.includes("class=\"ns-group-header\""));
check('_esc() XSS helper defined',         html.includes('function _esc('));

// ──────────────────────────────────────────────
// 10. JavaScript balance check
// ──────────────────────────────────────────────
console.log('\n── JS Syntax ──');
const jsStart = html.indexOf('<script>');
const jsEnd = html.lastIndexOf('</script>');
if (jsStart > 0 && jsEnd > jsStart) {
    const js = html.slice(jsStart + 8, jsEnd);
    const opens = (js.match(/\{/g) || []).length;
    const closes = (js.match(/\}/g) || []).length;
    check(`Braces balanced (${opens} open, ${closes} close)`, opens === closes);
    const parens_o = (js.match(/\(/g) || []).length;
    const parens_c = (js.match(/\)/g) || []).length;
    check(`Parentheses balanced (${parens_o} open, ${parens_c} close)`, parens_o === parens_c);
}

// ──────────────────────────────────────────────
// Summary
// ──────────────────────────────────────────────
const total = passed + failed;
console.log(`\n${'─'.repeat(50)}`);
console.log(`Result: ${passed}/${total} checks passed`);
if (failed > 0) {
    console.error(`\n⛔  ${failed} check(s) FAILED`);
    process.exit(1);
} else {
    console.log(`\n🎉  All checks passed!`);
}
