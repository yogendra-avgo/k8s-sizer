'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('node:fs');
const path = require('node:path');

// computePoolNodes is a global in the browser (poolSizer.js script tag).
// Expose it on global before requiring algorithm.js so computeSizing can call it.
global.computePoolNodes = require('../src/js/poolSizer.js').computePoolNodes;

const APP_CONFIG = require('../src/js/config.js');
const { computeSizing } = require('../src/js/algorithm.js');

// ── Fixture builders ──────────────────────────────────────────────────────────
// Pass only the fields you care about; everything else defaults to sensible values.

function pool(overrides = {}) {
    const { id, name, services, addons, ...settingOverrides } = overrides;
    return {
        id:   id   || 'pool-1',
        name: name || 'Pool',
        settings: {
            strategy:    'manual',
            nodeCpu:     4,
            nodeRam:     16,
            headroom:    20,
            spareNodes:  1,
            costPerCoreMonth: '',
            ...settingOverrides,
        },
        services: services !== undefined
            ? services
            : { dsKubeProxy: true, dsCni: true, addCoreDns: true },
        addons: addons !== undefined ? addons : {},
    };
}

function workload(overrides = {}) {
    return {
        id:        overrides.id        || String(Math.random()),
        poolId:    overrides.poolId    || 'pool-1',
        namespace: overrides.namespace || 'default',
        name:      overrides.name      || 'workload',
        type:      overrides.type      || 'Deployment',
        replicas:  overrides.replicas  ?? 1,
        cpu:       overrides.cpu       ?? 250,
        ram:       overrides.ram       ?? 512,
        image:     overrides.image     ?? 100,
        storage:   overrides.storage   ?? 0,
    };
}

const NO_ADDONS = Object.fromEntries(
    Object.values(APP_CONFIG.vksAddons).flat().map(a => [a.id, false])
);

// ── checkExpected(actual, expected) ──────────────────────────────────────────
//
// Recursive partial-match: every key present in `expected` must exist in
// `actual` with the same value.  Extra keys in `actual` are ignored.
//
// Arrays are compared positionally — each expected element is partial-matched
// against the actual element at the same index.  This means:
//   expected: [{ name: "foo" }]   passes when actual[0].name === "foo"
//             (regardless of other fields on actual[0])
//
// Primitives (numbers, strings, booleans, null) are compared with deepEqual.

function checkExpected(actual, expected, path) {
    path = path || 'result';

    if (Array.isArray(expected)) {
        assert.ok(Array.isArray(actual), `${path}: expected an array, got ${typeof actual}`);
        for (let i = 0; i < expected.length; i++) {
            checkExpected(actual[i], expected[i], `${path}[${i}]`);
        }
        return;
    }

    if (expected !== null && typeof expected === 'object') {
        assert.ok(
            actual !== null && typeof actual === 'object',
            `${path}: expected an object, got ${JSON.stringify(actual)}`
        );
        for (const key of Object.keys(expected)) {
            checkExpected(actual[key], expected[key], `${path}.${key}`);
        }
        return;
    }

    // primitive — exact match
    assert.deepEqual(actual, expected, path);
}

// ── Fixture loader & runner ───────────────────────────────────────────────────

const FIXTURES = path.join(path.join(__dirname, 'fixtures'),'algorithm-test');

function runFixture(id) {
    const input    = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${id}-input.json`),    'utf8'));
    const expected = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${id}-expected.json`), 'utf8'));

    it(input.name || id, () => {
        const pools     = (input.pools     || []).map(p => pool(p));
        const workloads = (input.workloads || []).map(w => workload(w));
        const addons    = { ...NO_ADDONS, ...(input.addons || {}) };

        const result = computeSizing(pools, workloads, addons, APP_CONFIG);

        checkExpected(result, expected);
    });
}

// ── Suites ────────────────────────────────────────────────────────────────────

describe('node count — manual strategy', () => {
    runFixture('001-manual-empty-pool');
    runFixture('002-manual-coredns');
    runFixture('003-manual-2replicas');
    runFixture('004-manual-20replicas');
    runFixture('005-manual-sparenodes0');
});

describe('node count — auto strategy', () => {
    runFixture('006-auto-empty');
    runFixture('007-auto-sizes');
});

describe('DaemonSets', () => {
    runFixture('008-daemonset');
});

describe('error cases', () => {
    runFixture('009-tiny-node');
});

describe('sidecar injection (Istio)', () => {
    runFixture('010-istio-sidecar');
    runFixture('011-istio-cpu');
});

describe('VKS addons — multi-pool placement', () => {
    runFixture('012-vksprom-placement');
    runFixture('013-pool-isolation');
});

describe('storage & cost', () => {
    runFixture('014-storage');
    runFixture('015-cost');
    runFixture('016-no-cost');
});

describe('bin-packing', () => {
    runFixture('017-binpacking');
    runFixture('018-binpacking-error');
});

describe('per-pool addons (pool.addons)', () => {
    it('DaemonSet addon on pool 2 only → dsPods in pool 2, not pool 1', () => {
        const p1 = pool({ id: 'pool-1', name: 'Pool 1', services: {}, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const p2 = pool({ id: 'pool-2', name: 'Pool 2', services: {}, addons: { vksFluentBit: true }, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const result = computeSizing([p1, p2], [], NO_ADDONS, APP_CONFIG);
        const p1r = result.poolResults[0];
        const p2r = result.poolResults[1];
        assert.ok(!p1r.dsPods.some(p => p.name === 'fluent-bit'), 'Pool 1 should NOT have fluent-bit DS pod');
        assert.ok(p2r.dsPods.some(p => p.name === 'fluent-bit'), 'Pool 2 should have fluent-bit DS pod');
    });

    it('Deploy addon on pool 2 only → pendingClusterPods in pool 2 (not pool 1)', () => {
        const p1 = pool({ id: 'pool-1', name: 'Pool 1', services: {}, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const p2 = pool({ id: 'pool-2', name: 'Pool 2', services: {}, addons: { vksGrafana: true }, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const result = computeSizing([p1, p2], [], NO_ADDONS, APP_CONFIG);
        const p1r = result.poolResults[0];
        const p2r = result.poolResults[1];
        assert.ok(!p1r.pendingClusterPods.some(p => p.name === 'grafana'), 'Pool 1 should NOT have grafana pod');
        assert.ok(p2r.pendingClusterPods.some(p => p.name === 'grafana'), 'Pool 2 should have grafana pod');
    });

    it('pool.addons undefined → no crash, treated as no addons', () => {
        const p = pool({ id: 'pool-1', name: 'Pool 1', services: {}, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        delete p.addons;
        const result = computeSizing([p], [], NO_ADDONS, APP_CONFIG);
        assert.equal(result.poolResults[0].error, null);
    });

    it('pool.addons on both pools → each pool gets its own Deploy component', () => {
        const p1 = pool({ id: 'pool-1', name: 'Pool 1', services: {}, addons: { vksGrafana: true }, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const p2 = pool({ id: 'pool-2', name: 'Pool 2', services: {}, addons: { vksGrafana: true }, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const result = computeSizing([p1, p2], [], NO_ADDONS, APP_CONFIG);
        assert.ok(result.poolResults[0].pendingClusterPods.some(p => p.name === 'grafana'), 'Pool 1 should have grafana pod');
        assert.ok(result.poolResults[1].pendingClusterPods.some(p => p.name === 'grafana'), 'Pool 2 should have grafana pod');
    });
});

describe('CoreDNS pool targeting (via pool.services)', () => {
    it('CoreDNS on pool 2 only → pendingClusterPods in pool 2, not pool 1', () => {
        const p1 = pool({ id: 'pool-1', name: 'Pool 1', services: { addCoreDns: false }, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const p2 = pool({ id: 'pool-2', name: 'Pool 2', services: { addCoreDns: true  }, nodeCpu: 8, nodeRam: 32, headroom: 0, spareNodes: 0 });
        const result = computeSizing([p1, p2], [], NO_ADDONS, APP_CONFIG);
        const p1r = result.poolResults[0];
        const p2r = result.poolResults[1];
        assert.ok(!p1r.pendingClusterPods.some(p => p.name === 'CoreDNS'), 'Pool 1 should NOT have CoreDNS');
        assert.ok(p2r.pendingClusterPods.some(p => p.name === 'CoreDNS'), 'Pool 2 should have CoreDNS');
    });
});
