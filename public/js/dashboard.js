// ===================================
// Dashboard Logic - FIXED VERSION v4
// FIXES:
// 1. Proyeksi bulanan yang akurat (berdasarkan hari tersisa)
// 2. Memory leak prevention (chart destroy)
// 3. Better error handling
// 4. Mobile responsive range selector
// ===================================

let currentUser = null;
let charts = {};
let realtimeListener = null;
let connectionCheckInterval = null;
let lastDataReceived = Date.now();
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 999999;

// Device ID & Tarif dari config.js (centralized)
const DEVICE_ID = SEMS_DEVICE_ID;
const TARIF_PLN_MAP = SEMS_TARIF_PLN;
let currentTarif = SEMS_DEFAULT_TARIF;

// ─── TIME-BASED range (milidetik) ───
let selectedRangeMs = 300000; // Default 5 menit

// ─── FULL chart store ───
const MAX_LOCAL_BUFFER = 720; // 1 jam @ 5 detik

let chartDataStore = {
  energy: { items: [] },
  power:  { items: [] }
};

let lastChartPushTime = 0;
const CHART_PUSH_INTERVAL_MS = 2500;

// ─── Device status tracking ───
let deviceStatuses = { esp32: false, pzem: false, dht: false, rtc: false };

// ===================================
// HELPER FUNCTIONS
// ===================================
function getMidnightToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
}

function timeStringToEpochToday(timeStr) {
  const parts = timeStr.split(':');
  if (parts.length < 3) return Date.now();
  
  const midnightMs = getMidnightToday();
  const hours = parseInt(parts[0]);
  const minutes = parseInt(parts[1]);
  const seconds = parseInt(parts[2]);
  const totalMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
  
  return midnightMs + totalMs;
}

function epochToTimeString(epochMs) {
  const d = new Date(epochMs);
  return String(d.getHours()).padStart(2, '0') + ':' +
         String(d.getMinutes()).padStart(2, '0') + ':' +
         String(d.getSeconds()).padStart(2, '0');
}

function filterByRange(items, rangeMs) {
  const cutoff = Date.now() - rangeMs;
  return items.filter(item => item.ts >= cutoff);
}

// formatRupiah — provided by utils.js (loaded before dashboard.js)
// Fallback in case utils.js load order issue
if (typeof formatRupiah === 'undefined') {
  function formatRupiah(amount) {
    return 'Rp ' + Math.round(amount).toLocaleString('id-ID');
  }
}

// ===================================
// LOAD CHART DATA FROM FIREBASE
// ===================================
async function loadChartDataFromFirebase() {
  try {
    console.log('Loading chart data from Firebase...');

    // Energy
    const energySnap = await database.ref(`realtime/${DEVICE_ID}/chartBuffer/energy`).once('value');
    const energyData = energySnap.val();
    if (energyData) {
      Object.values(energyData).forEach(point => {
        const ts = timeStringToEpochToday(point.time);
        const exists = chartDataStore.energy.items.some(i => i.ts === ts);
        if (!exists) {
          chartDataStore.energy.items.push({ ts, label: point.time, value: point.value });
        }
      });
      chartDataStore.energy.items.sort((a, b) => a.ts - b.ts);
      console.log('✓ Energy chart loaded:', chartDataStore.energy.items.length, 'points');
    }

    // Power
    const powerSnap = await database.ref(`realtime/${DEVICE_ID}/chartBuffer/power`).once('value');
    const powerData = powerSnap.val();
    if (powerData) {
      Object.values(powerData).forEach(point => {
        const ts = timeStringToEpochToday(point.time);
        const exists = chartDataStore.power.items.some(i => i.ts === ts);
        if (!exists) {
          chartDataStore.power.items.push({ ts, label: point.time, value: point.value });
        }
      });
      chartDataStore.power.items.sort((a, b) => a.ts - b.ts);
      console.log('✓ Power chart loaded:', chartDataStore.power.items.length, 'points');
    }

  } catch (error) {
    console.error('Error loading chart from Firebase:', error);
  }
}

// ===================================
// LISTEN TO CHART BUFFER UPDATES
// ===================================
function listenToChartBufferUpdates() {
  console.log('Setting up chart buffer listeners...');

  // Energy
  database.ref(`realtime/${DEVICE_ID}/chartBuffer/energy`).on('value', snapshot => {
    const data = snapshot.val();
    if (!data) return;
    
    Object.values(data).forEach(point => {
      const ts = timeStringToEpochToday(point.time);
      const exists = chartDataStore.energy.items.some(i => Math.abs(i.ts - ts) < 1000);
      if (!exists) {
        chartDataStore.energy.items.push({ ts, label: point.time, value: point.value });
      }
    });
    
    chartDataStore.energy.items.sort((a, b) => a.ts - b.ts);
    trimBuffer('energy');
    refreshChart('energy');
  });

  // Power
  database.ref(`realtime/${DEVICE_ID}/chartBuffer/power`).on('value', snapshot => {
    const data = snapshot.val();
    if (!data) return;
    
    Object.values(data).forEach(point => {
      const ts = timeStringToEpochToday(point.time);
      const exists = chartDataStore.power.items.some(i => Math.abs(i.ts - ts) < 1000);
      if (!exists) {
        chartDataStore.power.items.push({ ts, label: point.time, value: point.value });
      }
    });
    
    chartDataStore.power.items.sort((a, b) => a.ts - b.ts);
    trimBuffer('power');
    refreshChart('power');
  });
}

function trimBuffer(which) {
  const oneHourAgo = Date.now() - 3600000;
  chartDataStore[which].items = chartDataStore[which].items.filter(i => i.ts >= oneHourAgo);
  
  if (chartDataStore[which].items.length > MAX_LOCAL_BUFFER) {
    chartDataStore[which].items = chartDataStore[which].items.slice(-MAX_LOCAL_BUFFER);
  }
}

// ===================================
// REFRESH CHARTS
// ===================================
function refreshChart(which) {
  const chart = charts[which];
  if (!chart) return;
  
  const filtered = filterByRange(chartDataStore[which].items, selectedRangeMs);
  
  chart.data.labels = filtered.map(i => i.label);
  chart.data.datasets[0].data = filtered.map(i => i.value);
  chart.update('none');
}

function refreshBothCharts() {
  refreshChart('energy');
  refreshChart('power');
}

// ===================================
// AUTH CHECK
// ===================================
auth.onAuthStateChanged(async user => {
  if (!user) {
    window.location.href = 'index.html';
    return;
  }

  currentUser = user;
  console.log('✓ User authenticated:', user.email);
  await loadUserData(user.uid);

  document.getElementById('pageLoader').classList.add('hidden');
  document.getElementById('dashboardContainer').style.display = 'flex';

  await loadChartDataFromFirebase();
  initDashboard();
  startSessionTimeout(); // ← Mulai penghitung 1 jam
});

// ===================================
// LOAD USER DATA
// ===================================
async function loadUserData(uid) {
  try {
    const snapshot = await database.ref(`users/${uid}`).once('value');
    const userData = snapshot.val();
    if (userData) {
      document.getElementById('userName').textContent = userData.name || 'User';
      document.getElementById('userMeter').textContent = 'Meter: ' + (userData.customerId || '-');
      
      const initials = (userData.name || 'U').substring(0, 2).toUpperCase();
      document.getElementById('userAvatar').textContent = initials;
      
      // Set tarif: prioritaskan dari Firebase (sudah akurat per daya user)
      if (userData.tarif) {
        currentTarif = userData.tarif;
      } else if (userData.daya && TARIF_PLN_MAP[userData.daya]) {
        currentTarif = TARIF_PLN_MAP[userData.daya];
      }
      // Cache daya untuk modules lain (config.js helper)
      window._semsUserDaya = parseInt(userData.daya) || SEMS_DEFAULT_DAYA;
      window._semsUserTarif = currentTarif;
      console.log(`✓ Tarif aktif: Rp ${currentTarif.toLocaleString('id-ID')}/kWh (Daya: ${userData.daya || '?'} VA)`);
    }
  } catch (error) {
    console.error('Error loading user data:', error);
  }
}

// ===================================
// INIT DASHBOARD
// ===================================
function initDashboard() {
  initRealtimeCharts();
  startRealtimeMonitoring();
  listenToChartBufferUpdates();
  setupTabNavigation();
  setupSidebarToggle();
  setupLogout();
  setupTimeRangeSelector();
  startConnectionCheck();
  console.log('✓ Dashboard initialized');
}

// ===================================
// SESSION TIMEOUT (1 JAM)
// ===================================
function startSessionTimeout() {
  const SESSION_DURATION_MS = 60 * 60 * 1000; // 1 jam
  const WARNING_BEFORE_MS   = 60 * 1000;       // Peringatan 60 detik sebelum logout

  const loginTime = parseInt(sessionStorage.getItem('sems_login_time') || Date.now());
  let warningShown = false;
  let countdownInterval = null;

  // Buat modal peringatan (hanya sekali)
  const modal = document.createElement('div');
  modal.id = 'sessionModal';
  modal.style.cssText = `
    display:none; position:fixed; inset:0; background:rgba(0,0,0,0.7);
    z-index:9999; align-items:center; justify-content:center;
  `;
  modal.innerHTML = `
    <div style="background:#1e293b; border:1px solid #334155; border-radius:16px; padding:32px; max-width:380px; width:90%; text-align:center;">
      <div style="font-size:48px; margin-bottom:12px;">⏰</div>
      <h3 style="color:#f1f5f9; margin:0 0 8px;">Sesi Hampir Berakhir</h3>
      <p style="color:#94a3b8; margin:0 0 20px; font-size:14px;">Anda akan otomatis logout dalam</p>
      <div id="sessionCountdown" style="font-size:48px; font-weight:700; color:#ef4444; margin-bottom:20px;">60</div>
      <p style="color:#64748b; font-size:12px; margin:0 0 24px;">detik</p>
      <button id="sessionExtendBtn" style="background:linear-gradient(135deg,#60a5fa,#3b82f6); color:white; border:none; padding:12px 28px; border-radius:8px; font-size:15px; font-weight:600; cursor:pointer; width:100%;">
        ✅ Saya Masih Di Sini — Lanjutkan
      </button>
    </div>
  `;
  document.body.appendChild(modal);

  document.getElementById('sessionExtendBtn').addEventListener('click', () => {
    // Reset session timer
    sessionStorage.setItem('sems_login_time', Date.now().toString());
    modal.style.display = 'none';
    warningShown = false;
    clearInterval(countdownInterval);
    console.log('✓ Sesi diperpanjang 1 jam');
  });

  // Cek setiap 30 detik
  setInterval(() => {
    const now = Date.now();
    const elapsed = now - parseInt(sessionStorage.getItem('sems_login_time') || loginTime);
    const remaining = SESSION_DURATION_MS - elapsed;

    if (remaining <= 0) {
      // Waktu habis — logout
      clearInterval(countdownInterval);
      sessionStorage.removeItem('sems_login_time');
      auth.signOut().then(() => {
        alert('Sesi Anda telah berakhir. Silakan login kembali.');
        window.location.href = 'index.html';
      });
    } else if (remaining <= WARNING_BEFORE_MS && !warningShown) {
      // Tampilkan peringatan
      warningShown = true;
      modal.style.display = 'flex';
      let countdown = Math.ceil(remaining / 1000);
      document.getElementById('sessionCountdown').textContent = countdown;
      countdownInterval = setInterval(() => {
        countdown--;
        const el = document.getElementById('sessionCountdown');
        if (el) el.textContent = countdown;
        if (countdown <= 0) clearInterval(countdownInterval);
      }, 1000);
    }
  }, 30000);

  console.log('✓ Session timeout aktif (1 jam)');
}

// ===================================
// SETUP TIME RANGE SELECTOR
// ===================================
function setupTimeRangeSelector() {
  const selector = document.getElementById('timeRangeSelector');
  if (!selector) return;
  
  selector.addEventListener('change', function() {
    selectedRangeMs = parseInt(this.value);
    console.log('📊 Range changed to:', selectedRangeMs / 1000, 'seconds');
    refreshBothCharts();
  });
  
  // Fix for mobile: also listen to touch events
  selector.addEventListener('touchend', function() {
    setTimeout(() => {
      selectedRangeMs = parseInt(this.value);
      refreshBothCharts();
    }, 100);
  });
}

// ===================================
// SETUP TAB NAVIGATION
// ===================================
function setupTabNavigation() {
  const menuItems = document.querySelectorAll('.menu-item');
  menuItems.forEach(item => {
    item.addEventListener('click', function(e) {
      e.preventDefault();
      const tab = this.dataset.tab;
      
      menuItems.forEach(mi => mi.classList.remove('active'));
      this.classList.add('active');

      document.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
      
      const tabNames = {
        realtime: 'tabRealtime',
        daily: 'tabDaily',
        monthly: 'tabMonthly',
        prediction: 'tabPrediction'
      };
      
      const targetId = tabNames[tab];
      if (targetId) {
        document.getElementById(targetId).classList.add('active');
      }

      const titles = {
        realtime: { main: 'Real-time Monitoring', sub: 'Monitor konsumsi energi listrik secara real-time' },
        daily: { main: 'Data Harian', sub: 'Lihat riwayat konsumsi energi per hari' },
        monthly: { main: 'Data Bulanan', sub: 'Lihat ringkasan konsumsi energi per bulan' },
        prediction: { main: 'Prediksi & AI', sub: 'Analisis AI untuk estimasi tagihan' }
      };
      
      const t = titles[tab] || titles.realtime;
      document.getElementById('pageTitle').textContent = t.main;
      document.getElementById('pageSubtitle').textContent = t.sub;

      // Close mobile sidebar
      document.getElementById('sidebar').classList.remove('mobile-open');
      document.getElementById('sidebarOverlay').classList.remove('active');
    });
  });
}

// ===================================
// SETUP SIDEBAR TOGGLE
// ===================================
function setupSidebarToggle() {
  const sidebar = document.getElementById('sidebar');
  const toggle = document.getElementById('sidebarToggle');
  const mobile = document.getElementById('mobileMenuBtn');
  const overlay = document.getElementById('sidebarOverlay');

  if (toggle) {
    toggle.addEventListener('click', () => sidebar.classList.toggle('collapsed'));
  }
  if (mobile) {
    mobile.addEventListener('click', () => {
      sidebar.classList.add('mobile-open');
      overlay.classList.add('active');
    });
  }
  if (overlay) {
    overlay.addEventListener('click', () => {
      sidebar.classList.remove('mobile-open');
      overlay.classList.remove('active');
    });
  }
}

// ===================================
// SETUP LOGOUT
// ===================================
function setupLogout() {
  const btn = document.getElementById('logoutBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      auth.signOut().then(() => window.location.href = 'index.html');
    });
  }
}

// ===================================
// CONNECTION CHECK
// ===================================
function startConnectionCheck() {
  connectionCheckInterval = setInterval(() => {
    const timeSinceLastData = Date.now() - lastDataReceived;
    
    if (timeSinceLastData > 60000) {
      console.warn('⚠️ No data for', Math.round(timeSinceLastData/1000), 'seconds');
      updateDeviceStatus('esp32', false);
      
      if (timeSinceLastData > 120000 && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        reconnectAttempts++;
        console.log('🔄 Reconnect attempt #', reconnectAttempts);
        reconnectFirebase();
      }
    }
  }, 15000);
}

function reconnectFirebase() {
  if (realtimeListener) {
    database.ref(`realtime/${DEVICE_ID}`).off('value', realtimeListener);
  }
  setTimeout(startRealtimeMonitoring, 2000);
}

// ===================================
// UPDATE DEVICE STATUS
// ===================================
function updateDeviceStatus(device, online) {
  deviceStatuses[device] = online;
  const statusMap = {
    esp32: 'deviceStatusESP32',
    pzem: 'deviceStatusPZEM',
    dht: 'deviceStatusDHT',
    rtc: 'deviceStatusRTC'
  };
  
  const el = document.getElementById(statusMap[device]);
  if (el) {
    if (online) {
      el.textContent = '● Online';
      el.className = 'status-badge status-online';
    } else {
      el.textContent = '● Offline';
      el.className = 'status-badge status-offline';
    }
  }
  updateSystemNotifications();
}

function updateSystemNotifications() {
  const notifList = document.getElementById('notificationList');
  if (!notifList) return;

  const problems = [];
  if (!deviceStatuses.esp32) problems.push('ESP32 tidak terhubung');
  if (!deviceStatuses.pzem) problems.push('Sensor PZEM tidak merespons');
  if (!deviceStatuses.dht) problems.push('Sensor DHT tidak merespons');
  if (!deviceStatuses.rtc) problems.push('RTC tidak terbaca');

  if (problems.length === 0) {
    notifList.innerHTML = `
      <div class="notification-item">
        <div class="notif-icon">✅</div>
        <div>
          <p class="notif-title">Sistem berjalan normal</p>
          <p class="notif-time">Semua perangkat online</p>
        </div>
      </div>`;
  } else {
    notifList.innerHTML = problems.map(p => `
      <div class="notification-item">
        <div class="notif-icon">⚠️</div>
        <div>
          <p class="notif-title">${escapeHtml(p)}</p>
          <p class="notif-time">Baru saja</p>
        </div>
      </div>`).join('');
  }
}

// ===================================
// INIT CHARTS - WITH DESTROY CHECK
// ===================================
function initRealtimeCharts() {
  // Destroy existing charts to prevent memory leak
  if (charts.energy) {
    charts.energy.destroy();
    charts.energy = null;
  }
  if (charts.power) {
    charts.power.destroy();
    charts.power = null;
  }
  
  const energyFiltered = filterByRange(chartDataStore.energy.items, selectedRangeMs);
  const powerFiltered = filterByRange(chartDataStore.power.items, selectedRangeMs);

  const sharedOptions = (yLabel) => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: { legend: { display: false } },
    scales: {
      y: {
        beginAtZero: true,
        title: { display: true, text: yLabel, color: '#94a3b8' },
        grid: { color: 'rgba(96, 165, 250, 0.1)' },
        ticks: { color: '#94a3b8' }
      },
      x: {
        grid: { color: 'rgba(96, 165, 250, 0.1)' },
        ticks: { color: '#94a3b8', maxTicksLimit: 10, maxRotation: 45, minRotation: 0 }
      }
    }
  });

  // Energy Chart
  const energyCanvas = document.getElementById('energyChart');
  if (energyCanvas) {
    charts.energy = new Chart(energyCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: energyFiltered.map(i => i.label),
        datasets: [{
          label: 'Energi (kWh)',
          data: energyFiltered.map(i => i.value),
          borderColor: '#60a5fa',
          backgroundColor: 'rgba(96, 165, 250, 0.1)',
          borderWidth: 2,
          tension: 0.4,
          fill: true,
          pointRadius: 0
        }]
      },
      options: sharedOptions('kWh')
    });
  }

  // Power Chart
  const powerCanvas = document.getElementById('powerChart');
  if (powerCanvas) {
    charts.power = new Chart(powerCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: powerFiltered.map(i => i.label),
        datasets: [{
          label: 'Daya (W)',
          data: powerFiltered.map(i => i.value),
          borderColor: '#fbbf24',
          backgroundColor: 'rgba(251, 191, 36, 0.1)',
          borderWidth: 2,
          tension: 0.4,
          fill: true,
          pointRadius: 0
        }]
      },
      options: sharedOptions('Watt')
    });
  }

  console.log('✓ Charts initialized');
}

// ===================================
// START REAL-TIME MONITORING
// ===================================
function startRealtimeMonitoring() {
  console.log('🔄 Starting realtime listener...');

  realtimeListener = database.ref(`realtime/${DEVICE_ID}`).on('value', snapshot => {
    const data = snapshot.val();
    lastDataReceived = Date.now();

    if (data) {
      console.log('✓ Data received:', new Date().toLocaleTimeString());
      validateAndUpdateDeviceStatus(data);
      updateRealtimeMetrics(data);
      updateSummary(data);
      pushToCharts(data);
      reconnectAttempts = 0;
    } else {
      console.warn('⚠️ No data from ESP32');
      ['esp32', 'pzem', 'dht', 'rtc'].forEach(d => updateDeviceStatus(d, false));
    }
  }, error => {
    console.error('❌ Listener error:', error);
    ['esp32', 'pzem', 'dht', 'rtc'].forEach(d => updateDeviceStatus(d, false));
    setTimeout(() => reconnectFirebase(), 3000);
  });
}

// ===================================
// PUSH TO CHARTS
// ===================================
function pushToCharts(data) {
  const now = Date.now();
  if (now - lastChartPushTime < CHART_PUSH_INTERVAL_MS) return;
  lastChartPushTime = now;

  const label = epochToTimeString(now);
  const energyVal = data.energy || 0;
  const powerVal = data.power || 0;

  chartDataStore.energy.items.push({ ts: now, label, value: energyVal });
  chartDataStore.power.items.push({ ts: now, label, value: powerVal });

  trimBuffer('energy');
  trimBuffer('power');
  refreshBothCharts();
}

// ===================================
// VALIDATE & UPDATE DEVICE STATUS
// Mengecek timestamp data — jika > 2 menit lalu, ESP32 dianggap OFFLINE
// ===================================
function validateAndUpdateDeviceStatus(data) {
  // Ambil timestamp data dari ESP32 (dalam Unix seconds)
  const dataTimestamp = data.timestamp || 0;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const dataAgeSeconds = nowSeconds - dataTimestamp;

  // Jika data lebih dari 2 menit (120 detik) lalu → semua OFFLINE
  const OFFLINE_THRESHOLD_SECONDS = 120;
  const isDataFresh = dataTimestamp > 0 && dataAgeSeconds < OFFLINE_THRESHOLD_SECONDS;

  if (!isDataFresh) {
    // Data sudah basi — ESP32 kemungkinan offline
    console.warn(`⚠️ Data terakhir ${dataAgeSeconds}s lalu — ESP32 kemungkinan OFFLINE`);
    ['esp32', 'pzem', 'dht', 'rtc'].forEach(d => updateDeviceStatus(d, false));
    return;
  }

  // Data masih segar — cek tiap sensor
  updateDeviceStatus('esp32', true);
  updateDeviceStatus('pzem', (data.voltage || 0) > 0 || (data.current || 0) > 0 || (data.power || 0) > 0);
  updateDeviceStatus('dht', ((data.temperature || 0) > 0 && (data.temperature || 0) < 60) ||
                           ((data.humidity || 0) > 0 && (data.humidity || 0) <= 100));
  updateDeviceStatus('rtc', !!(data.timestamp && data.timestamp > 0));
}


// ===================================
// UPDATE REALTIME METRICS
// ===================================
function updateRealtimeMetrics(data) {
  const safeUpdate = (id, value, suffix = '') => {
    const el = document.getElementById(id);
    if (el) el.textContent = value + suffix;
  };

  safeUpdate('voltageValue', (data.voltage || 0).toFixed(1), ' V');
  safeUpdate('currentValue', (data.current || 0).toFixed(2), ' A');
  safeUpdate('powerValue', (data.power || 0).toFixed(0), ' W');
  safeUpdate('frequencyValue', (data.frequency || 50).toFixed(2), ' Hz');

  // Badges
  const voltage = data.voltage || 0;
  const vBadge = document.getElementById('voltageBadge');
  if (vBadge) {
    if (voltage < 200 || voltage > 240) {
      vBadge.textContent = 'Tidak Stabil';
      vBadge.style.background = '#ef4444';
    } else {
      vBadge.textContent = 'Stabil';
      vBadge.style.background = '#10b981';
    }
  }

  const power = data.power || 0;
  const pBadge = document.getElementById('powerBadge');
  if (pBadge) {
    if (power > 1000) {
      pBadge.textContent = 'Tinggi';
      pBadge.style.background = '#ef4444';
    } else if (power > 500) {
      pBadge.textContent = 'Sedang';
      pBadge.style.background = '#f59e0b';
    } else {
      pBadge.textContent = 'Rendah';
      pBadge.style.background = '#10b981';
    }
  }

  const freq = data.frequency || 50;
  const fBadge = document.getElementById('frequencyBadge');
  if (fBadge) {
    if (freq < 49 || freq > 51) {
      fBadge.textContent = 'Fluktuasi';
      fBadge.style.background = '#f59e0b';
    } else {
      fBadge.textContent = 'Stabil';
      fBadge.style.background = '#10b981';
    }
  }

  // Power Factor
  const pf = (data.powerFactor || 0).toFixed(2);
  ['pfSummary', 'pfDisplay'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = id === 'pfDisplay' ? `PF: ${pf}` : pf;
  });

  // Environment
  safeUpdate('temperature', (data.temperature || 0).toFixed(1), ' °C');
  safeUpdate('humidity', (data.humidity || 0).toFixed(0), ' %');
}

// ===================================
// UPDATE SUMMARY - FIXED PROJECTION!
// ===================================
function updateSummary(data) {
  const energy = data.energy || 0;
  const safeUpdate = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  // Today's data
  safeUpdate('todayEnergy', energy.toFixed(2) + ' kWh');
  safeUpdate('todayCost', formatRupiah(energy * currentTarif));

  // FIXED: Proyeksi bulanan yang akurat
  // Berdasarkan konsumsi hari ini dan hari tersisa dalam bulan
  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = daysInMonth - dayOfMonth;
  
  // Asumsi: konsumsi hari ini akan sama untuk hari-hari berikutnya
  // Proyeksi = energi hari ini + (rata-rata per hari × hari tersisa)
  // Rata-rata per hari = energi hari ini / (jam sekarang / 24)
  const currentHour = now.getHours() + now.getMinutes() / 60;
  const estimatedDailyEnergy = currentHour > 0 ? (energy / currentHour) * 24 : energy;
  
  // Total proyeksi = energi hari ini + (estimasi harian × hari tersisa)
  const monthlyProjection = energy + (estimatedDailyEnergy * daysRemaining);
  
  safeUpdate('monthlyEnergy', monthlyProjection.toFixed(2) + ' kWh');
  safeUpdate('monthlyCost', formatRupiah(monthlyProjection * currentTarif));
}

console.log('✓ Dashboard.js v4 (FIXED) loaded!');