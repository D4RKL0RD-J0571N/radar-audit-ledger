<div align="center">
  <img src="docs/images/radar-banner.jpg" alt="RADAR Audit & Ledger" width="100%" />

  <br /><br />

  # RADAR Audit & Ledger

  **Independent Import Financial Audit, PO Chain Reconciliation & Physical Reception Ledger Engine**

  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Tests-22_Passing-10B981?style=for-the-badge" alt="22 Tests Passing" />
  </p>

  <p>
    <a href="#key-capabilities">Capabilities</a> •
    <a href="#interface-preview">Interface</a> •
    <a href="#audit--reconciliation-pipeline">Pipeline</a> •
    <a href="#system-architecture">Architecture</a> •
    <a href="#quick-start">Quick Start</a> •
    <a href="#distribution--releases">Releases</a>
  </p>
</div>

---

## Overview

**RADAR Audit & Ledger** is an offline-first financial and logistics audit engine designed for import control Excel workbooks (`RADAR`). It automatically ingests multi-year container sheets, repairs common spreadsheet anomalies (such as 1900 Excel date serial corruption in CBM columns and ghost template rows), traces cross-container and inter-year PO balance chains, and reconciles physical reception against Credit Notes (`NC`).

---

## Key Capabilities

| Module | What It Does |
| :--- | :--- |
| **Multi-Format RADAR Parser** | Ingests Formats A, B, and C across multi-year sheets while filtering hidden/auxiliary tabs and recovering corrupted numeric/date fields. |
| **PO Chain & Balance Mapping** | Automatically detects cross-container and inter-year PO continuations (`SALDO` → `CERRADO`), rollover mismatches, stagnant aging (`>90d`), and dust thresholds. |
| **Physical Reception & NC Reconciler** | Reconciles Ordered (`OC`), Invoiced, and Physical Received units against Credit Notes (`NC`), preventing false attribution across unrelated containers. |
| **Container & Supplier Explorers** | Drill-down inspection per container block (`1X40`, `4X40`, `AIR`) and supplier exposure summaries. |
| **Executive Excel Export (`.xlsx`)** | Generates formatted audit workbooks with reconciled PO chains, balance mappings, and container health summaries. |
| **Single-File Portable Bundle** | Compiles into one self-contained offline HTML file (`RADAR-Audit-Ledger-Portable.html`) with embedded JSON/local cache support. |

---

## Interface Preview

<table>
  <tr>
    <td width="50%">
      <strong>Import Health & Financial Dashboard</strong><br />
      Executive KPIs, invoiced totals, balance health, and automatic ingestion diagnostics.
      <br /><br />
      <img src="docs/images/screen-dashboard.png" alt="RADAR Audit & Ledger Dashboard" width="100%" />
    </td>
    <td width="50%">
      <strong>Container Explorer</strong><br />
      Per-container line inspection with CBM recovery, ETD/ETA tracking, and flow badges.
      <br /><br />
      <img src="docs/images/screen-containers.png" alt="RADAR Container Explorer" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>PO Balance Chains</strong><br />
      Cross-container and inter-year PO chain tracing with aging and discrepancy flags.
      <br /><br />
      <img src="docs/images/screen-po-chains.png" alt="RADAR PO Chains" width="100%" />
    </td>
    <td width="50%">
      <strong>Physical Reception & Credit Note Audit</strong><br />
      Unit-level reconciliation across OC, Invoiced, Physical Received, and Credit Notes.
      <br /><br />
      <img src="docs/images/screen-reception.png" alt="RADAR Reception Audit" width="100%" />
    </td>
  </tr>
</table>

---

## Audit & Reconciliation Pipeline

```mermaid
flowchart LR
    XLSX["RADAR Excel\nMulti-Year Sheets"] --> PARSE["radarParser.ts\nSheet Filter & CBM Recovery"]
    PARSE --> AUDIT["auditEngine.ts\nPO Chains & Dust/Aging Rules"]
    AUDIT --> MAP["Balance Mappings\nCross-Container & Inter-Year"]
    AUDIT --> REC["receptionReconciler.ts\nOC vs Invoiced vs Physical vs NC"]
    MAP --> OUT["Executive Dashboard\n& ExcelJS Export"]
    REC --> OUT

    classDef step fill:#0F172A,stroke:#3B82F6,stroke-width:2px,color:#F8FAFC;
    classDef out fill:#064E3B,stroke:#10B981,stroke-width:2px,color:#ECFDF5;
    class XLSX,PARSE,AUDIT,MAP,REC step;
    class OUT out;
```

---

## System Architecture

```mermaid
flowchart TD
    subgraph UI["Presentation Layer (React 19 + Tailwind v4)"]
        DASH["DashboardView"]
        CONT["ContainersView"]
        CHAIN["PoChainsView & PoChainDrawer"]
        BMAP["BalanceMappingsView"]
        RECV["ReceptionAuditView"]
        SUP["SuppliersView"]
    end

    subgraph ENGINE["Deterministic Audit Engine (TypeScript + Node Test Suite)"]
        RP["radarParser.ts"]
        AE["auditEngine.ts"]
        RR["receptionReconciler.ts"]
        EE["excelExporter.ts"]
        PE["portableExporter.ts"]
    end

    subgraph STORE["Offline Storage & Export"]
        LS[("LocalStorage Cache")]
        EX[("Executive .xlsx")]
        HTML[("Single-File Portable HTML")]
    end

    UI --> ENGINE
    ENGINE --> LS
    EE --> EX
    PE --> HTML

    classDef layer fill:#1E293B,stroke:#475569,color:#F8FAFC;
    classDef node fill:#0F172A,stroke:#10B981,color:#E2E8F0;
    class UI,ENGINE,STORE layer;
    class DASH,CONT,CHAIN,BMAP,RECV,SUP,RP,AE,RR,EE,PE,LS,EX,HTML node;
```

---

## Quick Start

### Prerequisites

- **Node.js 20+** and **npm**

### Install & Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. Click **Cargar Demo** to explore the built-in multi-year dataset, or upload any `RADAR` `.xlsx` workbook.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts Vite development server on port `3000` |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Runs all 22 unit tests across `src/engine/*.test.ts` |
| `npm run build` | Builds production web bundle into `dist/` |
| `npm run package:release` | Runs lint, tests, Web & Portable builds, and generates versioned ZIPs + `SHA256SUMS.txt` in `release/` |
| `npm run preview` | Previews the production build locally |

---

## Distribution & Releases

### Automated GitHub Releases

Every push to `main` is verified by **GitHub Actions CI** (`.github/workflows/ci.yml`). Pushing a version tag automatically builds and publishes a **GitHub Release** (`.github/workflows/release.yml`) with four downloadable assets:

- `RADAR-Audit-Ledger-vX.Y.Z-Portable.zip` — Self-contained offline single-file HTML bundle
- `RADAR-Audit-Ledger-vX.Y.Z-Web.zip` — Production static web bundle
- `RADAR-Audit-Ledger-Portable.html` — Standalone single-file offline application
- `SHA256SUMS.txt` — SHA-256 verification checksums

To publish a new release:

```bash
git tag v1.0.0
git push origin v1.0.0
```

### Local Release Packaging

```bash
npm run package:release
```

---

<details>
<summary><strong>Project Structure</strong></summary>

```text
radar-audit-ledger/
├── .github/workflows/          # CI & automated GitHub Release workflows
├── docs/images/                # Hero banner & application screenshots
├── scripts/
│   └── package-release.mjs     # Cross-platform release bundler & SHA-256 generator
├── src/
│   ├── components/             # Dashboard, Containers, PO Chains, Mappings, Reception, Suppliers
│   ├── engine/                 # Parser, Audit Engine, Reception Reconciler, Exporters + 22 tests
│   ├── types/                  # TypeScript domain models
│   └── utils/                  # Formatting helpers
├── .env.example                # Environment template
└── vite.config.ts              # Standard & single-file portable Vite configuration
```

</details>
