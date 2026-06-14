// ===================================
// PREDICTION.JS - PREDIKSI KONSUMSI ENERGI
// VERSI 3 - DENGAN INTEGRASI AI RECOMMENDATIONS (Gemini 2.5 Flash)
// ===================================

console.log('📊 Prediction.js v3 (AI Integrated) loading...');

// ═══════════════════════════════════════════════
// KONFIGURASI
// ═══════════════════════════════════════════════

// Dari config.js (centralized)
const PREDICTION_DEVICE_ID = SEMS_DEVICE_ID;
const ML_API_URL = SEMS_ML_API_URL;
const TARIF_PREDICTION = { ...SEMS_TARIF_PLN, 'default': SEMS_DEFAULT_TARIF };

// Rata-rata konsumsi berdasarkan daya (VA)
// Disesuaikan dengan output ML model Random Forest v7
const PROFILE_AVERAGES = {
  450: 24,
  900: 24,
  1300: 33,
  2200: 63,
  3500: 97,
  5500: 140,
  'default': 33
};

// Faktor musiman (variasi per bulan)
const MONTH_MULTIPLIERS = {
  '01': 1.1,
  '02': 0.95,
  '03': 0.9,
  '04': 0.95,
  '05': 1.15,
  '06': 1.2,
  '07': 1.0,
  '08': 1.0,
  '09': 0.95,
  '10': 1.0,
  '11': 1.05,
  '12': 1.15
};

// ═══════════════════════════════════════════════
// INISIALISASI
// ═══════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', async function() {
  console.log("🚀 Prediction + AI Script Initialized!");
  
  // Set default month to next month
  const predBulan = document.getElementById('predBulan');
  if (predBulan) {
    const nextMonth = new Date();
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    predBulan.value = nextMonth.toISOString().slice(0, 7);
  }
  
  // Check API status
  await checkAPIStatus();
  
  // Setup predict button
  const btn = document.getElementById('btnPredict');
  if (btn) {
    btn.addEventListener('click', handlePredictionWithAI);
  }
  
  // Setup refresh recommendations button
  const refreshBtn = document.getElementById('refreshRecommendations');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', loadAIRecommendationsFromHistory);
  }
});

// ═══════════════════════════════════════════════
// CHECK API STATUS
// ═══════════════════════════════════════════════

async function checkAPIStatus() {
  const statusEl = document.getElementById('apiStatus');
  if (!statusEl) return;
  
  try {
    const res = await semsApiFetch('/health');
    const data = await res.json();
    
    if (res.ok && data.status === 'healthy') {
      statusEl.textContent = "Online 🟢";
      statusEl.style.color = "#4ade80";
      
      if (data.ai_enabled) {
        statusEl.textContent += " (AI ✓)";
      }
      console.log("✅ ML API Connected. AI Enabled:", data.ai_enabled);
    } else {
      throw new Error("API Not Healthy");
    }
  } catch (err) {
    statusEl.textContent = "Offline 🔴";
    statusEl.style.color = "#ef4444";
    console.error("❌ ML API Offline:", err);
  }
}

// ═══════════════════════════════════════════════
// HANDLE PREDICTION WITH AI (MAIN FUNCTION)
// ═══════════════════════════════════════════════

async function handlePredictionWithAI() {
  const btn = document.getElementById('btnPredict');
  const originalText = btn.innerHTML;
  
  btn.innerHTML = "⏳ Memproses...";
  btn.disabled = true;
  
  const daya = parseInt(document.getElementById('predDaya').value);
  const dateVal = document.getElementById('predBulan').value;

  if (!dateVal) {
    showToast("⚠️ Mohon pilih Bulan Target!", "error");
    btn.innerHTML = originalText;
    btn.disabled = false;
    return;
  }

  const [year, monthNum] = dateVal.split('-');
  const monthNames = ["JAN", "FEB", "MAR", "APR", "MEI", "JUN", "JUL", "AGU", "SEP", "OKT", "NOV", "DES"];
  
  const payload = {
    tarif: "R1MT",
    daya: daya,
    merk_kwh: "ITRON",
    year: parseInt(year),
    month: monthNames[parseInt(monthNum) - 1]
  };

  console.log("📤 Sending prediction request:", payload);

  try {
    // Step 1: Get Prediction from ML API
    const res = await semsApiFetch('/predict', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    const data = await res.json();
    console.log("📥 Prediction response:", data);
    
    if (data.status === 'success') {
      const prediction = data.prediction;
      const tarif = TARIF_PREDICTION[daya] || TARIF_PREDICTION['default'];
      const estimatedCost = prediction * tarif;
      
      // Update UI - Prediction Results
      document.getElementById('predEnergy').textContent = prediction.toFixed(2) + " kWh";
      document.getElementById('predCost').textContent = "Rp " + Math.round(estimatedCost).toLocaleString('id-ID');
      
      const conf = data.confidence || 95.07;
      document.getElementById('predConfidence').textContent = conf.toFixed(1) + "%";
      
      showToast("✅ Prediksi berhasil!", "success");
      
      // Step 2: Get AI Recommendations
      await getAIRecommendations(daya, parseInt(monthNum), prediction, estimatedCost);
      
    } else {
      // Fallback to local prediction if API fails
      console.warn("⚠️ ML API failed, using local prediction");
      await fallbackToLocalPrediction(daya, parseInt(monthNum));
    }
  } catch (e) {
    console.error("❌ ML API Error:", e);
    showToast("⚠️ ML API tidak tersedia, menggunakan prediksi lokal", "info");
    await fallbackToLocalPrediction(daya, parseInt(monthNum));
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

// ═══════════════════════════════════════════════
// FALLBACK TO LOCAL PREDICTION
// ═══════════════════════════════════════════════

async function fallbackToLocalPrediction(daya, month) {
  const prediksiUmum = hitungPrediksiUmum(daya);
  const tarif = TARIF_PREDICTION[daya] || TARIF_PREDICTION['default'];
  const estimatedCost = prediksiUmum * tarif;
  
  // Update UI
  document.getElementById('predEnergy').textContent = prediksiUmum.toFixed(2) + " kWh";
  document.getElementById('predCost').textContent = "Rp " + Math.round(estimatedCost).toLocaleString('id-ID');
  document.getElementById('predConfidence').textContent = "75%";
  
  // Still try to get AI recommendations
  await getAIRecommendations(daya, month, prediksiUmum, estimatedCost);
}

// ═══════════════════════════════════════════════
// GET AI RECOMMENDATIONS (GEMINI 2.5 FLASH)
// ═══════════════════════════════════════════════

async function getAIRecommendations(daya, month, monthlyKwh, estimatedCost) {
  const list = document.getElementById('aiRecommendationList');
  if (!list) return;
  
  // Show loading state
  list.innerHTML = `
    <div class="notification-item" style="display: flex; gap: 15px; align-items: center; padding: 12px; background: #1e293b; border-radius: 8px;">
      <div class="notif-icon" style="font-size:24px;">⏳</div>
      <div>
        <p class="notif-title" style="color: white; font-weight: 600; margin:0;">Menganalisis dengan AI...</p>
        <p class="notif-time" style="color: #94a3b8; margin:0; font-size: 13px;">Gemini 2.5 Flash sedang memproses data Anda</p>
      </div>
    </div>`;
  
  const payload = {
    daya_va: daya,
    month: month,
    monthly_kwh: monthlyKwh,
    estimated_cost: estimatedCost,
    daily_kwh: monthlyKwh / 30
  };
  
  console.log("📤 Requesting AI recommendations:", payload);
  
  try {
    const res = await semsApiFetch('/recommend', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    const data = await res.json();
    console.log("📥 AI Recommendations response:", data);
    
    if (data.status === 'success' && data.recommendations) {
      renderAIRecommendations(data.recommendations, data.source, data.context);
    } else {
      throw new Error(data.message || 'Failed to get recommendations');
    }
  } catch (e) {
    console.error("❌ AI Recommendation Error:", e);
    // Fallback to local recommendations
    renderLocalRecommendations(daya, month, monthlyKwh);
  }
}

// ═══════════════════════════════════════════════
// RENDER AI RECOMMENDATIONS
// ═══════════════════════════════════════════════

function renderAIRecommendations(recommendations, source, context) {
  const list = document.getElementById('aiRecommendationList');
  if (!list) return;
  
  list.innerHTML = '';
  
  // Source badge
  const sourceBadge = source === 'gemini-ai' 
    ? '<span style="background: linear-gradient(135deg, #8b5cf6, #6366f1); padding: 4px 10px; border-radius: 12px; font-size: 11px; color: white; margin-left: 10px;">✨ Gemini AI</span>'
    : '<span style="background: #334155; padding: 4px 10px; border-radius: 12px; font-size: 11px; color: #94a3b8; margin-left: 10px;">📋 Smart Tips</span>';
  
  // Context info
  if (context) {
    const contextHtml = `
      <div style="display: flex; gap: 10px; margin-bottom: 15px; flex-wrap: wrap;">
        <span style="background: #1e293b; padding: 6px 12px; border-radius: 8px; font-size: 12px; color: #60a5fa;">
          ⚡ ${context.daya_va} VA
        </span>
        <span style="background: #1e293b; padding: 6px 12px; border-radius: 8px; font-size: 12px; color: #fbbf24;">
          📅 ${context.month_name}
        </span>
        <span style="background: #1e293b; padding: 6px 12px; border-radius: 8px; font-size: 12px; color: #4ade80;">
          🌤️ ${context.season}
        </span>
        ${sourceBadge}
      </div>`;
    list.innerHTML += contextHtml;
  }
  
  // Render each recommendation
  recommendations.forEach((rec, index) => {
    const delay = index * 100;
    const itemHtml = `
      <div class="notification-item" style="
        display: flex; 
        gap: 15px; 
        align-items: flex-start; 
        padding: 14px; 
        background: #1e293b; 
        border-radius: 10px; 
        margin-bottom: 10px;
        border-left: 3px solid #60a5fa;
        animation: slideIn 0.3s ease-out ${delay}ms both;
      ">
        <div class="notif-icon" style="font-size: 28px; min-width: 40px; text-align: center;">${escapeHtml(rec.icon) || '💡'}</div>
        <div style="flex: 1;">
          <p class="notif-title" style="color: #e2e8f0; font-weight: 600; margin: 0 0 6px 0; font-size: 15px;">${escapeHtml(rec.title)}</p>
          <p class="notif-time" style="color: #94a3b8; margin: 0; font-size: 13px; line-height: 1.5;">${escapeHtml(rec.description)}</p>
        </div>
      </div>`;
    list.innerHTML += itemHtml;
  });
}

// ═══════════════════════════════════════════════
// RENDER LOCAL RECOMMENDATIONS (FALLBACK)
// ═══════════════════════════════════════════════

function renderLocalRecommendations(daya, month, monthlyKwh) {
  const list = document.getElementById('aiRecommendationList');
  if (!list) return;
  
  const recommendations = generateLocalRecommendations(daya, month, monthlyKwh);
  
  list.innerHTML = `
    <div style="display: flex; gap: 10px; margin-bottom: 15px; flex-wrap: wrap;">
      <span style="background: #334155; padding: 4px 10px; border-radius: 12px; font-size: 11px; color: #94a3b8;">📋 Rekomendasi Lokal</span>
    </div>`;
  
  recommendations.forEach((rec, index) => {
    list.innerHTML += `
      <div class="notification-item" style="display: flex; gap: 15px; align-items: flex-start; padding: 14px; background: #1e293b; border-radius: 10px; margin-bottom: 10px; border-left: 3px solid #60a5fa;">
        <div class="notif-icon" style="font-size: 28px; min-width: 40px; text-align: center;">${rec.icon}</div>
        <div style="flex: 1;">
          <p class="notif-title" style="color: #e2e8f0; font-weight: 600; margin: 0 0 6px 0; font-size: 15px;">${rec.title}</p>
          <p class="notif-time" style="color: #94a3b8; margin: 0; font-size: 13px; line-height: 1.5;">${rec.desc}</p>
        </div>
      </div>`;
  });
}

function generateLocalRecommendations(daya, month, prediction) {
  const recs = [];
  const estimatedDaily = prediction / 30;
  const tarif = TARIF_PREDICTION[daya] || 1444.70;
  
  // Analyze prediction
  if (prediction > 150) {
    recs.push({
      icon: "⚠️", 
      title: "Konsumsi Tinggi", 
      desc: `Prediksi ${prediction.toFixed(1)} kWh cukup tinggi untuk daya ${daya}VA. Pertimbangkan untuk mengurangi penggunaan.`
    });
  } else if (prediction > 100) {
    recs.push({
      icon: "📊", 
      title: "Konsumsi Sedang", 
      desc: `Prediksi ${prediction.toFixed(1)} kWh masih dalam batas wajar.`
    });
  } else {
    recs.push({
      icon: "✅", 
      title: "Konsumsi Normal", 
      desc: `Prediksi ${prediction.toFixed(1)} kWh sangat baik untuk daya ${daya}VA.`
    });
  }
  
  // Daily average tip
  recs.push({
    icon: "📅",
    title: "Rata-rata Harian",
    desc: `Target konsumsi: ${estimatedDaily.toFixed(2)} kWh/hari. Monitor harian untuk kontrol lebih baik.`
  });
  
  // Cost saving tip
  if (prediction > 50) {
    const savingPotential = prediction * 0.15;
    const costSaving = savingPotential * tarif;
    recs.push({
      icon: "💰",
      title: "Potensi Hemat",
      desc: `Dengan optimasi, hemat ~${savingPotential.toFixed(1)} kWh = Rp ${Math.round(costSaving).toLocaleString('id-ID')}/bulan.`
    });
  }
  
  // Season-specific
  if ([4, 5, 6].includes(month)) {
    recs.push({
      icon: "❄️",
      title: "Tips Musim Panas",
      desc: "Set AC ke 24-25°C dan gunakan timer. AC adalah kontributor terbesar tagihan listrik."
    });
  } else if ([10, 11, 12, 1].includes(month)) {
    recs.push({
      icon: "💡",
      title: "Tips Musim Hujan",
      desc: "Gunakan lampu LED hemat energi. Cuaca mendung butuh penerangan lebih banyak."
    });
  }
  
  // Daya-specific
  if (daya >= 2200) {
    recs.push({
      icon: "⚡",
      title: "Hindari Beban Bersamaan",
      desc: "Jangan nyalakan AC, water heater, dan setrika bersamaan untuk menghindari MCB trip."
    });
  }
  
  return recs.slice(0, 5);
}

// ═══════════════════════════════════════════════
// LOAD AI RECOMMENDATIONS FROM HISTORY
// ═══════════════════════════════════════════════

async function loadAIRecommendationsFromHistory() {
  const container = document.getElementById('recommendationsList');
  if (!container) return;
  
  container.innerHTML = '<p style="text-align:center; color:#64748b; padding:20px;">⏳ Memuat rekomendasi...</p>';
  
  try {
    // Get last 7 days data
    let totalEnergy = 0;
    let totalPower = 0;
    let dataCount = 0;
    
    const today = new Date();
    // FIXED: Batch query instead of N+1 individual queries
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() - 1);
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() - 7);
    const startStr = startDate.toISOString().split('T')[0];
    const endStr = endDate.toISOString().split('T')[0];
    
    const snapshot = await database.ref(`history/${PREDICTION_DEVICE_ID}/daily`)
      .orderByKey().startAt(startStr).endAt(endStr).once('value');
    
    if (snapshot.exists()) {
      const allData = snapshot.val();
      Object.values(allData).forEach(data => {
        totalEnergy += data.totalEnergy || 0;
        totalPower += data.avgPower || 0;
        dataCount++;
      });
    }
    
    if (dataCount === 0) {
      container.innerHTML = '<p style="text-align:center; color:#64748b; padding:20px;">Belum ada data cukup. Gunakan sistem minimal 7 hari.</p>';
      return;
    }
    
    const avgDailyEnergy = totalEnergy / dataCount;
    const avgPower = totalPower / dataCount;
    const currentMonth = today.getMonth() + 1;
    const daya = parseInt(document.getElementById('predDaya')?.value || 1300);
    const tarif = TARIF_PREDICTION[daya] || 1444.70;
    
    // Request AI recommendations
    const payload = {
      daya_va: daya,
      month: currentMonth,
      monthly_kwh: avgDailyEnergy * 30,
      estimated_cost: avgDailyEnergy * 30 * tarif,
      daily_kwh: avgDailyEnergy
    };
    
    const res = await semsApiFetch('/recommend', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    const data = await res.json();
    
    if (data.status === 'success' && data.recommendations) {
      container.innerHTML = '';
      
      // Stats header
      container.innerHTML = `
        <div style="display: flex; gap: 10px; margin-bottom: 15px; flex-wrap: wrap;">
          <span style="background: #1e293b; padding: 6px 12px; border-radius: 8px; font-size: 12px; color: #60a5fa;">
            📊 Rata-rata: ${avgDailyEnergy.toFixed(2)} kWh/hari
          </span>
          <span style="background: #1e293b; padding: 6px 12px; border-radius: 8px; font-size: 12px; color: #fbbf24;">
            ⚡ Daya: ${avgPower.toFixed(0)}W
          </span>
          <span style="background: #1e293b; padding: 6px 12px; border-radius: 8px; font-size: 12px; color: #4ade80;">
            📅 ${dataCount} hari data
          </span>
          ${data.source === 'gemini-ai' 
            ? '<span style="background: linear-gradient(135deg, #8b5cf6, #6366f1); padding: 4px 10px; border-radius: 12px; font-size: 11px; color: white;">✨ Gemini AI</span>'
            : '<span style="background: #334155; padding: 4px 10px; border-radius: 12px; font-size: 11px; color: #94a3b8;">📋 Smart Tips</span>'
          }
        </div>`;
      
      // Render recommendations
      data.recommendations.forEach((rec, index) => {
        const bgColor = index === 0 ? 'rgba(96,165,250,0.1)' : 
                       index === 1 ? 'rgba(251,191,36,0.1)' : 
                       'rgba(74,222,128,0.1)';
        const borderColor = index === 0 ? '#60a5fa' : 
                           index === 1 ? '#fbbf24' : 
                           '#4ade80';
        
        container.innerHTML += `
          <div style="background:${bgColor}; border-left:3px solid ${borderColor}; border-radius:8px; padding:15px; margin-bottom:12px;">
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
              <span style="font-size:20px;">${rec.icon || '💡'}</span>
              <strong style="color:#e6eef8;">${rec.title}</strong>
            </div>
            <p style="color:#94a3b8; margin:0; font-size:13px; line-height:1.5;">${rec.description}</p>
          </div>`;
      });
      
    } else {
      throw new Error('Failed to get recommendations');
    }
    
  } catch (error) {
    console.error('Error loading recommendations:', error);
    container.innerHTML = '<p style="text-align:center; color:#ef4444; padding:20px;">Gagal memuat rekomendasi</p>';
  }
}

// ═══════════════════════════════════════════════
// FUNGSI PREDIKSI LOKAL (ORIGINAL)
// ═══════════════════════════════════════════════

async function prediksiKonsumsiBerikutnya() {
  try {
    console.log('🔮 Memulai prediksi lokal...');
    
    // Get user daya
    const user = firebase.auth().currentUser;
    let userDaya = 1300;
    
    if (user) {
      try {
        const userSnap = await database.ref(`users/${user.uid}`).once('value');
        const userData = userSnap.val();
        if (userData && userData.daya) {
          userDaya = userData.daya;
        }
      } catch (e) {
        console.warn('Could not fetch user daya, using default');
      }
    }
    
    // Get history
    const riwayat = await ambilRiwayatKonsumsiPrediksi(30);
    
    // Calculate predictions
    const prediksiUmum = hitungPrediksiUmum(userDaya);
    
    let prediksiPersonal = null;
    let trendData = null;
    
    if (riwayat.length >= 3) {
      trendData = analisaTrendPrediksi(riwayat);
      prediksiPersonal = hitungPrediksiPersonal(riwayat, trendData);
    }
    
    const hasilFinal = gabungkanPrediksi(prediksiUmum, prediksiPersonal, riwayat.length);
    
    const tarif = TARIF_PREDICTION[userDaya] || TARIF_PREDICTION['default'];
    const estimasiBiaya = hasilFinal.prediksi * tarif;
    
    return {
      status: 'success',
      prediksi: hasilFinal.prediksi,
      kepercayaan: hasilFinal.kepercayaan,
      estimasiBiaya: estimasiBiaya,
      tarif: tarif,
      daya: userDaya,
      rincian: {
        prediksiUmum: prediksiUmum,
        prediksiPersonal: prediksiPersonal,
        trend: trendData,
        jumlahData: riwayat.length
      },
      penjelasan: generatePenjelasanPrediksi(hasilFinal, userDaya, riwayat)
    };
    
  } catch (error) {
    console.error('❌ Error prediksi:', error);
    return {
      status: 'error',
      pesan: 'Gagal melakukan prediksi: ' + error.message
    };
  }
}

// ═══════════════════════════════════════════════
// FUNGSI HELPER (ORIGINAL)
// ═══════════════════════════════════════════════

async function ambilRiwayatKonsumsiPrediksi(jumlahHari) {
  try {
    const riwayat = [];
    const today = new Date();
    
    for (let i = 1; i <= jumlahHari; i++) {
      const tanggal = new Date(today);
      tanggal.setDate(tanggal.getDate() - i);
      const tanggalStr = tanggal.toISOString().split('T')[0];
      
      try {
        const snapshot = await database.ref(`history/${PREDICTION_DEVICE_ID}/daily/${tanggalStr}`).once('value');
        
        if (snapshot.exists()) {
          const data = snapshot.val();
          riwayat.push({
            tanggal: tanggalStr,
            konsumsi: data.totalEnergy || 0,
            daya: data.avgPower || 0,
            suhu: data.avgTemperature || 0,
            kelembaban: data.avgHumidity || 0
          });
        }
      } catch (e) {
        // Skip individual day errors
      }
    }
    
    console.log(`✓ Prediction: Loaded ${riwayat.length} days of history`);
    return riwayat.reverse();
    
  } catch (error) {
    console.error('Error ambil riwayat:', error);
    return [];
  }
}

function hitungPrediksiUmum(daya) {
  const rataRataBulanan = PROFILE_AVERAGES[daya] || PROFILE_AVERAGES['default'];
  
  const bulanDepan = new Date();
  bulanDepan.setMonth(bulanDepan.getMonth() + 1);
  const bulanStr = String(bulanDepan.getMonth() + 1).padStart(2, '0');
  
  const faktorMusim = MONTH_MULTIPLIERS[bulanStr] || 1.0;
  const prediksiBulanan = rataRataBulanan * faktorMusim;
  
  return Math.round(prediksiBulanan * 10) / 10;
}

function analisaTrendPrediksi(riwayat) {
  if (riwayat.length < 2) return null;
  
  const n = riwayat.length;
  const konsumsi = riwayat.map(r => r.konsumsi);
  
  const rataRata = konsumsi.reduce((a, b) => a + b, 0) / n;
  
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += konsumsi[i];
    sumXY += i * konsumsi[i];
    sumX2 += i * i;
  }
  
  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  
  let klasifikasi = 'stabil';
  if (slope > 0.05) klasifikasi = 'naik';
  else if (slope < -0.05) klasifikasi = 'turun';
  
  return {
    slope: slope,
    rataRata: rataRata,
    klasifikasi: klasifikasi,
    perubahan: slope * n
  };
}

function hitungPrediksiPersonal(riwayat, trendData) {
  if (!trendData || riwayat.length < 3) return null;
  
  const last7 = riwayat.slice(-7);
  const avgLast7 = last7.reduce((sum, r) => sum + r.konsumsi, 0) / last7.length;
  
  const harianDenganTrend = avgLast7 + (trendData.slope * 15);
  const bulanan = Math.max(0, harianDenganTrend * 30);
  
  return Math.round(bulanan * 10) / 10;
}

function gabungkanPrediksi(prediksiUmum, prediksiPersonal, jumlahData) {
  let prediksi, kepercayaan;
  
  if (jumlahData === 0) {
    prediksi = prediksiUmum;
    kepercayaan = 50;
  } else if (jumlahData < 7) {
    prediksi = 0.8 * prediksiUmum + 0.2 * (prediksiPersonal || prediksiUmum);
    kepercayaan = 50 + jumlahData * 3;
  } else if (jumlahData < 14) {
    prediksi = 0.5 * prediksiUmum + 0.5 * prediksiPersonal;
    kepercayaan = 70 + jumlahData;
  } else {
    const bobotPersonal = Math.min(jumlahData / 30, 0.8);
    prediksi = (1 - bobotPersonal) * prediksiUmum + bobotPersonal * prediksiPersonal;
    kepercayaan = Math.min(85 + jumlahData * 0.5, 95);
  }
  
  return {
    prediksi: Math.round(prediksi * 10) / 10,
    kepercayaan: Math.round(kepercayaan)
  };
}

function generatePenjelasanPrediksi(hasil, daya, riwayat) {
  const penjelasan = [];
  
  penjelasan.push(`Berdasarkan profil daya ${daya}VA, prediksi konsumsi bulan depan adalah ${hasil.prediksi} kWh.`);
  
  if (hasil.kepercayaan >= 80) {
    penjelasan.push(`Tingkat kepercayaan: ${hasil.kepercayaan}% (Sangat Tinggi)`);
  } else if (hasil.kepercayaan >= 60) {
    penjelasan.push(`Tingkat kepercayaan: ${hasil.kepercayaan}% (Tinggi)`);
  } else {
    penjelasan.push(`Tingkat kepercayaan: ${hasil.kepercayaan}% (Sedang - Butuh lebih banyak data)`);
  }
  
  if (riwayat.length >= 7) {
    const avgLast7 = riwayat.slice(-7).reduce((sum, r) => sum + r.konsumsi, 0) / 7;
    const monthlyFromAvg = avgLast7 * 30;
    
    if (hasil.prediksi > monthlyFromAvg * 1.1) {
      penjelasan.push(`⚠️ Prediksi lebih tinggi dari pola saat ini.`);
    } else if (hasil.prediksi < monthlyFromAvg * 0.9) {
      penjelasan.push(`✅ Prediksi lebih rendah dari pola saat ini.`);
    }
  }
  
  return penjelasan.join(' ');
}

// ═══════════════════════════════════════════════
// TOAST NOTIFICATION — provided by utils.js
// Fallback if utils.js not loaded
// ═══════════════════════════════════════════════

if (typeof showToast === 'undefined') {
  function showToast(message, type = 'info') {
    const existingToast = document.querySelector('.toast-notification');
    if (existingToast) existingToast.remove();
    
    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type}`;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideIn 0.3s ease-out reverse';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }
}

// ═══════════════════════════════════════════════
// UI FUNCTIONS (ORIGINAL)
// ═══════════════════════════════════════════════

async function tampilkanPrediksiLokal() {
  try {
    const loadingEl = document.getElementById('prediksi-loading');
    const contentEl = document.getElementById('prediksi-content');
    
    if (loadingEl) loadingEl.style.display = 'block';
    if (contentEl) contentEl.style.display = 'none';
    
    const hasil = await prediksiKonsumsiBerikutnya();
    
    if (loadingEl) loadingEl.style.display = 'none';
    
    if (hasil.status === 'success') {
      if (contentEl) contentEl.style.display = 'block';
      
      const nilaiEl = document.getElementById('prediksi-nilai');
      if (nilaiEl) nilaiEl.textContent = hasil.prediksi + ' kWh';
      
      const kepercayaanEl = document.getElementById('prediksi-kepercayaan');
      if (kepercayaanEl) kepercayaanEl.textContent = hasil.kepercayaan + '%';
      
      const progressBar = document.getElementById('kepercayaan-bar');
      if (progressBar) {
        progressBar.style.width = hasil.kepercayaan + '%';
        progressBar.style.backgroundColor = hasil.kepercayaan >= 80 ? '#10b981' : 
                                             hasil.kepercayaan >= 60 ? '#3b82f6' : '#f59e0b';
      }
      
      const umumEl = document.getElementById('prediksi-umum');
      if (umumEl) umumEl.textContent = hasil.rincian.prediksiUmum + ' kWh';
      
      const personalEl = document.getElementById('prediksi-personal');
      if (personalEl) personalEl.textContent = hasil.rincian.prediksiPersonal ? 
                                               hasil.rincian.prediksiPersonal + ' kWh' : 'Belum tersedia';
      
      const dataEl = document.getElementById('jumlah-data');
      if (dataEl) dataEl.textContent = hasil.rincian.jumlahData + ' hari';
      
      if (hasil.rincian.trend) {
        const trend = hasil.rincian.trend;
        let trendIcon = '→';
        let trendText = 'Stabil';
        let trendColor = '#64748b';
        
        if (trend.klasifikasi === 'naik') {
          trendIcon = '↑';
          trendText = 'Naik';
          trendColor = '#ef4444';
        } else if (trend.klasifikasi === 'turun') {
          trendIcon = '↓';
          trendText = 'Turun';
          trendColor = '#10b981';
        }
        
        const iconEl = document.getElementById('trend-icon');
        const textEl = document.getElementById('trend-text');
        if (iconEl) {
          iconEl.textContent = trendIcon;
          iconEl.style.color = trendColor;
        }
        if (textEl) {
          textEl.textContent = trendText;
          textEl.style.color = trendColor;
        }
      }
      
      const penjelasanEl = document.getElementById('prediksi-penjelasan');
      if (penjelasanEl) penjelasanEl.textContent = hasil.penjelasan;
      
      const biayaEl = document.getElementById('biaya-estimasi');
      if (biayaEl) biayaEl.textContent = 'Rp ' + Math.round(hasil.estimasiBiaya).toLocaleString('id-ID');
      
      console.log('✓ Prediksi ditampilkan');
      
    } else {
      if (contentEl) {
        contentEl.innerHTML = `
          <div style="text-align: center; padding: 30px; color: #ef4444;">
            <div style="font-size: 48px; margin-bottom: 10px;">❌</div>
            <p>${hasil.pesan}</p>
          </div>
        `;
        contentEl.style.display = 'block';
      }
    }
    
  } catch (error) {
    console.error('Error tampilkan prediksi:', error);
  }
}

// ═══════════════════════════════════════════════
// EXPORT FUNCTIONS
// ═══════════════════════════════════════════════

window.prediksiKonsumsiBerikutnya = prediksiKonsumsiBerikutnya;
window.tampilkanPrediksiLokal = tampilkanPrediksiLokal;
window.handlePredictionWithAI = handlePredictionWithAI;
window.getAIRecommendations = getAIRecommendations;
window.loadAIRecommendationsFromHistory = loadAIRecommendationsFromHistory;
window.checkAPIStatus = checkAPIStatus;

console.log('✅ Prediction.js v3 (AI Integrated) loaded successfully!');