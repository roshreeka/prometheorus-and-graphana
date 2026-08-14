# System Monitoring with Prometheus, Grafana & Loki

This repository provides a complete setup for system load metrics monitoring and log aggregation using **Node.js (Express)**, **Winston**, **Prometheus**, **Grafana**, and **Loki**.

## Architecture & Data Flow

```
┌─────────────────────────────────────────────────────────────┐
│                      Node.js Express App                    │
│                      (Port 4000)                            │
└──────────────┬──────────────────────────────┬───────────────┘
               │ Prometheus                   │ Winston Loki
               │ /metrics                     │ Transport
               ▼                              ▼
┌──────────────────────────────┐ ┌───────────────────────────┐
│          Prometheus          │ │        Grafana Loki       │
│         (Port 9090)          │ │        (Port 3100)        │
└──────────────┬───────────────┘ └────────────┬──────────────┘
               │ Metrics                      │ Logs
               └──────────────┬───────────────┘
                              ▼
               ┌──────────────────────────────┐
               │           Grafana            │
               │         (Port 3000)          │
               └──────────────────────────────┘
```

## Folder Structure

```
prometheus and grafana/
├── docker-compose.yml
├── node/
│   ├── package.json      # Express, prom-client, winston, winston-loki
│   ├── index.js          # Express app with metrics, Winston logger & traffic generator
│   └── Dockerfile
├── prometheus/
│   └── prometheus.yml    # Prometheus scrape config (scrapes node-app:4000)
├── loki/
│   └── loki-config.yaml  # Grafana Loki log aggregation configuration
└── grafana/
    └── provisioning/
        ├── datasources/
        │   ├── prometheus.yml # Auto-provisioned Prometheus datasource
        │   └── loki.yml       # Auto-provisioned Loki log datasource
        └── dashboards/
            ├── dashboards.yml # Auto-provisioned dashboard provider
            └── system_dashboard.json # Pre-built visualization & logs dashboard
```

## Service Endpoints

| Service | Local URL | Description |
| :--- | :--- | :--- |
| 📊 **Grafana Dashboard** | `http://localhost:3000` | Real-time Metrics & Log Stream (*admin/admin*) |
| 🔍 **Prometheus UI** | `http://localhost:9090` | Metrics target & query interface |
| 📜 **Loki Log API** | `http://localhost:3100` | Log aggregation server endpoint |
| 📈 **Express Metrics** | `http://localhost:4000/metrics` | Prometheus raw metrics endpoint |
| ⚡ **Express App API** | `http://localhost:4000/` | Load simulator endpoints (`/api/fast`, `/api/slow`, `/api/error`, `/api/db-query`, `/api/cache`, `/api/checkout`, `/api/login`) |

## Quick Start

### 1. Start Services via Docker Compose

```bash
docker compose up -d --build
```

### 2. View Grafana Dashboards & Logs

1. Navigate to **[http://localhost:3000](http://localhost:3000)** in your browser.
2. Sign in with **`admin`** / **`admin`**.
3. Open **Dashboards** -> **System Monitoring - Express, Prometheus & Loki**.
4. View live metrics charts and live **Application Winston Logs** streaming directly from Grafana Loki!

### 3. Stop Services

```bash
docker compose down
```
