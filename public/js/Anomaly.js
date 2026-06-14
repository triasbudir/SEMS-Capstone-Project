// ═══════════════════════════════════════════════════════════════
// ANOMALY.JS - DETEKSI ANOMALI & ALERT SYSTEM
// FIXED VERSION - Compatible dengan SEMS Dashboard
// Lokasi: dashboard/public/js/anomaly.js
// ═══════════════════════════════════════════════════════════════

console.log('⚠️ Anomaly.js v2 loading...');

// ═══════════════════════════════════════════════════════════════
// KONFIGURASI ANOMALI
// ═══════════════════════════════════════════════════════════════

const ANOMALY_CONFIG = {
  // Z-score thresholds
  Z_SCORE_THRESHOLD: 2.5,  // Lebih dari 2.5 std dev = anomali
  
  // Fixed thresholds (sama dengan ESP32)
  POWER_HIGH: 1500,        // Watt
  VOLTAGE_HIGH: 240,       // Volt
  VOLTAGE_LOW: 200,        // Volt
  CURRENT_HIGH: 10,        // Ampere
  TEMP_HIGH: 40,           // Celsius
  
  // Minimum data points untuk Z-score
  MIN_DATA_POINTS: 7
};

// FIXED: Gunakan SEMS_DEVICE_ID dari config.js (centralized)
// JANGAN deklarasi ulang const DEVICE_ID — konflik dengan dashboard.js
const ANOMALY_INTERNAL_DEVICE_ID = typeof SEMS_DEVICE_ID !== 'undefined' ? SEMS_DEVICE_ID : 'ESP32_001';

// Store untuk anomaly history
let anomalyHistory = [];
const MAX_ANOMALY_HISTORY = 50;

// ═══════════════════════════════════════════════════════════════
// CLASS: ANOMALY DETECTOR - FIXED!
// ═══════════════════════════════════════════════════════════════

class AnomalyDetector {
  
  constructor() {
    this.lastAnomalies = [];
    this.historicalCache = null;
    this.historicalCacheTime = 0;
  }
  
  async detectAnomalies() {
    try {
      console.log('🔍 Detecting anomalies...');
      
      const anomalies = [];
      
      // FIXED: Get current real-time data dengan path yang benar
      const currentData = await this.getCurrentData();
      if (!currentData) {
        console.warn('No current data available');
        return [];
      }
      
      // Get historical data (last 30 days) - with cache
      const historicalData = await this.getHistoricalData(30);
      
      // Method 1: Fixed Threshold Detection
      const fixedAnomalies = this.detectFixedThreshold(currentData);
      anomalies.push(...fixedAnomalies);
      
      // Method 2: Z-Score Detection (if enough historical data)
      if (historicalData.length >= ANOMALY_CONFIG.MIN_DATA_POINTS) {
        const zScoreAnomalies = this.detectZScore(currentData, historicalData);
        anomalies.push(...zScoreAnomalies);
      }
      
      // Method 3: Sudden Spike Detection
      if (historicalData.length >= 2) {
        const spikeAnomalies = this.detectSuddenSpike(currentData, historicalData);
        anomalies.push(...spikeAnomalies);
      }
      
      // Method 4: Pattern Anomaly (unusual usage time)
      const patternAnomalies = this.detectPatternAnomaly(currentData);
      anomalies.push(...patternAnomalies);
      
      // Remove duplicates
      const uniqueAnomalies = this.removeDuplicates(anomalies);
      
      // Save to history
      this.saveToHistory(uniqueAnomalies);
      
      console.log(`✓ Found ${uniqueAnomalies.length} anomalies`);
      return uniqueAnomalies;
      
    } catch (error) {
      console.error('Error detecting anomalies:', error);
      return [];
    }
  }
  
  // ─────────────────────────────────────────────────────────────
  // METHOD 1: FIXED THRESHOLD
  // ─────────────────────────────────────────────────────────────
  
  detectFixedThreshold(data) {
    const anomalies = [];
    
    // Check power
    if (data.power > ANOMALY_CONFIG.POWER_HIGH) {
      anomalies.push({
        type: 'POWER_HIGH',
        severity: 'high',
        metric: 'power',
        value: data.power,
        threshold: ANOMALY_CONFIG.POWER_HIGH,
        message: `Daya sangat tinggi: ${data.power.toFixed(1)}W (batas: ${ANOMALY_CONFIG.POWER_HIGH}W)`,
        suggestion: 'Periksa apakah ada peralatan yang berjalan bersamaan atau ada korsleting.',
        timestamp: Date.now()
      });
    }
    
    // Check voltage high
    if (data.voltage > ANOMALY_CONFIG.VOLTAGE_HIGH) {
      anomalies.push({
        type: 'VOLTAGE_HIGH',
        severity: 'medium',
        metric: 'voltage',
        value: data.voltage,
        threshold: ANOMALY_CONFIG.VOLTAGE_HIGH,
        message: `Tegangan tinggi: ${data.voltage.toFixed(1)}V (batas: ${ANOMALY_CONFIG.VOLTAGE_HIGH}V)`,
        suggestion: 'Hubungi PLN jika tegangan terus tinggi. Gunakan stabilizer untuk peralatan sensitif.',
        timestamp: Date.now()
      });
    }
    
    // Check voltage low
    if (data.voltage > 0 && data.voltage < ANOMALY_CONFIG.VOLTAGE_LOW) {
      anomalies.push({
        type: 'VOLTAGE_LOW',
        severity: 'medium',
        metric: 'voltage',
        value: data.voltage,
        threshold: ANOMALY_CONFIG.VOLTAGE_LOW,
        message: `Tegangan rendah: ${data.voltage.toFixed(1)}V (minimum: ${ANOMALY_CONFIG.VOLTAGE_LOW}V)`,
        suggestion: 'Tegangan rendah dapat merusak peralatan. Pertimbangkan penggunaan stabilizer.',
        timestamp: Date.now()
      });
    }
    
    // Check current
    if (data.current > ANOMALY_CONFIG.CURRENT_HIGH) {
      anomalies.push({
        type: 'CURRENT_HIGH',
        severity: 'high',
        metric: 'current',
        value: data.current,
        threshold: ANOMALY_CONFIG.CURRENT_HIGH,
        message: `Arus tinggi: ${data.current.toFixed(2)}A (batas: ${ANOMALY_CONFIG.CURRENT_HIGH}A)`,
        suggestion: 'Segera kurangi beban listrik untuk mencegah trip MCB atau kebakaran!',
        timestamp: Date.now()
      });
    }
    
    // Check temperature
    if (data.temperature > ANOMALY_CONFIG.TEMP_HIGH) {
      anomalies.push({
        type: 'TEMP_HIGH',
        severity: 'medium',
        metric: 'temperature',
        value: data.temperature,
        threshold: ANOMALY_CONFIG.TEMP_HIGH,
        message: `Suhu ruangan tinggi: ${data.temperature.toFixed(1)}°C`,
        suggestion: 'Suhu tinggi dapat mempengaruhi efisiensi peralatan listrik.',
        timestamp: Date.now()
      });
    }
    
    // Check power factor
    if (data.powerFactor > 0 && data.powerFactor < 0.85) {
      anomalies.push({
        type: 'LOW_POWER_FACTOR',
        severity: 'low',
        metric: 'powerFactor',
        value: data.powerFactor,
        threshold: 0.85,
        message: `Power Factor rendah: ${data.powerFactor.toFixed(2)} (ideal: >0.85)`,
        suggestion: 'Power factor rendah menunjukkan inefisiensi. Pertimbangkan kapasitor bank.',
        timestamp: Date.now()
      });
    }
    
    return anomalies;
  }
  
  // ─────────────────────────────────────────────────────────────
  // METHOD 2: Z-SCORE DETECTION
  // ─────────────────────────────────────────────────────────────
  
  detectZScore(currentData, historicalData) {
    const anomalies = [];
    
    // Check power Z-score
    const powerValues = historicalData.map(d => d.avgPower || 0).filter(p => p > 0);
    if (powerValues.length >= ANOMALY_CONFIG.MIN_DATA_POINTS && currentData.power > 0) {
      const powerZScore = this.calculateZScore(currentData.power, powerValues);
      
      if (Math.abs(powerZScore) > ANOMALY_CONFIG.Z_SCORE_THRESHOLD) {
        const mean = this.calculateMean(powerValues);
        const direction = powerZScore > 0 ? 'lebih tinggi' : 'lebih rendah';
        
        anomalies.push({
          type: 'POWER_STATISTICAL',
          severity: Math.abs(powerZScore) > 3.5 ? 'high' : 'medium',
          metric: 'power',
          value: currentData.power,
          zScore: powerZScore,
          mean: mean,
          message: `Pola penggunaan tidak biasa: ${currentData.power.toFixed(1)}W (${direction} dari rata-rata ${mean.toFixed(1)}W)`,
          suggestion: powerZScore > 0 
            ? 'Periksa apakah ada peralatan baru atau ada yang berjalan tidak semestinya.'
            : 'Penggunaan sangat rendah, pastikan semua peralatan berfungsi normal.',
          timestamp: Date.now()
        });
      }
    }
    
    // Check energy consumption Z-score
    const energyValues = historicalData.map(d => d.totalEnergy || 0).filter(e => e > 0);
    if (energyValues.length >= ANOMALY_CONFIG.MIN_DATA_POINTS) {
      const todayEnergy = currentData.energy || 0;
      const energyZScore = this.calculateZScore(todayEnergy, energyValues);
      
      if (energyZScore > ANOMALY_CONFIG.Z_SCORE_THRESHOLD) {
        const mean = this.calculateMean(energyValues);
        anomalies.push({
          type: 'ENERGY_HIGH',
          severity: 'medium',
          metric: 'energy',
          value: todayEnergy,
          zScore: energyZScore,
          mean: mean,
          message: `Konsumsi energi hari ini tinggi: ${todayEnergy.toFixed(2)}kWh (rata-rata: ${mean.toFixed(2)}kWh)`,
          suggestion: 'Review pola penggunaan listrik Anda hari ini.',
          timestamp: Date.now()
        });
      }
    }
    
    return anomalies;
  }
  
  // ─────────────────────────────────────────────────────────────
  // METHOD 3: SUDDEN SPIKE DETECTION
  // ─────────────────────────────────────────────────────────────
  
  detectSuddenSpike(currentData, historicalData) {
    const anomalies = [];
    
    if (historicalData.length < 2) return anomalies;
    
    // Get recent data
    const recentData = historicalData.slice(-7);
    const powerValues = recentData.map(d => d.avgPower || 0).filter(p => p > 0);
    
    if (powerValues.length < 3) return anomalies;
    
    // Calculate average
    const avgPower = this.calculateMean(powerValues);
    
    // Check if current power is spike
    if (currentData.power > avgPower * 2 && currentData.power > 200) {
      const increase = ((currentData.power / avgPower - 1) * 100).toFixed(0);
      anomalies.push({
        type: 'SUDDEN_SPIKE',
        severity: 'high',
        metric: 'power',
        value: currentData.power,
        previous: avgPower,
        message: `Lonjakan daya mendadak: ${currentData.power.toFixed(1)}W (+${increase}% dari rata-rata ${avgPower.toFixed(1)}W)`,
        suggestion: 'Periksa apakah ada peralatan berdaya tinggi yang baru dinyalakan.',
        timestamp: Date.now()
      });
    }
    
    return anomalies;
  }
  
  // ─────────────────────────────────────────────────────────────
  // METHOD 4: PATTERN ANOMALY (Unusual Usage Time)
  // ─────────────────────────────────────────────────────────────
  
  detectPatternAnomaly(currentData) {
    const anomalies = [];
    
    const hour = new Date().getHours();
    
    // High power usage at night (00:00 - 05:00)
    if (hour >= 0 && hour < 5 && currentData.power > 500) {
      anomalies.push({
        type: 'UNUSUAL_NIGHT_USAGE',
        severity: 'low',
        metric: 'power',
        value: currentData.power,
        message: `Penggunaan listrik tinggi di malam hari (${hour}:00): ${currentData.power.toFixed(1)}W`,
        suggestion: 'Pastikan tidak ada peralatan yang lupa dimatikan.',
        timestamp: Date.now()
      });
    }
    
    return anomalies;
  }
  
  // ─────────────────────────────────────────────────────────────
  // DATA FETCHING - FIXED PATHS!
  // ─────────────────────────────────────────────────────────────
  
  async getCurrentData() {
    try {
      // FIXED: Path sesuai dengan ESP32
      const snapshot = await database.ref(`realtime/${ANOMALY_INTERNAL_DEVICE_ID}`).once('value');
      if (snapshot.exists()) {
        return snapshot.val();
      }
      return null;
    } catch (error) {
      console.error('Error getting current data:', error);
      return null;
    }
  }
  
  async getHistoricalData(days) {
    try {
      // Use cache if available and recent (5 minutes)
      if (this.historicalCache && (Date.now() - this.historicalCacheTime) < 300000) {
        return this.historicalCache;
      }
      
      const data = [];
      const today = new Date();
      
      // FIXED: Path sesuai dengan ESP32
      const snapshot = await database.ref(`history/${ANOMALY_INTERNAL_DEVICE_ID}/daily`).once('value');
      
      if (snapshot.exists()) {
        const allDaily = snapshot.val();
        
        // Get last N days
        for (let i = 1; i <= days; i++) {
          const date = new Date(today);
          date.setDate(date.getDate() - i);
          const dateStr = date.toISOString().split('T')[0];
          
          if (allDaily[dateStr]) {
            data.push({
              date: dateStr,
              avgPower: allDaily[dateStr].avgPower || 0,
              avgVoltage: allDaily[dateStr].avgVoltage || 0,
              avgCurrent: allDaily[dateStr].avgCurrent || 0,
              totalEnergy: allDaily[dateStr].totalEnergy || 0,
              avgTemperature: allDaily[dateStr].avgTemperature || 0
            });
          }
        }
      }
      
      // Cache the result
      this.historicalCache = data;
      this.historicalCacheTime = Date.now();
      
      return data;
    } catch (error) {
      console.error('Error getting historical data:', error);
      return [];
    }
  }
  
  // ─────────────────────────────────────────────────────────────
  // HELPER FUNCTIONS
  // ─────────────────────────────────────────────────────────────
  
  calculateZScore(value, dataset) {
    const mean = this.calculateMean(dataset);
    const stdDev = this.calculateStdDev(dataset, mean);
    
    if (stdDev === 0) return 0;
    return (value - mean) / stdDev;
  }
  
  calculateMean(values) {
    if (values.length === 0) return 0;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }
  
  calculateStdDev(values, mean) {
    if (values.length === 0) return 0;
    
    if (mean === undefined) {
      mean = this.calculateMean(values);
    }
    
    const squaredDiffs = values.map(v => Math.pow(v - mean, 2));
    const variance = squaredDiffs.reduce((a, b) => a + b, 0) / values.length;
    return Math.sqrt(variance);
  }
  
  removeDuplicates(anomalies) {
    const seen = new Set();
    return anomalies.filter(a => {
      const key = `${a.type}_${a.metric}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  
  saveToHistory(anomalies) {
    anomalies.forEach(a => {
      anomalyHistory.unshift(a);
    });
    
    // Keep only last N
    if (anomalyHistory.length > MAX_ANOMALY_HISTORY) {
      anomalyHistory = anomalyHistory.slice(0, MAX_ANOMALY_HISTORY);
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// GLOBAL INSTANCE
// ═══════════════════════════════════════════════════════════════

const anomalyDetector = new AnomalyDetector();

// ═══════════════════════════════════════════════════════════════
// UI FUNCTIONS
// ═══════════════════════════════════════════════════════════════

async function displayAnomalies() {
  try {
    const anomalies = await anomalyDetector.detectAnomalies();
    
    // Update anomaly section in Riwayat Anomali
    updateAnomalyList(anomalies);
    
    // Show notification for high severity
    const highSeverity = anomalies.filter(a => a.severity === 'high');
    if (highSeverity.length > 0) {
      showAnomalyNotification(highSeverity[0]);
    }
    
    return anomalies;
    
  } catch (error) {
    console.error('Error displaying anomalies:', error);
    return [];
  }
}

function updateAnomalyList(anomalies) {
  // Find the anomaly history container
  const container = document.querySelector('.anomaly-history') || 
                    document.getElementById('anomalyHistoryList');
  
  if (!container) {
    console.log('Anomaly container not found, skipping UI update');
    return;
  }
  
  // Clear container
  container.innerHTML = '';
  
  if (anomalies.length === 0) {
    container.innerHTML = `
      <div class="anomaly-empty" style="
        text-align: center;
        padding: 30px;
        color: #94a3b8;
      ">
        <div style="font-size: 48px; margin-bottom: 10px;">✅</div>
        <p>Belum ada anomali terdeteksi</p>
        <p style="font-size: 12px;">Semua parameter dalam kondisi normal</p>
      </div>
    `;
    return;
  }
  
  // Display anomalies
  anomalies.forEach(anomaly => {
    const item = document.createElement('div');
    item.className = 'anomaly-item';
    item.style.cssText = `
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 12px;
      margin-bottom: 8px;
      background: ${getSeverityBg(anomaly.severity)};
      border-radius: 8px;
      border-left: 3px solid ${getSeverityColor(anomaly.severity)};
    `;
    
    const icon = getSeverityIcon(anomaly.severity);
    const time = new Date(anomaly.timestamp).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit'
    });
    
    item.innerHTML = `
      <div style="font-size: 20px;">${icon}</div>
      <div style="flex: 1;">
        <div style="
          font-weight: 600;
          color: ${getSeverityColor(anomaly.severity)};
          margin-bottom: 4px;
        ">${anomaly.type.replace(/_/g, ' ')}</div>
        <div style="color: #e6eef8; font-size: 13px; margin-bottom: 4px;">
          ${anomaly.message}
        </div>
        ${anomaly.suggestion ? `
          <div style="color: #94a3b8; font-size: 12px; font-style: italic;">
            💡 ${anomaly.suggestion}
          </div>
        ` : ''}
        <div style="color: #64748b; font-size: 11px; margin-top: 6px;">
          ${time}
        </div>
      </div>
    `;
    
    container.appendChild(item);
  });
}

function getSeverityIcon(severity) {
  switch (severity) {
    case 'high': return '🚨';
    case 'medium': return '⚠️';
    case 'low': return 'ℹ️';
    default: return '📌';
  }
}

function getSeverityColor(severity) {
  switch (severity) {
    case 'high': return '#ef4444';
    case 'medium': return '#f59e0b';
    case 'low': return '#3b82f6';
    default: return '#94a3b8';
  }
}

function getSeverityBg(severity) {
  switch (severity) {
    case 'high': return 'rgba(239, 68, 68, 0.1)';
    case 'medium': return 'rgba(245, 158, 11, 0.1)';
    case 'low': return 'rgba(59, 130, 246, 0.1)';
    default: return 'rgba(148, 163, 184, 0.1)';
  }
}

function showAnomalyNotification(anomaly) {
  // Check if browser supports notifications
  if (!('Notification' in window)) {
    console.log('Browser does not support notifications');
    return;
  }
  
  // Request permission if needed
  if (Notification.permission === 'granted') {
    new Notification('⚠️ SEMS Anomaly Alert', {
      body: anomaly.message,
      icon: '/img/sems-logo.png',
      tag: 'anomaly-alert'
    });
  } else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        new Notification('⚠️ SEMS Anomaly Alert', {
          body: anomaly.message,
          icon: '/img/sems-logo.png',
          tag: 'anomaly-alert'
        });
      }
    });
  }
  
  // Also show in-app toast
  showToast(anomaly.message, 'error');
}

// showToast — provided by utils.js (loaded before Anomaly.js)
// Fallback if utils.js not loaded
if (typeof showToast === 'undefined') {
  function showToast(message, type = 'info') {
    const existingToast = document.querySelector('.anomaly-toast');
    if (existingToast) existingToast.remove();
    
    const toast = document.createElement('div');
    toast.className = 'anomaly-toast';
    toast.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 16px 24px;
      background: ${type === 'error' ? '#ef4444' : '#3b82f6'};
      color: white;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      z-index: 10000;
      animation: slideIn 0.3s ease-out;
      max-width: 350px;
    `;
    
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    // Auto remove after 5 seconds
    setTimeout(() => {
      toast.style.animation = 'slideIn 0.3s ease-out reverse';
      setTimeout(() => toast.remove(), 300);
    }, 5000);
  }
}

// ═══════════════════════════════════════════════════════════════
// AUTO-REFRESH ANOMALY DETECTION
// ═══════════════════════════════════════════════════════════════

let anomalyCheckInterval = null;

function startAnomalyMonitoring() {
  console.log('🔍 Starting anomaly monitoring...');
  
  // Initial check after 2 seconds (wait for Firebase to connect)
  setTimeout(() => {
    displayAnomalies();
  }, 2000);
  
  // Check every 60 seconds (to reduce load)
  anomalyCheckInterval = setInterval(() => {
    displayAnomalies();
  }, 60000);
}

function stopAnomalyMonitoring() {
  if (anomalyCheckInterval) {
    clearInterval(anomalyCheckInterval);
    anomalyCheckInterval = null;
    console.log('Anomaly monitoring stopped');
  }
}

// ═══════════════════════════════════════════════════════════════
// EXPORT FOR MANUAL TRIGGER
// ═══════════════════════════════════════════════════════════════

window.AnomalyDetector = AnomalyDetector;
window.displayAnomalies = displayAnomalies;
window.getAnomalyHistory = () => anomalyHistory;

// ═══════════════════════════════════════════════════════════════
// AUTO-START WHEN AUTH READY
// ═══════════════════════════════════════════════════════════════

// Check if Firebase auth is available
if (typeof auth !== 'undefined') {
  auth.onAuthStateChanged((user) => {
    if (user) {
      console.log('✓ User authenticated, starting anomaly monitoring...');
      startAnomalyMonitoring();
    } else {
      stopAnomalyMonitoring();
    }
  });
} else {
  // If no auth, start monitoring anyway after page load
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(startAnomalyMonitoring, 3000);
  });
}

console.log('✓ Anomaly.js v2 loaded successfully!');