#pragma once

#include <Arduino.h>

// ============================================================================
// Pin Hardware (jangan ubah tanpa cek wiring PCB)
// ============================================================================
constexpr uint8_t PIN_FLOW_SENSOR = 27;  // Input pulsa ZJ-S201 via pembagi tegangan 10k+20k (tanpa pull-up internal)
constexpr uint8_t PIN_RELAY       = 26;  // Output ke pin IN modul relay 1 channel (solenoid)
constexpr uint8_t PIN_PUMP_RELAY  = 25;  // Output ke pin IN modul relay pompa
constexpr uint8_t PIN_STATUS_LED  = 2;   // LED indikator status (built-in ESP32 DevKit biasanya GPIO2)

// ============================================================================
// Konfigurasi Relay (Aktif LOW, Solenoid Normally Closed)
// ============================================================================
constexpr uint8_t RELAY_ON  = LOW;
constexpr uint8_t RELAY_OFF = HIGH;

// ============================================================================
// Kalibrasi Flow Sensor & Pengaman Sesi
// ============================================================================
// Nilai awal sesuai datasheet; bisa dikalibrasi ulang dengan ember ukur.
constexpr float PULSES_PER_LITER = 450.0f;
constexpr float DEFAULT_TARGET_LITER = 2.0f;

// Pengaman wajib:
constexpr unsigned long NO_FLOW_TIMEOUT_MS      = 5000UL;   // 5 detik tanpa pulsa -> tutup
constexpr unsigned long MAX_SESSION_DURATION_MS = 300000UL; // 5 menit maksimum per sesi

// ============================================================================
// Interval Komunikasi & Log (non-blocking millis)
// ============================================================================
constexpr unsigned long TELEMETRY_INTERVAL_MS    = 30000UL; // Kirim data ke server tiap 30 detik
constexpr unsigned long POLL_COMMAND_INTERVAL_MS = 2000UL;  // Cek perintah baru tiap 2 detik
constexpr unsigned long FLOW_CALC_INTERVAL_MS    = 1000UL;  // Hitung debit tiap 1 detik
constexpr unsigned long WIFI_RECONNECT_MS        = 15000UL; // Coba sambung ulang WiFi tiap 15 detik

// ============================================================================
// NTP & Antrean Event
// ============================================================================
constexpr const char* NTP_SERVER_1 = "pool.ntp.org";
constexpr const char* NTP_SERVER_2 = "time.google.com";
constexpr unsigned long NTP_RETRY_MS            = 15000UL;  // Coba sync NTP tiap 15 detik sampai berhasil
constexpr unsigned long QUEUE_FLUSH_INTERVAL_MS = 10000UL;  // Coba kirim ulang antrean tiap 10 detik
constexpr uint8_t       QUEUE_MAX_EVENTS        = 8;        // Maks event tersimpan di NVS

// ============================================================================
// WiFiManager & Konfigurasi Server HTTPS
// ============================================================================
constexpr const char* WM_AP_NAME           = "Irigasi-ESP32-Setup";
constexpr const char* WM_AP_PASSWORD       = "12345678"; // Minimal 8 karakter
constexpr int         WM_PORTAL_TIMEOUT_S  = 120;        // Portal setup tutup otomatis setelah 120 dtk

// Ganti nilai di bawah sesuai deployment Vercel & .env.local Anda
constexpr const char* API_BASE_URL = "https://irigasi-iot-dashboard.vercel.app";
constexpr const char* API_KEY      = "irg_esp32_9f8a2b4c7d1e6a3f90b2c4d8e1a5f7b3";
constexpr const char* DEVICE_ID    = "petak-2";
