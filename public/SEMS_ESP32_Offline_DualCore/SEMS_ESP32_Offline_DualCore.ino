/*
 * SEMS - Smart Energy Management System
 * ESP32 CLOUD COMPLETE VERSION - ULTRA STABLE
 * 
 * FEATURES:
 * 1. Data Hourly Lengkap (Voltage, Current, PF, Freq)
 * 2. AGGRESSIVE Auto-Restart (Self Healing) - 5 MENIT TIMEOUT
 * 3. Hardware Watchdog Timer
 * 4. Connection Stability dengan Multiple Retry
 * 5. Buzzer Anomaly Detection
 * 6. ML Feature Collection (Auto-save setiap akhir bulan)
 * 7. Memory Management
 * 
 * SELF-HEALING MECHANISMS:
 * - Hardware Watchdog: 30 detik
 * - Firebase Timeout: 5 menit
 * - WiFi Reconnect: Setiap 30 detik jika disconnect
 * - Firebase Reconnect: Setiap 60 detik jika gagal
 */

#include <WiFi.h>
#include <PZEM004Tv30.h>
#include <ArduinoJson.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <RTClib.h>
#include <SPIFFS.h>
#include <time.h>
#include <esp_task_wdt.h>  // Hardware Watchdog
#include <Preferences.h>

// Firebase Libraries
#include <Firebase_ESP_Client.h>
#include <addons/TokenHelper.h>
#include <addons/RTDBHelper.h>

Preferences pref;
TaskHandle_t TaskSensor;
TaskHandle_t TaskCloud;
SemaphoreHandle_t sensorMutex;

// ================= KONFIGURASI WIFI =================
const char* ssid = "SistemTertanam";
const char* password = "Bismillah24";

// ================= KONFIGURASI FIREBASE =================
#define FIREBASE_API_KEY "AIzaSyDzdRVXCjrk108O4RClwkrVUBC_rbbwsvw"
#define FIREBASE_DATABASE_URL "https://smes-project-capstone-default-rtdb.firebaseio.com"
#define FIREBASE_USER_EMAIL "esp32@sems.com"
#define FIREBASE_USER_PASSWORD "esp32sems123"

FirebaseData fbdo;
FirebaseData fbdoStream;  // Separate for streaming
FirebaseAuth fbAuth;
FirebaseConfig fbConfig;

bool firebaseReady = false;
unsigned long lastFirebaseSend = 0;
unsigned long lastFirebaseCheck = 0;
unsigned long lastChartBufferSave = 0;

// ═══════════════════════════════════════════════════════════════
// SELF-HEALING CONFIGURATION - AGGRESSIVE!
// ═══════════════════════════════════════════════════════════════
#define WDT_TIMEOUT_SECONDS 30                    // Hardware watchdog: 30 detik
#define AUTO_RESTART_TIMEOUT (5 * 60 * 1000UL)    // 5 MENIT - lebih agresif!
#define WIFI_RECONNECT_INTERVAL (30 * 1000UL)     // 30 detik
#define FIREBASE_RECONNECT_INTERVAL (60 * 1000UL) // 60 detik
#define MAX_FIREBASE_FAILURES 5                    // Max failures sebelum restart

const unsigned long FIREBASE_SEND_INTERVAL = 5000; 
const unsigned long FIREBASE_CHECK_INTERVAL = 30000; 
const unsigned long CHART_BUFFER_SAVE_INTERVAL = 15000; 

unsigned long lastSuccessfulUpload = 0;
unsigned long lastWiFiReconnectAttempt = 0;
unsigned long lastFirebaseReconnectAttempt = 0;
int firebaseFailureCount = 0;
int wifiFailureCount = 0;

// ================= KONFIGURASI NTP =================
const char* ntpServer1 = "pool.ntp.org";
const char* ntpServer2 = "time.google.com";
const long gmtOffset_sec = 7 * 3600; // WIB
const int daylightOffset_sec = 0;

const unsigned long NTP_SYNC_INTERVAL = 3600000UL; 
unsigned long lastNTPSync = 0;
bool ntpSyncSuccess = false;

// ================= KONFIGURASI PIN =================
#define PZEM_RX_PIN 16
#define PZEM_TX_PIN 17
PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);

#define DHTPIN 26
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

#define LED_HIJAU 27
#define LED_MERAH 25

// ================= BUZZER ANOMALY SYSTEM =================
#define BUZZER_PIN 32

#define ANOMALY_POWER_HIGH 1500.0
#define ANOMALY_VOLTAGE_HIGH 240.0
#define ANOMALY_VOLTAGE_LOW 200.0
#define ANOMALY_CURRENT_HIGH 10.0

#define BUZZER_BEEP_DURATION 500
#define BUZZER_BEEP_INTERVAL 2000

bool buzzerActive = false;
bool buzzerShouldBeOn = false;
unsigned long lastBuzzerBeep = 0;

bool anomalyDetected = false;
unsigned long anomalyStartTime = 0;
String currentAnomalyType = "";

// ================= LCD & RTC =================
LiquidCrystal_I2C lcd(0x27, 20, 4);
RTC_DS3231 rtc;

// ================= CHART BUFFER (CLOUD) - REDUCED SIZE =================
struct ChartDataPoint {
  String timestamp;
  float energy;
  float power;
};

const int MAX_CHART_BUFFER = 100;  // Dikurangi dari 300 untuk hemat memory

ChartDataPoint chartBuffer[MAX_CHART_BUFFER];
int chartBufferIndex = 0;
int chartBufferCount = 0;

// ================= VARIABEL GLOBAL =================
float v = 0, i = 0, p = 0, e = 0, f = 0, pf = 0; 
float t = 0, h = 0;

// Variabel Harian
float dailyEnergy = 0;
float dailyVoltSum = 0;
float dailyCurrentSum = 0;
float dailyPowerSum = 0;
float dailyPFSum = 0;
float dailyFreqSum = 0;
unsigned long dailySampleCount = 0;

String currentDate = "";
String lastSavedDate = "";
int lastSavedMonth = -1; 
String deviceId = "ESP32_001";

// ML Training Data Variables
String userTarif = "R1MT";
int userDaya = 900;
String userMerk = "ITRON";
float monthlyEnergyAccumulator = 0; 

// Variabel Hourly Lengkap
int currentHour = -1;
float hourlyEnergyStart = 0;
float hourlyPowerSum = 0;
float hourlyVoltSum = 0;
float hourlyCurrentSum = 0;
float hourlyPFSum = 0;
float hourlyFreqSum = 0;
int hourlySampleCount = 0;

unsigned long lastUpdate = 0;
unsigned long lastRTCCheck = 0;
unsigned long lastLCDRotate = 0;
const unsigned long LCD_ROTATE_INTERVAL = 3000; 
int lcdPage = 0; 

const float TARIF_PLN = 1444.70;

struct DailyData {
  String date;
  float energy;
  float cost;
  float avgVolt;
  float avgCurrent;
  float avgPower;
  float avgPF;
  float avgFreq;
  String peakHour;
  float peakPower;
  unsigned long samples;
};

// ═══════════════════════════════════════════════════════════════
// ML FEATURE TRACKING VARIABLES
// ═══════════════════════════════════════════════════════════════
float monthly_avg_voltage = 0;
float monthly_avg_current = 0;
float monthly_avg_power = 0;
float monthly_peak_power = 0;
float monthly_base_load = 9999;
float monthly_avg_pf = 0;
float monthly_avg_freq = 0;
float monthly_avg_temp = 0;
float monthly_max_temp = 0;
float monthly_avg_humid = 0;

int monthly_sample_count = 0;

// Hourly tracking for usage patterns
float hourly_power_sum_ml[24] = {0};
int hourly_power_count_ml[24] = {0};

// Daily tracking for consistency
float daily_energy_history[31] = {0};
int current_day_of_month = 0;

// ML Features Structure
struct MLFeatures {
  int month;
  int year;
  int day_of_week;
  bool is_weekend;
  int week_of_month;
  
  float avg_voltage;
  float avg_current;
  float avg_power;
  float peak_power;
  float base_load;
  float avg_power_factor;
  float avg_frequency;
  
  float avg_temperature;
  float max_temperature;
  float avg_humidity;
  
  float peak_hour_ratio;
  float night_ratio;
  float daytime_ratio;
  
  float power_per_va;
  float load_variance;
  
  String tarif;
  int daya;
  String merk_kwh;
};

// ═══════════════════════════════════════════════════════════════
// HARDWARE WATCHDOG TIMER - NEW!
// ═══════════════════════════════════════════════════════════════
void initWatchdog() {
  Serial.println("Initializing Hardware Watchdog...");
  
  // Konfigurasi watchdog timer
  esp_task_wdt_config_t wdt_config = {
    .timeout_ms = WDT_TIMEOUT_SECONDS * 1000,
    .idle_core_mask = (1 << portNUM_PROCESSORS) - 1,  // Semua core
    .trigger_panic = true  // Restart jika timeout
  };
  
  esp_task_wdt_init(&wdt_config);
  esp_task_wdt_add(NULL);  // Add current task
  
  Serial.printf("✓ Watchdog initialized: %d seconds\n", WDT_TIMEOUT_SECONDS);
}

void feedWatchdog() {
  esp_task_wdt_reset();
}

// ═══════════════════════════════════════════════════════════════
// AGGRESSIVE SELF-HEALING SYSTEM - NEW!
// ═══════════════════════════════════════════════════════════════
void forceRestart(const char* reason) {
  Serial.println("\n");
  Serial.println("╔════════════════════════════════════════╗");
  Serial.println("║     SYSTEM RESTART TRIGGERED           ║");
  Serial.printf( "║     Reason: %-26s ║\n", reason);
  Serial.println("╚════════════════════════════════════════╝");
  
  // Update status di Firebase sebelum restart
  if (firebaseReady) {
    Firebase.RTDB.setString(&fbdo, "devices/" + deviceId + "/status", "restarting");
    Firebase.RTDB.setString(&fbdo, "devices/" + deviceId + "/lastRestartReason", reason);
    Firebase.RTDB.setInt(&fbdo, "devices/" + deviceId + "/lastRestartTime", (int)time(nullptr));
    delay(500);
  }
  
  // Log ke Serial
  Serial.println("Restarting in 2 seconds...");
  delay(2000);
  
  ESP.restart();
}

void checkSystemHealth() {
  unsigned long currentMillis = millis();
  
  // ═══════════════════════════════════════════════════════════
  // CHECK 1: Firebase Upload Timeout (5 MENIT)
  // ═══════════════════════════════════════════════════════════
  if (currentMillis - lastSuccessfulUpload > AUTO_RESTART_TIMEOUT) {
    Serial.println("\n⚠️ CRITICAL: No successful upload for 5 minutes!");
    forceRestart("Firebase Upload Timeout");
  }
  
  // ═══════════════════════════════════════════════════════════
  // CHECK 2: Too Many Firebase Failures
  // ═══════════════════════════════════════════════════════════
  if (firebaseFailureCount >= MAX_FIREBASE_FAILURES) {
    Serial.printf("\n⚠️ CRITICAL: %d consecutive Firebase failures!\n", firebaseFailureCount);
    forceRestart("Firebase Failure Limit");
  }
  
  // ═══════════════════════════════════════════════════════════
  // CHECK 3: Memory Check
  // ═══════════════════════════════════════════════════════════
  uint32_t freeHeap = ESP.getFreeHeap();
  if (freeHeap < 10000) {  // Less than 10KB free
    Serial.printf("\n⚠️ CRITICAL: Low memory! Free: %d bytes\n", freeHeap);
    forceRestart("Low Memory");
  }
  
  // ═══════════════════════════════════════════════════════════
  // CHECK 4: WiFi Long Disconnect
  // ═══════════════════════════════════════════════════════════
  if (WiFi.status() != WL_CONNECTED && wifiFailureCount > 10) {
    Serial.println("\n⚠️ CRITICAL: WiFi failed too many times!");
    forceRestart("WiFi Failure Limit");
  }
}

// ═══════════════════════════════════════════════════════════════
// WIFI MANAGEMENT - IMPROVED!
// ═══════════════════════════════════════════════════════════════
void WiFiEvent(WiFiEvent_t event) {
  switch (event) {
    case ARDUINO_EVENT_WIFI_STA_GOT_IP:
      Serial.println("✓ WiFi CONNECTED");
      Serial.print("IP: ");
      Serial.println(WiFi.localIP());
      digitalWrite(LED_HIJAU, LOW);   
      digitalWrite(LED_MERAH, HIGH);
      wifiFailureCount = 0;  // Reset counter
      
      delay(1000);
      syncRTCwithNTP();
      
      if (!firebaseReady) {
        initFirebase();
      }
      break;

    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED:
      Serial.println("✗ WiFi DISCONNECTED");
      digitalWrite(LED_MERAH, LOW);   
      digitalWrite(LED_HIJAU, HIGH);
      firebaseReady = false;
      wifiFailureCount++;
      break;

    default:
      break;
  }
}

void checkAndReconnectWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    return;  // Already connected
  }
  
  unsigned long currentMillis = millis();
  
  if (currentMillis - lastWiFiReconnectAttempt < WIFI_RECONNECT_INTERVAL) {
    return;  // Too soon to retry
  }
  
  lastWiFiReconnectAttempt = currentMillis;
  wifiFailureCount++;
  
  Serial.printf("\n[WiFi] Reconnect attempt #%d...\n", wifiFailureCount);
  
  // Disconnect first
  WiFi.disconnect(true);
  delay(1000);
  
  // Reconnect
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  
  // Wait max 10 seconds
  int timeout = 20;
  while (WiFi.status() != WL_CONNECTED && timeout > 0) {
    delay(500);
    Serial.print(".");
    timeout--;
    feedWatchdog();  // Keep watchdog happy
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✓ WiFi Reconnected!");
    wifiFailureCount = 0;
  } else {
    Serial.println("\n✗ WiFi Reconnect failed!");
  }
}

// ═══════════════════════════════════════════════════════════════
// OFFLINE SPIFFS MANAGER
// ═══════════════════════════════════════════════════════════════
void saveRealtimeToOfflineBuffer(FirebaseJson* json) {
  uint32_t freeHeap = ESP.getFreeHeap();
  if (freeHeap < 15000) return;

  File file = SPIFFS.open("/offline_realtime.txt", FILE_APPEND);
  if (!file) {
    Serial.println("✗ Gagal buka file offline");
    return;
  }
  
  String jsonStr;
  json->toString(jsonStr, true);
  file.println(jsonStr);
  file.close();
  Serial.println("✓ Data realtime tersimpan ke SPIFFS (OFFLINE MODE)");
}

void syncOfflineData() {
  if (!SPIFFS.exists("/offline_realtime.txt")) return;
  
  File file = SPIFFS.open("/offline_realtime.txt", FILE_READ);
  if (!file) return;

  Serial.println("🔄 SINKRONISASI Data Offline...");
  
  bool allSuccess = true;
  while (file.available()) {
    String jsonStr = file.readStringUntil('\n');
    if (jsonStr.length() > 5) {
      if(Firebase.ready()) {
         FirebaseJson jsonArr;
         jsonArr.setJsonData(jsonStr);
         
         FirebaseJsonData timeData;
         jsonArr.get(timeData, "timestamp");
         String keyPath = "history/" + deviceId + "/offline_recovered/" + String(timeData.intValue);
         
         if (!Firebase.RTDB.setJSON(&fbdo, keyPath, &jsonArr)) {
           allSuccess = false;
         } else {
           Serial.println("  ✓ Upload 1 data offline");
         }
      } else {
         allSuccess = false;
         break;
      }
    }
    esp_task_wdt_reset(); 
    delay(50);
  }
  
  file.close();
  if (allSuccess) {
    SPIFFS.remove("/offline_realtime.txt");
    Serial.println("✓ Sinkronisasi Selesai.");
  }
}

// ================= INIT SPIFFS =================
void initSPIFFS() {
  if (!SPIFFS.begin(true)) {
    Serial.println("✗ SPIFFS Mount Failed!");
    return;
  }
  Serial.println("✓ SPIFFS Mounted");
}

// ================= NTP SYNC =================
bool syncRTCwithNTP() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi not connected, skipping NTP");
    return false;
  }
  
  Serial.println("Syncing RTC with NTP...");
  configTime(gmtOffset_sec, daylightOffset_sec, ntpServer1, ntpServer2);
  
  int retry = 0;
  struct tm timeinfo;
  while (!getLocalTime(&timeinfo) && retry < 10) {
    delay(1000);
    Serial.print(".");
    retry++;
    feedWatchdog();
  }
  
  if (retry >= 10) {
    Serial.println("\n✗ NTP sync FAILED!");
    return false;
  }
  
  Serial.println("\n✓ NTP sync SUCCESS!");
  
  rtc.adjust(DateTime(timeinfo.tm_year + 1900, 
                      timeinfo.tm_mon + 1, 
                      timeinfo.tm_mday,
                      timeinfo.tm_hour, 
                      timeinfo.tm_min, 
                      timeinfo.tm_sec));
  
  ntpSyncSuccess = true;
  lastNTPSync = millis();
  
  return true;
}

void checkNTPSync() {
  if (WiFi.status() == WL_CONNECTED && 
      (millis() - lastNTPSync > NTP_SYNC_INTERVAL || lastNTPSync == 0)) {
    syncRTCwithNTP();
  }
}

// ═══════════════════════════════════════════════════════════════
// FIREBASE INIT - IMPROVED!
// ═══════════════════════════════════════════════════════════════
void initFirebase() {
  Serial.println("\n=== Initializing Firebase ===");
  
  fbConfig.api_key = FIREBASE_API_KEY;
  fbConfig.database_url = FIREBASE_DATABASE_URL;
  fbAuth.user.email = FIREBASE_USER_EMAIL;
  fbAuth.user.password = FIREBASE_USER_PASSWORD;
  
  // Buffer sizes - optimized
  fbdo.setBSSLBufferSize(2048, 1024);  // Dikurangi untuk hemat memory
  fbdo.setResponseSize(1024);
  
  // Timeout settings - more aggressive
  fbConfig.timeout.socketConnection = 15;  // Dikurangi dari 30
  fbConfig.timeout.serverResponse = 10;
  fbConfig.timeout.rtdbKeepAlive = 30;     // Dikurangi dari 45
  fbConfig.timeout.rtdbStreamReconnect = 1;
  fbConfig.timeout.rtdbStreamError = 3;
  
  Firebase.begin(&fbConfig, &fbAuth);
  Firebase.reconnectWiFi(true);
  
  Serial.println("Waiting for Firebase...");
  
  int timeout = 20;  // Dikurangi dari 30
  while (!Firebase.ready() && timeout > 0) {
    Serial.print(".");
    delay(1000);
    timeout--;
    feedWatchdog();
  }
  
  if (Firebase.ready()) {
    Serial.println("\n✓ Firebase connected!");
    firebaseReady = true;
    firebaseFailureCount = 0;
    lastSuccessfulUpload = millis();
    
    // Update device status
    String devPath = "devices/" + deviceId;
    Firebase.RTDB.setString(&fbdo, devPath + "/status", "online");
    Firebase.RTDB.setInt(&fbdo, devPath + "/lastOnline", (int)time(nullptr));
    Firebase.RTDB.setInt(&fbdo, devPath + "/freeHeap", ESP.getFreeHeap());
  } else {
    Serial.println("\n✗ Firebase connection failed!");
    firebaseReady = false;
    firebaseFailureCount++;
  }
}

// ═══════════════════════════════════════════════════════════════
// CHECK FIREBASE CONNECTION - IMPROVED!
// ═══════════════════════════════════════════════════════════════
void checkFirebaseConnection() {
  unsigned long currentMillis = millis();
  
  if (currentMillis - lastFirebaseCheck < FIREBASE_CHECK_INTERVAL) {
    return;
  }
  
  lastFirebaseCheck = currentMillis;
  
  // Check WiFi first
  if (WiFi.status() != WL_CONNECTED) {
    firebaseReady = false;
    return;
  }
  
  // Check Firebase status
  if (!Firebase.ready()) {
    Serial.println("⚠️ Firebase not ready!");
    firebaseReady = false;
    
    // Attempt reconnect
    if (currentMillis - lastFirebaseReconnectAttempt > FIREBASE_RECONNECT_INTERVAL) {
      lastFirebaseReconnectAttempt = currentMillis;
      Serial.println("Attempting Firebase reconnect...");
      initFirebase();
    }
  } else {
    if (!firebaseReady) {
      Serial.println("✓ Firebase reconnected!");
      firebaseReady = true;
      firebaseFailureCount = 0;
    }
  }
}

// ================= CHART BUFFER MANAGEMENT =================
void addToChartBuffer(String timestamp, float energy, float power) {
  chartBuffer[chartBufferIndex].timestamp = timestamp;
  chartBuffer[chartBufferIndex].energy = energy;
  chartBuffer[chartBufferIndex].power = power;
  
  chartBufferIndex = (chartBufferIndex + 1) % MAX_CHART_BUFFER;
  if (chartBufferCount < MAX_CHART_BUFFER) {
    chartBufferCount++;
  }
}

void saveChartBufferToFirebase() {
  uint32_t freeHeap = ESP.getFreeHeap();
  if (freeHeap < 30000) {  // Increased threshold
    Serial.println("⚠️ Low memory, skipping chart buffer save");
    return;
  }
  
  if (!firebaseReady) {
    return;
  }
  
  if (millis() - lastChartBufferSave < CHART_BUFFER_SAVE_INTERVAL) {
    return;
  }
  
  if (chartBufferCount == 0) {
    return;
  }
  
  lastChartBufferSave = millis();
  
  // Save only last 50 points to reduce memory usage
  int pointsToSave = min(chartBufferCount, 50);
  
  // Save energy chart
  FirebaseJson energyJson;
  for (int i = 0; i < pointsToSave; i++) {
    int idx = (chartBufferIndex - pointsToSave + i + MAX_CHART_BUFFER) % MAX_CHART_BUFFER;
    FirebaseJson point;
    point.set("time", chartBuffer[idx].timestamp);
    point.set("value", chartBuffer[idx].energy);
    energyJson.set(String(i), point);
  }
  
  String energyPath = "realtime/" + deviceId + "/chartBuffer/energy";
  if (Firebase.RTDB.setJSON(&fbdo, energyPath, &energyJson)) {
    // Success
  } else {
    Serial.println("⚠️ Chart energy save failed");
  }
  
  // Save power chart
  FirebaseJson powerJson;
  for (int i = 0; i < pointsToSave; i++) {
    int idx = (chartBufferIndex - pointsToSave + i + MAX_CHART_BUFFER) % MAX_CHART_BUFFER;
    FirebaseJson point;
    point.set("time", chartBuffer[idx].timestamp);
    point.set("value", chartBuffer[idx].power);
    powerJson.set(String(i), point);
  }
  
  String powerPath = "realtime/" + deviceId + "/chartBuffer/power";
  Firebase.RTDB.setJSON(&fbdo, powerPath, &powerJson);
}

// ═══════════════════════════════════════════════════════════════
// ML FEATURE TRACKING
// ═══════════════════════════════════════════════════════════════
void trackMLFeatures() {
  // Update monthly aggregates
  monthly_avg_voltage += v;
  monthly_avg_current += i;
  monthly_avg_power += p;
  monthly_avg_pf += pf;
  monthly_avg_freq += f;
  monthly_avg_temp += t;
  monthly_avg_humid += h;
  monthly_sample_count++;
  
  // Track peak power
  if (p > monthly_peak_power) {
    monthly_peak_power = p;
  }
  
  // Track base load (minimum power when ON)
  if (p > 10 && p < monthly_base_load) {
    monthly_base_load = p;
  }
  
  // Track max temperature
  if (t > monthly_max_temp) {
    monthly_max_temp = t;
  }
  
  // Track hourly power (for usage pattern)
  DateTime now = rtc.now();
  int hour = now.hour();
  hourly_power_sum_ml[hour] += p;
  hourly_power_count_ml[hour]++;
  
  // Track daily energy
  int day = now.day();
  if (day != current_day_of_month) {
    current_day_of_month = day;
    if (day > 0 && day <= 31) {
      daily_energy_history[day - 1] = dailyEnergy;
    }
  }
}

MLFeatures calculateMLFeatures() {
  MLFeatures features;
  
  DateTime now = rtc.now();
  
  // TEMPORAL FEATURES
  features.month = now.month();
  features.year = now.year();
  features.day_of_week = now.dayOfTheWeek();
  features.is_weekend = (features.day_of_week == 0 || features.day_of_week == 6);
  features.week_of_month = (now.day() - 1) / 7 + 1;
  
  // ELECTRICAL FEATURES
  if (monthly_sample_count > 0) {
    features.avg_voltage = monthly_avg_voltage / monthly_sample_count;
    features.avg_current = monthly_avg_current / monthly_sample_count;
    features.avg_power = monthly_avg_power / monthly_sample_count;
    features.avg_power_factor = monthly_avg_pf / monthly_sample_count;
    features.avg_frequency = monthly_avg_freq / monthly_sample_count;
    features.avg_temperature = monthly_avg_temp / monthly_sample_count;
    features.avg_humidity = monthly_avg_humid / monthly_sample_count;
  }
  
  features.peak_power = monthly_peak_power;
  features.base_load = (monthly_base_load < 9999) ? monthly_base_load : 0;
  features.max_temperature = monthly_max_temp;
  
  // USAGE PATTERN FEATURES
  float total_power = 0;
  for (int h = 0; h < 24; h++) {
    if (hourly_power_count_ml[h] > 0) {
      total_power += hourly_power_sum_ml[h] / hourly_power_count_ml[h];
    }
  }
  
  // Peak hour ratio (18:00-22:00)
  float peak_power_sum = 0;
  for (int h = 18; h < 22; h++) {
    if (hourly_power_count_ml[h] > 0) {
      peak_power_sum += hourly_power_sum_ml[h] / hourly_power_count_ml[h];
    }
  }
  features.peak_hour_ratio = (total_power > 0) ? peak_power_sum / total_power : 0;
  
  // Night ratio (22:00-06:00)
  float night_power_sum = 0;
  for (int h = 22; h < 24; h++) {
    if (hourly_power_count_ml[h] > 0) {
      night_power_sum += hourly_power_sum_ml[h] / hourly_power_count_ml[h];
    }
  }
  for (int h = 0; h < 6; h++) {
    if (hourly_power_count_ml[h] > 0) {
      night_power_sum += hourly_power_sum_ml[h] / hourly_power_count_ml[h];
    }
  }
  features.night_ratio = (total_power > 0) ? night_power_sum / total_power : 0;
  
  // Daytime ratio (06:00-18:00)
  float day_power_sum = 0;
  for (int h = 6; h < 18; h++) {
    if (hourly_power_count_ml[h] > 0) {
      day_power_sum += hourly_power_sum_ml[h] / hourly_power_count_ml[h];
    }
  }
  features.daytime_ratio = (total_power > 0) ? day_power_sum / total_power : 0;
  
  // DERIVED FEATURES
  features.power_per_va = features.avg_power / userDaya;
  
  // Load variance
  float daily_mean = 0;
  int valid_days = 0;
  for (int d = 0; d < 31; d++) {
    if (daily_energy_history[d] > 0) {
      daily_mean += daily_energy_history[d];
      valid_days++;
    }
  }
  if (valid_days > 0) {
    daily_mean /= valid_days;
    
    float variance_sum = 0;
    for (int d = 0; d < 31; d++) {
      if (daily_energy_history[d] > 0) {
        float diff = daily_energy_history[d] - daily_mean;
        variance_sum += diff * diff;
      }
    }
    features.load_variance = sqrt(variance_sum / valid_days);
  } else {
    features.load_variance = 0;
  }
  
  // PROFILE FEATURES
  features.tarif = userTarif;
  features.daya = userDaya;
  features.merk_kwh = userMerk;
  
  return features;
}

void saveMLFeaturesToFirebase() {
  if (!firebaseReady) {
    Serial.println("⚠️ Cannot save ML features: Firebase not ready");
    return;
  }
  
  Serial.println("\n[ML FEATURES] Calculating and saving...");
  
  MLFeatures features = calculateMLFeatures();
  
  DateTime now = rtc.now();
  char monthStr[8];
  sprintf(monthStr, "%04d-%02d", features.year, features.month);
  String path = "ml_training/" + deviceId + "/" + String(monthStr);
  
  FirebaseJson json;
  
  // Temporal
  json.set("month", features.month);
  json.set("year", features.year);
  json.set("day_of_week", features.day_of_week);
  json.set("is_weekend", features.is_weekend);
  json.set("week_of_month", features.week_of_month);
  
  // Electrical
  json.set("avg_voltage", features.avg_voltage);
  json.set("avg_current", features.avg_current);
  json.set("avg_power", features.avg_power);
  json.set("peak_power", features.peak_power);
  json.set("base_load", features.base_load);
  json.set("avg_power_factor", features.avg_power_factor);
  json.set("avg_frequency", features.avg_frequency);
  
  // Environmental
  json.set("avg_temperature", features.avg_temperature);
  json.set("max_temperature", features.max_temperature);
  json.set("avg_humidity", features.avg_humidity);
  
  // Usage patterns
  json.set("peak_hour_ratio", features.peak_hour_ratio);
  json.set("night_ratio", features.night_ratio);
  json.set("daytime_ratio", features.daytime_ratio);
  
  // Derived
  json.set("power_per_va", features.power_per_va);
  json.set("load_variance", features.load_variance);
  
  // Profile
  json.set("tarif", features.tarif);
  json.set("daya", features.daya);
  json.set("merk_kwh", features.merk_kwh);
  
  // Target
  json.set("actual_consumption", monthlyEnergyAccumulator);
  
  if (Firebase.RTDB.setJSON(&fbdo, path, &json)) {
    Serial.println("✓ ML features saved: " + String(monthStr));
  } else {
    Serial.println("✗ Failed to save ML features: " + fbdo.errorReason());
  }
  
  resetMonthlyMLCounters();
}

void resetMonthlyMLCounters() {
  monthly_avg_voltage = 0;
  monthly_avg_current = 0;
  monthly_avg_power = 0;
  monthly_peak_power = 0;
  monthly_base_load = 9999;
  monthly_avg_pf = 0;
  monthly_avg_freq = 0;
  monthly_avg_temp = 0;
  monthly_max_temp = 0;
  monthly_avg_humid = 0;
  monthly_sample_count = 0;
  
  for (int h = 0; h < 24; h++) {
    hourly_power_sum_ml[h] = 0;
    hourly_power_count_ml[h] = 0;
  }
  
  for (int d = 0; d < 31; d++) {
    daily_energy_history[d] = 0;
  }
  
  Serial.println("✓ Monthly ML counters reset");
}

// ═══════════════════════════════════════════════════════════════
// BUZZER ANOMALY DETECTION SYSTEM
// ═══════════════════════════════════════════════════════════════
void detectAndHandleAnomaly() {
  bool isAnomaly = false;
  String type = "";
  String message = "";
  
  if (p > ANOMALY_POWER_HIGH) {
    isAnomaly = true;
    type = "POWER_HIGH";
    message = "Daya terlalu tinggi: " + String(p, 1) + "W";
  }
  else if (v > ANOMALY_VOLTAGE_HIGH) {
    isAnomaly = true;
    type = "VOLTAGE_HIGH";
    message = "Tegangan tinggi: " + String(v, 1) + "V";
  }
  else if (v > 0 && v < ANOMALY_VOLTAGE_LOW) {
    isAnomaly = true;
    type = "VOLTAGE_LOW";
    message = "Tegangan rendah: " + String(v, 1) + "V";
  }
  else if (i > ANOMALY_CURRENT_HIGH) {
    isAnomaly = true;
    type = "CURRENT_HIGH";
    message = "Arus tinggi: " + String(i, 2) + "A";
  }
  
  if (isAnomaly && !anomalyDetected) {
    anomalyDetected = true;
    anomalyStartTime = millis();
    currentAnomalyType = type;
    buzzerShouldBeOn = true;
    
    Serial.println("🚨 ANOMALI: " + message);
    sendAnomalyToFirebase(type, message);
  }
  
  if (!isAnomaly && anomalyDetected && (millis() - anomalyStartTime > 30000)) {
    anomalyDetected = false;
    buzzerShouldBeOn = false;
    Serial.println("✓ Anomali cleared");
  }
}

void handleBuzzerBeep() {
  if (buzzerShouldBeOn && !buzzerActive) {
    digitalWrite(BUZZER_PIN, HIGH);
    buzzerActive = true;
    lastBuzzerBeep = millis();
  }
  
  if (buzzerActive) {
    unsigned long now = millis();
    
    if (now - lastBuzzerBeep > BUZZER_BEEP_DURATION) {
      digitalWrite(BUZZER_PIN, LOW);
      
      if (now - lastBuzzerBeep > BUZZER_BEEP_INTERVAL) {
        if (buzzerShouldBeOn) {
          digitalWrite(BUZZER_PIN, HIGH);
          lastBuzzerBeep = now;
        } else {
          buzzerActive = false;
        }
      }
    }
  }
}

void checkBuzzerControlFromDashboard() {
  static unsigned long lastCheck = 0;
  
  if (millis() - lastCheck < 2000) return;
  lastCheck = millis();
  
  if (!firebaseReady) return;
  
  if (Firebase.RTDB.getBool(&fbdo, "devices/ESP32_001/alerts/buzzerActive")) {
    bool shouldBeOn = fbdo.boolData();
    
    if (!shouldBeOn && buzzerShouldBeOn) {
      buzzerShouldBeOn = false;
      buzzerActive = false;
      digitalWrite(BUZZER_PIN, LOW);
      Serial.println("📱 Buzzer OFF dari dashboard");
    }
  }
}

void sendAnomalyToFirebase(String type, String message) {
  if (!firebaseReady) return;
  
  FirebaseJson json;
  json.set("type", type);
  json.set("message", message);
  json.set("timestamp", (int)time(nullptr));
  json.set("buzzerActive", true);
  json.set("dismissed", false);
  json.set("power", p);
  json.set("voltage", v);
  json.set("current", i);
  
  Firebase.RTDB.setJSON(&fbdo, "devices/ESP32_001/alerts", &json);
  Serial.println("✓ Alert sent to Firebase");
}

// ═══════════════════════════════════════════════════════════════
// SEND TO FIREBASE - IMPROVED WITH RETRY!
// ═══════════════════════════════════════════════════════════════
void sendToFirebase() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("⚠️ WiFi not connected, skipping upload");
    return;
  }
  
  if (!firebaseReady) {
    Serial.println("⚠️ Firebase not ready, skipping upload");
    return;
  }
  
  if (millis() - lastFirebaseSend < FIREBASE_SEND_INTERVAL) {
    return;
  }
  
  lastFirebaseSend = millis();
  
  DateTime now = rtc.now();
  char timeStr[9];
  sprintf(timeStr, "%02d:%02d:%02d", now.hour(), now.minute(), now.second());
  
  addToChartBuffer(String(timeStr), e, p);
  
  String realtimePath = "realtime/" + deviceId;
  
  FirebaseJson json;
  json.set("voltage", isnan(v) ? 0 : v);
  json.set("current", isnan(i) ? 0 : i);
  json.set("power", isnan(p) ? 0 : p);
  json.set("energy", isnan(e) ? 0 : e);
  json.set("frequency", isnan(f) ? 0 : f);
  json.set("powerFactor", isnan(pf) ? 0 : pf);
  json.set("temperature", isnan(t) ? 0 : t);
  json.set("humidity", isnan(h) ? 0 : h);
  json.set("timestamp", now.unixtime());
  json.set("freeHeap", ESP.getFreeHeap());  // Add memory info
  
  // TRY UPLOAD WITH RETRY
  bool success = false;
  int retryCount = 0;
  const int maxRetries = 3;
  
  while (!success && retryCount < maxRetries) {
    if (Firebase.RTDB.setJSON(&fbdo, realtimePath, &json)) {
      success = true;
      lastSuccessfulUpload = millis();
      firebaseFailureCount = 0;  // Reset failure counter
      
      Serial.printf("✓ Data sent (retry %d) | Heap: %d\n", retryCount, ESP.getFreeHeap());
    } else {
      retryCount++;
      Serial.printf("✗ Firebase send failed (attempt %d): %s\n", retryCount, fbdo.errorReason().c_str());
      
      if (retryCount < maxRetries) {
        delay(500);  // Wait before retry
        feedWatchdog();
      }
    }
  }
  
  if (!success) {
    firebaseFailureCount++;
    Serial.printf("⚠️ All retries failed. Failure count: %d/%d\n", firebaseFailureCount, MAX_FIREBASE_FAILURES);
    
    // Mark Firebase as not ready to trigger reconnect
    if (firebaseFailureCount >= 3) {
      firebaseReady = false;
    }
    
    // OFFLINE BUFFER SAVING
    saveRealtimeToOfflineBuffer(&json);
  } else {
    // SYNC OLD OFFLINE DATA ON SUCCESS
    syncOfflineData();
  }
  
  // Save chart buffer (less frequently)
  saveChartBufferToFirebase();
}

// ================= HOURLY TRACKING =================
void saveHourlyDataToFirebase() {
  if (!firebaseReady) {
    Serial.println("⚠️ Cannot save hourly data: Firebase not ready");
    return;
  }
  
  float hourlyEnergy = e - hourlyEnergyStart;
  
  float avgPower = 0, avgVolt = 0, avgCurrent = 0, avgPF = 0, avgFreq = 0;
  
  if (hourlySampleCount > 0) {
    avgPower = hourlyPowerSum / hourlySampleCount;
    avgVolt = hourlyVoltSum / hourlySampleCount;
    avgCurrent = hourlyCurrentSum / hourlySampleCount;
    avgPF = hourlyPFSum / hourlySampleCount;
    avgFreq = hourlyFreqSum / hourlySampleCount;
  }
  
  char hourStr[3];
  sprintf(hourStr, "%02d", currentHour);
  
  String path = "history/" + deviceId + "/hourly/" + currentDate + "/" + String(hourStr);
  
  FirebaseJson json;
  json.set("totalEnergy", hourlyEnergy);
  json.set("avgPower", avgPower);
  json.set("cost", hourlyEnergy * TARIF_PLN);
  json.set("avgVoltage", avgVolt);
  json.set("avgCurrent", avgCurrent);
  json.set("avgPowerFactor", avgPF);
  json.set("avgFrequency", avgFreq);
  json.set("samples", hourlySampleCount);
  
  if (Firebase.RTDB.setJSON(&fbdo, path, &json)) {
    Serial.printf("✓ Hourly data → Firebase (hour %s)\n", hourStr);
    lastSuccessfulUpload = millis();
  } else {
    Serial.print("✗ Failed to save hourly data: ");
    Serial.println(fbdo.errorReason());
  }
}

void updateHourlyTracking() {
  DateTime now = rtc.now();
  
  if (now.hour() != currentHour) {
    if (currentHour != -1 && hourlySampleCount > 0) {
      saveHourlyDataToFirebase();
    }
    
    currentHour = now.hour();
    hourlyEnergyStart = e;
    
    hourlyPowerSum = 0;
    hourlyVoltSum = 0;
    hourlyCurrentSum = 0;
    hourlyPFSum = 0;
    hourlyFreqSum = 0;
    hourlySampleCount = 0;
    
    Serial.printf("Hour changed to: %02d:00\n", currentHour);
  }
}

// ================= SAVE ML TRAINING DATA =================
void saveMLTrainingData(int year, int month, float actualMonthlyEnergy) {
  Serial.println("\n[ML TRAINING] Saving legacy format...");
  
  if (!firebaseReady) {
    Serial.println("⚠️ Cannot save training data: Firebase not ready");
    return;
  }

  char monthStr[8];
  sprintf(monthStr, "%04d-%02d", year, month);
  String path = "ml_training/" + deviceId + "/" + String(monthStr);

  FirebaseJson json;
  json.set("tarif", userTarif);
  json.set("daya", userDaya);
  json.set("merk_kwh", userMerk);
  json.set("year", year);
  json.set("month", month); 
  json.set("actual_consumption", actualMonthlyEnergy);
  
  if (Firebase.RTDB.setJSON(&fbdo, path, &json)) {
    Serial.println("✓ ML Training Data SAVED!");
  } else {
    Serial.print("✗ Failed to save ML data: ");
    Serial.println(fbdo.errorReason());
  }
}

// ================= DAILY DATA =================
void saveDailyDataToFirebase(DailyData data) {
  if (!firebaseReady) {
    Serial.println("⚠️ Cannot save daily data: Firebase not ready");
    return;
  }
  
  String path = "history/" + deviceId + "/daily/" + data.date;
  
  FirebaseJson json;
  json.set("totalEnergy", data.energy);
  json.set("totalCost", data.cost);
  json.set("avgVoltage", data.avgVolt);
  json.set("avgCurrent", data.avgCurrent);
  json.set("avgPower", data.avgPower);
  json.set("avgPowerFactor", data.avgPF);  // Fixed field name
  json.set("avgFrequency", data.avgFreq);
  json.set("peakHour", data.peakHour);
  json.set("peakPower", data.peakPower);
  json.set("samples", (int)data.samples);
  
  if (Firebase.RTDB.setJSON(&fbdo, path, &json)) {
    Serial.println("✓ Daily data → Firebase: " + data.date);
    lastSuccessfulUpload = millis();
  } else {
    Serial.print("✗ Failed to save daily data: ");
    Serial.println(fbdo.errorReason());
  }
}

void saveDailyDataToSPIFFS(DailyData data) {
  String filename = "/daily_" + data.date + ".json";
  
  StaticJsonDocument<512> doc;
  doc["date"] = data.date;
  doc["energy"] = data.energy;
  doc["cost"] = data.cost;
  doc["avgVolt"] = data.avgVolt;
  doc["avgCurrent"] = data.avgCurrent;
  doc["avgPower"] = data.avgPower;
  doc["avgPF"] = data.avgPF;
  doc["avgFreq"] = data.avgFreq;
  doc["peakHour"] = data.peakHour;
  doc["peakPower"] = data.peakPower;
  doc["samples"] = data.samples;

  File file = SPIFFS.open(filename, "w");
  if (file) {
    serializeJson(doc, file);
    file.close();
    Serial.println("✓ Daily data → SPIFFS");
  }
}

// ================= MONTHLY DATA =================
void updateMonthlySummaryFirebase(String date, float dailyEnergy, float dailyCost) {
  if (!firebaseReady) {
    Serial.println("⚠️ Cannot update monthly: Firebase not ready");
    return;
  }
  
  String month = date.substring(0, 7);
  String monthPath = "history/" + deviceId + "/monthly/" + month;
  
  float totalEnergy = 0;
  float totalCost = 0;
  int daysCount = 0;
  
  if (Firebase.RTDB.getJSON(&fbdo, monthPath)) {
    FirebaseJson &json = fbdo.jsonObject();
    FirebaseJsonData data;
    
    if (json.get(data, "totalEnergy")) totalEnergy = data.floatValue;
    if (json.get(data, "totalCost")) totalCost = data.floatValue;
    if (json.get(data, "daysCount")) daysCount = data.intValue;
  }
  
  totalEnergy += dailyEnergy;
  totalCost += dailyCost;
  daysCount++;
  
  monthlyEnergyAccumulator = totalEnergy;

  FirebaseJson monthlyJson;
  monthlyJson.set("totalEnergy", totalEnergy);
  monthlyJson.set("totalCost", totalCost);
  monthlyJson.set("daysCount", daysCount);
  monthlyJson.set("lastUpdated", date);
  
  if (Firebase.RTDB.setJSON(&fbdo, monthPath, &monthlyJson)) {
    Serial.printf("✓ Monthly updated: %.2f kWh\n", totalEnergy);
  } else {
    Serial.println("✗ Failed to update monthly");
  }
}

// ================= CHECK DAILY RESET =================
void checkAndResetDaily() {
  DateTime now = rtc.now();
  char dateBuffer[11];
  sprintf(dateBuffer, "%04d-%02d-%02d", now.year(), now.month(), now.day());
  currentDate = String(dateBuffer);

  if (currentDate != lastSavedDate && lastSavedDate != "") {
    Serial.println("\n========== DATE CHANGED ==========");
    
    DailyData yesterdayData;
    yesterdayData.date = lastSavedDate;
    yesterdayData.energy = dailyEnergy;
    yesterdayData.cost = dailyEnergy * TARIF_PLN;
    yesterdayData.samples = dailySampleCount;
    
    if (dailySampleCount > 0) {
      yesterdayData.avgVolt = dailyVoltSum / dailySampleCount;
      yesterdayData.avgCurrent = dailyCurrentSum / dailySampleCount;
      yesterdayData.avgPower = dailyPowerSum / dailySampleCount;
      yesterdayData.avgPF = dailyPFSum / dailySampleCount;
      yesterdayData.avgFreq = dailyFreqSum / dailySampleCount;
    } else {
      yesterdayData.avgVolt = 0; yesterdayData.avgCurrent = 0; yesterdayData.avgPower = 0;
      yesterdayData.avgPF = 0; yesterdayData.avgFreq = 0;
    }
    
    char hourStr[6];
    sprintf(hourStr, "%02d:00", now.hour());
    yesterdayData.peakHour = String(hourStr);
    yesterdayData.peakPower = p;
    
    saveDailyDataToSPIFFS(yesterdayData);
    saveDailyDataToFirebase(yesterdayData);
    updateMonthlySummaryFirebase(lastSavedDate, yesterdayData.energy, yesterdayData.cost);
    
    // CHECK MONTH CHANGE - SAVE ML FEATURES!
    if (now.month() != lastSavedMonth && lastSavedMonth != -1) {
        Serial.println("\n📅 MONTH CHANGED! Saving ML Features...");
        
        saveMLFeaturesToFirebase();
        
        int prevYear = lastSavedDate.substring(0, 4).toInt(); 
        saveMLTrainingData(prevYear, lastSavedMonth, monthlyEnergyAccumulator);
        
        monthlyEnergyAccumulator = 0;
    }

    dailyEnergy = 0;
    dailyVoltSum = 0; dailyCurrentSum = 0; dailyPowerSum = 0;
    dailyPFSum = 0; dailyFreqSum = 0;
    dailySampleCount = 0;
    
    pzem.resetEnergy();
    
    Serial.println("✓ Daily reset complete\n");
  }
  
  lastSavedDate = currentDate;
  lastSavedMonth = now.month();
}

// ================= LCD ROTATING DISPLAY =================
void updateLCDDisplay() {
  DateTime now = rtc.now();
  
  if (millis() - lastLCDRotate > LCD_ROTATE_INTERVAL) {
    lastLCDRotate = millis();
    lcdPage = (lcdPage + 1) % 5;
    lcd.clear();
  }
  
  if (lcdPage == 0) {
    lcd.setCursor(0, 0); lcd.print("SEMS - Monitoring");
    lcd.setCursor(0, 1); lcd.print("V:"); lcd.print(v, 1); lcd.print("V  ");
    lcd.setCursor(11, 1); lcd.print("I:"); lcd.print(i, 2); lcd.print("A");
    lcd.setCursor(0, 2); lcd.print("P:"); lcd.print(p, 0); lcd.print("W  ");
    lcd.setCursor(0, 3); lcd.print("E:"); lcd.print(e, 3); lcd.print("kWh  ");
  }
  else if (lcdPage == 1) {
    lcd.setCursor(0, 0); lcd.print("SEMS - Monitoring");
    lcd.setCursor(0, 1); lcd.print("Freq:"); lcd.print(f, 2); lcd.print("Hz  ");
    lcd.setCursor(0, 2); lcd.print("PF:"); lcd.print(pf, 2); lcd.print("  ");
    long biaya = e * TARIF_PLN;
    lcd.setCursor(0, 3); lcd.print("Cost:Rp"); lcd.print(biaya); lcd.print("  ");
  }
  else if (lcdPage == 2) {
    lcd.setCursor(0, 0); lcd.print("SEMS - Environment");
    lcd.setCursor(0, 1); lcd.print("Temp:"); lcd.print(t, 1); lcd.print((char)223); lcd.print("C  ");
    lcd.setCursor(0, 2); lcd.print("Humid:"); lcd.print(h, 0); lcd.print("%  ");
    lcd.setCursor(0, 3);
    char timeStr[20];
    sprintf(timeStr, "%02d:%02d:%02d", now.hour(), now.minute(), now.second());
    lcd.print("Time:"); lcd.print(timeStr);
  }
  else if (lcdPage == 3) {
    lcd.setCursor(0, 0); lcd.print("SEMS - Status");
    lcd.setCursor(0, 1); lcd.print("WiFi:"); lcd.print(WiFi.status() == WL_CONNECTED ? "OK" : "NO");
    lcd.setCursor(10, 1); lcd.print("FB:"); lcd.print(firebaseReady ? "OK" : "NO");
    lcd.setCursor(0, 2); lcd.print("Heap:"); lcd.print(ESP.getFreeHeap()/1024); lcd.print("KB");
    lcd.setCursor(0, 3); lcd.print("Fail:"); lcd.print(firebaseFailureCount); lcd.print("/"); lcd.print(MAX_FIREBASE_FAILURES);
  }
  else if (lcdPage == 4) {
    lcd.setCursor(0, 0); lcd.print("SEMS - Anomaly");
    lcd.setCursor(0, 1); 
    if (anomalyDetected) {
      lcd.print("STATUS: ALERT!");
    } else {
      lcd.print("STATUS: Normal");
    }
    lcd.setCursor(0, 2);
    if (anomalyDetected) {
      lcd.print(currentAnomalyType);
    } else {
      lcd.print("All Good");
    }
    lcd.setCursor(0, 3);
    lcd.print("Buzzer:");
    lcd.print(buzzerShouldBeOn ? "ON " : "OFF");
  }
}

// ═══════════════════════════════════════════════════════════════
// SETUP
// ═══════════════════════════════════════════════════════════════
void setup() {
  Serial.begin(115200);

  // Initialize Preferences (NVS) for resilient variables
  pref.begin("sems", false);
  dailyEnergy = pref.getFloat("dE", 0.0);
  monthlyEnergyAccumulator = pref.getFloat("mE", 0.0);

  Serial.println("\n\n");
  Serial.println("╔════════════════════════════════════════════════════╗");
  Serial.println("║   SEMS CLOUD COMPLETE SYSTEM - ULTRA STABLE        ║");
  Serial.println("║   + Hardware Watchdog (30s)                        ║");
  Serial.println("║   + Auto-Restart Timeout (5 min)                   ║");
  Serial.println("║   + ML Features + Buzzer Alert                     ║");
  Serial.println("╚════════════════════════════════════════════════════╝\n");
  
  // Initialize Hardware Watchdog FIRST!
  initWatchdog();
  
  pinMode(LED_MERAH, OUTPUT);
  pinMode(LED_HIJAU, OUTPUT);
  digitalWrite(LED_MERAH, LOW); 
  digitalWrite(LED_HIJAU, HIGH);
  
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  Serial.println("✓ GPIO initialized");

  initSPIFFS();
  feedWatchdog();

  if (!rtc.begin()) {
    Serial.println("✗ RTC ERROR!");
    // Don't block forever - watchdog will reset
    delay(5000);
    ESP.restart();
  }
  Serial.println("✓ RTC initialized");

  if (rtc.lostPower()) {
    Serial.println("! RTC lost power - adjusting");
    rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
  }
  feedWatchdog();

  dht.begin();
  Serial.println("✓ DHT initialized");

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0,0); lcd.print("SEMS Ultra Stable");
  lcd.setCursor(0,1); lcd.print("Watchdog: 30s");
  lcd.setCursor(0,2); lcd.print("Timeout: 5min");
  feedWatchdog();
  
  // WiFi Setup
  WiFi.mode(WIFI_STA);
  WiFi.onEvent(WiFiEvent);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(true);
  
  Serial.println("Connecting to WiFi...");
  lcd.setCursor(0,3); lcd.print("WiFi: Connecting...");
  WiFi.begin(ssid, password);
  
  // Wait for WiFi with timeout
  int wifiTimeout = 30;
  while (WiFi.status() != WL_CONNECTED && wifiTimeout > 0) {
    delay(1000);
    Serial.print(".");
    wifiTimeout--;
    feedWatchdog();
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✓ WiFi connected!");
  } else {
    Serial.println("\n⚠️ WiFi failed - will retry in loop");
  }

  feedWatchdog();
  initFirebase();

  DateTime now = rtc.now();
  char dateBuffer[11];
  sprintf(dateBuffer, "%04d-%02d-%02d", now.year(), now.month(), now.day());
  currentDate = String(dateBuffer);
  lastSavedDate = currentDate;
  lastSavedMonth = now.month();
  currentHour = now.hour();
  hourlyEnergyStart = pzem.energy();
  current_day_of_month = now.day();
  
  lastSuccessfulUpload = millis();  // Initialize timer

  sensorMutex = xSemaphoreCreateMutex();

  xTaskCreatePinnedToCore(TaskSensorCode, "TaskSensor", 10000, NULL, 1, &TaskSensor, 1);
  xTaskCreatePinnedToCore(TaskCloudCode, "TaskCloud", 20000, NULL, 1, &TaskCloud, 0);

  lcd.clear();
  
  Serial.println("\n✓ Setup complete!");
  Serial.println("═══════════════════════════════════════════════════\n");
}

// ═══════════════════════════════════════════════════════════════
// CORE 1: SENSOR TASK
// ═══════════════════════════════════════════════════════════════
void TaskSensorCode(void * parameter) {
  for(;;) {
    float temp_v = pzem.voltage(); 
    float temp_i = pzem.current(); 
    float temp_p = pzem.power();   
    float temp_e = pzem.energy();  
    float temp_f = pzem.frequency(); 
    float temp_pf = pzem.pf();     
    float temp_t = dht.readTemperature(); 
    float temp_h = dht.readHumidity();    

    xSemaphoreTake(sensorMutex, portMAX_DELAY);
    if(!isnan(temp_v)) v = temp_v;
    if(!isnan(temp_i)) i = temp_i;
    if(!isnan(temp_p)) p = temp_p;
    if(!isnan(temp_e)) e = temp_e;
    if(!isnan(temp_f)) f = temp_f;
    if(!isnan(temp_pf)) pf = temp_pf;
    if(!isnan(temp_t)) t = temp_t;
    if(!isnan(temp_h)) h = temp_h;
    xSemaphoreGive(sensorMutex);

    detectAndHandleAnomaly();
    handleBuzzerBeep();
    updateLCDDisplay();

    esp_task_wdt_reset();
    vTaskDelay(2000 / portTICK_PERIOD_MS);
  }
}

// ═══════════════════════════════════════════════════════════════
// CORE 0: CLOUD TASK
// ═══════════════════════════════════════════════════════════════
void TaskCloudCode(void * parameter) {
  for(;;) {
    esp_task_wdt_reset();
    checkSystemHealth();
    checkAndReconnectWiFi();
    checkNTPSync();
    checkFirebaseConnection();

    if (millis() - lastUpdate > 2000) {
      lastUpdate = millis();
      
      xSemaphoreTake(sensorMutex, portMAX_DELAY);
      float cur_v = v, cur_i = i, cur_p = p, cur_e = e, cur_f = f, cur_pf = pf, cur_t = t, cur_h = h;
      xSemaphoreGive(sensorMutex);

      dailyEnergy = cur_e;
      dailyVoltSum += cur_v;
      dailyCurrentSum += cur_i;
      dailyPowerSum += cur_p;
      dailyPFSum += cur_pf;
      dailyFreqSum += cur_f;
      dailySampleCount++;

      hourlyPowerSum += cur_p;
      hourlyVoltSum += cur_v;
      hourlyCurrentSum += cur_i;
      hourlyPFSum += cur_pf;
      hourlyFreqSum += cur_f;
      hourlySampleCount++;

      trackMLFeatures();
      updateHourlyTracking();
      sendToFirebase();

      unsigned long timeSinceUpload = (millis() - lastSuccessfulUpload) / 1000;
      Serial.printf("P:%.0fW | E:%.3fkWh | FB:%s | Fail:%d | Last:%lus | Heap:%d\n", 
                    cur_p, cur_e, firebaseReady ? "OK" : "NO",
                    firebaseFailureCount, timeSinceUpload, ESP.getFreeHeap());
                    
      static unsigned long lastPrefSave = 0;
      if (millis() - lastPrefSave > 60000) {
        pref.putFloat("dE", dailyEnergy);
        pref.putFloat("mE", monthlyEnergyAccumulator);
        lastPrefSave = millis();
      }
    }

    checkBuzzerControlFromDashboard();

    if (millis() - lastRTCCheck > 10000) {
      lastRTCCheck = millis();
      checkAndResetDaily();
    }
    
    vTaskDelay(50 / portTICK_PERIOD_MS);
  }
}

// ═══════════════════════════════════════════════════════════════
// LOOP
// ═══════════════════════════════════════════════════════════════
void loop() {
  vTaskDelete(NULL);
}

