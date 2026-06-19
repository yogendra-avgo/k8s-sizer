// @ts-check
// ==========================================
// POOL SIZER — pure pod-level sizing engine
// ==========================================

const CPU_SIZES_VCPU = [2, 4, 8, 16, 32, 64];
const RAM_SIZES_GIB  = [4, 8, 16, 32, 64, 128, 256];

/**
 * Expand a Workload[] into individual Pod objects.
 *
 * - Deployment / StatefulSet → one Pod per replica
 * - DaemonSet                → one Pod template (stamped on every node by computePoolNodes)
 *
 * @param {Workload[]} workloads
 * @returns {Pod[]}
 */
function expandWorkloadsToPods(workloads) {
    /** @type {Pod[]} */
    const pods = [];
    for (const wl of workloads) {
        if (wl.type === 'DaemonSet') {
            pods.push({
                id:         `ds-${wl.id}`,
                name:       wl.name,
                cpu:        wl.cpu,
                ram:        wl.ram,
                parentType: 'DaemonSet',
                parentName: wl.name,
                namespace:  wl.namespace,
            });
        } else {
            const reps = parseInt(String(wl.replicas)) || 1;
            for (let i = 0; i < reps; i++) {
                pods.push({
                    id:         `${wl.id}-${i}`,
                    name:       `${wl.name}-${i + 1}`,
                    cpu:        wl.cpu,
                    ram:        wl.ram,
                    parentType: wl.type,
                    parentName: wl.name,
                    namespace:  wl.namespace,
                });
            }
        }
    }
    return pods;
}

/**
 * Compute pool node configuration from pool settings and a flat pod list.
 *
 * DaemonSet pods are stamped onto every node after schedulable pods
 * are distributed via 2D Best-Fit Decreasing (BFD), sorted by dominant
 * resource: max(pod.cpu / nodeCpu, pod.ram / nodeRam).
 *
 * @param {PoolSettings} settings
 * @param {Pod[]}        pods
 * @returns {{ nodes: PoolNode[], error: string | null }}
 */
function computePoolNodes(settings, pods) {
    const dsPods     = pods.filter(p => p.parentType === 'DaemonSet');
    const schedulable = pods.filter(p => p.parentType !== 'DaemonSet');

    // DaemonSet overhead that lands on every node
    const dsCpuSum = dsPods.reduce((s, p) => s + p.cpu, 0);
    const dsRamSum = dsPods.reduce((s, p) => s + p.ram, 0);

    const headroomMult = 1 + (settings.headroom / 100);

    // ── Determine node size ───────────────────────────────────────────────────
    let nodeCpu, nodeRam;

    if (settings.strategy === 'manual') {
        nodeCpu = settings.nodeCpu * 1000;  // vCPU → millicores
        nodeRam = settings.nodeRam * 1024;  // GiB  → MiB
    } else {
        // Auto: spread schedulable load across 2 base nodes + spare, then snap up
        if (schedulable.length === 0) return { nodes: [], error: null };

        const targetNodes = 2 + settings.spareNodes;
        const totalCpuM   = (schedulable.reduce((s, p) => s + p.cpu, 0) * headroomMult / targetNodes) + dsCpuSum;
        const totalRamMi  = (schedulable.reduce((s, p) => s + p.ram, 0) * headroomMult / targetNodes) + dsRamSum;

        nodeCpu = (CPU_SIZES_VCPU.find(c => c * 1000 >= totalCpuM) || 64) * 1000;
        nodeRam = (RAM_SIZES_GIB.find(r => r * 1024 >= totalRamMi) || 256) * 1024;
    }

    // ── Usable capacity (per node after DaemonSet overhead) ───────────────────
    const usableCpu = nodeCpu - dsCpuSum;
    const usableRam = nodeRam - dsRamSum;

    if (usableCpu <= 0 || usableRam <= 0) {
        return {
            nodes: [],
            error: `Node size (${nodeCpu / 1000}vCPU / ${nodeRam / 1024}GiB) is too small for DaemonSet overhead ` +
                   `(${(dsCpuSum / 1000).toFixed(2)}vCPU / ${(dsRamSum / 1024).toFixed(2)}GiB)`,
        };
    }

    // ── Node count ────────────────────────────────────────────────────────────
    let finalNodes;

    if (settings.strategy === 'manual') {
        if (schedulable.length === 0) {
            finalNodes = settings.spareNodes;
        } else {
            const totalCpu = schedulable.reduce((s, p) => s + p.cpu, 0) * headroomMult;
            const totalRam = schedulable.reduce((s, p) => s + p.ram, 0) * headroomMult;
            const base = Math.max(
                Math.ceil(totalCpu / usableCpu),
                Math.ceil(totalRam / usableRam),
                1
            );
            finalNodes = base + settings.spareNodes;
        }
    } else {
        finalNodes = 2 + settings.spareNodes;
    }

    if (finalNodes === 0) return { nodes: [], error: null };

    // ── Create nodes, stamp DaemonSet pods onto every node ────────────────────
    const spareCount = settings.spareNodes || 0;
    const nodes = Array.from({ length: finalNodes }, (_, i) => ({
        id:      i + 1,
        cpu:     nodeCpu,
        ram:     nodeRam,
        pods:    dsPods.map(ds => ({ ...ds })),
        cpuUsed: dsCpuSum,
        ramUsed: dsRamSum,
        isSpare: spareCount > 0 && i >= finalNodes - spareCount,
    }));

    // ── 2D BFD: dominant-resource sort, best-fit placement ───────────────────
    const sorted = [...schedulable].sort((a, b) => {
        const scoreA = Math.max(a.cpu / nodeCpu, a.ram / nodeRam);
        const scoreB = Math.max(b.cpu / nodeCpu, b.ram / nodeRam);
        return scoreB - scoreA;
    });

    const workloadNodes = nodes.filter(n => !n.isSpare);
    for (const pod of sorted) {
        // Best-fit: lowest cpuUsed bin that fits both dimensions
        let target = null;
        for (const node of workloadNodes) {
            if (node.cpuUsed + pod.cpu <= nodeCpu && node.ramUsed + pod.ram <= nodeRam) {
                if (!target || node.cpuUsed < target.cpuUsed) target = node;
            }
        }
        // Graceful overfit: bin with most remaining combined capacity
        if (!target) {
            target = workloadNodes.reduce((best, node) => {
                const rem     = (nodeCpu - node.cpuUsed) + (nodeRam - node.ramUsed);
                const bestRem = (nodeCpu - best.cpuUsed) + (nodeRam - best.ramUsed);
                return rem > bestRem ? node : best;
            });
        }
        target.pods.push(pod);
        target.cpuUsed += pod.cpu;
        target.ramUsed += pod.ram;
    }

    return { nodes, error: null };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { expandWorkloadsToPods, computePoolNodes };
}
