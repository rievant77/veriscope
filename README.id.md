# VeriScope (`web-app-tester`)

[English](README.md) | [Bahasa Indonesia](README.id.md)

VeriScope adalah studio QA web otonom dan telemetri browser yang berjalan lokal di mesin Anda. Aplikasi ini menjalankan browser nyata menggunakan Playwright, menguji aplikasi web terhadap dokumen PRD dan route source code, lalu menghasilkan laporan perbaikan beserta skrip uji regresi `.spec.ts` yang dapat dijalankan ulang.

VeriScope tersedia dalam bentuk Web Dashboard lokal dan CLI runner (`web-tester`), dengan autentikasi AI yang mengikuti sesi CLI yang sudah terpasang atau endpoint model lokal/kustom yang kompatibel dengan OpenAI.

## Cara Kerja

```mermaid
flowchart LR
  PRD["PRD (.md / teks) & Repo Target (Read-Only)"] --> Orch["VeriScope Orchestrator"]
  AI["AI Provider (CLI / Ollama / Custom API)"] <--> Orch
  Orch <--> Browser["Playwright Browser (Managed / CDP)"]
  Browser --> Target["Aplikasi Web Target"]
  Orch --> Out["SQLite, Laporan Markdown/HTML/JSON & .spec.ts"]
  Orch --> UI["Web Dashboard Lokal (HTTP + WebSocket)"]
```

1. Jika Anda menyertakan path folder repositori lokal, VeriScope memindai route, form, link, heading, dan jenis framework (`Next.js`, `Nuxt`, `Vue`, `Svelte`, `React`, `PHP/Laravel`) secara read-only tanpa mengubah file di repo target.
2. VeriScope menggabungkan hasil pemindaian repo, instruksi PRD, dan snapshot DOM awal untuk menyusun Standardized PRD serta daftar kasus uji terstruktur.
3. Agen otonom Playwright menjalankan siklus `Observe -> Think -> Act -> Verify` pada aplikasi web yang sedang aktif sambil menayangkan screenshot dan telemetri ke dashboard lewat WebSocket.
4. Auditor bawaan memeriksa error console dan network, metrik Core Web Vitals, overflow tata letak desktop/mobile, label aksesibilitas, gambar rusak, header keamanan HTTP, serta kebocoran error server.
5. VeriScope menyimpan riwayat pengujian di SQLite lokal (`data/web-tester.sqlite`), membuat file Playwright `.spec.ts`, dan mengekspor laporan dalam format Markdown, HTML, serta JSON lengkap dengan AI fix prompt siap salin.

## Kemampuan Utama

### Dukungan AI Provider

VeriScope mendeteksi AI CLI yang sudah terpasang di `PATH` dan langsung memakai sesi login lokalnya tanpa perlu konfigurasi API key terpisah. Selain itu, VeriScope juga mendukung server LLM lokal dan endpoint API kustom yang kompatibel dengan OpenAI.

| ID Provider | Engine | Endpoint Default / Autentikasi | Model Default |
| :--- | :--- | :--- | :--- |
| `agy` (default) | Antigravity CLI | Sesi login lokal `agy` CLI | Default CLI |
| `claude` | Claude Code CLI | Sesi login lokal `claude` CLI | Default CLI |
| `gemini` | Gemini CLI | Sesi login lokal `gemini` CLI | Default CLI |
| `codex` | OpenAI Codex CLI | Sesi login lokal `codex` CLI | Default CLI |
| `ollama` | Server Lokal Ollama | `http://127.0.0.1:11434` | `qwen2.5-coder:7b` |
| `lmstudio` | Server Lokal LM Studio | `http://127.0.0.1:1234/v1` | `local-model` |
| `custom-api` | API OpenAI-Compatible | Base URL kustom + Bearer key opsional (OpenAI, OpenRouter, Groq, DeepSeek, LiteLLM, vLLM) | `gpt-4o-mini` |

### Kontrol Browser dan Autentikasi Target

- `managed-headless` menjalankan Chrome, Edge, atau Chromium Playwright di latar belakang sambil mengirim live preview JPEG dan log langkah ke dashboard.
- `managed-headed` membuka jendela browser yang terlihat langsung agar Anda dapat mengamati setiap klik, navigasi, dan pengisian form.
- `cdp-attach` terhubung lewat `connectOverCDP` (default `http://127.0.0.1:9222`) ke jendela Chrome atau Edge yang sudah dibuka dengan flag `--remote-debugging-port=9222`, langsung memakai cookie sesi Anda dan memutus koneksi dengan aman tanpa menutup browser.

Untuk aplikasi target yang membutuhkan login, gunakan flag auto-login (`--login-url`, `--username`, `--password`), atau pakai fitur rekam login manual di dashboard untuk login sendiri (mendukung SSO, OAuth, 2FA, dan CAPTCHA). Cookie serta `localStorage` hasil login disimpan di `data/sessions/`.

### Lima Pilar Audit

| Pilar | Cakupan Pemeriksaan VeriScope |
| :--- | :--- |
| `functional` | Interaksi browser bertahap (`navigate`, `click`, `fill`, `select`, `press`, `assert`) mengikuti alur pengguna |
| `prd-compliance` | Membandingkan fitur, route, dan acceptance criteria dari teks PRD atau file `.md` / `.txt` terhadap perilaku nyata aplikasi |
| `console-network` | Menangkap uncaught JavaScript exception, `console.error`, serta kegagalan request jaringan HTTP `4xx` / `5xx` |
| `performance` | Mengukur `TTFB`, `FCP`, `LCP`, `CLS`, `DOM Complete`, waktu load, jumlah request, total transfer data, dan request lambat (skor 0 sampai 100) |
| `ui-security` | Memeriksa horizontal overflow pada viewport mobile `390x844` vs desktop `1280x800`, elemen `<img>` rusak, input form tanpa label dan tombol kosong, header keamanan HTTP (`X-Content-Type-Options`, `X-Frame-Options` / `Content-Security-Policy`), serta kebocoran stack trace atau error `SQLSTATE` |

### Jaminan Read-Only terhadap Source Code Target

Saat Anda mengarahkan opsi `--repo` ke direktori kode aplikasi target, VeriScope hanya membaca file untuk mengenali route, form, dan file sumber yang berkaitan dengan temuan bug. Guardrail penulisan (`assertSafeOutputWrite`) menolak setiap upaya penulisan laporan, screenshot, atau file `.spec.ts` ke dalam folder repositori target. Seluruh hasil eksekusi disimpan di folder `data/` milik VeriScope sendiri.

## Prasyarat

- Node.js 22.5 atau lebih baru (menggunakan modul bawaan `node:sqlite` `DatabaseSync` tanpa kompilasi native)
- Google Chrome atau Microsoft Edge yang sudah terpasang di sistem, atau Chromium bawaan Playwright (`npx playwright install chromium`)
- Minimal satu AI provider: AI CLI yang sudah login (`agy`, `claude`, `gemini`, atau `codex`), server Ollama atau LM Studio yang aktif, atau endpoint API OpenAI-compatible

## Instalasi

```bash
git clone https://github.com/rievant77/veriscope.git
cd web-app-tester
npm install
```

Jika Google Chrome maupun Microsoft Edge belum terpasang di mesin Anda, pasang binary Chromium milik Playwright:

```bash
npx playwright install chromium
```

## Memulai Cepat

### 1. Cek Status AI Provider yang Terdeteksi

```bash
npx tsx bin/web-tester.ts providers
```

### 2. Jalankan Web Dashboard Lokal

Mode pengembangan (frontend Vite di `http://localhost:5173`, server API dan WebSocket di `http://127.0.0.1:4500`):

```bash
npm run dev
```

Mode produksi (build frontend terlebih dahulu, lalu jalankan server pada port `4500`):

```bash
npm run build
npx tsx bin/web-tester.ts ui --port 4500
```

Buka `http://localhost:5173` (mode dev) atau `http://127.0.0.1:4500` (mode produksi). Dashboard menyediakan empat tab utama (`01` Live Browser & Agen AI, `02` Laporan Bug, Fitur & Kecepatan, `03` Hal yang Harus Diperbaiki & `.spec.ts`, `04` Standardized PRD & Test Plan) beserta tombol ganti tema terang/gelap.

### 3. Coba Aplikasi Demo Bawaan

Saat database masih kosong, VeriScope otomatis membuat proyek demo yang mengarah ke `http://127.0.0.1:4500/demo-target`. Halaman checkout demo tersebut sengaja memuat beberapa cacat agar Anda dapat langsung menguji kelima pilar audit:

- Input kode diskon (voucher) sesuai PRD tidak ada pada halaman
- Gambar produk rusak (`/demo-target/missing-product-thumb.png`)
- Input nomor telepon tidak memiliki `<label>`, `aria-label`, maupun `placeholder`
- Banner promo selebar `1180px` yang memicu scroll horizontal pada layar mobile `390x844`
- Runtime `console.error` saat submit dan respons HTTP 500 dari `/demo-target/api/pay` yang membocorkan pesan `SQLSTATE`

### 4. Jalankan Pengujian Otonom Lewat CLI

Pengujian dasar ke halaman demo bawaan (pastikan server lokal sudah aktif di terminal lain):

```bash
npx tsx bin/web-tester.ts run \
  --url http://127.0.0.1:4500/demo-target \
  --provider agy \
  --mode managed-headless
```

Pengujian ke aplikasi lokal Anda dengan file PRD Markdown dan pemindaian repo read-only:

```bash
npx tsx bin/web-tester.ts run \
  --url http://localhost:3000 \
  --name "Aplikasi Web Saya" \
  --repo /path/ke/repo-anda \
  --prd-file ./specs/prd.md \
  --provider claude \
  --mode managed-headed \
  --steps 12
```

Menyambungkan ke jendela Chrome yang sedang terbuka (langsung memakai sesi login aktif):

```bash
# 1. Buka Chrome dengan remote debugging aktif
chrome --remote-debugging-port=9222

# 2. Jalankan VeriScope dalam mode CDP attach
npx tsx bin/web-tester.ts run \
  --url https://staging.example.com \
  --mode cdp-attach \
  --cdp-url http://127.0.0.1:9222
```

Menggunakan endpoint API OpenAI-compatible kustom:

```bash
npx tsx bin/web-tester.ts run \
  --url http://localhost:3000 \
  --provider custom-api \
  --api-url https://openrouter.ai/api/v1 \
  --api-key "$OPENROUTER_API_KEY" \
  --model openai/gpt-4o-mini
```

## Referensi CLI

| Perintah | Deskripsi |
| :--- | :--- |
| `web-tester providers` | Menampilkan daftar AI CLI, endpoint LLM lokal, dan status autentikasi |
| `web-tester ui [-p, --port <port>]` | Menjalankan server dashboard dan API lokal (port default: `4500`) |
| `web-tester run -u, --url <url> [opsi]` | Menjalankan sesi pengujian otonom 5 pilar langsung dari terminal |

### Opsi Perintah `run`

| Flag | Default | Keterangan |
| :--- | :--- | :--- |
| `-u, --url <url>` | (wajib) | URL aplikasi web target yang akan diuji |
| `-n, --name <name>` | `CLI Autonomous Test` | Nama proyek |
| `-r, --repo <path>` | kosong | Path folder source code aplikasi target (100% read-only) |
| `--prd <textOrFile>` | kosong | Teks instruksi PRD langsung atau path ke file instruksi |
| `--prd-file <file>` | kosong | Path ke file instruksi `.md` atau `.txt` |
| `--provider <provider>` | `agy` | `agy`, `claude`, `gemini`, `codex`, `ollama`, `lmstudio`, atau `custom-api` |
| `--model <model>` | `default` | Override nama model AI |
| `--api-url <url>` | kosong | Base URL untuk `custom-api` atau endpoint kustom `ollama` |
| `--api-key <key>` | kosong | Bearer API key untuk `custom-api` |
| `--mode <mode>` | `managed-headless` | `managed-headless`, `managed-headed`, atau `cdp-attach` |
| `--cdp-url <url>` | `http://127.0.0.1:9222` | Endpoint Chrome DevTools Protocol untuk mode `cdp-attach` |
| `--login-url <url>` | kosong | URL halaman login untuk auto-login sebelum pengujian |
| `--username <username>` | kosong | Username atau email untuk auto-login |
| `--password <password>` | kosong | Password untuk auto-login |
| `--steps <number>` | `4` | Batas maksimal langkah agen browser otonom |

## Output dan File yang Dihasilkan

Seluruh data runtime tersimpan lokal di folder `data/` (diabaikan oleh Git):

```text
data/
  web-tester.sqlite               # Data proyek, riwayat pengujian, temuan, dan metrik
  instructions/                   # File instruksi PRD (.md / .txt) yang diunggah
  sessions/
    <projectId>-storage.json      # Cookie dan localStorage hasil sesi login
  runs/
    <runId>/
      screenshots/                # Tangkapan layar JPEG tiap langkah pengujian
      specs/                      # Skrip uji regresi Playwright (.spec.ts)
      reports/
        report.md                 # Laporan audit dan perbaikan dalam format Markdown
        report.html               # Laporan HTML mandiri
        report.json               # Data lengkap hasil pengujian dan temuan dalam JSON
```

## API HTTP dan WebSocket

Saat server lokal berjalan (default `http://127.0.0.1:4500`, dapat diubah melalui environment variable `PORT`):

| Metode & Path | Fungsi |
| :--- | :--- |
| `GET /api/providers` | Mendeteksi AI CLI dan endpoint lokal yang tersedia |
| `POST /api/providers/test-custom` | Menguji koneksi ke API kustom OpenAI-compatible |
| `GET /api/projects` | Menampilkan daftar proyek dan status sesi login tersimpan |
| `POST /api/projects`, `PUT /api/projects/:id` | Membuat atau memperbarui konfigurasi proyek |
| `POST /api/prd/upload` | Mengunggah file instruksi PRD (`.md`, `.markdown`, atau `.txt`) |
| `POST /api/projects/:id/record-login` | Membuka jendela browser untuk merekam sesi login manual |
| `DELETE /api/projects/:id/login-session` | Menghapus file sesi login tersimpan milik proyek |
| `GET /api/runs`, `GET /api/runs/:id` | Mengambil daftar sesi uji atau detail lengkap temuan dan kode `.spec.ts` |
| `POST /api/runs` | Memulai sesi uji baru (`waitForCompletion: true` untuk mode sinkron) |
| `POST /api/runs/:id/cancel` | Membatalkan sesi pengujian yang sedang berjalan |
| `GET /api/runs/:id/export/:format` | Mengunduh laporan dalam format `md`, `html`, atau `json` |
| `WS /ws` | Stream event real-time (`run:status`, `run:step`, `run:screenshot`, `run:telemetry`, `run:finding`, `run:plan`, `run:completed`, `run:error`) |

## Struktur Proyek

```text
bin/
  web-tester.ts             # Entry point CLI berbasis Commander
src/
  client/                   # Web dashboard React 19 + Tailwind CSS 4
    components/             # Tampilan live viewport, laporan audit, remediasi, dan test plan
  server/
    ai/                     # Adapter untuk agy, claude, gemini, codex, Ollama, LM Studio, dan custom OpenAI API
    auditors/               # Auditor performa (CWV), UI/Aksesibilitas, dan Security Hygiene
    browser/                # Kontroler Playwright dual-mode, snapshot DOM, dan kolektor telemetri
    context/                # Pemindai codebase read-only dan generator Standardized PRD
    reporting/              # Synthesizer rencana perbaikan dan exporter Markdown/HTML/JSON
    runner/                 # Loop agen browser otonom, orchestrator, dan generator .spec.ts
    db.ts                   # Lapisan penyimpanan berbasis node:sqlite
    index.ts                # Routing API Hono dan aplikasi demo /demo-target
    ws-hub.ts               # Broadcaster event WebSocket
  shared/
    types.ts                # Definisi tipe TypeScript bersama
tests/                      # Pengujian unit, API, dan end-to-end dashboard menggunakan Vitest
```

## Skrip Pengembangan

```bash
npm run dev        # Menjalankan backend (tsx watch) dan frontend Vite bersamaan
npm run build      # Build frontend ke dist/client dan menjalankan typecheck
npm start          # Menjalankan server produksi pada PORT (default 4500)
npm run cli -- --help
npm test           # Menjalankan seluruh test suite Vitest
npm run typecheck  # Menjalankan pemeriksaan tipe TypeScript (tsc --noEmit)
```
