# PROJECT_PLAN.md — POS Retail + AI Demand Forecasting & Copilot (Terintegrasi ERPNext)

> **Tujuan Dokumen Ini:** Menjadi *Single Source of Truth* (perencanaan lengkap dari awal, arsitektur sistem, status kode saat ini, dan backlog pekerjaan berikutnya) agar pengembang maupun **AI Agent** di sesi baru langsung memahami konteks penuh proyek tanpa kehilangan arah.

- **Repository GitHub:** `https://github.com/daffadermawan30/pos_integration_w_erpnext.git` (branch `main`)
- **Workspace Lokal:** `d:\_dev\projects\pos_erp`
- **Status Saat Ini:** **MVP v0.1 Selesai & Terverifikasi** (Backend + AI + Frontend dasar berjalan di *Mock Mode* & siap *Live Mode* ERPNext; **prioritas berikutnya: Redesign UI Frontend + Koneksi Live ERPNext Azure VM teman + Deploy Azure VM**).

---

## 1. Latar Belakang & Konteks Bisnis (Mini ERP ↔ POS + AI)

Proyek ini membangun aplikasi **Point of Sale (POS) Retail** mandiri yang terintegrasi langsung dengan **ERPNext** (proyek Mini ERP, studi kasus perusahaan retail/distributor fisik *PT Daffa Digital Nusantara*).

### Alur Mini ERP 5 Bagian yang Sudah Ada di ERPNext
Di ERPNext milik tim (berjalan di **Azure VM GitHub Student teman**), terdapat 5 bagian:
1. **Sys Admin:** Menyiapkan ERPNext, user, hak akses, perusahaan, gudang, dan API Key.
2. **Procurement:** `Supplier` → `Material Request` → `RFQ/Supplier Quotation` → `Purchase Order`.
3. **Warehouse:** `Purchase Receipt` (barang masuk → tambah stok) & `Delivery Note` (barang keluar B2B → kurang stok).
4. **Sales Officer:** `Customer` → `Quotation` → `Sales Order` (jalur penjualan reguler / B2B).
5. **Finance / Accounts:** `Sales Invoice`, `Purchase Invoice`, `Payment Entry` (Receive & Pay), dan laporan keuangan.

### Bagaimana POS + AI Masuk ke Alur Kerja Mini ERP
Aplikasi ini **tidak menggantikan ERPNext**, melainkan melengkapinya melalui 2 jalur integrasi otomatis:
1. **Jalur Penjualan Cepat (POS → ERPNext):**
   - Untuk pelanggan *walk-in* / retail langsung di toko, `Sales Officer` memproses transaksi di Aplikasi POS.
   - Saat checkout, backend mengirim **`Sales Invoice` (`is_pos=1`, `update_stock=1`, `docstatus=1`)** ke ERPNext.
   - **Dampak Otomatis:** Stok `Warehouse` (`Bin` & `Stock Ledger`) langsung berkurang tanpa buat `Delivery Note` manual, dan pendapatan + kas/bank `Finance` langsung tercatat lunas tanpa buat `Payment Entry` manual.
2. **Jalur Pengadaan Proaktif (AI → ERPNext):**
   - Engine AI menarik histori penjualan & stok aktual (`Bin`), memprediksi kebutuhan 7–30 hari ke depan, lalu membuat **Draft `Material Request` (`material_request_type="Purchase"`, `docstatus=0`)** di ERPNext (baik lewat tombol **1-Klik Manual** maupun **Auto-Trigger saat stok jatuh ke `CRITICAL`**).
   - **Dampak Otomatis:** Bagian `Procurement` cukup bekerja **100% di ERPNext** — tinggal meninjau Draft `Material Request` yang masuk lalu memprosesnya menjadi `Purchase Order` → `Warehouse` input `Purchase Receipt` (stok otomatis bertambah di POS) → `Finance` bayar `Purchase Invoice`.

---

## 2. Topologi Cloud & Arsitektur Sistem

Sistem didesain berjalan di **2 Azure VM terpisah** (menggunakan kredit Azure for Students masing-masing):

```mermaid
flowchart LR
    subgraph UserAzure["Azure VM Anda (Docker Compose: POS + AI)"]
        FE["Frontend: React + Vite + TanStack (Router, Query, Table) + Dexie.js"]
        IDB["IndexedDB (Cache Katalog & Antrean Offline)"]
        BE["Backend: Python FastAPI + AI Forecast + Auto-Trigger + Gemini Client"]
        PG[("PostgreSQL (Prod) / SQLite (Local Dev)")]
        FE <--> IDB
        FE <-->|"HTTP / JWT (/api/*)"| BE
        BE <--> PG
    end

    subgraph FriendAzure["Azure VM Teman (ERPNext Mini ERP)"]
        API["Frappe REST API (/api/resource/...)"]
        SI["Sales Invoice (is_pos=1, update_stock=1, Paid)"]
        BIN["Warehouse: Bin & Stock Ledger"]
        MR["Procurement: Draft Material Request (Purchase)"]
        API --> SI --> BIN
        API --> MR
    end

    subgraph ExternalAI["Google AI Studio"]
        GEM["Gemini API (gemini-2.5-flash)"]
    end

    BE <-->|"Authorization: token key:secret"| API
    BE <-->|"HTTPS (Opsional, ada Grounded Fallback)"| GEM
```

---

## 3. Keputusan Role & Hak Akses (RBAC — 2 Role di POS)

Mengikuti standar aplikasi POS komersial yang terintegrasi ERP (seperti Square / Moka / Odoo POS), **`Procurement`, `Warehouse`, dan `Finance` tidak perlu login ke aplikasi POS** — mereka tetap 100% di ERPNext agar tidak memegang 2 aplikasi.

Di aplikasi POS ini hanya ada **2 Role**:

| Role | Siapa | Akses Halaman & API | Internal Control / Batasan |
| :--- | :--- | :--- | :--- |
| **`sales_officer`** | Kasir / Sales Front-Office | `/pos`, `/transactions` (miliknya sendiri), `/api/catalog/*`, `/api/pos/*` | **Harga modal (`valuation_rate`) disembunyikan (`null`)**, diskon dibatasi maks 15%, **diblokir (`403 Forbidden`)** dari `/restock`, `/settings`, dan seluruh endpoint `/api/ai/*`, tidak ada hapus transaksi |
| **`sys_admin`** | Kepala Toko / Admin Back-Office | Semua halaman (`/pos`, `/transactions`, `/restock`, `/settings`) & semua API termasuk AI Briefing, AI Copilot, Auto-Trigger toggle, dan manajemen user | Diskon hingga 50%, export CSV seluruh transaksi, kirim Draft `Material Request` ke ERPNext |

### Akun Demo Default (Seeded Otomatis saat Startup)
- `sales@pos.local` / `sales123` → `sales_officer`
- `admin@pos.local` / `admin123` → `sys_admin`

---

## 4. Tech Stack & Peta Codebase Aktual

### Tech Stack
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), **TanStack Router**, **TanStack Query**, **TanStack Table**, **Dexie.js** (IndexedDB offline-first), Recharts, Lucide React.
- **Backend:** Python (teruji di Python 3.14.2 lokal & Python 3.12-slim di Docker), FastAPI, SQLAlchemy 2.0, Pydantic v2, `httpx`, `PyJWT` + PBKDF2-SHA256.
- **Database:** SQLite (`backend/pos_erp.db`) untuk lokal dev tanpa Docker; PostgreSQL 16 (`docker-compose.yml`) untuk produksi di Azure VM.
- **Deployment:** `docker-compose.yml` (Nginx static + reverse proxy `/api` → FastAPI → PostgreSQL).

### Peta File Penting di Repository
```text
d:\_dev\projects\pos_erp\
├── PROJECT_PLAN.md                         # Dokumen perencanaan & konteks lengkap ini
├── README.md                               # Panduan cepat jalan lokal & deploy Azure
├── docker-compose.yml                      # Orkestrasi PostgreSQL + FastAPI + Nginx/Vite
├── .env.example                            # Template konfigurasi ERPNext, DB, JWT, & Gemini
├── .gitignore                              # Mengabaikan .env, .venv, node_modules, *.db
├── backend/
│   ├── Dockerfile                          # Image produksi Python 3.12 + psycopg
│   ├── requirements.txt                    # Dependensi lokal (kompatibel Python 3.14)
│   ├── requirements-postgres.txt           # Tambahan psycopg[binary] untuk Docker/Postgres
│   ├── app/
│   │   ├── main.py                         # Entry point FastAPI, CORS, auto-migration ringan, user seed
│   │   ├── core/
│   │   │   ├── config.py                   # Pydantic Settings (.env loader)
│   │   │   ├── database.py                 # Engine & SessionLocal SQLAlchemy
│   │   │   └── security.py                 # PBKDF2 hash, JWT, & RBAC dependency require_roles()
│   │   ├── models/db_models.py             # Tabel: users, sync_transactions, forecast_runs,
│   │   │                                   #        forecast_items, material_request_logs, app_runtime_settings
│   │   ├── schemas/schemas.py              # Kontrak Pydantic request/response
│   │   ├── services/
│   │   │   ├── erpnext_client.py           # MockERPState (8 SKU IT/Laptop + 60 hari histori) & Live Frappe REST client
│   │   │   ├── forecast_service.py         # Demand Forecasting (Seasonal WMA), WAPE backtest, ROP/SS/DoC
│   │   │   ├── auto_restock_service.py     # Auto-Trigger Draft Material Request (CRITICAL + cooldown 24 jam)
│   │   │   └── gemini_service.py           # Gemini REST API (Briefing & Copilot Chat) + Grounded Fallback
│   │   └── routers/
│   │       ├── auth.py                     # /api/auth/login, /me, /users
│   │       ├── health.py                   # /api/health, /api/health/erpnext
│   │       ├── catalog.py                  # /api/catalog/items (strip HPP utk kasir), /customers
│   │       ├── pos.py                      # /api/pos/checkout (+ auto-trigger), /sync-batch, /transactions
│   │       └── ai_restock.py               # /api/ai/config, /forecast, /forecast/run, /auto-restock/scan,
│   │                                       # /briefing, /chat, /material-request, /material-requests
│   ├── scripts/test_erpnext.py             # CLI uji koneksi & izin baca ERPNext teman
│   └── tests/test_api.py                   # Pytest E2E (RBAC, idempotency, AI forecast, Copilot, Auto-Trigger)
└── frontend/
    ├── Dockerfile & nginx.conf             # Build static SPA + proxy /api ke backend:8001
    ├── package.json & vite.config.ts       # Vite 6 + Tailwind v4 + proxy dev /api -> localhost:8001
    └── src/
        ├── main.tsx                        # QueryClientProvider + RouterProvider
        ├── router.tsx                      # TanStack Router + guard requireAuth & requireSysAdmin
        ├── index.css                       # Tailwind v4 + print media query struk 80mm
        ├── lib/
        │   ├── types.ts                    # Tipe TypeScript sinkron dengan schema backend
        │   ├── api.ts                      # Fetch wrapper + JWT bearer + auto-redirect 401
        │   ├── auth.ts                     # LocalStorage session helper
        │   ├── db.ts                       # Dexie.js IndexedDB (catalog cache & offline outbox)
        │   └── format.ts                   # Format Rupiah, tanggal ID, & generator client_tx_id UUID
        ├── components/
        │   ├── AppShell.tsx                # Layout navigasi (perlu di-redesign)
        │   └── ReceiptModal.tsx            # Modal struk thermal 80mm + window.print()
        └── pages/
            ├── LoginPage.tsx               # Login 2 role + tombol demo
            ├── PosPage.tsx                 # Layar Kasir + offline queue + sync
            ├── TransactionsPage.tsx        # TanStack Table riwayat + offline rows + CSV export
            ├── RestockPage.tsx             # AI Forecast + Chart + Gemini Briefing/Copilot + Draft MR
            └── SettingsPage.tsx            # Status ERPNext + Toggle Auto-Trigger + Kelola User
```

---

## 5. Desain Lengkap Fitur AI

### A. Engine Demand Forecasting & Inventory Optimization (`forecast_service.py`)
1. **Model Prediksi Adaptif:**
   - **Histori aktif ≥ 20 hari:** *Seasonal Weighted Moving Average* dengan pengali hari dalam minggu (*Day-of-Week seasonality* + *shrinkage* 0.7/0.3).
   - **Cold-start (< 20 hari):** *Weighted Moving Average* 14 hari terakhir.
2. **Evaluasi Kuantitatif:** Rolling-origin backtest 14 hari terakhir menggunakan **WAPE** (*Weighted Absolute Percentage Error*) dan standar deviasi error prediksi ($\sigma_e$).
3. **Formula Optimasi Inventori:**
   - Permintaan selama lead time $L$: $\hat{D}_L = \sum_{t=1}^{L} \hat{y}_t$
   - Safety Stock (service level 95%, $z = 1.65$): $SS = z \cdot \sigma_e \cdot \sqrt{L}$
   - Reorder Point: $ROP = \hat{D}_L + SS$
   - Inventory Position: $IP = \text{Actual Qty} + \text{Ordered Qty} - \text{Reserved Qty}$
   - Rekomendasi Jumlah Order (target cover $R$ hari): $Q_{\text{order}} = \max\!\big(0,\; \lceil \hat{D}_{L+R} + SS - IP \rceil\big)$
   - *Days of Cover*: $DoC = \text{Actual Qty} / \text{Avg Daily Demand}$
4. **Klasifikasi Status:**
   - `CRITICAL`: stok $\le 0$ atau $DoC < L$
   - `WARNING`: $IP \le ROP$
   - `OVERSTOCK`: $DoC > 45$ hari
   - `HEALTHY`: lainnya

### B. Auto-Trigger Draft `Material Request` (`auto_restock_service.py`)
- Terpicu otomatis di akhir `POST /api/pos/checkout` (jika `sync_status == "SYNCED"` dan setting `auto_restock_enabled == True`), atau manual via `POST /api/ai/auto-restock/scan`.
- Memeriksa SKU yang baru terjual; jika masuk `CRITICAL` dengan `recommended_order_qty > 0`, otomatis mengirim **Draft `Material Request`** (`docstatus=0`) ke ERPNext dan mencatatnya dengan `trigger_type = "AUTO_CRITICAL"`.
- Dilengkapi **cooldown 24 jam** per `item_code` agar transaksi beruntun tidak mengirim duplikat MR, serta proteksi `try/except` agar error AI tidak pernah membatalkan transaksi kasir.

### C. LLM Gemini Integration (`gemini_service.py`)
- Memanggil REST API Gemini (`gemini-2.5-flash`) menggunakan `httpx` langsung (tanpa SDK berat) dengan prinsip **strict grounding**: seluruh data stok, WAPE, omzet POS, dan riwayat MR disuntikkan sebagai JSON konteks dan model dilarang mengarang angka.
- Menyediakan **AI Executive Briefing** (`POST /api/ai/briefing`) dan **AI Store Copilot Chat** (`POST /api/ai/chat`).
- Jika `GEMINI_API_KEY` kosong atau gagal koneksi, otomatis turun ke **Grounded Fallback Lokal** berbasis data aktual sehingga demo tidak pernah crash.

---

## 6. Checklist Integrasi Live ERPNext (Koordinasi dengan Sys Admin Teman)

Untuk beralih dari `ERPNEXT_MODE=mock` ke `ERPNEXT_MODE=live`, minta 5 hal ini ke pemilik Azure VM ERPNext:
- [ ] `ERPNEXT_URL` (HTTPS/HTTP, port terbuka di Azure Network Security Group)
- [ ] `ERPNEXT_API_KEY` & `ERPNEXT_API_SECRET` akun integrasi (izin Read `Item`, `Item Price`, `Bin`, `Customer`, `Sales Invoice`; Create+Submit `Sales Invoice`; Create Draft `Material Request`)
- [ ] Custom Field `custom_pos_tx_id` (`Data`, Unique) di DocType `Sales Invoice` (untuk idempotency offline sync)
- [ ] Nama persis master data default: `ERPNEXT_COMPANY`, `ERPNEXT_WAREHOUSE`, `ERPNEXT_PRICE_LIST`, `ERPNEXT_DEFAULT_CUSTOMER`, `ERPNEXT_DEFAULT_MODES_OF_PAYMENT`
- [ ] Verifikasi via: `cd backend` → `.\.venv\Scripts\python.exe -m scripts.test_erpnext`

---

## 7. Status Pengerjaan & Backlog Selanjutnya (Apa yang Sedang & Akan Dibuat)

### Sudah Selesai (Commit `70de0ab` di `main`)
- [x] Scaffolding monorepo (`backend/`, `frontend/`, `docker-compose.yml`, `.env.example`, `README.md`)
- [x] Autentikasi JWT + RBAC 2 Role (`sales_officer` & `sys_admin`)
- [x] Konektor ERPNext (*Mock Mode* 8 SKU + *Live Mode* Frappe REST API) + `scripts/test_erpnext.py`
- [x] Layar Kasir POS + IndexedDB cache & antrean offline (`Dexie.js`) + cetak struk 80mm
- [x] Engine AI Demand Forecasting + WAPE Backtesting + Rekomendasi Restock
- [x] Auto-Trigger Draft `Material Request` (CRITICAL + cooldown 24 jam + toggle ON/OFF)
- [x] Integrasi Gemini API (AI Executive Briefing + AI Store Copilot Chat + Grounded Fallback)
- [x] Verifikasi: `pytest` backend lulus 100%, `tsc -b && vite build` frontend lulus 0 error, sudah di-push ke GitHub

### Sedang Direncanakan / Prioritas Berikutnya (Backlog)
1. **[PRIORITAS 1 — UI/UX Redesign Frontend]:**
   - **Masalah saat ini:** UI masih generik ("AI slop": sidebar gelap standar + emerald + kartu kotak bertumpuk + border warna-warni + teks markdown `**bold**` mentah di AI Copilot/Briefing).
   - **Target desain baru (ala Square POS / Shopify POS):**
     - Tipografi **Plus Jakarta Sans + JetBrains Mono (`tabular-nums`)** untuk semua harga, stok, dan struk.
     - Palet warna tenang & disiplin (*warm neutral* `#F7F7F5`, surface putih border halus, 1 warna aksen utama, status memakai *dot* halus bukan border kartu warna-warni).
     - **Layar Kasir (`/pos`):** Rail navigasi ramping agar ruang jualan luas, badge jumlah item langsung di tile produk, bar indikator stok halus, tombol pecahan uang cepat (`Uang Pas`, `50rb`, `100rb`, `500rb`, `1jt`), dan shortcut keyboard (`/` untuk fokus scan/cari).
     - **Halaman AI Restock (`/restock`):** Hilangkan tumpukan kotak — fokus pada **Master-Detail** (Tabel Prioritas + bar *Days of Cover* + panel detail grafik SKU), pindahkan **AI Copilot & Executive Briefing** ke **Slide-Over Drawer** (mirip *Shopify Sidekick*), dan format output AI rapi (tanpa tanda `**` mentah).
     - **Halaman Login (`/login`):** Split-screen bersih dan profesional.
2. **[PRIORITAS 2 — Uji Koneksi Live ERPNext Teman]:**
   - Isi `.env` dengan kredensial Azure VM teman (`ERPNEXT_MODE=live`), uji `test_erpnext.py`, dan sesuaikan mapping field bila ada field wajib khusus di ERPNext teman.
   - Uji transaksi end-to-end lintas 5 bagian: POS Checkout → stok Warehouse ERPNext berkurang & Sales Invoice Finance tercatat → AI Auto-Trigger / Manual Draft Material Request muncul di Procurement ERPNext → Purchase Order → Purchase Receipt → stok POS bertambah kembali.
3. **[PRIORITAS 3 — Aktivasi Gemini Live & Deploy Azure VM]:**
   - Pasang `GEMINI_API_KEY` di `.env` produksi.
   - Deploy repo GitHub ke Azure VM Ubuntu via `docker compose up -d --build` (tambahkan Caddy/Nginx SSL jika pakai domain).
4. **[OPSIONAL — Fase Lanjutan]:**
   - Tambah `*.tsbuildinfo` ke `.gitignore` dan hapus `frontend/tsconfig.tsbuildinfo` dari tracking Git.
   - Fitur Buka/Tutup Shift Kasir (rekap kas awal vs kas akhir) & Retur/Refund (`is_return=1`).
   - Upgrade model ML forecasting ke `scikit-learn` Gradient Boosting dengan perbandingan WAPE terhadap baseline statistik.

---

## 8. Panduan Cepat untuk AI Agent Berikutnya

- **OS Lingkungan Dev:** Windows (PowerShell 5.1 — gunakan `;` bukan `&&`).
- **Menjalankan Test Backend:**
  ```powershell
  cd d:\_dev\projects\pos_erp\backend
  .\.venv\Scripts\python.exe -m pytest -v
  ```
- **Menjalankan Build Frontend:**
  ```powershell
  cd d:\_dev\projects\pos_erp\frontend
  npm run build
  ```
- **Aturan Wajib yang Tidak Boleh Dilanggar:**
  1. Pertahankan **2 Role di POS** (`sales_officer` & `sys_admin`) — `sales_officer` dilarang melihat `valuation_rate` dan dilarang mengakses `/api/ai/*` (`403`).
  2. Dokumen restock ke ERPNext **harus berstatus `Draft` (`docstatus=0`)** pada `Material Request` (`Purchase`) — *Human-in-the-Loop* oleh Procurement di ERPNext.
  3. Transaksi POS ke ERPNext **harus idempotent** via `client_tx_id` / `custom_pos_tx_id`, dan kegagalan Auto-Trigger AI **tidak boleh** membatalkan checkout kasir.
  4. Jangan pernah commit file `.env` atau kredensial API ke Git.
