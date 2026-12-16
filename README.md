# Dashboard HydroFlow

Dashboard kontrol irigasi untuk sistem berbasis ESP32 + Next.js + Supabase.

## Fitur Utama

- **Kontrol Valve per Petak**: Buka/tutup solenoid secara manual dengan target liter.
- **Mode Kontrol**: Pilih mode **Manual** atau **Otomatis** per petak (disimpan di server).
- **Pemantauan Real-time**: Debit aliran (flow sensor), status valve, dan statistik sesi.
- **Riwayat Sesi**: Grafik debit & volume dari reading telemetri.
- **Pemakaian Air**: Rekap pemakaian per petak per bulan.
- **Kelola Petak & Pengelola**: Tambah, edit, dan hapus petak beserta nama pengelola.
- **Notifikasi**: Alert server (offline, `flow_while_closed`, `no_flow`) + penanda alert terbaca.

## Penjelasan Sistem

### Alur Singkat

1. Dashboard mengirim perintah ke tabel `commands` (POST `/api/command`).
2. ESP32 melakukan **poll** ke `GET /api/command` tiap 2 detik dan mengeksekusi `open`/`stop`.
3. ESP32 mengirim telemetri tiap 30 detik dan event `session_start`/`session_end` ke `POST /api/ingest`.
4. Server menyimpan sesi (idempoten via `sessionId`) dan membaca telemetri.
5. Jika jaringan putus, event sesi diantrekan di NVS ESP32 lalu dikirim ulang.

### Status Sesi

- `active`: Sesi sedang berjalan (valve terbuka).
- `completed`: Sesi selesai (target tercapai, perintah stop, atau pengaman lokal).

Alasan berhenti (`stop_reason`): `TARGET_TERCAPAI`, `PERINTAH_SERVER`, `PERINTAH_MANUAL`,
`TIDAK_ADA_ALIRAN`, `BATAS_WAKTU_MAKSIMUM`, `SELESAI`.

### Konfigurasi Default

- Mode kontrol default: **manual**
- Target default: 2.0 L
- Pengaman firmware: 5 detik tanpa aliran → tutup, maksimum 5 menit per sesi
- Kalibrasi flow sensor: 450 pulsa/liter

## Penggunaan Pengguna

### Login

Akses `https://irigasi-iot-dashboard.vercel.app/login` dengan email & kata sandi yang sudah didaftarkan.

### Mengoperasikan Penyiraman Manual

1. Pilih petak di halaman utama (tab **Ringkasan**).
2. Pastikan petak **Online** (perangkat harus online sebelum valve bisa dibuka).
3. Pilih preset target atau isi target liter (misal 2.0 L).
4. Klik **Buka Valve**.
5. Sesi selesai otomatis saat target tercapai atau pengaman firmware aktif.

### Menghentikan Penyiraman

- Klik **Stop** pada kartu petak, atau
- Klik **Stop Semua** untuk menutup semua valve yang terbuka.

### Mengubah Mode Kontrol

1. Pada kartu petak di tab **Ringkasan**, pilih **Manual** atau **Otomatis**.
2. Pilihan disimpan ke server (`control_mode`).

Catatan: penjadwal otomatis belum tersedia di versi ini. Mode Otomatis hanya
menandai perangkat; buka valve tetap dilakukan manual sebagai override.

### Kelola Petak

1. Buka tab **Petak & Pengelola**.
2. Isi ID Petak (misal `petak-2`), Nama Petak, Pengelola, dan Target (L).
3. Samakan ID Petak dengan `DEVICE_ID` pada firmware ESP32.

## Troubleshooting

| Masalah | Penyebab | Solusi |
|---------|----------|--------|
| Device offline | `last_seen_at` lebih lama dari 90 detik | Periksa koneksi Wi-Fi ESP32; pastikan NTP berfungsi. |
| Perintah buka ditolak | Perangkat sedang offline | Pastikan ESP32 online lalu coba lagi. |
| Alert `no_flow` | Valve terbuka tapi aliran 0 L/menit selama 5 detik | Bersihkan sensor aliran atau ganti cartridge. |
| Alert `flow_while_closed` | Ada aliran saat valve tertutup | Periksa kebocoran solenoid / kalibrasi sensor. |
| Debit tidak wajar (>60 L/mnt) | Kalibrasi `PULSES_PER_LITER` salah | Kalibrasi ulang dengan ember ukur. |

## Pengembangan Lokal

```bash
npm install
npm run dev
```

Buka http://localhost:3000. Salin `.env.example` menjadi `.env.local` lalu isi:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DEVICE_API_KEY` (harus sama dengan `API_KEY` di firmware)

### Struktur Proyek

```
dashboard/            # repo utama (Next.js + firmware)
├── src/              # aplikasi Next.js (app router, components, lib)
├── supabase/         # schema & migrasi database
└── firmware/         # firmware ESP32 (PlatformIO)
    ├── include/config.h
    └── src/main.cpp
```

### Firmware ESP32

```bash
cd firmware
pio run              # build
pio run -t upload    # flash ke board
pio device monitor   # lihat log serial 115200
```

Sebelum flash, sesuaikan `firmware/include/config.h`:

- `API_BASE_URL` → alamat dashboard (misal `https://irigasi-iot-dashboard.vercel.app`)
- `DEVICE_ID` → harus sama dengan ID Petak di dashboard (misal `petak-2`)
- `API_KEY` → harus sama dengan `DEVICE_API_KEY` di server
- `PULSES_PER_LITER` → kalibrasi flow sensor (default 450 pulsa/liter)

Wi-Fi tidak di-hardcode: saat pertama boot, ESP32 membuka portal captive
`Irigasi-ESP32-Setup` (password `12345678`) untuk memilih SSID & sandi.

### Skrip

| Perintah | Fungsi |
|----------|--------|
| `npm run dev` | Jalankan server pengembangan |
| `npm run build` | Build produksi |
| `npm run lint` | ESLint |
| `npm test` | Unit test (Node test runner) |

## API Endpoints

| Endpoint | Metode | Auth | Fungsi |
|----------|--------|------|--------|
| `/api/devices` | POST | Session | Tambah petak & pengelola |
| `/api/devices` | PATCH | Session | Perbarui nama, pengelola, target, mode kontrol, `deviationAlertPct` |
| `/api/devices` | DELETE | Session | Hapus petak beserta riwayatnya |
| `/api/command` | GET | API key | Poll perintah untuk ESP32 (mengembalikan `sessionId` untuk idempotensi) |
| `/api/command` | POST | Session | Kirim perintah `open`/`stop` |
| `/api/ingest` | POST | API key | Telemetri & event sesi dari ESP32 |
| `/api/alerts` | PATCH | Session | Tandai alert terbaca (`{ id }` atau `{ all: true }`) |
| `/api/dashboard` | GET | Session | Data utama dashboard (devices, sessions, readings, alerts) |

### Catatan Ingest

- `POST /api/ingest` menerima `event`: `telemetry` | `session_start` | `session_end`.
- `sessionId` opsional (UUID). Jika dikirim, sesi dibuat/diperbarui secara idempoten
  sehingga retry dari antrean NVS tidak menghasilkan sesi ganda.
- Telemetri idle (valve tertutup, tanpa sesi aktif) tidak membuat sesi baru.

## Skema Database

Jalankan berurutan di Supabase SQL Editor:

1. `supabase/schema.sql` — tabel `devices`, `sessions`, `readings`, `commands` + RLS
2. `supabase/migrations/002_auto_schedule.sql` — kolom pengaturan & tabel
   `irrigation_plans`, `decision_logs`, `alerts`
3. `supabase/migrations/003_parallel_mode.sql` — kolom mode eksekusi & tabel
   `plant_session_logs`
4. `supabase/migrations/004_timeout_default_30.sql` — default timeout 30 menit
5. `supabase/migrations/005_remove_schedule_data.sql` — bersihkan data jadwal
   otomatis (menerima status `cancelled` pada `irrigation_plans`, reset
   `schedule_enabled`/`compensation_enabled` ke `false`)

RLS: user login hanya bisa `SELECT`; semua penulisan lewat service role (admin client).

## Catatan Penting

- `POST /api/command` menolak perintah `open` bila ESP32 offline (>90 detik).
- Perintah `pending` lama dibatalkan saat perintah baru dibuat (stop darurat diprioritaskan).
- Sesi manual tidak menambah defisit.
- Fitur penjadwal otomatis dan eksekusi berurutan sudah dihapus dari UI dan backend.
