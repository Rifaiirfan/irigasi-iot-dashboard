#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WiFiManager.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <time.h>
#include "config.h"

// ============================================================================
// Variabel Interrupt Flow Sensor & State Valve
// ============================================================================
volatile bool valveOpen = false;
volatile bool pumpOpen = false;
portMUX_TYPE pulseMux = portMUX_INITIALIZER_UNLOCKED;
volatile uint32_t sessionPulseCount = 0;
volatile uint32_t intervalPulseCount = 0;
volatile uint32_t rawPulseCount = 0;   // Diagnostik: hitung pulsa walau valve tertutup
volatile unsigned long lastPulseTimeMs = 0;
volatile unsigned long lastPulseUs = 0;
// Filter anti-noise YF-S201: 2000 us (~500 Hz / ~66 L/mnt maks), tolak spike EMI relay/pompa
constexpr unsigned long MIN_PULSE_INTERVAL_US = 2000UL;

void IRAM_ATTR onFlowPulse() {
  const unsigned long nowUs = micros();
  portENTER_CRITICAL_ISR(&pulseMux);
  if (nowUs - lastPulseUs < MIN_PULSE_INTERVAL_US) {
    portEXIT_CRITICAL_ISR(&pulseMux);
    return;
  }
  lastPulseUs = nowUs;
  rawPulseCount++;
  if (valveOpen) {
    sessionPulseCount++;
    intervalPulseCount++;
    lastPulseTimeMs = millis();
  }
  portEXIT_CRITICAL_ISR(&pulseMux);
}

// ============================================================================
// State Sesi Irigasi & Timer
// ============================================================================
float targetLiter = DEFAULT_TARGET_LITER;
float currentFlowLpm = 0.0f;
float currentTotalLiter = 0.0f;

unsigned long sessionStartMs = 0;
unsigned long lastFlowCalcMs = 0;
unsigned long lastTelemetryMs = 0;
unsigned long lastPollCmdMs = 0;
unsigned long lastWifiCheckMs = 0;
unsigned long lastNtpAttemptMs = 0;
unsigned long lastQueueFlushMs = 0;
String serialBuffer = "";
bool serverConnected = false;
bool flowDebug = false;
unsigned long lastFlowDebugMs = 0;

// Forward declarations
void startOrUpdateSession(float newTargetLiter, const String &sessionId);
void stopSession(const char *reason);
bool ntpRequested = false;
bool clockLogged = false;

// Sesi yang sedang berjalan. Diisi dari sessionId yang dikirim server saat
// perintah buka valve diterima, sehingga server bisa mencocokkan ingest
// secara idempoten (retry tidak membuat sesi ganda).
String currentSessionId = "";

Preferences prefs;

// Antrean event penting (session_start / session_end) yang belum dikonfirmasi.
String queueEvents[QUEUE_MAX_EVENTS];
uint8_t queueCount = 0;

// ============================================================================
// Helper Kontrol Valve & Pembacaan Aman
// ============================================================================
void setValve(bool open) {
  valveOpen = open;
  digitalWrite(PIN_RELAY, open ? RELAY_ON : RELAY_OFF);
}

void setPump(bool on) {
  pumpOpen = on;
  // Relay pompa aktif HIGH (NC = OFF, NO = ON)
  digitalWrite(PIN_PUMP_RELAY, on ? LOW : HIGH);
}

// Helper untuk start session dengan opsi pompa
void startSessionWithPump(float targetLiter, const String &sessionId = "") {
  // 1. Buka valve dulu
  startOrUpdateSession(targetLiter, sessionId);
  // 2. Tunggu 2 detik, baru nyalakan pompa
  // Catatan: delay ini aman karena tidak ada komunikasi kritis dalam 2 detik
  delay(2000);
  if (valveOpen) {
    // Beri jendela NO_FLOW_TIMEOUT penuh sejak pompa menyala (bukan saat valve baru dibuka)
    portENTER_CRITICAL(&pulseMux);
    lastPulseTimeMs = millis();
    portEXIT_CRITICAL(&pulseMux);
    setPump(true);
    Serial.printf("[START] POMPA DINYALAKAN setelah valve terbuka. Target: %.2f L\n", targetLiter);
  }
}

void updateStatusLed() {
  // LED hanya menyala jika WiFi DAN server backend sama-sama terhubung.
  bool on = (WiFi.status() == WL_CONNECTED) && serverConnected;
  digitalWrite(PIN_STATUS_LED, on ? HIGH : LOW);
}

void setServerConnected(bool connected) {
  serverConnected = connected;
  updateStatusLed();
}

uint32_t readSessionPulses() {
  portENTER_CRITICAL(&pulseMux);
  uint32_t count = sessionPulseCount;
  portEXIT_CRITICAL(&pulseMux);
  return count;
}

uint32_t readRawPulses() {
  portENTER_CRITICAL(&pulseMux);
  uint32_t count = rawPulseCount;
  portEXIT_CRITICAL(&pulseMux);
  return count;
}

uint32_t consumeIntervalPulses() {
  portENTER_CRITICAL(&pulseMux);
  uint32_t count = intervalPulseCount;
  intervalPulseCount = 0;
  portEXIT_CRITICAL(&pulseMux);
  return count;
}

unsigned long readLastPulseTimeMs() {
  portENTER_CRITICAL(&pulseMux);
  unsigned long t = lastPulseTimeMs;
  portEXIT_CRITICAL(&pulseMux);
  return t;
}

void resetSessionCounters() {
  portENTER_CRITICAL(&pulseMux);
  sessionPulseCount = 0;
  intervalPulseCount = 0;
  rawPulseCount = 0;
  lastPulseTimeMs = millis();
  portEXIT_CRITICAL(&pulseMux);
  currentFlowLpm = 0.0f;
  currentTotalLiter = 0.0f;
}

// ============================================================================
// Utilitas Waktu (UTC epoch -> tanggal WIB, tanpa RTC)
// ============================================================================
// Algoritma civil-from-days (Howard Hinnant), bebas timezone.
static void civilFromDays(int64_t z, int &y, unsigned &m, unsigned &d) {
  z += 719468;
  const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
  const unsigned doe = static_cast<unsigned>(z - era * 146097);
  const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  y = static_cast<int>(yoe + era * 400);
  const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const unsigned mp = (5 * doy + 2) / 153;
  d = doy - (153 * mp + 2) / 5 + 1;
  m = mp + (mp < 10 ? 3 : -9);
  y += (m <= 2);
}

bool clockValid(time_t t) {
  return static_cast<uint64_t>(t) > 1700000000ULL;
}

String wibDateFromEpoch(uint64_t epoch) {
  const int64_t days = static_cast<int64_t>((epoch + 7ULL * 3600ULL) / 86400ULL);
  int y = 0;
  unsigned m = 0, d = 0;
  civilFromDays(days, y, m, d);
  char buf[16];
  snprintf(buf, sizeof(buf), "%04d-%02u-%02u", y, m, d);
  return String(buf);
}

String wibDateTimeFromEpoch(uint64_t epoch) {
  const uint64_t wib = epoch + 7ULL * 3600ULL;
  const uint32_t secOfDay = static_cast<uint32_t>(wib % 86400ULL);
  char buf[24];
  snprintf(buf, sizeof(buf), "%s %02u:%02u:%02u", wibDateFromEpoch(epoch).c_str(),
           static_cast<unsigned>(secOfDay / 3600),
           static_cast<unsigned>((secOfDay % 3600) / 60),
           static_cast<unsigned>(secOfDay % 60));
  return String(buf);
}

// ============================================================================
// Persistensi Antrean Event (NVS)
// ============================================================================
void saveEventQueue() {
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  for (uint8_t i = 0; i < queueCount; i++) {
    arr.add(queueEvents[i]);
  }
  String json;
  serializeJson(doc, json);
  prefs.putString("queue", json);
}

void loadEventQueue() {
  queueCount = 0;
  const String json = prefs.getString("queue", "");
  if (json.length() == 0) return;

  JsonDocument doc;
  if (deserializeJson(doc, json)) return;

  for (JsonVariant v : doc.as<JsonArray>()) {
    if (queueCount >= QUEUE_MAX_EVENTS) break;
    queueEvents[queueCount++] = v.as<String>();
  }
}

void enqueueEvent(const String &payload) {
  if (queueCount >= QUEUE_MAX_EVENTS) {
    // Buang event paling lama supaya event terbaru (mis. session_end) tersimpan.
    for (uint8_t i = 1; i < queueCount; i++) {
      queueEvents[i - 1] = queueEvents[i];
    }
    queueCount = QUEUE_MAX_EVENTS - 1;
  }
  queueEvents[queueCount++] = payload;
  saveEventQueue();
}

void removeQueuedEvent(uint8_t index) {
  for (uint8_t i = index + 1; i < queueCount; i++) {
    queueEvents[i - 1] = queueEvents[i];
  }
  if (queueCount > 0) {
    queueEvents[--queueCount] = "";
  }
  saveEventQueue();
}

// ============================================================================
// Komunikasi HTTPS ke Backend (WiFiClientSecure)
// ============================================================================
String buildIngestPayload(const char *eventName, const char *stopReason) {
  JsonDocument doc;
  doc["deviceId"] = DEVICE_ID;
  doc["event"] = eventName;
  doc["valveOpen"] = valveOpen;
  doc["flowLpm"] = currentFlowLpm;
  doc["sessionLiter"] = currentTotalLiter;
  doc["targetLiter"] = targetLiter;
  if (stopReason != nullptr) {
    doc["stopReason"] = stopReason;
  }
  if (currentSessionId.length() > 0) {
    doc["sessionId"] = currentSessionId;
  }

  String payload;
  serializeJson(doc, payload);
  return payload;
}

// Kirim payload mentah. Mengembalikan kode HTTP (negatif = gagal jaringan).
int postIngestPayload(const String &payload) {
  if (WiFi.status() != WL_CONNECTED) {
    setServerConnected(false);
    return -1;
  }

  WiFiClientSecure client;
  // TODO: Ganti setInsecure() dengan client.setCACert(ROOT_CA) untuk produksi
  client.setInsecure();

  HTTPClient https;
  String url = String(API_BASE_URL) + "/api/ingest";
  if (!https.begin(client, url)) {
    setServerConnected(false);
    return -2;
  }

  https.setTimeout(5000);
  https.addHeader("Content-Type", "application/json");
  https.addHeader("X-API-Key", API_KEY);

  int httpCode = https.POST(payload);
  if (httpCode > 0) {
    setServerConnected(httpCode >= 200 && httpCode < 300);
  } else {
    setServerConnected(false);
  }
  https.end();
  return httpCode;
}

void flushEventQueue() {
  if (queueCount == 0 || WiFi.status() != WL_CONNECTED) return;

  uint8_t sent = 0;
  while (queueCount > 0 && sent < 2) {
    int code = postIngestPayload(queueEvents[0]);
    if (code >= 200 && code < 300) {
      Serial.printf("[QUEUE] Event terkirim, sisa %u.\n", static_cast<unsigned>(queueCount - 1));
      removeQueuedEvent(0);
      sent++;
    } else if (code >= 400 && code < 500) {
      Serial.printf("[QUEUE] Ditolak server (HTTP %d), event dibuang.\n", code);
      removeQueuedEvent(0);
    } else {
      Serial.printf("[QUEUE] Masih gagal (kode %d), coba lagi nanti.\n", code);
      break;
    }
  }
}

void sendIngest(const char *eventName, const char *stopReason = nullptr) {
  String payload = buildIngestPayload(eventName, stopReason);
  int code = postIngestPayload(payload);
  const bool ok = code >= 200 && code < 300;

  if (ok) {
    Serial.printf("[NET] POST /api/ingest (%s) -> HTTP %d\n", eventName, code);
    return;
  }

  Serial.printf("[NET] POST /api/ingest (%s) gagal (kode %d).\n", eventName, code);

  // Telemetri rutin tidak perlu diantrekan; event sesi wajib agar hasil
  // penyiraman tidak hilang saat internet putus.
  if (strcmp(eventName, "telemetry") != 0) {
    enqueueEvent(payload);
    Serial.println("[QUEUE] Event sesi disimpan sampai server mengonfirmasi.");
  }
}

// ============================================================================
// Kontrol Sesi (Lokal & Server)
// ============================================================================
void startOrUpdateSession(float newTargetLiter, const String &sessionId = "") {
  if (newTargetLiter <= 0.0f) {
    Serial.println("[ERROR] Target liter harus > 0.");
    return;
  }

  targetLiter = newTargetLiter;

  if (valveOpen) {
    Serial.printf("[UPDATE] Target liter sesi berjalan diperbarui menjadi %.2f L\n", targetLiter);
    sendIngest("telemetry");
    return;
  }

  currentSessionId = sessionId;
  resetSessionCounters();
  sessionStartMs = millis();
  setValve(true);
  Serial.printf("[START] Valve DIBUKA. Target: %.2f L%s\n", targetLiter,
                currentSessionId.length() > 0 ? " (sesi dari server)" : "");
  sendIngest("session_start");
}

void stopSession(const char *reason) {
  if (!valveOpen) {
    Serial.println("[INFO] Valve sudah TERTUTUP.");
    return;
  }

  setValve(false);
  // Matikan pompa jika aktif
  if (pumpOpen) {
    setPump(false);
  }
  uint32_t totalPulses = readSessionPulses();
  currentTotalLiter = static_cast<float>(totalPulses) / PULSES_PER_LITER;
  currentFlowLpm = 0.0f;

  Serial.printf("[STOP] Valve DITUTUP (%s). Total: %.3f L (%lu pulsa)\n",
                reason, currentTotalLiter, totalPulses);
  sendIngest("session_end", reason);

  currentSessionId = "";
}

void ensureClock() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (clockValid(time(nullptr))) return;

  const unsigned long now = millis();
  if (!ntpRequested || (now - lastNtpAttemptMs) >= NTP_RETRY_MS) {
    lastNtpAttemptMs = now;
    ntpRequested = true;
    configTime(0, 0, NTP_SERVER_1, NTP_SERVER_2);  // UTC; WIB dihitung manual
    Serial.println("[TIME] Meminta sinkronisasi NTP (UTC)...");
  }
}

// ============================================================================
// Polling Perintah dari Server
// ============================================================================
void pollServerCommand() {
  if (WiFi.status() != WL_CONNECTED) {
    setServerConnected(false);
    return;
  }

  WiFiClientSecure client;
  // TODO: Ganti setInsecure() dengan client.setCACert(ROOT_CA) untuk produksi
  client.setInsecure();

  HTTPClient https;
  String url = String(API_BASE_URL) + "/api/command?deviceId=" + String(DEVICE_ID);

  if (!https.begin(client, url)) {
    Serial.println("[NET] Gagal inisialisasi HTTPS /api/command");
    return;
  }

  https.setTimeout(5000);
  https.addHeader("X-API-Key", API_KEY);

  int httpCode = https.GET();
  if (httpCode == 200) {
    setServerConnected(true);
    String body = https.getString();
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, body);
    if (!err) {
      if (doc["hasCommand"] == true) {
        const char *action = doc["action"] | "";
        if (strcmp(action, "open") == 0) {
          float reqTarget = doc["targetLiter"] | DEFAULT_TARGET_LITER;
          String sessionId = doc["sessionId"] | "";
          startOrUpdateSession(reqTarget, sessionId);
        } else if (strcmp(action, "open_with_pump") == 0) {
          float reqTarget = doc["targetLiter"] | DEFAULT_TARGET_LITER;
          String sessionId = doc["sessionId"] | "";
          startSessionWithPump(reqTarget, sessionId);
        } else if (strcmp(action, "stop_with_pump") == 0) {
          stopSession("PERINTAH_SERVER");
        } else if (strcmp(action, "stop") == 0) {
          stopSession("PERINTAH_SERVER");
        }
      }
    }
  } else if (httpCode > 0) {
    setServerConnected(httpCode >= 200 && httpCode < 300);
    Serial.printf("[NET] GET /api/command -> HTTP %d\n", httpCode);
  } else {
    setServerConnected(false);
    Serial.printf("[NET] GET /api/command gagal: %s\n", https.errorToString(httpCode).c_str());
  }
  https.end();
}

// ============================================================================
// WiFiManager Setup & Serial CLI
// ============================================================================
void startWiFiManagerPortal(bool forcePortal) {
  if (valveOpen) {
    Serial.println("[WARN] Tidak bisa membuka portal WiFi saat valve terbuka.");
    return;
  }

  WiFiManager wm;
  wm.setConnectTimeout(15);
  wm.setConfigPortalTimeout(WM_PORTAL_TIMEOUT_S);

  bool connected = false;
  if (forcePortal) {
    Serial.printf("[WIFI] Membuka portal konfigurasi '%s'...\n", WM_AP_NAME);
    connected = wm.startConfigPortal(WM_AP_NAME, WM_AP_PASSWORD);
  } else {
    Serial.println("[WIFI] Menghubungkan ke WiFi tersimpan (atau buka portal setup)...");
    connected = wm.autoConnect(WM_AP_NAME, WM_AP_PASSWORD);
  }

  if (connected) {
    Serial.printf("[WIFI] Terhubung! IP: %s\n", WiFi.localIP().toString().c_str());
    ensureClock();
  } else {
    Serial.println("[WIFI] Belum terhubung (timeout portal). Mode lokal tetap aktif.");
  }
}

void printClockStatus() {
  const time_t nowT = time(nullptr);
  if (clockValid(nowT)) {
    Serial.printf("[TIME] %s WIB\n",
                  wibDateTimeFromEpoch(static_cast<uint64_t>(nowT)).c_str());
  } else {
    Serial.println("[TIME] Jam belum tersinkron (NTP belum berhasil).");
  }
}

void handleSerialCommand(String cmd) {
  cmd.trim();
  cmd.toLowerCase();
  if (cmd.length() == 0) return;

  if (cmd == "open") {
    startOrUpdateSession(DEFAULT_TARGET_LITER);
  } else if (cmd.startsWith("open ")) {
    float reqLiter = cmd.substring(5).toFloat();
    startOrUpdateSession(reqLiter);
  } else if (cmd == "open_pump") {
    startSessionWithPump(DEFAULT_TARGET_LITER);
  } else if (cmd.startsWith("open_pump ")) {
    float reqLiter = cmd.substring(10).toFloat();
    startSessionWithPump(reqLiter);
  } else if (cmd == "pump_on") {
    if (!valveOpen) {
      Serial.println("[ERROR] Buka valve dulu baru nyalakan pompa!");
      return;
    }
    setPump(true);
    Serial.println("[PUMP] DITNYALKAN manual.");
  } else if (cmd == "pump_off") {
    setPump(false);
    Serial.println("[PUMP] DIMATIKAN manual.");
  } else if (cmd == "stop") {
    stopSession("PERINTAH_MANUAL");
  } else if (cmd == "reset") {
    resetSessionCounters();
    Serial.println("[RESET] Penghitung pulsa di-reset ke 0.");
  } else if (cmd == "pulse") {
    uint32_t raw = readRawPulses();
    Serial.printf("[PULSE] Raw: %lu pulsa (%.3f L) | level GPIO%d: %d | valve: %s\n",
                  raw,
                  static_cast<float>(raw) / PULSES_PER_LITER,
                  PIN_FLOW_SENSOR,
                  digitalRead(PIN_FLOW_SENSOR),
                  valveOpen ? "ON" : "OFF");
  } else if (cmd == "debug") {
    flowDebug = !flowDebug;
    Serial.printf("[DEBUG] Monitor pulsa %s. Alirkan air lalu ketik 'pulse' untuk cek manual.\n",
                  flowDebug ? "AKTIF" : "NONAKTIF");
  } else if (cmd == "wifi") {
    startWiFiManagerPortal(true);
  } else if (cmd == "queue") {
    Serial.printf("[QUEUE] %u event menunggu konfirmasi server.\n",
                  static_cast<unsigned>(queueCount));
  } else if (cmd == "time") {
    printClockStatus();
  } else if (cmd == "status") {
    Serial.printf("[STATUS] WiFi: %s | Valve: %s | Pompa: %s | Debit: %.2f L/mnt | Total: %.3f / %.2f L | Raw: %lu pulsa\n",
                  WiFi.status() == WL_CONNECTED ? "OK" : "PUTUS",
                  valveOpen ? "ON" : "OFF",
                  pumpOpen ? "ON" : "OFF",
                  currentFlowLpm,
                  currentTotalLiter,
                  targetLiter,
                  readRawPulses());
    Serial.printf("[INFO] Perintah: open [liter] | stop | open_pump [liter] | pump_on | pump_off | status | queue | time | pulse | debug | reset | wifi");
  }
}

// ============================================================================
// Setup & Loop
// ============================================================================
void setup() {
  // Boot-safe: pastikan relay OFF sebelum pinMode OUTPUT
  digitalWrite(PIN_RELAY, RELAY_OFF);
  pinMode(PIN_RELAY, OUTPUT);
  valveOpen = false;
  
  // Pump relay setup (active HIGH)
  pinMode(PIN_PUMP_RELAY, OUTPUT);
  digitalWrite(PIN_PUMP_RELAY, HIGH);  // Relay OFF = HIGH (NC normally closed)
  pumpOpen = false;

  // LED status: mati sampai WiFi + server backend benar-benar terhubung
  pinMode(PIN_STATUS_LED, OUTPUT);
  digitalWrite(PIN_STATUS_LED, LOW);

  Serial.begin(115200);
  delay(200);

  // GPIO27 lewat pembagi tegangan 10k+20k: jangan pakai internal pull-up
  pinMode(PIN_FLOW_SENSOR, INPUT);
  attachInterrupt(digitalPinToInterrupt(PIN_FLOW_SENSOR), onFlowPulse, RISING);

  prefs.begin("irigasi", false);
  loadEventQueue();

  Serial.println("\n=== Sistem Pemerataan Air IoT (ESP32 + WiFiManager) ===");
  Serial.printf("[BOOT] GPIO%d level awal: %d. Ketik 'debug' + Enter untuk monitor pulsa.\n",
                PIN_FLOW_SENSOR, digitalRead(PIN_FLOW_SENSOR));
  Serial.printf("[QUEUE] %u event tersimpan dari sesi sebelumnya.\n",
                static_cast<unsigned>(queueCount));

  startWiFiManagerPortal(false);
  Serial.println("[BOOT] Setup WiFi selesai, masuk loop utama.");
}

void loop() {
  unsigned long now = millis();

  // 1. Input Serial Monitor (untuk uji lokal & buka portal WiFi)
  while (Serial.available() > 0) {
    char c = static_cast<char>(Serial.read());
    if (c == '\n' || c == '\r') {
      if (serialBuffer.length() > 0) {
        handleSerialCommand(serialBuffer);
        serialBuffer = "";
      }
    } else {
      serialBuffer += c;
    }
  }

  // 2. Pengaman lokal sesi berjalan (tetap jalan walau WiFi putus!)
  if (valveOpen) {
    currentTotalLiter = static_cast<float>(readSessionPulses()) / PULSES_PER_LITER;

    if (currentTotalLiter >= targetLiter) {
      stopSession("TARGET_TERCAPAI");
    } else if ((now - readLastPulseTimeMs()) >= NO_FLOW_TIMEOUT_MS) {
      stopSession("TIDAK_ADA_ALIRAN");
    } else if ((now - sessionStartMs) >= MAX_SESSION_DURATION_MS) {
      stopSession("BATAS_WAKTU_MAKSIMUM");
    }
  }

  // 3. Hitung debit setiap 1 detik
  if (now - lastFlowCalcMs >= FLOW_CALC_INTERVAL_MS) {
    unsigned long dtMs = now - lastFlowCalcMs;
    lastFlowCalcMs = now;

    uint32_t pulses = consumeIntervalPulses();
    float liters = static_cast<float>(pulses) / PULSES_PER_LITER;
    currentFlowLpm = (dtMs > 0) ? (liters * (60000.0f / static_cast<float>(dtMs))) : 0.0f;
    currentTotalLiter = static_cast<float>(readSessionPulses()) / PULSES_PER_LITER;
  }

  // 3b. Monitor diagnostik sensor (ketik 'debug' di Serial Monitor)
  //     Otomatis aktif saat valve terbuka supaya [FLOW] selalu terlihat.
  if ((flowDebug || valveOpen) && now - lastFlowDebugMs >= FLOW_CALC_INTERVAL_MS) {
    lastFlowDebugMs = now;
    uint32_t raw = readRawPulses();
    Serial.printf("[FLOW] pin=%d raw=%lu pulsa (%.3f L) | valve=%s\n",
                  digitalRead(PIN_FLOW_SENSOR),
                  raw,
                  static_cast<float>(raw) / PULSES_PER_LITER,
                  valveOpen ? "ON" : "OFF");
  }

  // 4. Reconnect WiFi ringan non-blocking jika terputus (saat idle)
  if (!valveOpen && WiFi.status() != WL_CONNECTED && (now - lastWifiCheckMs >= WIFI_RECONNECT_MS)) {
    lastWifiCheckMs = now;
    Serial.println("[WIFI] Mencoba menyambung ulang...");
    WiFi.reconnect();
  }

  // 4b. Pastikan jam tersinkron (NTP) untuk log waktu WIB.
  ensureClock();

  const time_t nowT = time(nullptr);
  if (!clockLogged && clockValid(nowT)) {
    clockLogged = true;
    Serial.printf("[TIME] Jam tersinkron: %s WIB.\n",
                  wibDateTimeFromEpoch(static_cast<uint64_t>(nowT)).c_str());
  }

  // 5. Kirim telemetri tiap 30 detik
  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    sendIngest("telemetry");
  }

  // 6. Cek perintah baru tiap 2 detik
  if (now - lastPollCmdMs >= POLL_COMMAND_INTERVAL_MS) {
    lastPollCmdMs = now;
    pollServerCommand();
  }

  // 7. Kirim ulang event sesi yang belum dikonfirmasi server
  if (!valveOpen && WiFi.status() == WL_CONNECTED &&
      (now - lastQueueFlushMs >= QUEUE_FLUSH_INTERVAL_MS)) {
    lastQueueFlushMs = now;
    flushEventQueue();
  }
}
