# Dashboard HydroFlow

Dashboard kontrol irigasi otomatis untuk sistem berbasis ESP32 + Next.js + Supabase.

## Fitur Utama

- **Kontrol Manual/Auto per Petak**: Pilih mode otomatis untuk aktivasi jadwal otomatis.
- **Mode Eksekusi Paralel**: Buka semua solenoid secara bersamaan dengan jeda konfigurasi.
- **Penjadwalan Otomatis**: Atur jam mulai, hari aktif, target liter, batas harian, dan kompensasi defisit.
- **Pratinjau Target**: Lihat perhitungan liter sebelum menyimpan jadwal.
- **Ratakan Jadwal**: Sebar merata jam mulai semua petak otomatis dengan jarak menit tertentu.
- **Lewati Sesi Hari Ini**: Batalkan sesi otomatis hari ini tanpa menambah defisit.
- **Notifikasi & Log**: Alert server (offline, missed, no-flow, over/under target) + log keputusan target.

## Penjelasan Sistem

### Rumus Perhitungan Target

```
base       = dosis × luas (L/m² × m²)
            atau liter/tanaman × jumlah tanaman
            fallback ke base_target_liter

defisit    = target - actual dari sesi otomatis terakhir
            (missed/offline = target penuh, manual/skip = 0)

kompensasi = clamp(defisit, -max% × base, +max% × base)

target     = round1(base × faktor + kompensasi)
             ≤ batas harian
```

### Konfigurasi Default

- Jam mulai: **05:00 WIB** (Asia/Jakarta)
- Semua hari aktif
- Jarak antar petak: 15 menit (*stagger*)
- Base target = `last_target_liter`
- Batas harian = 2× base target
- Toleransi terlewat: 30 menit
- Maksimum kompensasi: 20%
- Mode eksekusi: **berurutan** (legacy)
- Mode kontrol default: **manual**

### Mode Eksekusi

- **Berurutan**: Solenoid terbuka satu per satu sesuai jarak antar petak.
- **Paralel**: Semua solenoid terbuka bersamaan dengan jeda konfigurasi.

#### Pengaturan Mode Paralel

Di panel **Jadwal Otomatis**, perubahan berikut berlaku:

| Field | Default | Keterangan |
|-------|---------|------------|
| Mode Eksekusi | berurutan | pilih `paralel` untuk eksekusi bersamaan |
| Jeda buka antar solenoid | 2 detik | jeda antara membuka solenoid berbeda |
| Maks solenoid bersamaan | kosong | batas maksimum solenoid terbuka (opsional) |
| Timeout per petak | 240 menit | batas waktu per-petak mencapai target |

Catatan:
- Tombol **Ratakan** tidak tersedia di mode paralel.
- `Batas harian` tetap berlaku untuk total liter semua petak.
- Setiap petak menghitung target secara independen dengan `base + kompensasi`.

### Cara Kerja Otomatis

1. ESP32 melakukan **poll** ke server.
2. Server membangun **plan harian** jika belum ada.
3. ESP32 menerima plan via `GET /api/command` dan mengeksekusi.
4. Hasil sesi dikirim via `POST /api/ingest/session`.
5. Jika tidak ada aktivitas dalam toleransi, server merekam `missed session` + alert.

### Status Plan

- `active`: Petak akan menyiram pada jam yang ditentukan.
- `skipped`: Sesi dibatalkan (manual, off-target, atau lewati).
- `completed`: Sesi selesai atau dicatat sebagai offline.
- `superseded`: Plan diganti dengan versi baru.

## Penggunaan Pengguna

### Login

Akses `https://irigasi-iot-dashboard.vercel.app/login` dengan email & kata sandi yang sudah didaftarkan.

### Mengaktifkan Mode Otomatis

1. Pilih petak di halaman utama.
2. Di tab **Ringkasan**, klik ikon **Otomatis** pada kartu statistik.
3. Atau buka tab **Pemerataan Air** → **Jadwal Otomatis**.
4. Aktifkan **Jadwal Otomatis** (checkbox).
5. Atur:
   - Jam mulai (WIB)
   - Hari aktif
   - Target dasar (liter)
   - Batas harian (opsional, default 2× target)
   - Kompensasi defisit (aktif)
   - Jarak antar petak (stagger) **[hanya untuk mode berurutan]**
6. (Opsional) Pilih **Mode Eksekusi: Paralel** untuk membuka semua solenoid bersamaan.
7. Atur **Jeda buka antar solenoid** (detik) dan **Timeout per petak** (menit) bila memakai mode paralel.
8. Klik **Pratinjau Target** untuk melihat perhitungan.
9. Klik **Simpan Jadwal**.

### Mode Eksekusi Paralel

Di mode **Paralel**:

1. Semua solenoid terbuka bersamaan (dengan jeda konfigurasi).
2. Setiap solenoid ditutup secara individu saat target tercapai.
3. Timeout per-petak diatur terpisah (default 240 menit).
4. `Batas harian` tetap berlaku untuk total liter semua petak.

Perbedaan dengan mode **Berurutan**:

- Tidak ada tombol **Ratakan** (stagger tidak relevan).
- Semua solenoid membuka sekaligus, cocok untuk sistem dengan banyak petak kecil.

### Meratakan Jadwal (Stagger)

Jika aktifkan otomatis pada ≥2 petak:

1. Pastikan semua petak punya mode `auto` + `schedule_enabled`.
2. Klik tombol **Ratakan** di panel Jadwal Otomatis.
3. Konfirmasi: jam mulai semua petak akan diatur mulai dari jam paling awal, dengan jarak menit yang ditentukan.
4. Plan hari ini akan di-*supersede* (dibangun ulang pada poll berikutnya).

### Lewati Sesi Hari Ini

Jika ada plan aktif untuk hari ini:

1. Klik tombol **Lewati Sesi Hari Ini** di panel Jadwal Otomatis.
2. Plan berubah menjadi `skipped` dengan alasan `DILEWATI_MANUAL`.
3. Tidak menambah defisit atau alert.

### Mengubah Mode Kembali ke Manual

1. Klik ikon **Manual** pada kardus statistik atau di tab Ringkasan.
2. Atau di panel **Jadwal Otomatis**, matikan **Jadwal Otomatis**.
3. Plan hari ini akan dibatalkan.

## Troubleshooting

| Masalah | Penyebab | Solusi |
|---------|----------|--------|
| Device offline | `last_seen_at` lebih lama dari jam jadwal | Periksi koneksi Wi-Fi ESP32; pastikan NTP berfungsi. |
| Missed session | Tidak ada aktivitas dalam toleransi | Periksi log sesi di halaman; aktifkan ulang setelah masuk. |
| Alert no-flow | Valve terbuka tapi aliran 0 L/menit | Bersihkan sensor aliran atau ganti cartridge. |
| Deviasi > 10% | Target tidak tercapai/lebih | Periksi valve PWM, pompa, atau perhitungan dosis. |

## Pengembangan Lokal

```bash
npm install
npm run dev
```

Buka http://localhost:3000.

## API Endpoints

| Endpoint | Metode | Fungsi |
|----------|--------|--------|
| `/api/devices` | PATCH | Perbarui setting petak (mode, jadwal, target, mode eksekusi) |
| `/api/plan/preview` | GET | Pratinjau plan hari ini |
| `/api/plan/skip` | POST | Lewati sesi hari ini |
| `/api/schedule/stagger` | POST | Ratakan jam mulai semua petak otomatis |
| `/api/alerts` | PATCH | Tandai alert sebagai dibaca |
| `/api/dashboard` | GET | Data utama dashboard (devices, plans, alerts, logs) |

### Patch Device - Parallel Mode Fields

Field tambahan untuk mode paralel:

- `executionMode`: `"berurutan"` \| `"paralel"` - Mode eksekusi solenoid
- `staggeredOpenDelaySeconds`: number (0-300) - Jeda buka solenoid antar petak (detik)
- `maxSolenoidOpen`: number \| null - Maksimum solenoid bersamaan (opsional)
- `timeoutPerPlantMinutes`: number (1-1440) - Timeout per-petak (menit)

## Catatan Penting

- **Jangan aktifkan mode otomatis sampai firmware Stage 3 sudah di-flashexke!**
- Perubahan jadwal saat sesi sedang berjalan baru berlaku **besok**.
- Sesi manual tidak menambah defisit ke perhitungan otomatis.