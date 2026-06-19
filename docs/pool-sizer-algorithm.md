# Pool Compute Sizing Algorithm

## Overview

`poolSizer.js` provides a clean, two-function API for sizing a single pool:

```
expandWorkloadsToPods(workloads)  →  Pod[]
computePoolNodes(settings, pods)  →  { nodes: PoolNode[], error: string | null }
```

The caller is responsible for converting higher-level concerns (VKS addons, platform services, sidecar injection) into pods before invoking `computePoolNodes`.

---

## The Algorithmic Challenge

Assigning pods to nodes is a **2D Vector Bin Packing** problem (CPU × RAM). It is NP-hard in its general form. We use **Best-Fit Decreasing (BFD)**, a greedy approximation.

### Sort Key: Dominant Resource

The sort key for BFD determines which pods are placed first. Three strategies were considered:

| Strategy | Sort Key | Trade-off |
|---|---|---|
| CPU-first | `pod.cpu` desc | Good for CPU-heavy loads; blind to RAM bottlenecks |
| Volume | `pod.cpu × pod.ram` | Favours uniformly large pods; misses thin-tall shapes |
| **Dominant Resource** | `max(pod.cpu/nodeCpu, pod.ram/nodeRam)` desc | Balances mixed loads regardless of which axis dominates |

Dominant Resource is chosen because it correctly handles heterogeneous workloads (e.g., a mix of CPU-heavy caches and RAM-heavy analytics). The pod most likely to cause overflow is always placed first.

---

## Types

```typescript
interface Pod {
  id: string;           // "${workloadId}-${i}" or "ds-${workloadId}"
  name: string;         // "nginx-1", "redis-ds"
  cpu: number;          // millicores (per pod)
  ram: number;          // MiB (per pod)
  parentType: 'Deployment' | 'StatefulSet' | 'DaemonSet';
  parentName: string;
  namespace: string;
}

interface PoolNode {
  id: number;
  cpu: number;          // node capacity (millicores)
  ram: number;          // node capacity (MiB)
  pods: Pod[];          // all pods on this node
  cpuUsed: number;      // sum of pod CPU
  ramUsed: number;      // sum of pod RAM
  isSpare: boolean;
}
```

---

## `expandWorkloadsToPods(workloads)`

| Workload Type | Output |
|---|---|
| `Deployment` / `StatefulSet` | N pods (one per replica), IDs `${wl.id}-0` … `${wl.id}-N-1` |
| `DaemonSet` | 1 pod template, ID `ds-${wl.id}` |

DaemonSet pods are templates — `computePoolNodes` stamps a copy onto every node after bin-packing the schedulable pods.

---

## `computePoolNodes(settings, pods)` — Step by Step

### Step 1 — Partition
Split input into `dsPods` (DaemonSet) and `schedulable` (Deployment/StatefulSet).

### Step 2 — Node size
- **Manual**: `nodeCpu × 1000` mc, `nodeRam × 1024` MiB
- **Auto**: spread across 2 base nodes + spare nodes, snap up to standard sizes:
  - CPU: `[2, 4, 8, 16, 32, 64]` vCPU
  - RAM: `[4, 8, 16, 32, 64, 128, 256]` GiB

### Step 3 — DaemonSet overhead
```
dsCpuSum = Σ dsPod.cpu
dsRamSum = Σ dsPod.ram
usableCpu = nodeCpu - dsCpuSum
usableRam = nodeRam - dsRamSum
```
If usable capacity ≤ 0 → return error.

### Step 4 — Headroom
Apply `headroom %` to schedulable totals only (DaemonSet overhead is deterministic).
```
totalCpu = Σ schedulable.cpu × (1 + headroom/100)
totalRam = Σ schedulable.ram × (1 + headroom/100)
```

### Step 5 — Node count
```
minByCpu  = ⌈totalCpu / usableCpu⌉
minByRam  = ⌈totalRam / usableRam⌉
base      = max(minByCpu, minByRam, schedulable.length > 0 ? 1 : 0)
finalNodes = base + spareNodes
```

### Step 6 — Create nodes & stamp DaemonSets
All `finalNodes` nodes are created; each gets a copy of every DaemonSet pod immediately.

### Step 7 — 2D BFD bin-packing
Sort schedulable pods by dominant resource descending:
```
score(pod) = max(pod.cpu / nodeCpu, pod.ram / nodeRam)
```
For each pod:
1. Find the bin with the **lowest cpuUsed** that still has enough CPU AND RAM.
2. If no bin fits → place in the bin with the **most remaining combined capacity** (graceful overfit, node will be over-committed).

### Step 8 — Mark spare nodes
The last `spareNodes` nodes get `isSpare: true`.

---

## Edge Cases

| Scenario | Behaviour |
|---|---|
| No workloads, no DaemonSets | Returns `[]` (0 nodes) |
| Only DaemonSets, no schedulable | Returns `spareNodes` nodes, each stamped with DS pods |
| DaemonSet overhead > node size | Returns error string, empty node list |
| Single pod too large for any node | Placed in node with most remaining capacity (overfit) |
| Auto strategy, 0 workloads | Returns `[]` (0 nodes) |
