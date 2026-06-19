// Shared type declarations — mirrors the runtime data shapes used across
// config.js, state.js, and the rest of the modules.

interface PoolSettings {
  strategy: 'manual' | 'auto';
  nodeCpu: number;
  nodeRam: number;
  headroom: number;
  spareNodes: number;
  costPerCoreMonth: string | number;
}

interface Pool {
  id: string;
  name: string;
  settings: PoolSettings;
  services: Record<string, boolean>;
  addons?: Record<string, boolean>;
}

interface Workload {
  id: number;
  poolId: string;
  namespace: string;
  name: string;
  type: 'Deployment' | 'StatefulSet' | 'DaemonSet';
  cpu: number;
  ram: number;
  replicas: number | string;
  storage?: number;
  image?: number;
}

interface PodEntry {
  name: string;
  cpu: number;
  ram: number;
  category: 'system' | 'addon' | 'workload';
}

interface NodeBin {
  id: number;
  cpuUsed: number;
  ramUsed: number;
  pods: PodEntry[];
}

interface PoolResult {
  name: string;
  nodes: number;
  recCpu: number;    // millicores
  recRam: number;    // MiB
  requiredAppCpu: number;
  requiredAppRam: number;
  dsCpuSum: number;
  dsRamSum: number;
  wlStorageSum: number;
  nodeBins: PoolNode[];
  dsPods: PodEntry[];
  pendingClusterPods: PodEntry[];
  error: string | null;
  costPerCoreMonth: number;
  poolCost: number;
  spareNodes: number;
}

interface SizingTotals {
  nodes: number;
  storageGib: number;
  vcpu: number;
  ramGib: number;
  cost: number;
  hasCost: boolean;
}

interface SizingResult {
  sidecarCpu: number;
  sidecarRam: number;
  poolResults: PoolResult[];
  totals: SizingTotals;
}

interface ClusterResult {
  clusterName: string;
  totalNodes: number;
  totalVcpu: number;
  totalRam: number;
  totalCost: number;
  hasCost: boolean;
  poolResults: { name: string; nodes: number; vcpu: number; ram: number; cost: number; }[];
  poolResultsFull: PoolResult[];
  totals: SizingTotals;
  addonNames: string[];
}

interface Cluster {
  id: string;
  name: string;
  pools: Pool[];
  activePoolId: string;
  workloads: Workload[];
  vksAddons: Record<string, boolean>;
  coreDnsPoolId?: string;
}

interface PlatformService {
  id: string;
  label: string;
  namespace: string;
  cpu: number;
  ram: number;
  isNodeLevel: boolean;
}

interface VksAddonComponent {
  name: string;
  cpu: number;
  ram: number;
  isNodeLevel: boolean;
}

interface VksAddon {
  id: string;
  label: string;
  ns: string;
  defaultChecked: boolean;
  scope?: 'cluster' | 'pool';
  sidecar?: { cpu: number; ram: number; };
  components: VksAddonComponent[];
}

interface AppConfig {
  platformServices: {
    reserved: { label: string; cpu: number; ram: number; };
    nodeLevel: PlatformService[];
    clusterLevel: PlatformService[];
  };
  vksAddons: Record<string, VksAddon[]>;
  templates: Record<string, {
    label: string;
    workloads: Omit<Workload, 'id' | 'poolId'>[];
  }>;
}

// ---- Pool Sizer types (poolSizer.js) ----

interface Pod {
  id: string;           // "${workloadId}-${i}" or "ds-${workloadId}"
  name: string;         // "nginx-1", "redis-ds"
  cpu: number;          // millicores (per pod)
  ram: number;          // MiB (per pod)
  parentType: 'Deployment' | 'StatefulSet' | 'DaemonSet';
  parentName: string;
  namespace: string;
  category?: 'system' | 'addon' | 'workload';
}

interface PoolNode {
  id: number;
  cpu: number;          // node capacity (millicores)
  ram: number;          // node capacity (MiB)
  pods: Pod[];
  cpuUsed: number;
  ramUsed: number;
  isSpare: boolean;
}

interface PoolSizerResult {
  nodes: PoolNode[];
  error: string | null;
}

// ---- Globals declared in config.js / poolSizer.js ----
declare const APP_CONFIG: AppConfig;
declare function computePoolNodes(settings: PoolSettings, pods: Pod[]): PoolSizerResult;
