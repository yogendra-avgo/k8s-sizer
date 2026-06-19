const APP_CONFIG = {
  platformServices: {
    reserved: { cpu: 150, ram: 300, label: "OS & Kubelet Reserved" },
    nodeLevel: [
      {
        id: "dsKubeProxy",
        label: "kube-proxy",
        namespace: "kube-system",
        cpu: 100,
        ram: 256,
        isNodeLevel: true,
      },
      {
        id: "dsCni",
        label: "Core CNI Plugin",
        namespace: "kube-system",
        cpu: 100,
        ram: 100,
        isNodeLevel: true,
      },
    ],
    clusterLevel: [
      {
        id: "addCoreDns",
        label: "CoreDNS",
        namespace: "kube-system",
        cpu: 100,
        ram: 100,
        isNodeLevel: false,
      },
    ],
  },
  vksAddons: {
    "Networking & Ingress": [
      {
        id: "vksAntrea",
        label: "Antrea CNI",
        ns: "kube-system",
        defaultChecked: false,
        scope: "cluster",
        components: [
          { name: "antrea-controller", cpu: 100, ram: 256, isNodeLevel: false },
          { name: "antrea-agent", cpu: 100, ram: 256, isNodeLevel: true },
        ],
      },
      {
        id: "vksCilium",
        label: "Cilium CNI",
        ns: "kube-system",
        defaultChecked: false,
        scope: "cluster",
        components: [
          { name: "cilium-operator", cpu: 100, ram: 256, isNodeLevel: false },
          { name: "cilium-agent", cpu: 200, ram: 256, isNodeLevel: true },
        ],
      },
      {
        id: "vksNsx",
        label: "NSX CNI",
        ns: "nsx-system",
        defaultChecked: false,
        scope: "cluster",
        components: [
          { name: "nsx-ncp", cpu: 200, ram: 512, isNodeLevel: false },
          { name: "nsx-node-agent", cpu: 100, ram: 256, isNodeLevel: true },
        ],
      },
      {
        id: "vksAko",
        label: "AKO (Avi Operator)",
        ns: "avi-system",
        defaultChecked: false,
        scope: "pool",
        components: [
          { name: "ako-controller", cpu: 200, ram: 256, isNodeLevel: false },
        ],
      },
      {
        id: "vksContour",
        label: "Contour Ingress",
        ns: "tanzu-system-ingress",
        defaultChecked: false,
        scope: "pool",
        components: [
          {
            name: "contour-controller",
            cpu: 100,
            ram: 128,
            isNodeLevel: false,
          },
          { name: "envoy-proxy", cpu: 200, ram: 256, isNodeLevel: true },
        ],
      },
      {
        id: "vksExtDns",
        label: "ExternalDNS",
        ns: "tanzu-system-service-discovery",
        defaultChecked: false,
        scope: "pool",
        components: [
          { name: "external-dns", cpu: 50, ram: 64, isNodeLevel: false },
        ],
      },
    ],
    Observability: [
      {
        id: "vksProm",
        label: "Prometheus Stack",
        ns: "tanzu-system-monitoring",
        defaultChecked: false,
        scope: "pool",
        components: [
          {
            name: "prometheus-server",
            cpu: 500,
            ram: 1024,
            isNodeLevel: false,
          },
          { name: "alertmanager", cpu: 100, ram: 128, isNodeLevel: false },
          { name: "node-exporter", cpu: 50, ram: 64, isNodeLevel: true },
          { name: "kube-state-metrics", cpu: 50, ram: 128, isNodeLevel: false },
        ],
      },
      {
        id: "vksGrafana",
        label: "Grafana",
        ns: "tanzu-system-monitoring",
        defaultChecked: false,
        scope: "pool",
        components: [
          { name: "grafana", cpu: 200, ram: 512, isNodeLevel: false },
        ],
      },
      {
        id: "vksFluentBit",
        label: "Fluent Bit",
        ns: "tanzu-system-logging",
        defaultChecked: false,
        scope: "pool",
        components: [
          { name: "fluent-bit", cpu: 100, ram: 200, isNodeLevel: true },
        ],
      },
    ],
    "Security & Governance": [
      {
        id: "vksCertMgr",
        label: "Cert Manager",
        ns: "cert-manager",
        defaultChecked: false,
        scope: "pool",
        components: [
          {
            name: "cert-manager-controller",
            cpu: 100,
            ram: 128,
            isNodeLevel: false,
          },
          { name: "cainjector", cpu: 50, ram: 64, isNodeLevel: false },
          { name: "webhook", cpu: 50, ram: 64, isNodeLevel: false },
        ],
      },
      {
        id: "vksOpa",
        label: "Gatekeeper (OPA)",
        ns: "gatekeeper-system",
        defaultChecked: false,
        scope: "pool",
        components: [
          {
            name: "controller-manager",
            cpu: 100,
            ram: 256,
            isNodeLevel: false,
          },
          { name: "audit", cpu: 50, ram: 128, isNodeLevel: false },
        ],
      },
      {
        id: "vksIstio",
        label: "Istio Service Mesh",
        ns: "istio-system",
        defaultChecked: false,
        scope: "cluster",
        sidecar: { cpu: 100, ram: 128 },
        components: [
          { name: "istiod", cpu: 500, ram: 1024, isNodeLevel: false },
          { name: "ingressgateway", cpu: 200, ram: 256, isNodeLevel: false },
        ],
      },
    ],
    "Storage & Management": [
      {
        id: "vksHarbor",
        label: "Harbor Registry",
        ns: "tanzu-system-registry",
        defaultChecked: false,
        scope: "pool",
        components: [
          { name: "harbor-core", cpu: 500, ram: 1024, isNodeLevel: false },
          { name: "harbor-registry", cpu: 300, ram: 512, isNodeLevel: false },
          { name: "database", cpu: 200, ram: 512, isNodeLevel: false },
        ],
      },
      {
        id: "vksVelero",
        label: "Velero (Backup)",
        ns: "velero",
        defaultChecked: false,
        scope: "pool",
        components: [
          { name: "velero-server", cpu: 100, ram: 256, isNodeLevel: false },
        ],
      },
    ],
  },
  workloadLibrary: {
    "Data Processing": [
      {
        id: "nifi",
        label: "Apache NiFi",
        description: "Data flow automation — NiFi nodes + ZooKeeper ensemble",
        workloads: [
          { name: "nifi", type: "Deployment", replicas: 2, cpu: 2000, ram: 4096, image: 1000, storage: 0 },
          { name: "zookeeper", type: "StatefulSet", replicas: 3, cpu: 500, ram: 1024, image: 200, storage: 10 },
        ],
      },
      {
        id: "spark",
        label: "Apache Spark",
        description: "Distributed compute — master + worker nodes",
        workloads: [
          { name: "spark-master", type: "Deployment", replicas: 1, cpu: 1000, ram: 2048, image: 1000, storage: 0 },
          { name: "spark-worker", type: "Deployment", replicas: 3, cpu: 2000, ram: 4096, image: 1000, storage: 0 },
        ],
      },
      {
        id: "airflow",
        label: "Apache Airflow",
        description: "Workflow orchestration — webserver, scheduler, workers + DB",
        workloads: [
          { name: "airflow-webserver", type: "Deployment", replicas: 1, cpu: 500, ram: 1024, image: 500, storage: 0 },
          { name: "airflow-scheduler", type: "Deployment", replicas: 1, cpu: 500, ram: 1024, image: 500, storage: 0 },
          { name: "airflow-worker", type: "Deployment", replicas: 3, cpu: 500, ram: 2048, image: 500, storage: 0 },
          { name: "airflow-db", type: "StatefulSet", replicas: 1, cpu: 500, ram: 1024, image: 300, storage: 20 },
        ],
      },
    ],
    "Messaging": [
      {
        id: "kafka",
        label: "Apache Kafka",
        description: "Event streaming — brokers + ZooKeeper ensemble",
        workloads: [
          { name: "kafka-broker", type: "StatefulSet", replicas: 3, cpu: 1000, ram: 2048, image: 500, storage: 50 },
          { name: "zookeeper", type: "StatefulSet", replicas: 3, cpu: 500, ram: 1024, image: 200, storage: 10 },
        ],
      },
      {
        id: "rabbitmq",
        label: "RabbitMQ",
        description: "Message broker — 3-node HA cluster",
        workloads: [
          { name: "rabbitmq", type: "StatefulSet", replicas: 3, cpu: 300, ram: 512, image: 200, storage: 10 },
        ],
      },
    ],
    "Databases": [
      {
        id: "elasticsearch",
        label: "Elasticsearch Stack",
        description: "Search & analytics — ES cluster + Kibana + Logstash",
        workloads: [
          { name: "elasticsearch", type: "StatefulSet", replicas: 3, cpu: 1000, ram: 2048, image: 800, storage: 50 },
          { name: "kibana", type: "Deployment", replicas: 1, cpu: 500, ram: 1024, image: 600, storage: 0 },
          { name: "logstash", type: "Deployment", replicas: 2, cpu: 500, ram: 1024, image: 600, storage: 0 },
        ],
      },
      {
        id: "mongodb",
        label: "MongoDB",
        description: "Document DB — 3-node replica set",
        workloads: [
          { name: "mongodb", type: "StatefulSet", replicas: 3, cpu: 500, ram: 1024, image: 500, storage: 20 },
        ],
      },
      {
        id: "mysql",
        label: "MySQL InnoDB Cluster",
        description: "MySQL HA — 1 primary + 2 secondary replicas",
        workloads: [
          { name: "mysql-primary", type: "StatefulSet", replicas: 1, cpu: 500, ram: 1024, image: 500, storage: 50 },
          { name: "mysql-secondary", type: "StatefulSet", replicas: 2, cpu: 500, ram: 1024, image: 500, storage: 50 },
        ],
      },
      {
        id: "redis-cluster",
        label: "Redis Cluster",
        description: "Redis HA — 6 nodes (3 primary + 3 replica)",
        workloads: [
          { name: "redis", type: "StatefulSet", replicas: 6, cpu: 200, ram: 512, image: 200, storage: 10 },
        ],
      },
    ],
    "CI/CD & DevOps": [
      {
        id: "jenkins",
        label: "Jenkins",
        description: "CI/CD automation — controller + build agents",
        workloads: [
          { name: "jenkins-controller", type: "StatefulSet", replicas: 1, cpu: 1000, ram: 2048, image: 500, storage: 50 },
          { name: "jenkins-agent", type: "Deployment", replicas: 2, cpu: 500, ram: 1024, image: 300, storage: 0 },
        ],
      },
      {
        id: "gitlab-runner",
        label: "GitLab Runner",
        description: "CI pipeline executor — concurrent runner pods",
        workloads: [
          { name: "gitlab-runner", type: "Deployment", replicas: 3, cpu: 500, ram: 512, image: 300, storage: 0 },
        ],
      },
    ],
    "Security": [
      {
        id: "vault",
        label: "HashiCorp Vault",
        description: "Secrets management — HA cluster with Raft storage",
        workloads: [
          { name: "vault", type: "StatefulSet", replicas: 3, cpu: 250, ram: 256, image: 200, storage: 10 },
        ],
      },
      {
        id: "keycloak",
        label: "Keycloak",
        description: "Identity & access management + PostgreSQL backend",
        workloads: [
          { name: "keycloak", type: "Deployment", replicas: 2, cpu: 500, ram: 1024, image: 400, storage: 0 },
          { name: "keycloak-db", type: "StatefulSet", replicas: 1, cpu: 500, ram: 1024, image: 300, storage: 10 },
        ],
      },
    ],
  },
  templates: {
    "3tier": {
      label: "3-Tier Web App",
      workloads: [
        {
          name: "Frontend-UI",
          type: "Deployment",
          replicas: 2,
          cpu: 150,
          ram: 256,
          image: 50,
          storage: 0,
        },
        {
          name: "Backend-API",
          type: "Deployment",
          replicas: 2,
          cpu: 300,
          ram: 512,
          image: 150,
          storage: 0,
        },
        {
          name: "PostgreSQL-DB",
          type: "StatefulSet",
          replicas: 1,
          cpu: 500,
          ram: 1024,
          image: 300,
          storage: 50,
        },
      ],
    },
    microservices: {
      label: "Microservices",
      workloads: [
        {
          name: "API-Gateway",
          type: "Deployment",
          replicas: 2,
          cpu: 200,
          ram: 256,
          image: 100,
          storage: 0,
        },
        {
          name: "Auth-Svc",
          type: "Deployment",
          replicas: 2,
          cpu: 150,
          ram: 256,
          image: 120,
          storage: 0,
        },
        {
          name: "User-Svc",
          type: "Deployment",
          replicas: 3,
          cpu: 250,
          ram: 512,
          image: 150,
          storage: 0,
        },
        {
          name: "Redis-Cache",
          type: "StatefulSet",
          replicas: 3,
          cpu: 150,
          ram: 1024,
          image: 100,
          storage: 10,
        },
      ],
    },
  },
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = APP_CONFIG;
}
