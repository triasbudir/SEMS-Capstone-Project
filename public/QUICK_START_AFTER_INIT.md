# 🚀 QUICK START - Setelah Firebase Init

## ✅ Anda Sudah Sampai Sini!

```
✓ Firebase CLI installed
✓ Firebase login success
✓ Firebase init complete
✓ Project: sems-project-capstone
✓ Hosting configured
```

---

## 📁 LANGKAH SELANJUTNYA (15 Menit)

### Step 1: Download Semua File Dashboard

Saya sudah buatkan semua file yang dibutuhkan! 

**File yang sudah saya buat:**
```
index.html           ✓ Login/Register page
dashboard.html       ✓ Main dashboard
css/main.css         ✓ Global styles  
css/auth.css         ✓ Auth page styles
js/firebase-config.js ✓ Firebase setup (PERLU EDIT!)
js/auth.js           ✓ Authentication logic
js/dashboard.js      ✓ Dashboard logic
js/utils.js          ✓ Helper functions
```

**Tinggal copy paste ke folder `public/` Anda!**

---

### Step 2: Edit `firebase-config.js`

Buka file: `public/js/firebase-config.js`

Ganti bagian ini dengan config dari Firebase Console Anda:

```javascript
// js/firebase-config.js

// ⚠️ GANTI INI DENGAN CONFIG ANDA!
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",                    // ← Ganti
  authDomain: "YOUR_PROJECT.firebaseapp.com", // ← Ganti
  databaseURL: "https://YOUR_PROJECT-default-rtdb.asia-southeast1.firebasedatabase.app", // ← Ganti
  projectId: "YOUR_PROJECT",                 // ← Ganti
  storageBucket: "YOUR_PROJECT.appspot.com", // ← Ganti
  messagingSenderId: "123456789",            // ← Ganti
  appId: "1:123:web:abc"                     // ← Ganti
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const database = firebase.database();
```

**Cara dapat config:**
1. Buka https://console.firebase.google.com
2. Pilih project: **sems-project-capstone**
3. Klik ⚙️ → Project settings
4. Scroll ke "Your apps" → Klik icon **</>** (Web)
5. Register app jika belum
6. Copy firebaseConfig
7. Paste di file ini

---

### Step 3: Enable Firebase Authentication

Firebase Authentication perlu diaktifkan di console:

1. Firebase Console → **Authentication**
2. Klik **Get started**
3. Tab **Sign-in method**
4. Klik **Email/Password**
5. Toggle **Enable** → ON
6. Klik **Save**

✅ Done! Sekarang login/register bisa berfungsi!

---

### Step 4: Enable Firebase Realtime Database

Database untuk menyimpan data sensor:

1. Firebase Console → **Realtime Database**
2. Klik **Create Database**
3. Location: **asia-southeast1** (Singapore - terdekat)
4. Security rules: **Start in test mode** (untuk development)
5. Klik **Enable**

✅ Database siap!

---

### Step 5: Test Locally

Jalankan server lokal:

```bash
# Di folder dashboard/
firebase serve
```

Output:
```
✔  hosting: Local server: http://localhost:5000
```

Buka browser → `http://localhost:5000`

**Cek:**
- ✅ Halaman login muncul?
- ✅ Bisa register akun baru?
- ✅ Setelah login, redirect ke dashboard?
- ✅ Dashboard tampil (walau data masih kosong)?

---

### Step 6: Deploy Online!

Jika sudah OK di local, deploy ke internet:

```bash
firebase deploy
```

Output:
```
✔  Deploy complete!

Hosting URL: https://sems-project-capstone.web.app
```

**🎉 Dashboard online!**

Share link: `https://sems-project-capstone.web.app`

---

## 📋 CHECKLIST

Pastikan semua sudah dikerjakan:

```
☐ Copy semua file HTML, CSS, JS ke folder public/
☐ Edit firebase-config.js dengan API key Anda
☐ Enable Authentication di Firebase Console
☐ Enable Realtime Database di Firebase Console
☐ Test di localhost (firebase serve)
☐ Register akun test
☐ Login berhasil & redirect ke dashboard
☐ Deploy online (firebase deploy)
☐ Test di HP & laptop
```

---

## 🐛 TROUBLESHOOTING

### Error: "Firebase is not defined"
```
Penyebab: Firebase SDK belum load
Fix: Cek koneksi internet, Firebase SDK load dari CDN
```

### Error: "Permission denied"
```
Penyebab: Database rules terlalu strict
Fix: Set database rules ke test mode:
{
  "rules": {
    ".read": true,
    ".write": "auth != null"
  }
}
```

### Error: "Auth domain not whitelisted"
```
Penyebab: Domain belum ter-whitelist
Fix: Firebase Console → Authentication → Settings → 
      Authorized domains → Add localhost & your domain
```

### Login/Register tidak berfungsi
```
Penyebab: Email/Password auth belum di-enable
Fix: Firebase Console → Authentication → 
      Sign-in method → Enable Email/Password
```

---

## 📂 STRUKTUR AKHIR

Setelah semua file di-copy, struktur folder Anda:

```
dashboard/
  ├── public/
  │   ├── index.html
  │   ├── dashboard.html
  │   ├── css/
  │   │   ├── main.css
  │   │   └── auth.css
  │   └── js/
  │       ├── firebase-config.js  ← EDIT INI!
  │       ├── auth.js
  │       ├── dashboard.js
  │       └── utils.js
  ├── firebase.json
  ├── .firebaserc
  └── .gitignore
```

---

## ⏭️ NEXT STEPS

Setelah dashboard online:

1. **Test Firebase Authentication**
   - Register akun baru
   - Login dengan akun tersebut
   - Logout

2. **Setup ESP32**
   - Code ESP32 untuk kirim data ke Firebase
   - Test data masuk ke Realtime Database

3. **Test Real-time Sync**
   - ESP32 kirim data
   - Dashboard auto-update

4. **Dokumentasi**
   - Screenshot untuk laporan TA
   - Video demo
   - User manual

---

## 🎯 DEMO FLOW UNTUK DOSEN

```
1. Buka website: https://sems-project-capstone.web.app
2. Register akun baru (show email verification jika ada)
3. Login dengan akun tersebut
4. Dashboard muncul (walau data masih 0)
5. Nyalakan ESP32
6. Data sensor muncul real-time di dashboard
7. Matikan ESP32
8. Data terakhir tetap tersimpan
9. Nyalakan lagi → Data update lagi
10. Logout → Kembali ke login page
```

**Impressive!** 🎉

---

## 🆘 BUTUH BANTUAN?

Jika stuck di tahap mana pun:

1. Screenshot error
2. Check Firebase Console (error messages)
3. Check browser console (F12 → Console tab)
4. Tanya saya dengan detail errornya!

---

**Dashboard web sudah 80% selesai!**
**Tinggal integrate ESP32 dan testing!** 🚀

Lanjut?
