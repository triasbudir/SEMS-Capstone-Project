# Diagram Sistem SEMS — Untuk Laporan TA

## 1. Diagram Blok Arsitektur Sistem

```mermaid
graph TD
    PZEM["PZEM-004T v3.0\nV, I, P, E, PF, Freq"] -->|UART| ESP32
    DHT["DHT22\nSuhu & Kelembaban"] -->|GPIO| ESP32
    RTC["DS3231 RTC\nReal-Time Clock"] -->|I2C| ESP32

    ESP32["ESP32 DevKit v1\nAkuisisi Data + Anomaly Detection\n+ SPIFFS Backup/Restore"] -->|I2C| LCD["LCD I2C 20x4\nLokal Display"]
    ESP32 -->|GPIO| BUZZER["Buzzer\nAlarm Anomali"]
    ESP32 -->|GPIO| LED["LED Indikator\nHijau/Merah"]
    ESP32 -->|WiFi HTTPS| FIREBASE

    FIREBASE["Firebase Realtime Database\nData Real-time + History\n+ User Auth + Alerts"]
    FIREBASE <--> HOSTING["Firebase Hosting\nWeb Dashboard"]
    HOSTING --> USER["User Browser\nMonitoring, Prediksi\nRekomendasi, Export"]
    USER -->|REST API| HEROKU["Heroku - Flask Server\nRandom Forest ML Model"]
    HEROKU -->|API| GEMINI["Google Gemini 2.5 Flash\nAI Recommendation"]

    style PZEM fill:#e3f2fd,stroke:#1565C0,color:#000
    style DHT fill:#e3f2fd,stroke:#1565C0,color:#000
    style RTC fill:#e3f2fd,stroke:#1565C0,color:#000
    style ESP32 fill:#fff3e0,stroke:#E65100,color:#000
    style LCD fill:#fce4ec,stroke:#C62828,color:#000
    style BUZZER fill:#fce4ec,stroke:#C62828,color:#000
    style LED fill:#fce4ec,stroke:#C62828,color:#000
    style FIREBASE fill:#e8f5e9,stroke:#2E7D32,color:#000
    style HOSTING fill:#e8f5e9,stroke:#2E7D32,color:#000
    style USER fill:#f3e5f5,stroke:#7B1FA2,color:#000
    style HEROKU fill:#fff8e1,stroke:#F57F17,color:#000
    style GEMINI fill:#fff8e1,stroke:#F57F17,color:#000
```

---

## 2. Diagram Alir Data

```mermaid
flowchart TD
    PZEM["PZEM-004T + DHT22"] -->|Setiap 2 detik| ESP["ESP32 Processing"]

    ESP -->|Setiap 5 detik| RT["realtime/ESP32_001\nData Real-time"]
    ESP -->|Saat jam berubah| HR["history/.../hourly\nData Per Jam"]
    ESP -->|Saat hari berubah| DY["history/.../daily\nData Per Hari"]
    ESP -->|Saat hari berubah| SP["SPIFFS ESP32\nBackup Lokal"]
    ESP -->|Saat bulan berubah| ML["ml_training/...\n19 ML Features"]

    RT --> D1["Dashboard:\nGrafik Real-time"]
    HR --> D2["Dashboard:\nHistory Harian"]
    DY --> D3["Dashboard:\nRingkasan Bulanan"]
    ML --> D4["Dashboard:\nPrediksi ML + AI"]

    style PZEM fill:#e3f2fd,stroke:#1565C0,color:#000
    style ESP fill:#fff3e0,stroke:#E65100,color:#000
    style RT fill:#e8f5e9,stroke:#2E7D32,color:#000
    style HR fill:#e8f5e9,stroke:#2E7D32,color:#000
    style DY fill:#e8f5e9,stroke:#2E7D32,color:#000
    style SP fill:#fff8e1,stroke:#F57F17,color:#000
    style ML fill:#e8f5e9,stroke:#2E7D32,color:#000
    style D1 fill:#f3e5f5,stroke:#7B1FA2,color:#000
    style D2 fill:#f3e5f5,stroke:#7B1FA2,color:#000
    style D3 fill:#f3e5f5,stroke:#7B1FA2,color:#000
    style D4 fill:#f3e5f5,stroke:#7B1FA2,color:#000
```

---

## 3. Flowchart Firmware ESP32

```mermaid
flowchart TD
    START(["START"]) --> INIT["Inisialisasi\nWatchdog, GPIO, SPIFFS\nRTC, DHT, LCD"]
    INIT --> WIFI{"WiFi OK?"}
    WIFI -->|Ya| NTP["Sync NTP + Init Firebase"]
    WIFI -->|Tidak| LOOP
    NTP --> RESTORE["Restore SPIFFS\nKirim data pending"]
    RESTORE --> LOOP

    LOOP(["LOOP 2 DETIK"]) --> WDT["Feed Watchdog"]
    WDT --> HEALTH{"Sistem Sehat?"}
    HEALTH -->|"Tidak\nHeap < 10KB\nTimeout 5min"| RST(["RESTART"])
    HEALTH -->|Ya| SENSOR["Baca Sensor PZEM + DHT"]

    SENSOR --> ACC["Akumulasi Data\nHarian + Hourly + ML"]
    ACC --> HCHK{"Jam Berubah?"}
    HCHK -->|Ya| HSAVE["Simpan Hourly ke Firebase"]
    HCHK -->|Tidak| SEND
    HSAVE --> SEND

    SEND{"Firebase Ready?"} -->|Ya| UPLOAD["Upload Real-time"]
    SEND -->|Tidak| ANOM
    UPLOAD --> ANOM

    ANOM{"Anomali?"} -->|Ya| ALERT["Buzzer ON + Alert Firebase"]
    ANOM -->|Tidak| DCHK
    ALERT --> DCHK

    DCHK{"Hari Berubah?"} -->|Ya| DSAVE["Simpan Harian\nFirebase + SPIFFS"]
    DCHK -->|Tidak| LCD
    DSAVE --> MCHK{"Bulan Berubah?"}
    MCHK -->|Ya| MSAVE["Simpan 19 ML Features"]
    MCHK -->|Tidak| LCD
    MSAVE --> LCD

    LCD["Update LCD 5 Halaman"] --> LOOP

    style START fill:#4CAF50,color:#fff
    style RST fill:#f44336,color:#fff
    style LOOP fill:#2196F3,color:#fff
    style ALERT fill:#ff9800,color:#fff
```

---

## 4. Pipeline Prediksi ML

```mermaid
flowchart LR
    INPUT["User Input\nDaya VA + Bulan"] --> FE["Feature Engineering\n19 Fitur via Pandas"]
    FE --> RF["Random Forest\n100 Trees\nsklearn v1.6.1"]
    RF --> PRED["Prediksi\nkWh/bulan"]
    RF --> CONF["Confidence %\nVariance Trees"]
    PRED --> COST["Estimasi Biaya\nkWh x Tarif PLN"]
    PRED --> REC["Rekomendasi\nGemini 2.5 Flash"]

    style INPUT fill:#e3f2fd,stroke:#1565C0,color:#000
    style FE fill:#fff8e1,stroke:#F57F17,color:#000
    style RF fill:#e8f5e9,stroke:#2E7D32,color:#000
    style PRED fill:#f3e5f5,stroke:#7B1FA2,color:#000
    style CONF fill:#f3e5f5,stroke:#7B1FA2,color:#000
    style COST fill:#fce4ec,stroke:#C62828,color:#000
    style REC fill:#fce4ec,stroke:#C62828,color:#000
```

---

## 5. Flow Deteksi Anomali

```mermaid
flowchart TD
    READ["Baca Sensor Setiap 2 Detik"] --> CHECK{"Evaluasi Kondisi"}

    CHECK -->|"P > 1500W atau\nV > 240V atau\nV < 200V atau\nI > 10A"| ANOMALY["ANOMALI TERDETEKSI"]
    CHECK -->|Normal| NORMAL["Status Normal"]

    ANOMALY --> BUZ["Buzzer ESP32 ON"]
    ANOMALY --> FBA["Kirim Alert ke Firebase"]
    ANOMALY --> LCDA["Tampil di LCD"]
    FBA --> DASH["Dashboard Banner Merah"]
    DASH --> ACT{"Respon User"}
    ACT -->|Matikan Buzzer| OFF["Buzzer OFF via Firebase"]
    ACT -->|Abaikan| DISMISS["Alert Dismissed"]

    NORMAL -->|"> 30 detik normal"| CLEAR["Auto Clear Alert"]

    style ANOMALY fill:#f44336,color:#fff
    style NORMAL fill:#4CAF50,color:#fff
    style CLEAR fill:#4CAF50,color:#fff
```

---

## 6. Flow SPIFFS Backup dan Restore

```mermaid
flowchart TD
    DAY["Tengah Malam - Hari Berubah"] --> CALC["Hitung Data Harian\nEnergy, Power, Cost"]
    CALC --> SPIFFS["Simpan ke SPIFFS\n/daily_YYYY-MM-DD.json"]
    CALC --> FBCHK{"Firebase OK?"}
    FBCHK -->|Ya| FBUP["Upload ke Firebase"]
    FBCHK -->|Tidak| PENDING["Data Pending di SPIFFS"]

    RECON["Firebase Kembali Online"] --> SCAN["Scan SPIFFS\nCari daily_*.json"]
    SCAN --> FOUND{"Ada File?"}
    FOUND -->|Ya| UPLOAD["Baca + Upload ke Firebase"]
    UPLOAD --> DEL{"Berhasil?"}
    DEL -->|Ya| HAPUS["Hapus File dari SPIFFS"]
    DEL -->|Tidak| RETRY["Coba Lagi Nanti"]
    HAPUS --> FOUND
    FOUND -->|Tidak| DONE["Restore Selesai"]

    style DAY fill:#2196F3,color:#fff
    style RECON fill:#4CAF50,color:#fff
    style PENDING fill:#ff9800,color:#fff
    style DONE fill:#4CAF50,color:#fff
```
