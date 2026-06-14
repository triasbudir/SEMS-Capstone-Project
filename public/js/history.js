// ===================================
// History Data Handler - VERSION 7
// 
// PERBAIKAN:
// 1. Section "Rata-rata Parameter" TETAP ADA (Tegangan, Arus, PF, Frekuensi)
// 2. HAPUS Daya dari section tersebut (karena sudah ada di summary cards)
// 3. FIX kalkulasi energy - prioritaskan daily jika hourly incomplete
// 4. FIX rata-rata 0 - gunakan data dari daily record
// ===================================

console.log('📊 History.js v7 loading...');

let dailyHourlyChart = null;
let monthlyChart = null;

// ===================================
// DAILY HISTORY
// ===================================

document.getElementById('dailyDatePicker').valueAsDate = new Date();
document.getElementById('loadDailyBtn').addEventListener('click', loadDailyData);

async function loadDailyData() {
  const dateInput = document.getElementById('dailyDatePicker').value;
  
  if (!dateInput) {
    alert('Pilih tanggal terlebih dahulu!');
    return;
  }
  
  console.log('Loading daily data for:', dateInput);
  
  try {
    const deviceId = 'ESP32_001';
    const snapshot = await database.ref(`history/${deviceId}/daily/${dateInput}`).once('value');
    const data = snapshot.val();
    
    if (data) {
      console.log('Daily data received:', data);
      displayDailyData(data, dateInput);
    } else {
      showDailyEmptyState();
      alert('Data untuk tanggal tersebut tidak ditemukan!');
    }
  } catch (error) {
    console.error('Error loading daily data:', error);
    alert('Gagal memuat data!');
  }
}

async function displayDailyData(data, date) {
  document.getElementById('dailyEmptyState').style.display = 'none';
  document.getElementById('dailySummary').style.display = 'block';
  
  // Ambil hourly data
  const deviceId = 'ESP32_001';
  const hourlySnapshot = await database.ref(`history/${deviceId}/hourly/${date}`).once('value');
  const hourlyData = hourlySnapshot.val();
  
  // Kalkulasi akurat
  const result = calculateAccurateMetrics(data, hourlyData);
  
  console.log('Final calculation result:', result);
  
  // ===================================
  // UPDATE SUMMARY CARDS (ATAS)
  // ===================================
  document.getElementById('dailyTotalEnergy').textContent = result.totalEnergy.toFixed(2) + ' kWh';
  document.getElementById('dailyTotalCost').textContent = formatRupiah(result.totalEnergy * getTarif());
  document.getElementById('dailyAvgPower').textContent = result.avgPower.toFixed(0) + ' W';
  
  // Peak hour
  const peakHour = findPeakHour(hourlyData);
  document.getElementById('dailyPeakHour').textContent = peakHour;
  
  // ===================================
  // SECTION RATA-RATA PARAMETER (Tegangan, Arus, PF, Frekuensi)
  // TANPA DAYA karena sudah ada di atas
  // ===================================
  displayDailyAverages(result.averages);
  
  // Load chart
  loadDailyHourlyChart(date, hourlyData, result);
}

// ===================================
// KALKULASI AKURAT
// ===================================
function calculateAccurateMetrics(dailyData, hourlyData) {
  const result = {
    totalEnergy: 0,
    avgPower: 0,
    method: 'unknown',
    hourlyEnergies: [],
    averages: {
      voltage: 0,
      current: 0,
      powerFactor: 0,
      frequency: 0
    }
  };
  
  // ═══════════════════════════════════════════════════════════
  // STEP 1: Ambil rata-rata dari DAILY RECORD (paling akurat)
  // ═══════════════════════════════════════════════════════════
  result.averages.voltage = parseFloat(dailyData.avgVoltage) || 0;
  result.averages.current = parseFloat(dailyData.avgCurrent) || 0;
  result.averages.powerFactor = parseFloat(dailyData.avgPowerFactor) || parseFloat(dailyData.avgPF) || 0;
  result.averages.frequency = parseFloat(dailyData.avgFrequency) || 0;
  result.avgPower = parseFloat(dailyData.avgPower) || 0;
  
  console.log('Averages from daily record:', result.averages);
  
  // ═══════════════════════════════════════════════════════════
  // STEP 2: Tentukan Total Energy
  // ═══════════════════════════════════════════════════════════
  
  const dailyTotalEnergy = parseFloat(dailyData.totalEnergy) || 0;
  
  let hourlyEnergySum = 0;
  let powerBasedEnergy = 0;
  let hoursWithValidEnergy = 0;
  let hoursWithPower = 0;
  
  if (hourlyData) {
    Object.keys(hourlyData).forEach(hour => {
      const hourData = hourlyData[hour];
      const energy = parseFloat(hourData.totalEnergy) || 0;
      const power = parseFloat(hourData.avgPower) || 0;
      
      if (energy > 0 && energy < 10) {
        hourlyEnergySum += energy;
        hoursWithValidEnergy++;
      }
      
      if (power > 0) {
        powerBasedEnergy += power / 1000;
        hoursWithPower++;
      }
    });
  }
  
  console.log('Energy analysis:', {
    dailyTotalEnergy: dailyTotalEnergy.toFixed(4),
    hourlyEnergySum: hourlyEnergySum.toFixed(4),
    hoursWithValidEnergy,
    powerBasedEnergy: powerBasedEnergy.toFixed(4),
    hoursWithPower
  });
  
  // ═══════════════════════════════════════════════════════════
  // PILIH SUMBER ENERGI TERBAIK
  // ═══════════════════════════════════════════════════════════
  
  if (dailyTotalEnergy > 0.001 && dailyTotalEnergy < 100) {
    // Jika hourly tidak lengkap (< 5 jam atau < 50% dari daily), gunakan daily
    if (hoursWithValidEnergy < 5 || hourlyEnergySum < dailyTotalEnergy * 0.5) {
      result.totalEnergy = dailyTotalEnergy;
      result.method = 'daily_total';
      console.log('Using daily_total (hourly incomplete)');
    } else {
      result.totalEnergy = hourlyEnergySum;
      result.method = 'hourly_sum';
      console.log('Using hourly_sum (data complete)');
    }
  } else if (hourlyEnergySum > 0.001) {
    result.totalEnergy = hourlyEnergySum;
    result.method = 'hourly_sum';
  } else if (powerBasedEnergy > 0.001) {
    result.totalEnergy = powerBasedEnergy;
    result.method = 'power_calculated';
  }
  
  // ═══════════════════════════════════════════════════════════
  // STEP 3: Jika rata-rata dari daily = 0, coba dari hourly
  // ═══════════════════════════════════════════════════════════
  
  if (result.averages.voltage === 0 && hourlyData) {
    let totalV = 0, totalI = 0, totalPF = 0, totalF = 0, totalP = 0;
    let count = 0;
    
    Object.values(hourlyData).forEach(hourData => {
      const v = parseFloat(hourData.avgVoltage) || 0;
      const i = parseFloat(hourData.avgCurrent) || 0;
      const pf = parseFloat(hourData.avgPowerFactor) || parseFloat(hourData.avgPF) || 0;
      const f = parseFloat(hourData.avgFrequency) || 0;
      const p = parseFloat(hourData.avgPower) || 0;
      
      if (v > 0 || p > 0) {
        totalV += v;
        totalI += i;
        totalPF += pf;
        totalF += f;
        totalP += p;
        count++;
      }
    });
    
    if (count > 0) {
      result.averages.voltage = totalV / count;
      result.averages.current = totalI / count;
      result.averages.powerFactor = totalPF / count;
      result.averages.frequency = totalF / count;
      if (result.avgPower === 0) {
        result.avgPower = totalP / count;
      }
      console.log('Averages calculated from hourly:', result.averages);
    }
  }
  
  // ═══════════════════════════════════════════════════════════
  // STEP 4: Hitung hourly energies untuk chart
  // ═══════════════════════════════════════════════════════════
  
  for (let h = 0; h < 24; h++) {
    const hourStr = h.toString().padStart(2, '0');
    
    if (hourlyData && hourlyData[hourStr]) {
      const hourData = hourlyData[hourStr];
      const energy = parseFloat(hourData.totalEnergy) || 0;
      const power = parseFloat(hourData.avgPower) || 0;
      
      if (energy > 0 && energy < 10) {
        result.hourlyEnergies.push(energy);
      } else if (power > 0) {
        result.hourlyEnergies.push(power / 1000);
      } else {
        result.hourlyEnergies.push(0);
      }
    } else {
      result.hourlyEnergies.push(0);
    }
  }
  
  return result;
}

function getTarif() {
  // Gunakan tarif dari user profile (cached di dashboard.js) atau default
  return window._semsUserTarif || getSemsUserTarif(getSemsUserDaya());
}

function findPeakHour(hourlyData) {
  if (!hourlyData) return '--:--';
  
  let maxPower = 0;
  let peakHour = '00:00';
  
  Object.keys(hourlyData).forEach(hour => {
    const avgPower = parseFloat(hourlyData[hour].avgPower) || 0;
    if (avgPower > maxPower) {
      maxPower = avgPower;
      peakHour = hour.padStart(2, '0') + ':00';
    }
  });
  
  console.log('Peak hour:', peakHour, 'with power:', maxPower.toFixed(2), 'W');
  return peakHour;
}

// ===================================
// DISPLAY RATA-RATA PARAMETER (Tegangan, Arus, PF, Frekuensi)
// TANPA DAYA (karena sudah ada di summary cards)
// ===================================
function displayDailyAverages(averages) {
  console.log('Displaying averages:', averages);
  
  let container = document.getElementById('dailyAveragesContainer');
  
  if (!container) {
    const summarySection = document.getElementById('dailySummary');
    if (summarySection) {
      container = document.createElement('div');
      container.id = 'dailyAveragesContainer';
      container.className = 'card';
      container.style.cssText = 'margin-top: 20px; padding: 20px;';
      
      // 4 PARAMETER: Tegangan, Arus, Power Factor, Frekuensi (TANPA DAYA)
      container.innerHTML = `
        <h3 style="color: #e6eef8; margin-bottom: 20px; font-size: 16px; display: flex; align-items: center; gap: 8px;">
          <span>📊</span> Rata-rata Parameter Hari Ini
        </h3>
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px;">
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Tegangan</p>
            <h2 id="dailyAvgVoltage" style="color: #60a5fa; font-size: 22px; font-weight: 600;">0 V</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Arus</p>
            <h2 id="dailyAvgCurrent" style="color: #60a5fa; font-size: 22px; font-weight: 600;">0 A</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Power Factor</p>
            <h2 id="dailyAvgPF" style="color: #60a5fa; font-size: 22px; font-weight: 600;">0</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Frekuensi</p>
            <h2 id="dailyAvgFreq" style="color: #60a5fa; font-size: 22px; font-weight: 600;">0 Hz</h2>
          </div>
        </div>
      `;
      
      summarySection.appendChild(container);
    }
  }
  
  // Update nilai
  const voltageEl = document.getElementById('dailyAvgVoltage');
  const currentEl = document.getElementById('dailyAvgCurrent');
  const pfEl = document.getElementById('dailyAvgPF');
  const freqEl = document.getElementById('dailyAvgFreq');
  
  if (voltageEl) voltageEl.textContent = averages.voltage.toFixed(1) + ' V';
  if (currentEl) currentEl.textContent = averages.current.toFixed(3) + ' A';
  if (pfEl) pfEl.textContent = averages.powerFactor.toFixed(2);
  if (freqEl) freqEl.textContent = averages.frequency.toFixed(1) + ' Hz';
}

function showDailyEmptyState() {
  document.getElementById('dailySummary').style.display = 'none';
  document.getElementById('dailyEmptyState').style.display = 'block';
  
  // Hapus container jika ada
  const container = document.getElementById('dailyAveragesContainer');
  if (container) container.remove();
}

// ===================================
// DAILY HOURLY CHART
// ===================================
async function loadDailyHourlyChart(date, hourlyData, calcResult) {
  try {
    if (!hourlyData) {
      console.log('No hourly data for chart');
      return;
    }
    
    const hours = [];
    const energyData = [];
    const powerData = [];
    
    for (let hour = 0; hour < 24; hour++) {
      const hourStr = hour.toString().padStart(2, '0');
      hours.push(hourStr + ':00');
      
      if (hourlyData[hourStr]) {
        const hourData = hourlyData[hourStr];
        const power = parseFloat(hourData.avgPower) || 0;
        
        let energy = 0;
        if (calcResult && calcResult.hourlyEnergies && calcResult.hourlyEnergies[hour] !== undefined) {
          energy = calcResult.hourlyEnergies[hour];
        } else {
          const rawEnergy = parseFloat(hourData.totalEnergy) || 0;
          energy = (rawEnergy > 0 && rawEnergy < 10) ? rawEnergy : power / 1000;
        }
        
        energyData.push(energy);
        powerData.push(power);
      } else {
        energyData.push(0);
        powerData.push(0);
      }
    }
    
    const totalChartEnergy = energyData.reduce((sum, val) => sum + val, 0);
    const maxEnergy = Math.max(...energyData);
    const maxPower = Math.max(...powerData);
    
    console.log('Chart data:', {
      method: calcResult?.method,
      totalEnergy: totalChartEnergy.toFixed(4),
      dataPoints: energyData.filter(e => e > 0).length
    });
    
    // Destroy existing chart
    if (dailyHourlyChart) {
      dailyHourlyChart.destroy();
      dailyHourlyChart = null;
    }
    
    const canvas = document.getElementById('dailyHourlyChart');
    if (!canvas) {
      console.error('Canvas not found!');
      return;
    }
    
    const ctx = canvas.getContext('2d');
    
    dailyHourlyChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: hours,
        datasets: [
          {
            label: 'Energi (kWh)',
            data: energyData.map(e => e.toFixed(4)),
            backgroundColor: 'rgba(96, 165, 250, 0.6)',
            borderColor: '#60a5fa',
            borderWidth: 1,
            yAxisID: 'y',
            order: 2
          },
          {
            label: 'Daya Rata-rata (W)',
            data: powerData.map(p => p.toFixed(1)),
            type: 'line',
            borderColor: '#fbbf24',
            backgroundColor: 'rgba(251, 191, 36, 0.1)',
            borderWidth: 3,
            tension: 0.4,
            fill: true,
            pointRadius: 4,
            pointBackgroundColor: '#fbbf24',
            yAxisID: 'y1',
            order: 1
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: true,
            position: 'top',
            labels: {
              color: '#e6eef8',
              font: { size: 12 },
              usePointStyle: true,
              padding: 20
            }
          },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            titleColor: '#e6eef8',
            bodyColor: '#94a3b8',
            borderColor: 'rgba(96, 165, 250, 0.3)',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: function(context) {
                const label = context.dataset.label || '';
                const value = parseFloat(context.raw);
                if (label.includes('Energi')) {
                  return `${label}: ${value.toFixed(4)} kWh`;
                } else {
                  return `${label}: ${value.toFixed(1)} W`;
                }
              }
            }
          }
        },
        scales: {
          y: {
            type: 'linear',
            display: true,
            position: 'left',
            title: {
              display: true,
              text: 'Energi (kWh)',
              color: '#60a5fa',
              font: { size: 12, weight: 'bold' }
            },
            grid: { color: 'rgba(96, 165, 250, 0.1)' },
            ticks: {
              color: '#94a3b8',
              callback: function(value) {
                return value.toFixed(3);
              }
            },
            min: 0,
            suggestedMax: maxEnergy > 0 ? maxEnergy * 1.2 : 0.1
          },
          y1: {
            type: 'linear',
            display: true,
            position: 'right',
            title: {
              display: true,
              text: 'Daya (W)',
              color: '#fbbf24',
              font: { size: 12, weight: 'bold' }
            },
            grid: { drawOnChartArea: false },
            ticks: { color: '#94a3b8' },
            min: 0,
            suggestedMax: maxPower > 0 ? maxPower * 1.2 : 100
          },
          x: {
            title: {
              display: true,
              text: 'Jam',
              color: '#94a3b8',
              font: { size: 12 }
            },
            grid: { color: 'rgba(96, 165, 250, 0.1)' },
            ticks: {
              color: '#94a3b8',
              maxRotation: 45,
              minRotation: 45
            }
          }
        }
      }
    });
    
    console.log('✓ Daily chart created');
    
  } catch (error) {
    console.error('Error creating chart:', error);
  }
}

// ===================================
// MONTHLY HISTORY
// ===================================

document.getElementById('monthlyDatePicker').value = new Date().toISOString().slice(0, 7);
document.getElementById('loadMonthlyBtn').addEventListener('click', loadMonthlyData);

async function loadMonthlyData() {
  const monthInput = document.getElementById('monthlyDatePicker').value;
  
  if (!monthInput) {
    alert('Pilih bulan terlebih dahulu!');
    return;
  }
  
  console.log('Loading monthly data for:', monthInput);
  
  try {
    const deviceId = SEMS_DEVICE_ID;
    const year = monthInput.split('-')[0];
    const month = monthInput.split('-')[1];
    const daysInMonth = new Date(year, month, 0).getDate();
    
    let totalEnergy = 0;
    let totalCost = 0;
    let daysWithData = 0;
    
    // Simple averages
    let totalVoltage = 0;
    let totalCurrent = 0;
    let totalPower = 0;
    let totalPF = 0;
    let totalFreq = 0;
    let validAvgCount = 0;
    
    const dailyDataArray = [];
    
    // ═══ BATCH QUERY: 2 queries instead of 62 ═══
    const startDate = `${monthInput}-01`;
    const endDate = `${monthInput}-${daysInMonth.toString().padStart(2, '0')}`;
    
    const [dailySnapshot, hourlySnapshot] = await Promise.all([
      database.ref(`history/${deviceId}/daily`).orderByKey().startAt(startDate).endAt(endDate).once('value'),
      database.ref(`history/${deviceId}/hourly`).orderByKey().startAt(startDate).endAt(endDate).once('value')
    ]);
    
    const allDailyData = dailySnapshot.val() || {};
    const allHourlyData = hourlySnapshot.val() || {};
    
    console.log(`✓ Monthly batch loaded: ${Object.keys(allDailyData).length} days (2 queries instead of ${daysInMonth * 2})`);
    
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${monthInput}-${day.toString().padStart(2, '0')}`;
      const dayData = allDailyData[dateStr];
      
      if (dayData) {
        const hourlyData = allHourlyData[dateStr] || null;
        const result = calculateAccurateMetrics(dayData, hourlyData);
        
        dailyDataArray.push({
          date: dateStr,
          day: day,
          energy: result.totalEnergy,
          power: result.avgPower
        });
        
        totalEnergy += result.totalEnergy;
        totalCost += result.totalEnergy * getTarif();
        daysWithData++;
        
        // Ambil rata-rata dari daily record
        const voltage = parseFloat(dayData.avgVoltage) || 0;
        const current = parseFloat(dayData.avgCurrent) || 0;
        const power = parseFloat(dayData.avgPower) || 0;
        const pf = parseFloat(dayData.avgPowerFactor) || parseFloat(dayData.avgPF) || 0;
        const freq = parseFloat(dayData.avgFrequency) || 0;
        
        if (voltage > 0 || power > 0) {
          totalVoltage += voltage;
          totalCurrent += current;
          totalPower += power;
          totalPF += pf;
          totalFreq += freq;
          validAvgCount++;
        }
      }
    }
    
    if (daysWithData > 0) {
      document.getElementById('monthlyEmptyState').style.display = 'none';
      document.getElementById('monthlySummary').style.display = 'block';
      
      document.getElementById('monthlyTotalEnergy').textContent = totalEnergy.toFixed(2) + ' kWh';
      document.getElementById('monthlyTotalCost').textContent = formatRupiah(totalCost);
      document.getElementById('monthlyAvgDaily').textContent = (totalEnergy / daysWithData).toFixed(2) + ' kWh';
      document.getElementById('monthlyDaysCount').textContent = daysWithData + ' hari';
      
      // Calculate averages
      const avgCount = validAvgCount > 0 ? validAvgCount : 1;
      const monthlyAverages = {
        voltage: totalVoltage / avgCount,
        current: totalCurrent / avgCount,
        power: totalPower / avgCount,
        powerFactor: totalPF / avgCount,
        frequency: totalFreq / avgCount
      };
      
      console.log('Monthly averages:', monthlyAverages);
      displayMonthlyAverages(monthlyAverages);
      
      loadMonthlyTrendChart(monthInput, dailyDataArray, daysInMonth);
      
    } else {
      showMonthlyEmptyState();
      alert('Tidak ada data untuk bulan tersebut!');
    }
    
  } catch (error) {
    console.error('Error loading monthly data:', error);
    alert('Gagal memuat data bulanan!');
  }
}

// ===================================
// DISPLAY MONTHLY AVERAGES (dengan Daya karena summary bulanan tidak ada)
// ===================================
function displayMonthlyAverages(averages) {
  let container = document.getElementById('monthlyAveragesContainer');
  
  if (!container) {
    const summarySection = document.getElementById('monthlySummary');
    if (summarySection) {
      container = document.createElement('div');
      container.id = 'monthlyAveragesContainer';
      container.className = 'card';
      container.style.cssText = 'margin-top: 20px; padding: 20px;';
      
      // 5 PARAMETER untuk bulanan (termasuk Daya)
      container.innerHTML = `
        <h3 style="color: #e6eef8; margin-bottom: 20px; font-size: 16px; display: flex; align-items: center; gap: 8px;">
          <span>📊</span> Rata-rata Parameter Bulan Ini
        </h3>
        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 15px;">
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Tegangan</p>
            <h2 id="monthlyAvgVoltage" style="color: #60a5fa; font-size: 20px; font-weight: 600;">0 V</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Arus</p>
            <h2 id="monthlyAvgCurrent" style="color: #60a5fa; font-size: 20px; font-weight: 600;">0 A</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Daya</p>
            <h2 id="monthlyAvgPower" style="color: #60a5fa; font-size: 20px; font-weight: 600;">0 W</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Power Factor</p>
            <h2 id="monthlyAvgPF" style="color: #60a5fa; font-size: 20px; font-weight: 600;">0</h2>
          </div>
          <div style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 8px; text-align: center; border: 1px solid rgba(255,255,255,0.08);">
            <p style="color: #94a3b8; font-size: 12px; margin-bottom: 8px;">Frekuensi</p>
            <h2 id="monthlyAvgFreq" style="color: #60a5fa; font-size: 20px; font-weight: 600;">0 Hz</h2>
          </div>
        </div>
      `;
      
      summarySection.appendChild(container);
    }
  }
  
  document.getElementById('monthlyAvgVoltage').textContent = averages.voltage.toFixed(1) + ' V';
  document.getElementById('monthlyAvgCurrent').textContent = averages.current.toFixed(3) + ' A';
  document.getElementById('monthlyAvgPower').textContent = averages.power.toFixed(1) + ' W';
  document.getElementById('monthlyAvgPF').textContent = averages.powerFactor.toFixed(2);
  document.getElementById('monthlyAvgFreq').textContent = averages.frequency.toFixed(1) + ' Hz';
}

function showMonthlyEmptyState() {
  document.getElementById('monthlySummary').style.display = 'none';
  document.getElementById('monthlyEmptyState').style.display = 'block';
  
  const container = document.getElementById('monthlyAveragesContainer');
  if (container) container.remove();
}

// ===================================
// MONTHLY CHART
// ===================================
async function loadMonthlyTrendChart(month, dailyDataArray, daysInMonth) {
  try {
    const dates = [];
    const energyData = [];
    const powerData = [];
    
    for (let day = 1; day <= daysInMonth; day++) {
      dates.push(day.toString());
      
      const dayRecord = dailyDataArray.find(d => d.day === day);
      if (dayRecord) {
        energyData.push(dayRecord.energy);
        powerData.push(dayRecord.power);
      } else {
        energyData.push(0);
        powerData.push(0);
      }
    }
    
    if (monthlyChart) {
      monthlyChart.destroy();
      monthlyChart = null;
    }
    
    const canvas = document.getElementById('monthlyChart');
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    const maxEnergy = Math.max(...energyData);
    const maxPower = Math.max(...powerData);
    
    monthlyChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: dates,
        datasets: [
          {
            label: 'Energi Harian (kWh)',
            data: energyData.map(e => e.toFixed(3)),
            backgroundColor: 'rgba(96, 165, 250, 0.5)',
            borderColor: '#60a5fa',
            borderWidth: 1,
            yAxisID: 'y',
            order: 2
          },
          {
            label: 'Daya Rata-rata (W)',
            data: powerData.map(p => p.toFixed(1)),
            type: 'line',
            borderColor: '#fbbf24',
            backgroundColor: 'rgba(251, 191, 36, 0.1)',
            borderWidth: 2,
            tension: 0.4,
            fill: true,
            pointRadius: 3,
            pointBackgroundColor: '#fbbf24',
            yAxisID: 'y1',
            order: 1
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: true,
            position: 'top',
            labels: {
              color: '#e6eef8',
              font: { size: 12 },
              usePointStyle: true,
              padding: 20
            }
          },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            titleColor: '#e6eef8',
            bodyColor: '#94a3b8',
            callbacks: {
              title: function(tooltipItems) {
                return `Tanggal ${tooltipItems[0].label}`;
              }
            }
          }
        },
        scales: {
          y: {
            type: 'linear',
            display: true,
            position: 'left',
            title: {
              display: true,
              text: 'Energi (kWh)',
              color: '#60a5fa'
            },
            grid: { color: 'rgba(96, 165, 250, 0.1)' },
            ticks: { color: '#94a3b8' },
            min: 0,
            suggestedMax: maxEnergy > 0 ? maxEnergy * 1.2 : 1
          },
          y1: {
            type: 'linear',
            display: true,
            position: 'right',
            title: {
              display: true,
              text: 'Daya (W)',
              color: '#fbbf24'
            },
            grid: { drawOnChartArea: false },
            ticks: { color: '#94a3b8' },
            min: 0,
            suggestedMax: maxPower > 0 ? maxPower * 1.2 : 100
          },
          x: {
            title: {
              display: true,
              text: 'Tanggal',
              color: '#94a3b8'
            },
            grid: { color: 'rgba(96, 165, 250, 0.1)' },
            ticks: { color: '#94a3b8' }
          }
        }
      }
    });
    
    console.log('✓ Monthly chart created');
    
  } catch (error) {
    console.error('Error creating monthly chart:', error);
  }
}

// ===================================
// UTILITY — formatRupiah provided by utils.js
// ===================================
if (typeof formatRupiah === 'undefined') {
  function formatRupiah(amount) {
    return 'Rp ' + Math.round(amount).toLocaleString('id-ID');
  }
}

console.log('✓ History.js v7 loaded successfully!');