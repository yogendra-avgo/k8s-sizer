'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { expandWorkloadsToPods, computePoolNodes } = require('../src/js/poolSizer.js');

// ── Helpers ───────────────────────────────────────────────────────────────────

function settings(overrides = {}) {
    return {
        strategy:    'manual',
        nodeCpu:     4,      // vCPU
        nodeRam:     16,     // GiB
        headroom:    0,
        spareNodes:  0,
        costPerNode: '',
        ...overrides,
    };
}

function wl(overrides = {}) {
    return {
        id:        overrides.id        || 'wl-1',
        poolId:    overrides.poolId    || 'pool-1',
        namespace: overrides.namespace || 'default',
        name:      overrides.name      || 'app',
        type:      overrides.type      || 'Deployment',
        replicas:  overrides.replicas  ?? 1,
        cpu:       overrides.cpu       ?? 250,
        ram:       overrides.ram       ?? 512,
        storage:   overrides.storage   ?? 0,
    };
}

// ── expandWorkloadsToPods ─────────────────────────────────────────────────────

describe('expandWorkloadsToPods', () => {
    it('Deployment with 3 replicas → 3 pods', () => {
        const input = { id: 'dep-1', name: 'nginx', type: 'Deployment', replicas: 3 }
        const output = expandWorkloadsToPods([wl(input)]);
        assert.equal(ouput.length, 3);
        assert.equal(ouput[0].id, 'dep-1-0');
        assert.equal(ouput[0].name, 'nginx-1');
        assert.equal(ouput[2].id, 'dep-1-2');
        assert.equal(ouput[2].name, 'nginx-3');
        assert.ok(ouput.every(p => p.parentType === 'Deployment'));
        assert.ok(ouput.every(p => p.parentName === 'nginx'));
    });

    it('StatefulSet with 2 replicas → 2 pods', () => {
        const input ={ id: 'ss-1', name: 'db', type: 'StatefulSet', replicas: 2 }
        const output = expandWorkloadsToPods([wl(input)]);
        assert.equal(output.length, 2);
        assert.ok(output.every(p => p.parentType === 'StatefulSet'));
    });

    it('DaemonSet → exactly 1 pod template with id ds-<wlId>', () => {
        const input = { id: 'ds-wl', name: 'log-agent', type: 'DaemonSet', replicas: 99 }
        const output = expandWorkloadsToPods([wl(input)]);
        assert.equal(output.length, 1);
        assert.equal(output[0].id, 'ds-ds-wl');
        assert.equal(output[0].name, 'log-agent');
        assert.equal(output[0].parentType, 'DaemonSet');
    });

    it('replicas defaults to 1 when undefined/0', () => {
        const input = { replicas: 0 };
        const output = expandWorkloadsToPods([wl(input)]);
        assert.equal(output.length, 1);
    });

    it('mixed workload list produces correct pod counts', () => {
        const input = [
            wl({ id: 'a', type: 'Deployment',  replicas: 3 }),
            wl({ id: 'b', type: 'DaemonSet',   replicas: 5 }),
            wl({ id: 'c', type: 'StatefulSet', replicas: 2 }),
        ];
        const output = expandWorkloadsToPods(input);
        // 3 + 1 (DS template) + 2
        assert.equal(output.length, 6);
        assert.equal(output.filter(p => p.parentType === 'DaemonSet').length, 1);
    });
});

// ── computePoolNodes — empty / no-workload cases ──────────────────────────────

describe('computePoolNodes — empty pool', () => {
    it('no pods, manual, spareNodes=0 → 0 nodes, no error', () => {
        const { nodes, error } = computePoolNodes(settings(), []);
        assert.equal(error, null);
        assert.equal(nodes.length, 0);
    });

    it('no pods, manual, spareNodes=2 → 2 spare nodes', () => {
        const { nodes, error } = computePoolNodes(settings({ spareNodes: 2 }), []);
        assert.equal(error, null);
        assert.equal(nodes.length, 2);
        assert.ok(nodes.every(n => n.isSpare));
    });

    it('no pods, auto strategy → 0 nodes', () => {
        const { nodes, error } = computePoolNodes(settings({ strategy: 'auto' }), []);
        assert.equal(error, null);
        assert.equal(nodes.length, 0);
    });
});

// ── computePoolNodes — manual strategy node count ────────────────────────────

describe('computePoolNodes — manual node count', () => {
    it('single pod fits in 1 node + spareNodes', () => {
        // 250m cpu, 512Mi ram on a 4vCPU/16GiB node with 0 headroom, 1 spare
        const input = { cpu: 250, ram: 512, replicas: 1 };
        const output = expandWorkloadsToPods([wl(input)]);
        const { nodes, error } = computePoolNodes(settings({ spareNodes: 1 }), pods);
        assert.equal(error, null);
        assert.equal(nodes.length, 2);      // 1 base + 1 spare
        assert.equal(nodes[1].isSpare, true);
        assert.equal(nodes[0].isSpare, false);
    });

    it('headroom inflates required resources → more nodes', () => {
        // 4 pods × 900m CPU = 3600m. usable = 4000m. Without headroom: 1 node.
        // With 20% headroom: 3600 * 1.2 = 4320m → 2 nodes needed.
        const input = { cpu: 900, ram: 128, replicas: 4 };
        const pods = expandWorkloadsToPods([wl(input)]);
        const noHeadroom = computePoolNodes(settings({ headroom: 0, spareNodes: 0 }), pods);
        const withHeadroom = computePoolNodes(settings({ headroom: 20, spareNodes: 0 }), pods);
        assert.equal(noHeadroom.nodes.length, 1);
        assert.equal(withHeadroom.nodes.length, 2);
    });

    it('RAM-constrained sizing: driven by RAM axis', () => {
        // 1 pod: 100m CPU, 14GiB RAM. Node: 4vCPU/16GiB.
        // CPU: ceil(100/4000)=1, RAM: ceil(14336/16384)=1 → 1 node.
        // 2 pods: RAM: ceil(28672/16384)=2 → 2 nodes.
        const onePod = expandWorkloadsToPods([wl({ cpu: 100, ram: 14 * 1024, replicas: 1 })]);
        const twoPods = expandWorkloadsToPods([wl({ cpu: 100, ram: 14 * 1024, replicas: 2 })]);
        assert.equal(computePoolNodes(settings({ spareNodes: 0 }), onePod).nodes.length, 1);
        assert.equal(computePoolNodes(settings({ spareNodes: 0 }), twoPods).nodes.length, 2);
    });
});

// ── computePoolNodes — DaemonSet stamping ─────────────────────────────────────

describe('computePoolNodes — DaemonSet stamping', () => {
    it('DaemonSet pod appears on every node', () => {
        const pods = expandWorkloadsToPods([
            wl({ id: 'ds', type: 'DaemonSet',  cpu: 100, ram: 128, name: 'agent' }),
            wl({ id: 'a',  type: 'Deployment', cpu: 500, ram: 512, replicas: 4 }),
        ]);
        const { nodes, error } = computePoolNodes(settings({ spareNodes: 0, headroom: 0 }), pods);
        assert.equal(error, null);
        assert.ok(nodes.length >= 1);
        for (const node of nodes) {
            const dsOnNode = node.pods.filter(p => p.parentType === 'DaemonSet');
            assert.equal(dsOnNode.length, 1, `Node ${node.id} should have exactly 1 DS pod`);
            assert.equal(dsOnNode[0].name, 'agent');
        }
    });

    it('only DaemonSets + spareNodes=1 → 1 node stamped with DS pod', () => {
        const pods = expandWorkloadsToPods([
            wl({ id: 'ds', type: 'DaemonSet', cpu: 200, ram: 256, name: 'log' }),
        ]);
        const { nodes, error } = computePoolNodes(settings({ spareNodes: 1 }), pods);
        assert.equal(error, null);
        assert.equal(nodes.length, 1);
        assert.equal(nodes[0].pods.filter(p => p.parentType === 'DaemonSet').length, 1);
        assert.equal(nodes[0].cpuUsed, 200);
    });

    it('DaemonSet overhead > node capacity → error', () => {
        // Node: 1vCPU (1000m). DS: 1200m.
        const pods = expandWorkloadsToPods([
            wl({ id: 'ds', type: 'DaemonSet', cpu: 1200, ram: 128 }),
        ]);
        const { nodes, error } = computePoolNodes(settings({ nodeCpu: 1, nodeRam: 8 }), pods);
        assert.ok(error !== null, 'should return an error');
        assert.ok(error.includes('too small'));
        assert.equal(nodes.length, 0);
    });

    it('DaemonSet cpuUsed is included in node.cpuUsed', () => {
        const pods = expandWorkloadsToPods([
            wl({ id: 'ds', type: 'DaemonSet',  cpu: 100, ram: 100 }),
            wl({ id: 'a',  type: 'Deployment', cpu: 200, ram: 200, replicas: 1 }),
        ]);
        const { nodes } = computePoolNodes(settings({ spareNodes: 0, headroom: 0 }), pods);
        const node = nodes[0];
        // DS (100) + schedulable pod (200) = 300
        assert.equal(node.cpuUsed, 300);
    });
});

// ── computePoolNodes — auto strategy ─────────────────────────────────────────

describe('computePoolNodes — auto strategy', () => {
    it('workloads → at least 2 nodes + spareNodes', () => {
        const pods = expandWorkloadsToPods([wl({ cpu: 500, ram: 512, replicas: 2 })]);
        const { nodes, error } = computePoolNodes(settings({ strategy: 'auto', spareNodes: 1 }), pods);
        assert.equal(error, null);
        assert.equal(nodes.length, 3);  // 2 base + 1 spare
    });

    it('snaps to next standard CPU size', () => {
        // Each of 2 base nodes needs >2vCPU → should snap to 4vCPU
        const pods = expandWorkloadsToPods([wl({ cpu: 2500, ram: 512, replicas: 2 })]);
        const { nodes } = computePoolNodes(settings({ strategy: 'auto', spareNodes: 0 }), pods);
        // 2500*2 / 2 = 2500m per node → 2.5vCPU → snap to 4vCPU = 4000m
        assert.equal(nodes[0].cpu, 4000);
    });

    it('snaps to next standard RAM size', () => {
        // Each of 2 nodes needs >8GiB → snap to 16GiB
        const pods = expandWorkloadsToPods([wl({ cpu: 100, ram: 9 * 1024, replicas: 2 })]);
        const { nodes } = computePoolNodes(settings({ strategy: 'auto', spareNodes: 0 }), pods);
        assert.equal(nodes[0].ram, 16 * 1024);
    });
});

// ── computePoolNodes — 2D BFD packing ────────────────────────────────────────

describe('computePoolNodes — bin packing', () => {
    it('pods are distributed across nodes (not all on one)', () => {
        // 4 pods × 1100m CPU on a 4vCPU (4000m) node with no headroom.
        // Total = 4400m > 4000m → ceil(4400/4000) = 2 nodes, 2 pods each.
        const input = { cpu: 1100, ram: 128, replicas: 4 }
        const expected = { nodeCpu: 4, nodeRam: 32, spareNodes: 0, headroom: 0 }
        const output = expandWorkloadsToPods([wl(input)]);
        const { nodes } = computePoolNodes(settings(expected), pods);
        assert.equal(nodes.length, 2);
        // BFD places 2 pods on each node (2×1100=2200m, fits in 4000m)
        const schedulablePerNode = nodes.map(n => n.pods.filter(p => p.parentType !== 'DaemonSet').length);
        assert.deepEqual(schedulablePerNode.sort(), [2, 2]);
    });

    it('dominant-resource sort places RAM-heavy pods first when RAM is bottleneck', () => {
        // Node: 8vCPU / 8GiB (8192 MiB).
        //   A: 500m CPU,  7680 MiB RAM → dominant = max(500/8000, 7680/8192) = 0.9375 (RAM-heavy)
        //   B: 3000m CPU, 1024 MiB RAM → dominant = max(3000/8000, 1024/8192) = 0.375  (CPU-heavy)
        // A+B together = 7680+1024 = 8704 MiB > 8192 → they CANNOT share a node.
        // ceil(total_cpu=3500 / 8000) = 1, ceil(total_ram=8704 / 8192) = 2 → 2 nodes needed.
        const pods = expandWorkloadsToPods([
            wl({ id: 'b', cpu: 3000, ram: 1024, replicas: 1, name: 'cpu-heavy' }),
            wl({ id: 'a', cpu: 500,  ram: 7680, replicas: 1, name: 'ram-heavy' }),
        ]);
        const { nodes, error } = computePoolNodes(settings({
            nodeCpu: 8, nodeRam: 8, spareNodes: 0, headroom: 0,
        }), pods);
        assert.equal(error, null);
        assert.equal(nodes.length, 2);
        // Each pod must be on its own node (they exceed 8GiB combined)
        const node1Pods = nodes[0].pods.filter(p => p.parentType !== 'DaemonSet');
        const node2Pods = nodes[1].pods.filter(p => p.parentType !== 'DaemonSet');
        assert.equal(node1Pods.length, 1);
        assert.equal(node2Pods.length, 1);
    });

    it('overfit: pod wider than a node still gets placed (graceful overfit)', () => {
        // Node: 1vCPU (1000m). Pod: 1500m.
        // ceil(1500/1000) = 2 nodes created. Pod (1500m) fits in neither (> 1000m each).
        // Fallback: place in the bin with most remaining combined capacity → still placed.
        const pods = expandWorkloadsToPods([wl({ cpu: 1500, ram: 128, replicas: 1 })]);
        const { nodes, error } = computePoolNodes(settings({ nodeCpu: 1, nodeRam: 8, spareNodes: 0, headroom: 0 }), pods);
        assert.equal(error, null);
        assert.equal(nodes.length, 2);  // 2 nodes allocated for 1500m on 1000m nodes
        // Pod is placed on exactly one node (overcommitted)
        const filled = nodes.filter(n => n.pods.filter(p => p.parentType !== 'DaemonSet').length > 0);
        assert.equal(filled.length, 1);
        assert.equal(filled[0].cpuUsed, 1500);  // overcommitted: 1500 > nodeCpu 1000
    });

    it('spare nodes are excluded from active packing but still get DS pods', () => {
        // DS overhead: 50m CPU. usableCpu = 4000-50 = 3950m.
        // 2 replicas × 2000m = 4000m total. ceil(4000/3950) = 2 base nodes.
        // spareNodes=1 → finalNodes = 2+1 = 3.
        const pods = expandWorkloadsToPods([
            wl({ id: 'ds', type: 'DaemonSet',  cpu: 50,   ram: 64 }),
            wl({ id: 'a',  type: 'Deployment', cpu: 2000, ram: 512, replicas: 2 }),
        ]);
        const { nodes, error } = computePoolNodes(
            settings({ nodeCpu: 4, nodeRam: 16, spareNodes: 1, headroom: 0 }),
            pods,
        );
        assert.equal(error, null);
        assert.equal(nodes.length, 3);
        assert.equal(nodes[2].isSpare, true);
        // Spare node still gets the DaemonSet pod stamped
        assert.equal(nodes[2].pods.filter(p => p.parentType === 'DaemonSet').length, 1);
    });
});
