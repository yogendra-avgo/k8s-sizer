#!/usr/bin/env node
/**
 * Generates sample JSON fixture files for k8s-sizer.
 * Output → tests/samples/
 *
 * Usage: node tests/generate-samples.js  (or: task k8s-sizer:generate-samples)
 */

const fs   = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'samples');
fs.mkdirSync(OUT, { recursive: true });

// ── Helpers ─────────────────────────────────────────────────────────────────

const ALL_ADDONS_OFF = {
    vksAntrea: false, vksCilium: false, vksNsx: false, vksAko: false,
    vksContour: false, vksExtDns: false, vksProm: false, vksGrafana: false,
    vksFluentBit: false, vksCertMgr: false, vksOpa: false, vksIstio: false,
    vksHarbor: false, vksVelero: false,
};

const SVC_ALL = { dsKubeProxy: true, dsCni: true, addCoreDns: true };

let _seq = 1000;
function nextId() { return ++_seq; }

function makePool(id, name, cpu, ram, headroom = 20, spareNodes = 1, costPerNode = '') {
    return {
        id,
        name,
        settings: { strategy: 'manual', nodeCpu: cpu, nodeRam: ram, headroom, spareNodes, costPerNode: String(costPerNode) },
        services: { ...SVC_ALL },
    };
}

function makeWl(poolId, namespace, name, type, replicas, cpu, ram, image = 150, storage = 0) {
    return {
        id: nextId() + Math.random() * 0.001,
        poolId,
        namespace,
        name,
        type,
        replicas: type === 'DaemonSet' ? 'Per Node' : replicas,
        cpu,
        ram,
        image,
        storage,
    };
}

function cluster(id, name, pools, workloads, activePoolId, addons = {}) {
    return {
        id,
        name,
        pools,
        activePoolId: activePoolId || pools[0].id,
        workloads,
        vksAddons: { ...ALL_ADDONS_OFF, ...addons },
    };
}

function save(filename, data) {
    const p = path.join(OUT, filename);
    fs.writeFileSync(p, JSON.stringify(data, null, 2));
    const wlCount = data.clusters.reduce((s, c) => s + c.workloads.length, 0);
    console.log(`✅  ${filename}  (${data.clusters.length} cluster(s), ${wlCount} workload(s))`);
}

// ── Workload set builders ────────────────────────────────────────────────────

function threeTierApp(prefix, ns, appPoolId, dbPoolId, r = { fe: 2, be: 2, db: 1 }) {
    return [
        makeWl(appPoolId, ns, `${prefix}Frontend-UI`,   'Deployment',  r.fe, 150,  256, 50,  0),
        makeWl(appPoolId, ns, `${prefix}Backend-API`,   'Deployment',  r.be, 300,  512, 150, 0),
        makeWl(dbPoolId,  ns, `${prefix}PostgreSQL-DB`, 'StatefulSet', r.db, 500, 1024, 300, 50),
    ];
}

function microserviceSet(ns, appPoolId, dbPoolId, r = { svc: 2, db: 3 }) {
    return [
        makeWl(appPoolId, ns, 'API-Gateway', 'Deployment',  r.svc, 200,  256, 100,  0),
        makeWl(appPoolId, ns, 'Auth-Svc',    'Deployment',  r.svc, 150,  256, 120,  0),
        makeWl(appPoolId, ns, 'User-Svc',    'Deployment',  r.svc, 250,  512, 150,  0),
        makeWl(dbPoolId,  ns, 'Redis-Cache', 'StatefulSet', r.db,  150, 1024, 100, 10),
    ];
}

// All 4 workload types per namespace (for enterprise sample)
function fullNsWorkloads(ns, appPoolId, dbPoolId, r = { svc: 1, fe: 1, be: 1, db: 1 }) {
    return [
        // Microservice set
        ...microserviceSet(ns, appPoolId, dbPoolId, { svc: r.svc, db: r.db }),
        // 3-Tier Web App
        ...threeTierApp('', ns, appPoolId, dbPoolId, { fe: r.fe, be: r.be, db: r.db }),
        // Simple Deployment
        makeWl(appPoolId, ns, 'Simple-Deployment',  'Deployment',  r.svc, 250, 512, 150,  0),
        // Simple StatefulSet
        makeWl(dbPoolId,  ns, 'Simple-StatefulSet', 'StatefulSet', r.db,  500, 1024, 150, 20),
    ];
}

// ─────────────────────────────────────────────────────────────────────────────
// SAMPLE 1 — Minimal
// 1 cluster · 1 pool · 1 namespace · 1 deployment
// ─────────────────────────────────────────────────────────────────────────────
const s1Pool = makePool('p1', 'Default Pool', 4, 16, 20, 1);

save('sample-01-minimal.json', {
    version: 2,
    activeClusterId: 'c1',
    clusters: [
        cluster('c1', 'My Cluster', [s1Pool], [
            makeWl('p1', 'default', 'my-app', 'Deployment', 2, 250, 512, 150, 0),
        ]),
    ],
});

// ─────────────────────────────────────────────────────────────────────────────
// SAMPLE 2 — Medium
// 2 clusters (Development, Staging)
// 2 node pools per cluster (App Tier + Data Tier)
// 2 namespaces per cluster (team-alpha, team-beta)
// 2 × 3-tier web apps per namespace
// ─────────────────────────────────────────────────────────────────────────────
function mediumCluster(id, name, appCpu, appRam, dbCpu, dbRam, headroom, spare, cost, r, addons = {}) {
    const app = makePool(`${id}-app`, 'App Tier',  appCpu, appRam, headroom, spare, cost);
    const db  = makePool(`${id}-db`,  'Data Tier', dbCpu,  dbRam,  headroom, spare, cost);
    const wls = [];
    ['team-alpha', 'team-beta'].forEach(ns => {
        wls.push(...threeTierApp('app1-', ns, app.id, db.id, r));
        wls.push(...threeTierApp('app2-', ns, app.id, db.id, r));
    });
    return cluster(id, name, [app, db], wls, app.id, addons);
}

save('sample-02-medium.json', {
    version: 2,
    activeClusterId: 'c1',
    clusters: [
        mediumCluster('c1', 'Development', 4, 16, 8,  32, 20, 0, '',    { fe: 1, be: 1, db: 1 }),
        mediumCluster('c2', 'Staging',     8, 32, 8,  32, 20, 1, '150', { fe: 2, be: 2, db: 1 },
            { vksProm: true, vksCertMgr: true }),
    ],
});

// ─────────────────────────────────────────────────────────────────────────────
// SAMPLE 3 — Enterprise
// 4 clusters: Development · Testing · Production · Disaster-Recovery
// 2 node pools each: App Tier + Data Tier
// 4 namespaces each: ns-alpha · ns-beta · ns-gamma · ns-delta
// Per namespace: 1 microservice set + 1 3-tier app + 1 simple deployment + 1 statefulset
// ─────────────────────────────────────────────────────────────────────────────
function enterpriseCluster(id, name, appCpu, appRam, dbCpu, dbRam, headroom, spare, cost, r, addons = {}) {
    const app = makePool(`${id}-app`, 'App Tier',  appCpu, appRam, headroom, spare, cost);
    const db  = makePool(`${id}-db`,  'Data Tier', dbCpu,  dbRam,  headroom, spare, cost);
    const namespaces = ['ns-alpha', 'ns-beta', 'ns-gamma', 'ns-delta'];
    const wls = namespaces.flatMap(ns => fullNsWorkloads(ns, app.id, db.id, r));
    return cluster(id, name, [app, db], wls, app.id, addons);
}

save('sample-03-enterprise.json', {
    version: 2,
    activeClusterId: 'e1',
    clusters: [
        // Development — minimal replicas, small nodes, no cost, no addons
        enterpriseCluster('e1', 'Development',
            4, 16, 8, 32, 20, 0, '',
            { svc: 1, fe: 1, be: 1, db: 1 }),

        // Testing — 2 replicas, same nodes, cost $50/node, basic observability
        enterpriseCluster('e2', 'Testing',
            4, 16, 8, 32, 20, 1, '50',
            { svc: 2, fe: 2, be: 2, db: 1 },
            { vksProm: true, vksCertMgr: true }),

        // Production — 3 replicas, larger nodes, cost $300/node, full stack
        enterpriseCluster('e3', 'Production',
            8, 32, 16, 64, 30, 2, '300',
            { svc: 3, fe: 3, be: 3, db: 3 },
            { vksProm: true, vksGrafana: true, vksCertMgr: true, vksContour: true, vksVelero: true }),

        // Disaster-Recovery — 2 replicas, same large nodes, cost $250/node
        enterpriseCluster('e4', 'Disaster-Recovery',
            8, 32, 16, 64, 20, 1, '250',
            { svc: 2, fe: 2, be: 2, db: 2 },
            { vksProm: true, vksCertMgr: true, vksContour: true, vksVelero: true }),
    ],
});

console.log('\nSamples written to:', OUT);
