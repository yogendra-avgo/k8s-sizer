'use strict';

// Simulates the importJSON → calculateAllClusters flow against sample files.
// Verifies that computeSizing() produces non-empty results for every cluster,
// which is what the "Sizing Recommendation" panel renders.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('node:fs');
const path = require('node:path');

global.computePoolNodes = require('../src/js/poolSizer.js').computePoolNodes;

const APP_CONFIG    = require('../src/js/config.js');
const { computeSizing } = require('../src/js/algorithm.js');

const SAMPLES = path.join(__dirname, 'samples');

const NO_ADDONS = Object.fromEntries(
    Object.values(APP_CONFIG.vksAddons).flat().map(a => [a.id, false])
);

// Replicates _calculateCluster() from store.js (minus DOM/Alpine dependencies)
function runCluster(cluster) {
    const pools      = JSON.parse(JSON.stringify(cluster.pools));
    const workloads  = JSON.parse(JSON.stringify(cluster.workloads || []));
    const vksAddons  = JSON.parse(JSON.stringify(cluster.vksAddons || NO_ADDONS));
    const coreDnsId  = cluster.coreDnsPoolId || (pools[0] ? pools[0].id : null);

    pools.forEach(p => {
        if (p.services) p.services.addCoreDns = (p.id === coreDnsId);
    });

    return computeSizing(pools, workloads, vksAddons, APP_CONFIG);
}

// Normalises both single-cluster (v1) and multi-cluster (v2) file formats,
// matching the importJSON() logic in store.js
function loadClusters(filename) {
    const raw = JSON.parse(fs.readFileSync(path.join(SAMPLES, filename), 'utf8'));
    if (raw.version === 2 && Array.isArray(raw.clusters)) {
        return raw.clusters;
    }
    // v1 — wrap single workspace as one cluster
    return [{ id: 'cluster-1', name: 'Cluster 1', pools: raw.pools || [], workloads: raw.workloads || [], vksAddons: raw.vksAddons }];
}

function testSampleFile(filename) {
    describe(`importJSON: ${filename}`, () => {
        const clusters = loadClusters(filename);

        it('file has at least one cluster', () => {
            assert.ok(clusters.length > 0, 'expected at least one cluster');
        });

        clusters.forEach(cluster => {
            describe(`cluster "${cluster.name}"`, () => {
                it('sizing recommendation is non-empty (nodes > 0)', () => {
                    const result = runCluster(cluster);
                    assert.ok(result.poolResults.length > 0, 'should produce at least one pool result');
                    assert.ok(
                        result.totals.nodes > 0,
                        `totals.nodes = ${result.totals.nodes} — Sizing Recommendation panel would be empty`
                    );
                });

                it('no pool errors', () => {
                    const result = runCluster(cluster);
                    for (const pr of result.poolResults) {
                        assert.equal(pr.error, null, `pool "${pr.name}" has a sizing error: ${pr.error}`);
                    }
                });

                it('every pool result has numeric nodes, recCpu, recRam', () => {
                    const result = runCluster(cluster);
                    for (const pr of result.poolResults) {
                        assert.ok(typeof pr.nodes  === 'number', `pool "${pr.name}": nodes must be a number`);
                        assert.ok(typeof pr.recCpu === 'number', `pool "${pr.name}": recCpu must be a number`);
                        assert.ok(typeof pr.recRam === 'number', `pool "${pr.name}": recRam must be a number`);
                        if (pr.nodes > 0) {
                            assert.ok(pr.recCpu > 0, `pool "${pr.name}": recCpu should be > 0 when nodes > 0`);
                            assert.ok(pr.recRam > 0, `pool "${pr.name}": recRam should be > 0 when nodes > 0`);
                        }
                    }
                });
            });
        });
    });
}

testSampleFile('k8s-sizing-enterprise-v2.json');
testSampleFile('sample-01-minimal.json');
testSampleFile('sample-02-medium.json');
testSampleFile('sample-03-enterprise.json');
