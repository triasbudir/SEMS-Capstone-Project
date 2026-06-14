// ===================================
// RECOMMENDATIONS.JS - REKOMENDASI HEMAT ENERGI
// VERSION v3 - Powered by Gemini 2.5 Flash AI via /recommend endpoint
// ===================================

console.log('💡 Recommendations.js v3 (Gemini AI) loading...');

// ═══════════════════════════════════════════════
// KONFIGURASI
// ═══════════════════════════════════════════════

// Dari config.js (centralized)
const RECOMMENDATION_DEVICE_ID = SEMS_DEVICE_ID;
const ML_API_BASE_URL = SEMS_ML_API_URL;
const TARIF_REKOMENDASI = { ...SEMS_TARIF_PLN, 'default': SEMS_DEFAULT_TARIF };

// ═══════════════════════════════════════════════
// AMBIL KONTEKS DATA DARI FIREBASE
// ═══════════════════════════════════════════════

async function getFirebaseContextData() {
  const user = firebase.auth().currentUser;
  let daya = 1300;
  let totalEnergy = 30;
  let dailyKwh = 1.0;

  // Ambil profil daya user
  if (user) {
    try {
      const userSnap = await database.ref(`users/${user.uid}`).once('value');
      const userData = userSnap.val();
      if (userData && userData.daya) {
        daya = parseInt(userData.daya);
      }
    } catch (e) {
      console.warn('Could not fetch user profile, using default daya');
    }
  }

  // Ambil data 7 hari terakhir dari Firebase untuk konteks konsumsi
  // FIXED: Batch query instead of N+1 individual queries
  try {
    let totalKwh = 0;
    let dataCount = 0;
    const today = new Date();

    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() - 1);
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() - 7);
    const startStr = startDate.toISOString().split('T')[0];
    const endStr = endDate.toISOString().split('T')[0];

    const snap = await database.ref(`history/${RECOMMENDATION_DEVICE_ID}/daily`)
      .orderByKey().startAt(startStr).endAt(endStr).once('value');
    
    if (snap.exists()) {
      const allData = snap.val();
      Object.values(allData).forEach(d => {
        totalKwh += d.totalEnergy || 0;
        dataCount++;
      });
    }

    if (dataCount > 0) {
      dailyKwh = totalKwh / dataCount;
      totalEnergy = dailyKwh * 30;
    }
  } catch (e) {
    console.warn('Could not fetch Firebase history data');
  }

  return { daya, totalEnergy, dailyKwh };
}

// ═══════════════════════════════════════════════
// PANGGIL API GEMINI /recommend
// ═══════════════════════════════════════════════

async function fetchGeminiRecommendations() {
  try {
    const ctx = await getFirebaseContextData();
    const currentMonth = new Date().getMonth() + 1;
    const estimatedCost = ctx.totalEnergy * (TARIF_REKOMENDASI[ctx.daya] || TARIF_REKOMENDASI['default']);

    console.log('🤖 Calling /recommend API...', { daya: ctx.daya, monthly_kwh: ctx.totalEnergy, month: currentMonth });

    const response = await semsApiFetch('/recommend', {
      method: 'POST',
      body: JSON.stringify({
        daya_va: ctx.daya,
        month: currentMonth,
        monthly_kwh: parseFloat(ctx.totalEnergy.toFixed(2)),
        estimated_cost: Math.round(estimatedCost),
        daily_kwh: parseFloat(ctx.dailyKwh.toFixed(3))
      })
    });

    if (!response.ok) throw new Error(`API responded with status ${response.status}`);

    const data = await response.json();

    if (data.status === 'success') {
      console.log(`✓ Recommendations from: ${data.source} (${data.recommendations.length} items)`);
      return { recommendations: data.recommendations, source: data.source, context: data.context || {} };
    } else {
      throw new Error(data.message || 'API error');
    }

  } catch (error) {
    console.error('❌ Error fetching AI recommendations:', error);
    return { recommendations: [], source: 'error', context: {} };
  }
}

// ═══════════════════════════════════════════════
// TAMPILKAN REKOMENDASI DI UI
// ═══════════════════════════════════════════════

async function tampilkanRekomendasi() {
  const container = document.getElementById('rekomendasi-container') ||
                    document.getElementById('recommendationsList');

  if (!container) return;

  // CSS spinner
  if (!document.querySelector('#rec-spinner-style')) {
    const style = document.createElement('style');
    style.id = 'rec-spinner-style';
    style.textContent = '@keyframes spin { to { transform: rotate(360deg); } }';
    document.head.appendChild(style);
  }

  // Loading state
  container.innerHTML = `
    <div style="text-align: center; padding: 30px; color: #94a3b8;">
      <div style="width: 32px; height: 32px; border: 3px solid rgba(96, 165, 250, 0.15); border-top-color: #60a5fa; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 15px;"></div>
      <p>✨ Menghubungi Gemini AI untuk rekomendasi personal...</p>
    </div>
  `;

  try {
    const result = await fetchGeminiRecommendations();
    const { recommendations, source, context } = result;

    container.innerHTML = '';

    // Badge sumber AI
    const isGemini = source === 'gemini-ai';
    const sourceBadge = document.createElement('div');
    sourceBadge.style.cssText = 'margin-bottom: 14px;';
    sourceBadge.innerHTML = isGemini
      ? `<span style="display:inline-flex; align-items:center; gap:6px; background:rgba(96,165,250,0.1); border:1px solid rgba(96,165,250,0.3); padding:4px 12px; border-radius:20px; font-size:11px; color:#60a5fa;">
           🤖 Powered by Gemini 2.5 Flash
           ${context.daya_kategori ? `<span style="color:#475569">· ${context.daya_kategori}${context.month_name ? ' · ' + context.month_name : ''}</span>` : ''}
         </span>`
      : `<span style="display:inline-flex; align-items:center; gap:6px; background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.3); padding:4px 12px; border-radius:20px; font-size:11px; color:#f59e0b;">
           📋 Rekomendasi Berbasis Aturan (Gemini tidak tersedia)
         </span>`;
    container.appendChild(sourceBadge);

    if (recommendations.length === 0) {
      container.innerHTML += `
        <div style="text-align:center; padding:30px; color:#94a3b8;">
          <div style="font-size:40px; margin-bottom:10px;">❌</div>
          <p>Gagal mendapatkan rekomendasi. Coba lagi beberapa saat.</p>
        </div>
      `;
      return;
    }

    const borderColors = ['#ef4444', '#f59e0b', '#3b82f6', '#10b981', '#8b5cf6'];
    const bgColors = ['rgba(239,68,68,0.07)', 'rgba(245,158,11,0.07)', 'rgba(59,130,246,0.07)', 'rgba(16,185,129,0.07)', 'rgba(139,92,246,0.07)'];

    recommendations.forEach((rec, index) => {
      const card = document.createElement('div');
      card.style.cssText = `
        background: ${bgColors[index % bgColors.length]};
        border-left: 4px solid ${borderColors[index % borderColors.length]};
        border-radius: 8px;
        padding: 16px;
        margin-bottom: 12px;
        transition: transform 0.15s ease;
        cursor: default;
      `;
      card.onmouseenter = () => card.style.transform = 'translateX(4px)';
      card.onmouseleave = () => card.style.transform = 'translateX(0)';

      card.innerHTML = `
        <div style="display:flex; align-items:flex-start; gap:12px;">
          <span style="font-size:22px; line-height:1; flex-shrink:0;">${escapeHtml(rec.icon) || '💡'}</span>
          <div style="flex:1;">
            <h4 style="color:#e6eef8; margin:0 0 6px 0; font-size:14px; font-weight:600;">${escapeHtml(rec.title) || 'Rekomendasi'}</h4>
            <p style="color:#94a3b8; margin:0; font-size:13px; line-height:1.6;">${escapeHtml(rec.description) || ''}</p>
          </div>
        </div>
      `;

      container.appendChild(card);
    });

    console.log('✓ AI Recommendations displayed successfully');

  } catch (error) {
    console.error('Error tampilkan rekomendasi:', error);
    container.innerHTML = `
      <div style="text-align:center; padding:30px; color:#ef4444;">
        <div style="font-size:40px; margin-bottom:10px;">❌</div>
        <p>Gagal memuat rekomendasi AI.</p>
        <p style="font-size:12px; color:#64748b; margin-top:8px;">${error.message}</p>
      </div>
    `;
  }
}

// ═══════════════════════════════════════════════
// KOMPATIBILITAS DENGAN KODE LAMA
// ═══════════════════════════════════════════════

class EngineRekomendasi {
  async generateRekomendasi() {
    const result = await fetchGeminiRecommendations();
    return result.recommendations;
  }
}

// ═══════════════════════════════════════════════
// EXPORT
// ═══════════════════════════════════════════════

window.EngineRekomendasi = EngineRekomendasi;
window.tampilkanRekomendasi = tampilkanRekomendasi;
window.fetchGeminiRecommendations = fetchGeminiRecommendations;
window.loadRecommendations = tampilkanRekomendasi; // dipanggil tombol Refresh

console.log('✓ Recommendations.js v3 (Gemini AI) loaded!');