// @ts-check
// ==========================================
// PURE SIZING ENGINE — no DOM, no globals
// ==========================================

// computePoolNodes is a global loaded via poolSizer.js (browser: script tag; Node.js: see algorithm.test.js)

/**
 * Compute sizing for all pools given current workload and addon state.
 *
 * @param {object[]} pools       - pool objects (settings + services)
 * @param {object[]} workloads   - workload objects with poolId
 * @param {object}   vksAddons   - { addonId: boolean }
 * @param {object}   appConfig   - APP_CONFIG (platformServices, vksAddons, etc.)
 * @returns {object} { sidecarCpu, sidecarRam, poolResults, totals }
 */
function computeSizing(pools, workloads, vksAddons, appConfig) {
    // Sidecar overhead from enabled addons (e.g. Istio)
    let sidecarCpu = 0, sidecarRam = 0;
    Object.keys(vksAddons).forEach(addonId => {
        if (!vksAddons[addonId]) return;
        Object.values(appConfig.vksAddons).forEach(cat => {
            const match = cat.find(a => a.id === addonId);
            if (match && match.sidecar) { sidecarCpu += match.sidecar.cpu; sidecarRam += match.sidecar.ram; }
        });
    });

    const poolResults = pools.map((pool, index) => {
        const isFirstPool = index === 0;
        const poolWorkloads = workloads.filter(w => w.poolId === pool.id);
        const headroomMult = 1 + (pool.settings.headroom / 100);

        let wlCpuSum = 0, wlRamSum = 0, wlStorageSum = 0, dsCpuSum = 0, dsRamSum = 0;
        let podIdx = 0;
        /** @type {any[]} */
        const allPods = [];

        function addDsPod(name, cpu, ram, category, namespace) {
            allPods.push({ id: `pod-${podIdx++}`, name, cpu, ram, parentType: 'DaemonSet', parentName: name, namespace: namespace || 'kube-system', category });
            dsCpuSum += cpu; dsRamSum += ram;
        }
        function addSchedulable(name, cpu, ram, category, namespace) {
            allPods.push({ id: `pod-${podIdx++}`, name, cpu, ram, parentType: 'Deployment', parentName: name, namespace: namespace || 'kube-system', category });
            wlCpuSum += cpu; wlRamSum += ram;
        }

        // OS Reserved (always present)
        const res = appConfig.platformServices.reserved;
        addDsPod(res.label, res.cpu, res.ram, 'system', 'kube-system');

        // Platform services
        Object.keys(pool.services).forEach(svcId => {
            if (!pool.services[svcId]) return;
            const meta = [...appConfig.platformServices.nodeLevel, ...appConfig.platformServices.clusterLevel]
                .find(s => s.id === svcId);
            if (!meta) return;
            if (meta.isNodeLevel) {
                addDsPod(meta.label, meta.cpu, meta.ram, 'system', meta.namespace);
            } else {
                addSchedulable(meta.label, meta.cpu, meta.ram, 'addon', meta.namespace);
            }
        });

        // VKS Addons — cluster-level components land in Pool 1 only
        Object.keys(vksAddons).forEach(addonId => {
            if (!vksAddons[addonId]) return;
            /** @type {any | null} */
            let addonMeta = null;
            Object.values(appConfig.vksAddons).forEach(cat => {
                const m = cat.find(a => a.id === addonId);
                if (m) addonMeta = m;
            });
            if (!addonMeta) return;
            addonMeta.components.forEach(comp => {
                if (comp.isNodeLevel) {
                    addDsPod(comp.name, comp.cpu, comp.ram, 'addon', 'kube-system');
                } else if (isFirstPool) {
                    addSchedulable(comp.name, comp.cpu, comp.ram, 'addon', 'kube-system');
                }
            });
        });

        // Per-pool addons — Deploy goes to THIS pool (no isFirstPool guard)
        Object.keys(pool.addons || {}).forEach(addonId => {
            if (!pool.addons[addonId]) return;
            /** @type {any | null} */
            let addonMeta = null;
            Object.values(appConfig.vksAddons).forEach(cat => {
                const m = cat.find(a => a.id === addonId);
                if (m) addonMeta = m;
            });
            if (!addonMeta) return;
            addonMeta.components.forEach(comp => {
                if (comp.isNodeLevel) {
                    addDsPod(comp.name, comp.cpu, comp.ram, 'addon', 'kube-system');
                } else {
                    addSchedulable(comp.name, comp.cpu, comp.ram, 'addon', 'kube-system');
                }
            });
        });

        // App workloads
        poolWorkloads.forEach(wl => {
            if (wl.type === 'DaemonSet') {
                addDsPod(wl.name, wl.cpu, wl.ram, 'workload', wl.namespace);
            } else {
                const reps = parseInt(wl.replicas) || 1;
                const c = wl.cpu + sidecarCpu, r = wl.ram + sidecarRam;
                wlStorageSum += (wl.storage || 0) * reps;
                for (let i = 0; i < reps; i++) {
                    allPods.push({
                        id: `${wl.id}-${i}`,
                        name: `${wl.name}-${i + 1}`,
                        cpu: c, ram: r,
                        parentType: wl.type,
                        parentName: wl.name,
                        namespace: wl.namespace,
                        category: 'workload',
                    });
                    wlCpuSum += c; wlRamSum += r;
                }
            }
        });

        const requiredAppCpu = wlCpuSum * headroomMult;
        const requiredAppRam = wlRamSum * headroomMult;

        // Split back out for PoolResult (tested by fixtures)
        const dsPods = allPods
            .filter(p => p.parentType === 'DaemonSet')
            .map(p => ({ name: p.name, cpu: p.cpu, ram: p.ram, category: p.category }));
        const pendingClusterPods = allPods
            .filter(p => p.parentType !== 'DaemonSet')
            .map(p => ({ name: p.name, cpu: p.cpu, ram: p.ram, category: p.category }));

        const costPerCoreMonth = parseFloat(pool.settings.costPerCoreMonth) || 0;

        const { nodes, error } = computePoolNodes(pool.settings, allPods);

        // Empty pool: no schedulable work and no app workloads → don't provision spare
        // nodes (they only make sense alongside active workload). Errors from
        // undersized nodes still propagate even for empty pools.
        const isEmpty = pendingClusterPods.length === 0 && poolWorkloads.length === 0;
        const finalNodes = (isEmpty && !error) ? 0 : nodes.length;
        const nodeBins   = finalNodes > 0 ? nodes : [];
        const recCpu     = finalNodes > 0 ? nodes[0].cpu : 0;
        const recRam     = finalNodes > 0 ? nodes[0].ram : 0;

        return {
            name: pool.name,
            nodes: finalNodes,
            recCpu,
            recRam,
            requiredAppCpu,
            requiredAppRam,
            dsCpuSum,
            dsRamSum,
            wlStorageSum,
            nodeBins,
            dsPods,
            pendingClusterPods,
            error,
            costPerCoreMonth,
            poolCost: costPerCoreMonth * (recCpu / 1000) * finalNodes,
            spareNodes: pool.settings.spareNodes,
        };
    });

    const totals = {
        nodes:      poolResults.reduce((s, r) => s + r.nodes, 0),
        storageGib: poolResults.reduce((s, r) => s + r.wlStorageSum, 0),
        vcpu:       Math.round(poolResults.reduce((s, r) => s + (r.recCpu / 1000) * r.nodes, 0) * 10) / 10,
        ramGib:     Math.round(poolResults.reduce((s, r) => s + (r.recRam / 1024) * r.nodes, 0)),
        cost:       Math.round(poolResults.reduce((s, r) => s + r.poolCost, 0)),
        hasCost:    poolResults.some(r => r.costPerCoreMonth > 0),
    };

    return { sidecarCpu, sidecarRam, poolResults, totals };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { computeSizing };
}
