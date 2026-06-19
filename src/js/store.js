// ================================================================
// Alpine Store — k8s-sizer
// ================================================================

// ── Helpers ──────────────────────────────────────────────────────
function _esc(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function _defaultAddons() {
    const addons = {};
    Object.values(APP_CONFIG.vksAddons).flat()
        .filter(a => !a.scope || a.scope === 'cluster')
        .forEach(a => { addons[a.id] = a.defaultChecked; });
    return addons;
}

function _defaultPoolAddons() {
    const addons = {};
    Object.values(APP_CONFIG.vksAddons).flat()
        .filter(a => a.scope === 'pool')
        .forEach(a => { addons[a.id] = a.defaultChecked; });
    return addons;
}

function _defaultClusterDaemonSets() {
    const s = {};
    APP_CONFIG.platformServices.nodeLevel.forEach(svc => { s[svc.id] = true; });
    return s;
}

function _defaultServices() {
    const svc = {};
    [...APP_CONFIG.platformServices.nodeLevel, ...APP_CONFIG.platformServices.clusterLevel]
        .forEach(s => { svc[s.id] = true; });
    return svc;
}

function createBlankCluster(name) {
    const id = 'cluster-' + Date.now();
    const poolId = 'pool-' + (Date.now() + 1);
    return {
        id, name,
        pools: [{ id: poolId, name: 'Default Pool', settings: { strategy: 'auto', nodeCpu: 4, nodeRam: 16, headroom: 20, spareNodes: 1, costPerCoreMonth: '' }, services: _defaultServices(), addons: _defaultPoolAddons() }],
        activePoolId: poolId,
        workloads: [],
        vksAddons: _defaultAddons(),
        coreDnsPoolId: poolId
    };
}

// ── Alpine Store ──────────────────────────────────────────────────
// Initialize default cluster before Alpine processes anything
const _defaultCluster = createBlankCluster('Cluster 1');

document.addEventListener('alpine:init', () => {
    Alpine.store('app', {

        // ── State ─────────────────────────────────────────────────
        clusters: [_defaultCluster],
        activeClusterId: _defaultCluster.id,
        pools: [],
        activePoolId: null,
        workloads: [],
        editingWorkloadId: null,
        globalVksAddons: {},
        clusterResults: {},
        showResults: false,
        view: 'editor',
        clusterDaemonSets: {},
        coreDnsPoolId: null,
        presenterAllResults: [],
        hasUnexportedChanges: false,

        // Form state for add/edit workload panel
        wlForm: {
            namespace: 'default',
            name: '',
            type: 'Deployment',
            replicas: 1,
            cpu: 250,
            ram: 512,
            image: 150,
            storage: 0
        },

        // Workload Library dialog state
        libSearch: '',
        libCategoryFilter: 'All',
        libSelectedKeys: [],
        libDialogNamespace: 'default',
        libDialogPrefix: '',

        // ── Getters ───────────────────────────────────────────────
        get activePool() {
            return this.pools.find(p => p.id === this.activePoolId) || null;
        },
        get activeCluster() {
            return this.clusters.find(c => c.id === this.activeClusterId) || null;
        },
        get vksAddonCategories() {
            return Object.entries(APP_CONFIG.vksAddons).map(([category, addons]) => ({ category, addons }));
        },
        // Flat row array for the workload table: pool-header → ns-header → workload rows
        get libCategories() {
            return ['All', ...Object.keys(APP_CONFIG.workloadLibrary)];
        },
        get libFilteredApps() {
            const q = this.libSearch.trim().toLowerCase();
            const cat = this.libCategoryFilter;
            const results = [];
            for (const [category, apps] of Object.entries(APP_CONFIG.workloadLibrary)) {
                if (cat !== 'All' && cat !== category) continue;
                for (const app of apps) {
                    if (q && !app.label.toLowerCase().includes(q) &&
                        !app.description.toLowerCase().includes(q) &&
                        !category.toLowerCase().includes(q)) continue;
                    results.push({ category, app });
                }
            }
            return results;
        },
        get workloadRows() {
            const rows = [];
            this.pools.forEach(pool => {
                const poolWls = this.workloads.filter(w => w.poolId === pool.id);
                if (!poolWls.length) return;
                rows.push({ rowType: 'pool', id: 'ph-' + pool.id, label: pool.name, count: poolWls.length, pool, poolId: pool.id, nsId: null, wl: null });
                const namespaces = [...new Set(poolWls.map(w => w.namespace || 'default'))];
                namespaces.forEach(ns => {
                    const nsWls = poolWls.filter(w => (w.namespace || 'default') === ns);
                    rows.push({ rowType: 'ns', id: 'nh-' + pool.id + '-' + ns, label: ns, count: nsWls.length, pool, poolId: pool.id, nsId: ns, wl: null });
                    nsWls.forEach(wl => rows.push({ rowType: 'wl', id: 'wl-' + wl.id, pool, poolId: pool.id, nsId: ns, wl, label: null, count: 0 }));
                });
            });
            return rows;
        },

        get clusterAddonCategories() {
            return Object.entries(APP_CONFIG.vksAddons)
                .map(([category, addons]) => ({ category, addons: addons.filter(a => a.scope === 'cluster') }))
                .filter(cat => cat.addons.length > 0);
        },
        get poolAddonCategories() {
            return Object.entries(APP_CONFIG.vksAddons)
                .map(([category, addons]) => ({ category, addons: addons.filter(a => a.scope === 'pool') }))
                .filter(cat => cat.addons.length > 0);
        },
        get presenterPoolResults() {
            const cr = this.clusterResults[this.activeClusterId];
            return this.pools.map(pool => ({
                pool,
                workloads: this.workloads.filter(w => w.poolId === pool.id),
                result: cr?.poolResultsFull?.find(pr => pr.name === pool.name) || null,
            }));
        },
        get presenterClusterConfig() {
            const enabledClusterAddons = Object.keys(this.globalVksAddons)
                .filter(id => this.globalVksAddons[id])
                .map(id => {
                    let label = id;
                    Object.values(APP_CONFIG.vksAddons).forEach(cat => {
                        const m = cat.find(a => a.id === id);
                        if (m) label = m.label;
                    });
                    return label;
                });
            const coreDnsPool = this.pools.find(p => p.id === this.coreDnsPoolId);
            return {
                daemonSets: APP_CONFIG.platformServices.nodeLevel.filter(s => this.clusterDaemonSets[s.id]),
                coreDns: coreDnsPool ? coreDnsPool.name : null,
                addons: enabledClusterAddons,
            };
        },
        get presenterTotals() {
            return this.clusterResults[this.activeClusterId]?.totals || null;
        },
        get presenterGlobalStats() {
            let totalClusters = 0, totalPools = 0, totalPods = 0;
            let totalNodes = 0, totalVcpu = 0, totalRam = 0, totalCost = 0;

            this.clusters.forEach(cluster => {
                totalClusters++;
                totalPools += cluster.pools.length;
                totalPods += cluster.workloads.length;

                const cr = this.clusterResults[cluster.id];
                if (cr?.totals) {
                    totalNodes += cr.totals.nodes;
                    totalVcpu += cr.totals.vcpu;
                    totalRam += cr.totals.ramGib;
                    totalCost += cr.totals.cost;
                }
            });

            return {
                clusterCount: totalClusters,
                poolCount: totalPools,
                podCount: totalPods,
                totalNodes,
                totalVcpu,
                totalRam,
                totalCost,
            };
        },
        get presenterSummaryTable() {
            const rows = [];
            let grandTotalPods = 0, grandTotalNodes = 0, grandTotalVcpu = 0, grandTotalRam = 0, grandTotalStorage = 0, grandTotalCost = 0;

            this.clusters.forEach(cluster => {
                let clusterPods = 0, clusterNodes = 0, clusterVcpu = 0, clusterRam = 0, clusterStorage = 0, clusterCost = 0;

                cluster.pools.forEach(pool => {
                    const poolWorkloads = cluster.workloads.filter(w => w.poolId === pool.id);
                    const poolStorage = poolWorkloads.reduce((sum, w) => sum + ((w.storage || 0) * (w.replicas || 1)), 0);
                    const cr = this.clusterResults[cluster.id];
                    const poolResult = cr?.poolResultsFull?.find(pr => pr.name === pool.name);

                    const poolPods = poolWorkloads.length;
                    const poolNodes = poolResult?.nodes || 0;
                    const poolVcpu = poolResult ? (poolResult.recCpu / 1000).toFixed(1) : 0;
                    const poolRam = poolResult ? (poolResult.recRam / 1024).toFixed(0) : 0;
                    const poolCost = poolResult?.poolCost || 0;

                    rows.push({
                        type: 'pool',
                        clusterName: cluster.name,
                        poolName: pool.name,
                        podCount: poolPods,
                        nodes: poolNodes,
                        cpu: poolVcpu,
                        ram: poolRam,
                        storage: poolStorage,
                        cost: poolCost,
                    });

                    clusterPods += poolPods;
                    clusterNodes += poolNodes;
                    clusterVcpu += parseFloat(poolVcpu) || 0;
                    clusterRam += parseFloat(poolRam) || 0;
                    clusterStorage += poolStorage;
                    clusterCost += poolCost;
                });

                // Cluster summary row
                rows.push({
                    type: 'cluster-summary',
                    clusterName: cluster.name,
                    poolName: '(Cluster Total)',
                    podCount: clusterPods,
                    nodes: clusterNodes,
                    cpu: clusterVcpu.toFixed(1),
                    ram: clusterRam.toFixed(0),
                    storage: clusterStorage,
                    cost: clusterCost,
                });

                grandTotalPods += clusterPods;
                grandTotalNodes += clusterNodes;
                grandTotalVcpu += clusterVcpu;
                grandTotalRam += clusterRam;
                grandTotalStorage += clusterStorage;
                grandTotalCost += clusterCost;
            });

            // Grand total row
            rows.push({
                type: 'grand-total',
                clusterName: '(Grand Total)',
                poolName: '',
                podCount: grandTotalPods,
                nodes: grandTotalNodes,
                cpu: grandTotalVcpu.toFixed(1),
                ram: grandTotalRam.toFixed(0),
                storage: grandTotalStorage,
                cost: grandTotalCost,
            });

            return rows;
        },

        // ── Init ──────────────────────────────────────────────────
        init() {
            // Load the default cluster (created before Alpine init)
            const initial = this.clusters[0];
            if (initial) this._loadClusterHot(initial);
        },

        // ── Cluster methods ───────────────────────────────────────
        _loadClusterHot(c) {
            this.pools = JSON.parse(JSON.stringify(c.pools));
            this.activePoolId = c.activePoolId;
            this.workloads = JSON.parse(JSON.stringify(c.workloads));
            this.globalVksAddons = JSON.parse(JSON.stringify(c.vksAddons));
            this.coreDnsPoolId = c.coreDnsPoolId || (c.pools[0] ? c.pools[0].id : null);
            this.clusterDaemonSets = _defaultClusterDaemonSets();
            if (this.pools[0]) {
                APP_CONFIG.platformServices.nodeLevel.forEach(svc => {
                    this.clusterDaemonSets[svc.id] = this.pools[0].services[svc.id] !== false;
                });
            }
        },
        saveActiveCluster() {
            const c = this.clusters.find(c => c.id === this.activeClusterId);
            if (!c) return;
            c.pools = JSON.parse(JSON.stringify(this.pools));
            c.activePoolId = this.activePoolId;
            c.workloads = JSON.parse(JSON.stringify(this.workloads));
            c.vksAddons = JSON.parse(JSON.stringify(this.globalVksAddons));
            c.coreDnsPoolId = this.coreDnsPoolId;
        },
        addCluster() {
            this.saveActiveCluster();
            const name = prompt('New cluster name:', `Cluster ${this.clusters.length + 1}`);
            if (!name || !name.trim()) return;
            const c = createBlankCluster(name.trim());
            this.clusters.push(c);
            this.activeClusterId = c.id;
            this._loadClusterHot(c);
            this.cancelEdit();
            this.showResults = false;
            this._markChanged();
        },
        deleteCluster(id) {
            if (this.clusters.length <= 1) { alert('You must have at least one cluster.'); return; }
            const c = this.clusters.find(c => c.id === id);
            if (!confirm(`Delete cluster "${c.name}" and all its workloads?`)) return;
            this.clusters = this.clusters.filter(c => c.id !== id);
            delete this.clusterResults[id];
            if (this.activeClusterId === id) {
                this.activeClusterId = this.clusters[0].id;
                this._loadClusterHot(this.clusters[0]);
                this.cancelEdit();
                this.showResults = false;
            }
            this._markChanged();
        },
        renameCluster(id) {
            const c = this.clusters.find(c => c.id === id);
            if (!c) return;
            const n = prompt('Rename cluster:', c.name);
            if (!n || !n.trim()) return;
            c.name = n.trim();
            if (this.clusterResults[id]) this.clusterResults[id].clusterName = c.name;
        },
        switchCluster(id) {
            if (id === this.activeClusterId) return;
            this.saveActiveCluster();
            this.activeClusterId = id;
            this._loadClusterHot(this.clusters.find(c => c.id === id));
            this.cancelEdit();
            this.showResults = false;
        },
        cloneCluster(id) {
            this.saveActiveCluster();
            const src = this.clusters.find(c => c.id === id);
            if (!src) return;
            const name = prompt('Name for cloned cluster:', `${src.name} (copy)`);
            if (!name || !name.trim()) return;
            const poolIdMap = {};
            const cloneTs = Date.now();
            src.pools.forEach((p, i) => {
                poolIdMap[p.id] = 'pool-' + (cloneTs + i) + '-' + Math.round(Math.random() * 1e6);
            });
            const newPools = src.pools.map(p => ({ ...JSON.parse(JSON.stringify(p)), id: poolIdMap[p.id] }));
            const newWorkloads = src.workloads
                .filter(w => poolIdMap[w.poolId])
                .map((w, i) => ({ ...JSON.parse(JSON.stringify(w)), id: cloneTs + i + Math.random(), poolId: poolIdMap[w.poolId] }));
            this.clusters.push({
                id: 'cluster-' + Date.now() + '-' + Math.round(Math.random() * 1e6),
                name: name.trim(),
                pools: newPools,
                activePoolId: poolIdMap[src.activePoolId] || (newPools[0] ? newPools[0].id : null),
                workloads: newWorkloads,
                vksAddons: JSON.parse(JSON.stringify(src.vksAddons)),
                coreDnsPoolId: poolIdMap[src.coreDnsPoolId] || null,
            });
            this._markChanged();
        },
        _transferPool(copy) {
            if (this.clusters.length < 2) return alert('No other clusters exist.');
            if (!copy && this.pools.length <= 1) return alert('Cannot move the last pool — add another pool first.');
            const others = this.clusters.filter(c => c.id !== this.activeClusterId);
            let targetCluster;
            if (others.length === 1) {
                targetCluster = others[0];
            } else {
                const names = others.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                const choice = prompt(`${copy ? 'Copy' : 'Move'} pool "${this.activePool?.name}" to which cluster?\n\n${names}\n\nEnter number:`);
                if (!choice) return;
                const idx = parseInt(choice) - 1;
                if (isNaN(idx) || idx < 0 || idx >= others.length) return alert('Invalid selection.');
                targetCluster = others[idx];
            }
            this.saveActiveCluster();
            const activeCluster = this.clusters.find(c => c.id === this.activeClusterId);
            const poolSnap = JSON.parse(JSON.stringify(activeCluster.pools.find(p => p.id === this.activePoolId)));
            const wlSnap = activeCluster.workloads.filter(w => w.poolId === this.activePoolId).map(w => JSON.parse(JSON.stringify(w)));
            if (copy) {
                const copyTs = Date.now();
                const newPoolId = 'pool-' + copyTs + '-' + Math.round(Math.random() * 1e6);
                poolSnap.id = newPoolId;
                targetCluster.pools.push(poolSnap);
                targetCluster.workloads.push(...wlSnap.map((w, i) => ({ ...w, id: copyTs + i + Math.random(), poolId: newPoolId })));
            } else {
                activeCluster.pools = activeCluster.pools.filter(p => p.id !== this.activePoolId);
                activeCluster.workloads = activeCluster.workloads.filter(w => w.poolId !== this.activePoolId);
                activeCluster.activePoolId = activeCluster.pools[0]?.id || null;
                targetCluster.pools.push(poolSnap);
                targetCluster.workloads.push(...wlSnap);
                this._loadClusterHot(activeCluster);
            }
            this._markChanged();
        },

        // ── Pool methods ──────────────────────────────────────────
        createNewPool(customName, isFirst) {
            const poolId = 'pool-' + Date.now();
            const poolName = customName || prompt('Enter Node Pool Name:', `Pool ${this.pools.length + 1}`);
            if (!poolName) return;
            const previousPool = this.pools.length > 0 ? this.activePool : null;
            const newPool = { id: poolId, name: poolName, settings: { strategy: 'auto', nodeCpu: 4, nodeRam: 16, headroom: 20, spareNodes: 1, costPerCoreMonth: '' }, services: {}, addons: _defaultPoolAddons() };
            [...APP_CONFIG.platformServices.nodeLevel, ...APP_CONFIG.platformServices.clusterLevel].forEach(svc => {
                if (isFirst) newPool.services[svc.id] = true;
                else if (previousPool) newPool.services[svc.id] = svc.isNodeLevel ? previousPool.services[svc.id] : false;
                else newPool.services[svc.id] = false;
            });
            this.pools.push(newPool);
            this.activePoolId = poolId;
            this._markChanged();
        },
        selectPool(poolId) {
            if (poolId === this.activePoolId) return;
            this.activePoolId = poolId;
        },
        deleteCurrentPool() {
            if (this.pools.length <= 1) return alert('You must have at least one Node Pool.');
            if (confirm(`Delete node pool "${this.activePool.name}"?`)) {
                this.workloads = this.workloads.filter(w => w.poolId !== this.activePoolId);
                this.pools = this.pools.filter(p => p.id !== this.activePoolId);
                this.activePoolId = this.pools[0].id;
                this._markChanged();
            }
        },
        renamePool(id) {
            const pool = this.pools.find(p => p.id === id);
            if (!pool) return;
            const n = prompt('Rename pool:', pool.name);
            if (!n || !n.trim()) return;
            pool.name = n.trim();
        },
        toggleAllServices(state) {
            const pool = this.activePool;
            if (!pool) return;
            Object.keys(pool.services).forEach(id => { pool.services[id] = state; });
        },
        setView(v) {
            this.saveActiveCluster();
            this.view = v;
            if (v === 'presenter') this._calculateAllForPresenter();
        },
        setClusterDaemonSet(id, val) {
            this.clusterDaemonSets[id] = val;
            this.pools.forEach(p => { p.services[id] = val; });
        },
        setCoreDnsPool(poolId) {
            this.coreDnsPoolId = poolId || null;
            this.pools.forEach(p => { p.services['addCoreDns'] = (p.id === poolId); });
        },
        toggleAllPoolAddons(state) {
            const pool = this.activePool;
            if (!pool || !pool.addons) return;
            Object.keys(pool.addons).forEach(id => { pool.addons[id] = state; });
        },
        addonLabel(id) {
            let label = id;
            Object.values(APP_CONFIG.vksAddons).forEach(cat => {
                const m = cat.find(a => a.id === id);
                if (m) label = m.label;
            });
            return label;
        },

        _calculateAllForPresenter() {
            this.presenterAllResults = this.clusters.map(cluster => {
                const pools = JSON.parse(JSON.stringify(cluster.pools));
                const workloads = JSON.parse(JSON.stringify(cluster.workloads));
                const vksAddons = JSON.parse(JSON.stringify(cluster.vksAddons || _defaultAddons()));
                const coreDnsPoolId = cluster.coreDnsPoolId || (pools[0] ? pools[0].id : null);

                // Apply coreDNS targeting and platform daemonset state from pool services
                pools.forEach(p => {
                    if (p.services) p.services['addCoreDns'] = (p.id === coreDnsPoolId);
                });

                const result = computeSizing(pools, workloads, vksAddons, APP_CONFIG);
                const { sidecarCpu, sidecarRam, poolResults, totals } = result;

                // Cluster config summary
                const clusterDaemonSets = APP_CONFIG.platformServices.nodeLevel.filter(s =>
                    pools[0] && pools[0].services[s.id] !== false
                );
                const coreDnsPoolName = (pools.find(p => p.id === coreDnsPoolId) || {}).name || null;
                const enabledClusterAddons = Object.keys(vksAddons).filter(id => vksAddons[id]).map(id => this.addonLabel(id));

                // Build per-pool result data with vis HTML
                const poolsWithResults = pools.map((pool, i) => {
                    const pr = poolResults[i];
                    const poolWorkloads = workloads.filter(w => w.poolId === pool.id);
                    const enabledAddons = Object.entries(pool.addons || {})
                        .filter(([, v]) => v)
                        .map(([addonId]) => this.addonLabel(addonId));

                    let visHtml = '';
                    if (pr.error) {
                        visHtml = `<div class="pool-error"><strong>Error:</strong> ${_esc(pr.error)}</div>`;
                    } else if (pr.nodes > 30) {
                        visHtml = `<div class="vis-skip-notice">Visual rendering skipped (${pr.nodes} nodes &gt; 30-node limit)</div>`;
                    } else if (pr.nodes > 0) {
                        const nodeHtml = pr.nodeBins.map(node => {
                            const podHtml = node.pods.map(p =>
                                `<div class="vis-pod ${p.category}"><span class="vis-pod-name" title="${_esc(p.name)}">${_esc(p.name)}</span><span class="vis-pod-metrics">${p.cpu}m/${p.ram}Mi</span></div>`
                            ).join('');
                            const freeCpu = Math.max(0, node.cpu - node.cpuUsed);
                            const freeRam = Math.max(0, node.ram - node.ramUsed);
                            const footer = freeCpu > 0 || freeRam > 0
                                ? `<div class="vis-pod headroom"><span>Headroom: ${freeCpu}m / ${freeRam}Mi</span></div>`
                                : node.cpuUsed > node.cpu || node.ramUsed > node.ram
                                ? `<div class="vis-pod overfill"><span>! Overfilled</span></div>` : '';
                            return `<div class="vis-node${node.isSpare ? ' vis-node--spare' : ''}"><div class="vis-node-header">Node ${node.id}${node.isSpare ? ' 🔒 Spare' : ''} (${node.cpu/1000} vCPU, ${node.ram/1024} GiB)</div>${podHtml}${footer}</div>`;
                        }).join('');
                        visHtml = `<div class="vis-grid">${nodeHtml}</div>`;
                    }

                    return { pool, pr, poolWorkloads, enabledAddons, visHtml };
                });

                return {
                    cluster,
                    clusterDaemonSets,
                    coreDnsPoolName,
                    enabledClusterAddons,
                    totals,
                    sidecarCpu, sidecarRam,
                    poolsWithResults,
                };
            });
        },

        // ── Workload methods ──────────────────────────────────────
        saveWorkload() {
            if (!this.activePoolId) return alert('Please create a node pool first.');
            const f = this.wlForm;
            const wl = {
                namespace: f.namespace || 'default',
                name: f.name || 'Unnamed-Workload',
                type: f.type,
                replicas: f.type === 'DaemonSet' ? 'Per Node' : (parseInt(f.replicas) || 1),
                cpu: parseInt(f.cpu) || 0,
                ram: parseInt(f.ram) || 0,
                image: parseInt(f.image) || 0,
                storage: parseInt(f.storage) || 0
            };
            if (this.editingWorkloadId) {
                const idx = this.workloads.findIndex(w => w.id === this.editingWorkloadId);
                if (idx > -1) { wl.id = this.workloads[idx].id; wl.poolId = this.workloads[idx].poolId; this.workloads[idx] = wl; }
                this.cancelEdit();
            } else {
                wl.id = Date.now() + Math.random(); wl.poolId = this.activePoolId;
                this.workloads.push(wl);
                this.wlForm.name = '';
            }
            this._markChanged();
        },
        editWorkload(id) {
            const wl = this.workloads.find(w => w.id === id);
            if (!wl) return;
            this.editingWorkloadId = id;
            this.wlForm = {
                namespace: wl.namespace || 'default',
                name: wl.name,
                type: wl.type,
                replicas: wl.type === 'DaemonSet' ? 1 : wl.replicas,
                cpu: wl.cpu,
                ram: wl.ram,
                image: wl.image,
                storage: wl.storage
            };
            if (this.activePoolId !== wl.poolId) this.selectPool(wl.poolId);
            document.getElementById('wlName').scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
        cancelEdit() {
            this.editingWorkloadId = null;
            this.wlForm = { namespace: 'default', name: '', type: 'Deployment', replicas: 1, cpu: 250, ram: 512, image: 150, storage: 0 };
        },
        _addWorkload(data) {
            if (!this.activePoolId) return alert('Please create a node pool first.');
            this.workloads.push({ ...data, id: Date.now() + Math.random(), poolId: this.activePoolId });
            this._markChanged();
        },
        addTemplate(type) {
            if (!APP_CONFIG.templates[type]) return;
            const prefix = document.getElementById('tplPrefix').value.trim();
            const ns = document.getElementById('tplNamespace').value.trim() || 'default';
            APP_CONFIG.templates[type].workloads.forEach(wlData => {
                const d = { ...wlData, namespace: ns };
                if (prefix) d.name = `${prefix}${d.name}`;
                this._addWorkload(d);
            });
        },
        openLibDialog() {
            this.libSearch = '';
            this.libCategoryFilter = 'All';
            this.libSelectedKeys = [];
            this.libDialogNamespace = document.getElementById('tplNamespace')?.value?.trim() || 'default';
            this.libDialogPrefix = document.getElementById('tplPrefix')?.value?.trim() || '';
            document.getElementById('libDialog').showModal();
        },
        libToggle(cat, id) {
            const key = `${cat}|${id}`;
            const idx = this.libSelectedKeys.indexOf(key);
            if (idx === -1) this.libSelectedKeys.push(key);
            else this.libSelectedKeys.splice(idx, 1);
        },
        libIsSelected(cat, id) {
            return this.libSelectedKeys.includes(`${cat}|${id}`);
        },
        libSelectAll() {
            this.libSelectedKeys = this.libFilteredApps.map(({ category, app }) => `${category}|${app.id}`);
        },
        libClearSelection() {
            this.libSelectedKeys = [];
        },
        addSelectedFromLibrary() {
            if (!this.libSelectedKeys.length) return;
            const ns = this.libDialogNamespace.trim() || 'default';
            const prefix = this.libDialogPrefix.trim();
            this.libSelectedKeys.forEach(key => {
                const sepIdx = key.indexOf('|');
                const cat = key.slice(0, sepIdx);
                const id = key.slice(sepIdx + 1);
                const apps = APP_CONFIG.workloadLibrary[cat];
                if (!apps) return;
                const app = apps.find(a => a.id === id);
                if (!app) return;
                app.workloads.forEach(wlData => {
                    const d = { ...wlData, namespace: ns };
                    if (prefix) d.name = `${prefix}${d.name}`;
                    this._addWorkload(d);
                });
            });
            document.getElementById('libDialog').close();
            this.libSelectedKeys = [];
        },
        addFromLibrary(category, appId) {
            const apps = APP_CONFIG.workloadLibrary[category];
            if (!apps) return;
            const app = apps.find(a => a.id === appId);
            if (!app) return;
            const prefix = document.getElementById('tplPrefix')?.value?.trim() || '';
            const ns = document.getElementById('tplNamespace')?.value?.trim() || 'default';
            app.workloads.forEach(wlData => {
                const d = { ...wlData, namespace: ns };
                if (prefix) d.name = `${prefix}${d.name}`;
                this._addWorkload(d);
            });
        },
        addSingleWorkload(type, size) {
            const SIZES = { small: { cpu: 250, ram: 500 }, medium: { cpu: 500, ram: 2048 }, large: { cpu: 1000, ram: 4096 } };
            const preset = SIZES[size] || SIZES.medium;
            const prefix = document.getElementById('tplPrefix').value.trim();
            const ns = document.getElementById('tplNamespace').value.trim() || 'default';
            const suffix = size ? `-${size}` : '';
            let wl = { namespace: ns, type, image: 150, cpu: preset.cpu, ram: preset.ram };
            if (type === 'Deployment')       { wl.name = `Simple-Deployment${suffix}`;  wl.replicas = 2; wl.storage = 0; }
            else if (type === 'StatefulSet') { wl.name = `Simple-StatefulSet${suffix}`; wl.replicas = 1; wl.storage = size === 'large' ? 50 : size === 'medium' ? 20 : 10; }
            else                             { wl.name = `Simple-DaemonSet${suffix}`;   wl.replicas = 'Per Node'; wl.storage = 0; }
            if (prefix) wl.name = `${prefix}${wl.name}`;
            this._addWorkload(wl);
        },
        removeWorkload(id) {
            if (this.editingWorkloadId === id) this.cancelEdit();
            this.workloads = this.workloads.filter(w => w.id !== id);
            this._markChanged();
        },
        clearWorkloads() {
            if (confirm('Clear all workloads across ALL pools?')) {
                this.cancelEdit();
                this.workloads = [];
                this._markChanged();
            }
        },
        exportWorkloadsByRow(row) {
            if (row.rowType === 'pool') this.exportWorkloadsCSV('pool', encodeURIComponent(row.poolId));
            else if (row.rowType === 'ns') this.exportWorkloadsCSV('namespace', encodeURIComponent(row.nsId), encodeURIComponent(row.poolId));
        },
        exportWorkloadsCSV(scope, filterId, poolId) {
            this.saveActiveCluster();
            let filtered = this.workloads;
            let filename = 'workloads';
            const clusterName = (this.activeCluster || {}).name || 'cluster';

            if (scope === 'pool') {
                const pid = decodeURIComponent(filterId || '');
                filtered = this.workloads.filter(w => w.poolId === pid);
                const p = this.pools.find(p => p.id === pid);
                filename = `workloads-pool-${(p ? p.name : pid).replace(/\s+/g, '-')}`;
            } else if (scope === 'namespace') {
                const ns = decodeURIComponent(filterId || '');
                const pid = poolId ? decodeURIComponent(poolId) : null;
                filtered = this.workloads.filter(w => (w.namespace || 'default') === ns && (!pid || w.poolId === pid));
                filename = `workloads-ns-${ns.replace(/\s+/g, '-')}`;
            } else {
                filename = `workloads-${clusterName.replace(/\s+/g, '-')}`;
            }

            const lines = ['Cluster,Node Pool,Namespace,Name,Type,Replicas,CPU(m),RAM(Mi),ImageSize(Mi),Storage(Gi)'];
            filtered.forEach(wl => {
                const reps = wl.type === 'DaemonSet' ? 1 : wl.replicas;
                const pool = this.pools.find(p => p.id === wl.poolId);
                const poolName = pool ? pool.name : '';
                lines.push([clusterName, poolName, wl.namespace || 'default', wl.name, wl.type, reps, wl.cpu, wl.ram, wl.image || 0, wl.storage || 0].join(','));
            });
            const a = document.createElement('a');
            a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(lines.join('\n'));
            a.download = filename + '.csv';
            a.click();
        },
        importCSV(event) {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                const lines = e.target.result.split('\n');
                const start = lines[0].toLowerCase().includes('cpu') ? 1 : 0;
                this.saveActiveCluster();
                for (let i = start; i < lines.length; i++) {
                    if (!lines[i].trim()) continue;
                    const cols = lines[i].split(',');
                    if (cols.length < 7) continue;
                    const clusterName = cols[0].trim();
                    const poolName = cols[1].trim();
                    const namespace = cols[2].trim() || 'default';
                    const name = cols[3].trim();
                    const type = cols[4].trim() || 'Deployment';
                    const replicas = type === 'DaemonSet' ? 'Per Node' : (parseInt(cols[5]) || 1);
                    const cpu = parseInt(cols[6]) || 0;
                    const ram = parseInt(cols[7]) || 0;
                    const image = parseInt(cols[8]) || 0;
                    const storage = parseInt(cols[9]) || 0;

                    let cluster = this.clusters.find(c => c.name === clusterName);
                    if (!cluster) {
                        const cid = 'cluster-' + Date.now() + '-' + Math.round(Math.random() * 1e6);
                        cluster = { id: cid, name: clusterName, pools: [], activePoolId: null, workloads: [], vksAddons: _defaultAddons(), coreDnsPoolId: null };
                        this.clusters.push(cluster);
                    }

                    let pool = cluster.pools.find(p => p.name === poolName);
                    if (!pool) {
                        pool = { id: 'pool-' + Date.now() + '-' + Math.round(Math.random() * 1e6), name: poolName, settings: { strategy: 'auto', nodeCpu: 4, nodeRam: 16, headroom: 20, spareNodes: 1, costPerCoreMonth: '' }, services: _defaultServices(), addons: _defaultPoolAddons() };
                        cluster.pools.push(pool);
                        if (!cluster.activePoolId) { cluster.activePoolId = pool.id; cluster.coreDnsPoolId = pool.id; }
                    }

                    cluster.workloads.push({ id: Date.now() + Math.random(), poolId: pool.id, namespace, name, type, replicas, cpu, ram, image, storage });
                }
                const active = this.clusters.find(c => c.id === this.activeClusterId);
                if (active) this._loadClusterHot(active);
                this._markChanged();
            };
            reader.readAsText(file);
            event.target.value = '';
        },
        exportJSON() {
            this.saveActiveCluster();
            const state = { version: 2, activeClusterId: this.activeClusterId, clusters: this.clusters };
            const a = document.createElement('a');
            a.href = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state, null, 2));
            a.download = 'k8s-sizing.json';
            a.click();
            this.hasUnexportedChanges = false;
        },

        _markChanged() {
            this.hasUnexportedChanges = true;
        },
        importJSON(event) {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const state = JSON.parse(e.target.result);
                    if (state.version === 2 && state.clusters) {
                        this.clusters = state.clusters;
                        this.activeClusterId = state.activeClusterId || this.clusters[0].id;
                    } else {
                        const id = 'cluster-' + Date.now();
                        this.clusters = [{ id, name: 'Cluster 1', pools: state.pools || [], activePoolId: state.activePoolId || null, workloads: state.workloads || [], vksAddons: state.vksAddons || _defaultAddons() }];
                        this.activeClusterId = id;
                        if (this.clusters[0].pools.length === 0) this.clusters[0].pools = createBlankCluster('Cluster 1').pools;
                        if (!this.clusters[0].activePoolId) this.clusters[0].activePoolId = this.clusters[0].pools[0].id;
                    }
                    this.clusters.forEach(c => {
                        c.pools.forEach(p => {
                            if (p.settings.costPerCoreMonth === undefined) p.settings.costPerCoreMonth = '';
                            if (!p.addons) p.addons = _defaultPoolAddons();
                        });
                        if (!c.coreDnsPoolId) {
                            const cp = c.pools.find(p => p.services && p.services['addCoreDns']);
                            c.coreDnsPoolId = cp ? cp.id : (c.pools[0] ? c.pools[0].id : null);
                        }
                        if (!c.vksAddons) c.vksAddons = _defaultAddons();
                    });
                    this.clusterResults = {};
                    this._loadClusterHot(this.clusters.find(c => c.id === this.activeClusterId) || this.clusters[0]);
                    this.cancelEdit();
                    this.calculateAllClusters();
                } catch(err) { alert('Invalid JSON file: ' + err.message); }
            };
            reader.readAsText(file);
            event.target.value = '';
        },

        // ── Results ───────────────────────────────────────────────
        calculateAllClusters() {
            this.saveActiveCluster();
            if (this.editingWorkloadId) return alert('Please save or cancel your workload edits before calculating.');
            this.clusters.forEach(c => this._calculateCluster(c));
            this._calculateAllForPresenter();
            this.calculateSizing();
        },

        _calculateCluster(cluster) {
            const pools = JSON.parse(JSON.stringify(cluster.pools));
            const workloads = JSON.parse(JSON.stringify(cluster.workloads));
            const vksAddons = JSON.parse(JSON.stringify(cluster.vksAddons || _defaultAddons()));
            const coreDnsPoolId = cluster.coreDnsPoolId || (pools[0] ? pools[0].id : null);

            pools.forEach(p => {
                if (p.services) p.services['addCoreDns'] = (p.id === coreDnsPoolId);
            });

            const result = computeSizing(pools, workloads, vksAddons, APP_CONFIG);
            const { sidecarCpu, sidecarRam, poolResults, totals } = result;

            const enabledAddons = Object.keys(vksAddons).filter(id => vksAddons[id]).map(id => {
                let name = id;
                Object.values(APP_CONFIG.vksAddons).forEach(cat => { const m = cat.find(a => a.id === id); if (m) name = m.label; });
                return name;
            });
            this.clusterResults[cluster.id] = {
                clusterName: cluster.name,
                totalNodes: totals.nodes, totalVcpu: totals.vcpu, totalRam: totals.ramGib,
                totalCost: totals.cost, hasCost: totals.hasCost,
                poolResults: poolResults.map(pr => ({ name: pr.name, nodes: pr.nodes, vcpu: pr.recCpu/1000, ram: pr.recRam/1024, cost: pr.poolCost })),
                poolResultsFull: poolResults,
                totals,
                addonNames: enabledAddons,
            };
        },

        calculateSizing() {
            this.saveActiveCluster();
            if (this.editingWorkloadId) return alert('Please save or cancel your workload edits before calculating.');

            const result = computeSizing(this.pools, this.workloads, this.globalVksAddons, APP_CONFIG);
            const { sidecarCpu, sidecarRam, poolResults, totals } = result;

            const resultsContent = document.getElementById('resultsContent');
            resultsContent.innerHTML = '';

            poolResults.forEach(pr => {
                const block = document.createElement('div');
                block.className = 'cluster-result-block';

                const h3 = document.createElement('h3');
                h3.className = 'pool-result-header';
                h3.textContent = `Pool: ${pr.name}`;
                block.appendChild(h3);

                const statsRow = document.createElement('div');
                statsRow.className = 'pool-stats-row';
                const appDiv = document.createElement('div');
                appDiv.innerHTML = `<strong>App Workloads (Inc. Headroom):</strong> ${(pr.requiredAppCpu/1000).toFixed(2)} vCPU, ${(pr.requiredAppRam/1024).toFixed(2)} GiB RAM`;
                if (sidecarCpu > 0) {
                    const note = document.createElement('div');
                    note.className = 'sidecar-note';
                    note.textContent = `* Includes Sidecar overhead (+${sidecarCpu}m/+${sidecarRam}Mi per Pod)`;
                    appDiv.appendChild(note);
                }
                statsRow.appendChild(appDiv);
                const sysDiv = document.createElement('div');
                sysDiv.innerHTML = `<strong>System Overhead (Per Node):</strong> ${(pr.dsCpuSum/1000).toFixed(2)} vCPU, ${(pr.dsRamSum/1024).toFixed(2)} GiB RAM`;
                statsRow.appendChild(sysDiv);
                block.appendChild(statsRow);

                const rec = document.createElement('div');
                rec.className = 'pool-recommendation';
                rec.innerHTML = `<strong>Target Node Instance:</strong> ${pr.recCpu/1000} vCPU / ${pr.recRam/1024} GiB RAM<br><strong>Nodes Required:</strong> <span class="node-count-value">${pr.nodes}</span> <em>(Includes ${pr.spareNodes} spare node(s))</em>`;
                if (pr.costPerCoreMonth > 0 && pr.nodes > 0) {
                    const cost = document.createElement('div');
                    cost.innerHTML = `<strong>Estimated Pool Cost:</strong> $${pr.poolCost.toLocaleString()}/mo (${pr.nodes} nodes × ${pr.recCpu/1000} vCPU × $${pr.costPerCoreMonth}/core/mo)`;
                    rec.appendChild(cost);
                }
                block.appendChild(rec);

                const visContainer = document.createElement('div');
                if (pr.error) {
                    visContainer.className = 'pool-error';
                    visContainer.innerHTML = `<strong>Error in [${_esc(pr.name)}]:</strong> ${_esc(pr.error)}.`;
                } else if (pr.nodes > 30) {
                    visContainer.className = 'vis-skip-notice';
                    visContainer.textContent = `Visual rendering skipped. Cluster size (${pr.nodes} nodes) exceeds 30-node display limit. Math calculations are fully preserved.`;
                } else if (pr.nodes > 0) {
                    const grid = document.createElement('div');
                    grid.className = 'vis-grid';
                    pr.nodeBins.forEach(node => {
                        const nodeDiv = document.createElement('div');
                        nodeDiv.className = 'vis-node';
                        const hdr = document.createElement('div');
                        hdr.className = 'vis-node-header';
                        hdr.textContent = `Node ${node.id} (${node.cpu/1000} vCPU, ${node.ram/1024} GiB)`;
                        nodeDiv.appendChild(hdr);
                        node.pods.forEach(p => {
                            const pod = document.createElement('div');
                            pod.className = `vis-pod ${p.category}`;
                            pod.innerHTML = `<span class="vis-pod-name" title="${_esc(p.name)}">${_esc(p.name)}</span><span class="vis-pod-metrics">${p.cpu}m/${p.ram}Mi</span>`;
                            nodeDiv.appendChild(pod);
                        });
                        const freeCpu = Math.max(0, node.cpu - node.cpuUsed);
                        const freeRam = Math.max(0, node.ram - node.ramUsed);
                        if (freeCpu > 0 || freeRam > 0) {
                            nodeDiv.innerHTML += `<div class="vis-pod headroom"><span>Headroom: ${freeCpu}m / ${freeRam}Mi</span></div>`;
                        } else if (node.cpuUsed > node.cpu || node.ramUsed > node.ram) {
                            nodeDiv.innerHTML += `<div class="vis-pod overfill"><span>! Overfilled (Fragmentation)</span></div>`;
                        }
                        grid.appendChild(nodeDiv);
                    });
                    visContainer.appendChild(grid);
                }
                block.appendChild(visContainer);
                resultsContent.appendChild(block);
            });

            const ac = this.activeCluster;
            const enabledAddons = Object.keys(this.globalVksAddons).filter(id => this.globalVksAddons[id]).map(id => {
                let name = id;
                Object.values(APP_CONFIG.vksAddons).forEach(cat => { const m = cat.find(a => a.id === id); if (m) name = m.label; });
                return name;
            });
            this.clusterResults[this.activeClusterId] = {
                clusterName: ac ? ac.name : 'Unknown',
                totalNodes: totals.nodes, totalVcpu: totals.vcpu, totalRam: totals.ramGib,
                totalCost: totals.cost, hasCost: totals.hasCost,
                poolResults: poolResults.map(pr => ({ name: pr.name, nodes: pr.nodes, vcpu: pr.recCpu/1000, ram: pr.recRam/1024, cost: pr.poolCost })),
                poolResultsFull: poolResults,
                totals,
                addonNames: enabledAddons,
            };

            resultsContent.appendChild(document.createElement('hr'));
            resultsContent.insertAdjacentHTML('beforeend', `
                <h3>Current Cluster Summary — ${_esc(ac ? ac.name : '')}</h3>
                <p><strong>Total Compute Nodes:</strong> <span class="node-count-value">${totals.nodes}</span></p>
                <p><strong>Total Persistent Storage:</strong> ${totals.storageGib} GiB</p>
                ${totals.hasCost ? `<p><strong>Estimated Cluster Cost:</strong> $${totals.cost.toLocaleString()}/mo</p>` : ''}
            `);

            const compEl = this._buildComparisonTable();
            if (compEl) resultsContent.appendChild(compEl);

            this.showResults = true;
            document.getElementById('resultsPanel').scrollIntoView({ behavior: 'smooth' });
        },

        _buildComparisonTable() {
            const calculated = Object.values(this.clusterResults);
            if (calculated.length === 0) return null;
            const anyHasCost = calculated.some(r => r.hasCost);

            const frag = document.createDocumentFragment();
            frag.appendChild(document.createElement('hr'));
            const h3 = document.createElement('h3');
            h3.textContent = 'Cross-Cluster Comparison';
            frag.appendChild(h3);

            const table = document.createElement('table');
            table.className = 'comparison-table';
            let theadHtml = '<thead><tr><th>Cluster</th><th>Total Nodes</th><th>Total Compute</th><th>Add-ons</th>';
            if (anyHasCost) theadHtml += '<th>Est. Cost/mo</th>';
            theadHtml += '</tr></thead>';
            table.innerHTML = theadHtml;

            const tbody = document.createElement('tbody');
            this.clusters.forEach(c => {
                const r = this.clusterResults[c.id];
                const tr = document.createElement('tr');
                if (!r) {
                    tr.innerHTML = `<td><strong>${_esc(c.name)}</strong></td><td class="not-calculated" colspan="${anyHasCost ? 5 : 4}">— not yet calculated</td>`;
                    tbody.appendChild(tr);
                    return;
                }
                const addonStr = r.addonNames.length === 0 ? '—'
                    : r.addonNames.length > 4 ? `${r.addonNames.slice(0, 4).join(', ')} +${r.addonNames.length - 4} more`
                    : r.addonNames.join(', ');
                tr.className = 'comparison-cluster-row';
                tr.innerHTML = `<td><strong>${_esc(r.clusterName)}</strong></td><td><strong>${r.totalNodes}</strong></td><td>${r.totalVcpu} vCPU / ${r.totalRam} GiB</td><td class="comparison-addon-col">${_esc(addonStr)}</td>${anyHasCost ? `<td>${r.hasCost ? '$'+r.totalCost.toLocaleString()+'/mo' : '—'}</td>` : ''}`;
                tbody.appendChild(tr);
                r.poolResults.forEach(p => {
                    const ptr = document.createElement('tr');
                    ptr.className = 'comparison-pool-row';
                    ptr.innerHTML = `<td>↳ ${_esc(p.name)}</td><td>${p.nodes}</td><td>${p.vcpu} vCPU / ${p.ram} GiB</td><td>—</td>${anyHasCost ? `<td>${p.cost > 0 ? '$'+p.cost.toLocaleString()+'/mo' : '—'}</td>` : ''}`;
                    tbody.appendChild(ptr);
                });
            });
            table.appendChild(tbody);
            frag.appendChild(table);

            const totNodes = calculated.reduce((s, r) => s + r.totalNodes, 0);
            const totVcpu = Math.round(calculated.reduce((s, r) => s + r.totalVcpu, 0) * 10) / 10;
            const totRam = calculated.reduce((s, r) => s + r.totalRam, 0);
            const totCost = calculated.reduce((s, r) => s + r.totalCost, 0);

            const panel = document.createElement('div');
            panel.className = 'grand-total-panel';
            panel.innerHTML = `
                <h4>All Clusters — Grand Total</h4>
                <div class="grand-total-grid">
                    <div class="grand-total-stat"><span class="stat-value">${totNodes}</span><span class="stat-label">Total Nodes</span></div>
                    <div class="grand-total-stat"><span class="stat-value">${totVcpu}</span><span class="stat-label">Total vCPU</span></div>
                    <div class="grand-total-stat"><span class="stat-value">${totRam} GiB</span><span class="stat-label">Total RAM</span></div>
                    ${anyHasCost ? `<div class="grand-total-stat"><span class="stat-value">$${totCost.toLocaleString()}</span><span class="stat-label">Est. Monthly Cost</span></div>` : ''}
                </div>`;
            frag.appendChild(panel);
            return frag;
        }
    });

    // Initialize with loaded cluster data
    Alpine.store('app').init();
});
