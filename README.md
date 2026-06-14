# ⚡ SEMS — Smart Energy Management System

> Tugas Akhir | Sistem Monitoring dan Manajemen Energi Listrik Berbasis IoT, Machine Learning, dan AI

[![Firebase](https://img.shields.io/badge/Firebase-Hosting%20%26%20Database-orange?logo=firebase)](https://sems-project-capstone.web.app/dashboard.html)
[![ESP32](https://img.shields.io/badge/ESP32-Firmware-blue?logo=espressif)](./public/SEMS_ESP32_Hybrid_Firebase/)
[![Python](https://img.shields.io/badge/Python-Flask%20API-green?logo=python)](./sems-ml-api-v7/)
[![ML](https://img.shields.io/badge/ML-Random%20Forest-purple?logo=scikit-learn)](./sems-ml-api-v7/app.py)

---

## 🌐 Live Demo

**[https://sems-project-capstone.web.app/dashboard.html](https://sems-project-capstone.web.app/dashboard.html)**

---

## 📌 Deskripsi Sistem

SEMS adalah sistem manajemen energi pintar berbasis IoT yang memantau konsumsi listrik secara real-time menggunakan ESP32, sensor PZEM-004T, DHT22, dan RTC DS3231. Data dikirim ke Firebase Realtime Database dan ditampilkan pada web dashboard yang mendukung prediksi konsumsi energi menggunakan Machine Learning (Random Forest) serta rekomendasi AI dari Google Gemini 2.5 Flash.

---

## 🧩 Komponen Sistem

### Hardware
| Komponen | Fungsi |
|---|---|
| ESP32 DevKit v1 | Mikrokontroler utama, akuisisi data, WiFi |
| PZEM-004T v3.0 | Mengukur Tegangan, Arus, Daya, Energi, PF, Frekuensi |
| DHT22 | Mengukur Suhu & Kelembaban ruangan |
| DS3231 RTC | Real-Time Clock untuk timestamp akurat |
| LCD I2C 20×4 | Tampilan lokal data sensor |
| Buzzer | Alarm anomali lokal |
| LED Indikator | Status sistem (Hijau/Merah) |

### Software & Platform
| Teknologi | Peran |
|---|---|
| Firebase Realtime Database | Penyimpanan data real-time & history |
| Firebase Hosting | Hosting web dashboard |
| Flask (Python) + Heroku | Backend ML API |
| Random Forest (sklearn) | Prediksi konsumsi energi bulanan |
| Google Gemini 2.5 Flash | Rekomendasi AI hemat energi |
| SPIFFS ESP32 | Backup data lokal saat offline |

---

## 📁 Struktur Repository

```
SEMS-Capstone-Project/
│
├── public/                             ← Web Dashboard (Firebase Hosting)
│   ├── index.html                      ← Halaman Login
│   ├── dashboard.html                  ← Dashboard Utama
│   ├── css/                            ← Styling
│   │   ├── main.css
│   │   ├── dashboard.css
│   │   └── auth.css
│   ├── js/                             ← Logic Dashboard
│   │   ├── firebase-config.js
│   │   ├── dashboard.js
│   │   ├── history.js
│   │   ├── prediction.js
│   │   ├── Anomaly.js
│   │   ├── Recommendation.js
│   │   └── ...
│   ├── SEMS_ESP32_Hybrid_Firebase/
│   │   └── SEMS_ESP32_Hybrid_Firebase.ino   ← Firmware ESP32 (Mode Online)
│   └── SEMS_ESP32_Offline_DualCore/
│       └── SEMS_ESP32_Offline_DualCore.ino  ← Firmware ESP32 (Mode Offline)
│
├── sems-ml-api-v7/                     ← Backend Flask ML API (Heroku)
│   ├── app.py                          ← REST API Random Forest
│   ├── sems_rf_model_v7.pkl            ← Model ML terlatih
│   ├── sems_scaler_v7.pkl              ← Scaler fitur
│   ├── sems_features_v7.json           ← Daftar 19 fitur ML
│   ├── requirements.txt
│   ├── Procfile
│   └── runtime.txt
│
├── DIAGRAM_SEMS.md                     ← Diagram sistem lengkap (Mermaid)
├── firebase.json                       ← Konfigurasi Firebase
├── database.rules.json                 ← Rules Firebase Realtime Database
└── .firebaserc                         ← Project Firebase
```

---

## 🚀 Cara Menjalankan

### 1. Firmware ESP32
- Buka file `.ino` di Arduino IDE
- Install library: `FirebaseESP32`, `DHT`, `PZEM004Tv30`, `RTClib`, `LiquidCrystal_I2C`
- Isi konfigurasi WiFi dan Firebase di bagian atas sketch
- Upload ke ESP32

### 2. Web Dashboard
```bash
npm install -g firebase-tools
firebase login
firebase deploy
```

### 3. ML API (Heroku)
```bash
cd sems-ml-api-v7
pip install -r requirements.txt
python app.py  # lokal
# atau deploy ke Heroku
heroku create
git push heroku master
```

---

## 📊 Fitur Utama

- ✅ Monitoring real-time: Tegangan, Arus, Daya, Energi, PF, Frekuensi
- ✅ Monitoring suhu & kelembaban ruangan (DHT22)
- ✅ Deteksi anomali otomatis dengan notifikasi buzzer & dashboard
- ✅ History data per jam dan per hari
- ✅ Prediksi konsumsi energi bulanan (Random Forest, 19 fitur)
- ✅ Estimasi biaya listrik berdasarkan tarif PLN
- ✅ Rekomendasi hemat energi berbasis AI (Gemini 2.5 Flash)
- ✅ Export data ke CSV/PDF
- ✅ Backup lokal ke SPIFFS saat offline + auto-restore saat online
- ✅ Watchdog timer untuk stabilitas sistem

---

## 📐 Diagram Sistem

Lihat [`DIAGRAM_SEMS.md`](./DIAGRAM_SEMS.md) untuk diagram lengkap:
- Arsitektur sistem
- Aliran data
- Flowchart firmware ESP32
- Pipeline ML
- Flow deteksi anomali
- Flow SPIFFS backup & restore

---

## 👤 Author

**Trias Budirahardjo**
Tugas Akhir — Smart Energy Management System (SEMS)

---

## 📄 Lisensi

Repository ini dibuat untuk keperluan akademik Tugas Akhir.
