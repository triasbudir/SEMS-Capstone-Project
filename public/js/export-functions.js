// ===================================
// EXPORT FUNCTIONS FOR SEMS DASHBOARD
// FIXED: Path Firebase sesuai dengan ESP32
// ===================================

// FIXED: Gunakan SEMS_DEVICE_ID dari config.js (centralized)
const EXPORT_DEVICE_ID = typeof SEMS_DEVICE_ID !== 'undefined' ? SEMS_DEVICE_ID : 'ESP32_001';

// ===================================
// EXPORT DAILY DATA TO CSV
// ===================================
async function exportDailyDataToExcel(startDate, endDate) {
  try {
    console.log('Exporting daily data from', startDate, 'to', endDate);
    
    const dailyRef = database.ref(`history/${EXPORT_DEVICE_ID}/daily`);
    const snapshot = await dailyRef.once('value');
    const allData = snapshot.val();
    
    if (!allData) {
      alert('Tidak ada data untuk di-export!');
      return;
    }
    
    // Filter by date range
    const filteredData = [];
    Object.keys(allData).sort().forEach(date => {
      if (date >= startDate && date <= endDate) {
        const d = allData[date];
        filteredData.push({
          'Tanggal': date,
          'Total Energi (kWh)': (d.totalEnergy || 0).toFixed(3),
          'Total Biaya (Rp)': Math.round(d.totalCost || 0),
          'Rata-rata Tegangan (V)': (d.avgVoltage || 0).toFixed(1),
          'Rata-rata Arus (A)': (d.avgCurrent || 0).toFixed(3),
          'Rata-rata Daya (W)': (d.avgPower || 0).toFixed(1),
          'Rata-rata Power Factor': (d.avgPowerFactor || d.avgPF || 0).toFixed(2),
          'Rata-rata Frekuensi (Hz)': (d.avgFrequency || 0).toFixed(2),
          'Jumlah Sample': d.samples || 0
        });
      }
    });
    
    if (filteredData.length === 0) {
      alert('Tidak ada data dalam rentang tanggal tersebut!');
      return;
    }
    
    const csv = convertToCSV(filteredData);
    downloadCSV(csv, `SEMS_Data_Harian_${startDate}_to_${endDate}.csv`);
    
    console.log('✓ Export complete!');
    alert(`Data berhasil di-export! (${filteredData.length} hari)`);
    
  } catch (error) {
    console.error('Export error:', error);
    alert('Gagal export data: ' + error.message);
  }
}

// ===================================
// EXPORT MONTHLY DATA
// ===================================
async function exportMonthlyDataToExcel(year) {
  try {
    console.log('Exporting monthly data for year', year);
    
    const monthlyRef = database.ref(`history/${EXPORT_DEVICE_ID}/monthly`);
    const snapshot = await monthlyRef.once('value');
    const allData = snapshot.val();
    
    if (!allData) {
      alert('Tidak ada data bulanan!');
      return;
    }
    
    // Filter by year
    const filteredData = [];
    Object.keys(allData).sort().forEach(month => {
      if (month.startsWith(year)) {
        const d = allData[month];
        filteredData.push({
          'Bulan': month,
          'Total Energi (kWh)': (d.totalEnergy || 0).toFixed(3),
          'Total Biaya (Rp)': Math.round(d.totalCost || 0),
          'Jumlah Hari': d.daysCount || 0,
          'Terakhir Update': d.lastUpdated || '-'
        });
      }
    });
    
    if (filteredData.length === 0) {
      alert('Tidak ada data untuk tahun tersebut!');
      return;
    }
    
    const csv = convertToCSV(filteredData);
    downloadCSV(csv, `SEMS_Data_Bulanan_${year}.csv`);
    
    console.log('✓ Export complete!');
    alert(`Data bulanan berhasil di-export! (${filteredData.length} bulan)`);
    
  } catch (error) {
    console.error('Export error:', error);
    alert('Gagal export data: ' + error.message);
  }
}

// ===================================
// EXPORT HOURLY DATA FOR A SPECIFIC DATE
// ===================================
async function exportHourlyDataToExcel(date) {
  try {
    console.log('Exporting hourly data for', date);
    
    const hourlyRef = database.ref(`history/${EXPORT_DEVICE_ID}/hourly/${date}`);
    const snapshot = await hourlyRef.once('value');
    const hourlyData = snapshot.val();
    
    if (!hourlyData) {
      alert('Tidak ada data per jam untuk tanggal tersebut!');
      return;
    }
    
    const exportData = [];
    
    // Sort hours properly
    const hours = Object.keys(hourlyData).sort((a, b) => parseInt(a) - parseInt(b));
    
    hours.forEach(hour => {
      const d = hourlyData[hour];
      exportData.push({
        'Tanggal': date,
        'Jam': hour + ':00',
        'Energi (kWh)': (d.totalEnergy || 0).toFixed(4),
        'Daya Rata-rata (W)': (d.avgPower || 0).toFixed(1),
        'Tegangan (V)': (d.avgVoltage || 0).toFixed(1),
        'Arus (A)': (d.avgCurrent || 0).toFixed(3),
        'Power Factor': (d.avgPowerFactor || 0).toFixed(2),
        'Frekuensi (Hz)': (d.avgFrequency || 0).toFixed(2),
        'Biaya (Rp)': Math.round(d.cost || 0),
        'Jumlah Sample': d.samples || 0
      });
    });
    
    const csv = convertToCSV(exportData);
    downloadCSV(csv, `SEMS_Data_Per_Jam_${date}.csv`);
    
    console.log('✓ Export complete!');
    alert(`Data per jam berhasil di-export! (${exportData.length} jam)`);
    
  } catch (error) {
    console.error('Export error:', error);
    alert('Gagal export data: ' + error.message);
  }
}

// ===================================
// EXPORT ML TRAINING DATA
// ===================================
async function exportMLTrainingData() {
  try {
    console.log('Exporting ML training data...');
    
    const mlRef = database.ref(`ml_training/${EXPORT_DEVICE_ID}`);
    const snapshot = await mlRef.once('value');
    const allData = snapshot.val();
    
    if (!allData) {
      alert('Tidak ada data ML training!');
      return;
    }
    
    const exportData = [];
    Object.keys(allData).sort().forEach(month => {
      const d = allData[month];
      exportData.push({
        'Bulan': month,
        'Tahun': d.year || '',
        'Bulan Num': d.month || '',
        'Avg Voltage (V)': (d.avg_voltage || 0).toFixed(2),
        'Avg Current (A)': (d.avg_current || 0).toFixed(3),
        'Avg Power (W)': (d.avg_power || 0).toFixed(2),
        'Peak Power (W)': (d.peak_power || 0).toFixed(2),
        'Base Load (W)': (d.base_load || 0).toFixed(2),
        'Avg Power Factor': (d.avg_power_factor || 0).toFixed(3),
        'Avg Frequency (Hz)': (d.avg_frequency || 0).toFixed(2),
        'Avg Temperature (C)': (d.avg_temperature || 0).toFixed(1),
        'Max Temperature (C)': (d.max_temperature || 0).toFixed(1),
        'Avg Humidity (%)': (d.avg_humidity || 0).toFixed(1),
        'Peak Hour Ratio': (d.peak_hour_ratio || 0).toFixed(3),
        'Night Ratio': (d.night_ratio || 0).toFixed(3),
        'Daytime Ratio': (d.daytime_ratio || 0).toFixed(3),
        'Power per VA': (d.power_per_va || 0).toFixed(4),
        'Load Variance': (d.load_variance || 0).toFixed(3),
        'Tarif': d.tarif || '',
        'Daya (VA)': d.daya || '',
        'Merk kWh': d.merk_kwh || '',
        'Actual Consumption (kWh)': (d.actual_consumption || 0).toFixed(3),
        'Samples': d.samples || 0
      });
    });
    
    const csv = convertToCSV(exportData);
    downloadCSV(csv, `SEMS_ML_Training_Data.csv`);
    
    console.log('✓ ML data export complete!');
    alert(`Data ML berhasil di-export! (${exportData.length} bulan)`);
    
  } catch (error) {
    console.error('Export error:', error);
    alert('Gagal export data ML: ' + error.message);
  }
}

// ===================================
// HELPER: CONVERT TO CSV
// ===================================
function convertToCSV(data) {
  if (data.length === 0) return '';
  
  const headers = Object.keys(data[0]);
  let csv = headers.join(',') + '\n';
  
  data.forEach(row => {
    const values = headers.map(header => {
      let value = row[header];
      if (value === null || value === undefined) value = '';
      if (typeof value === 'string' && (value.includes(',') || value.includes('"') || value.includes('\n'))) {
        value = '"' + value.replace(/"/g, '""') + '"';
      }
      return value;
    });
    csv += values.join(',') + '\n';
  });
  
  return csv;
}

// ===================================
// HELPER: DOWNLOAD CSV FILE
// ===================================
function downloadCSV(csv, filename) {
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  
  if (link.download !== undefined) {
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

// ===================================
// EXPORT TO PDF
// ===================================
async function exportDailyDataToPDF(startDate, endDate) {
  try {
    if (typeof jspdf === 'undefined' && typeof jsPDF === 'undefined') {
      alert('Library jsPDF belum dimuat!');
      return;
    }
    
    console.log('Exporting to PDF...');
    
    const dailyRef = database.ref(`history/${EXPORT_DEVICE_ID}/daily`);
    const snapshot = await dailyRef.once('value');
    const allData = snapshot.val();
    
    if (!allData) {
      alert('Tidak ada data untuk di-export!');
      return;
    }
    
    const filteredData = [];
    Object.keys(allData).sort().forEach(date => {
      if (date >= startDate && date <= endDate) {
        const d = allData[date];
        filteredData.push({
          date: date,
          energy: (d.totalEnergy || 0).toFixed(2),
          cost: 'Rp ' + Math.round(d.totalCost || 0).toLocaleString('id-ID'),
          avgVoltage: (d.avgVoltage || 0).toFixed(1) + 'V',
          avgPower: (d.avgPower || 0).toFixed(0) + 'W'
        });
      }
    });
    
    if (filteredData.length === 0) {
      alert('Tidak ada data dalam rentang tanggal tersebut!');
      return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    doc.setFontSize(18);
    doc.setTextColor(59, 130, 246);
    doc.text('SEMS - LAPORAN DATA HARIAN', 105, 15, { align: 'center' });
    
    doc.setFontSize(12);
    doc.setTextColor(100);
    doc.text(`Periode: ${startDate} s/d ${endDate}`, 105, 23, { align: 'center' });
    
    doc.setDrawColor(59, 130, 246);
    doc.line(10, 30, 200, 30);
    
    let y = 40;
    doc.setFontSize(10);
    doc.setTextColor(0);
    doc.setFont(undefined, 'bold');
    doc.text('Tanggal', 15, y);
    doc.text('Energi', 55, y);
    doc.text('Biaya', 90, y);
    doc.text('Tegangan', 135, y);
    doc.text('Daya', 170, y);
    
    doc.setFont(undefined, 'normal');
    y += 3;
    doc.line(10, y, 200, y);
    
    y += 7;
    let totalEnergy = 0;
    
    filteredData.forEach(row => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
      
      doc.text(row.date, 15, y);
      doc.text(row.energy + ' kWh', 55, y);
      doc.text(row.cost, 90, y);
      doc.text(row.avgVoltage, 135, y);
      doc.text(row.avgPower, 170, y);
      
      totalEnergy += parseFloat(row.energy);
      y += 7;
    });
    
    y += 5;
    doc.line(10, y, 200, y);
    y += 7;
    doc.setFont(undefined, 'bold');
    doc.text('TOTAL: ' + totalEnergy.toFixed(2) + ' kWh', 15, y);
    
    doc.setFontSize(8);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(128);
    doc.text('Generated by SEMS - Smart Energy Management System', 105, 290, { align: 'center' });
    
    doc.save(`SEMS_Laporan_${startDate}_to_${endDate}.pdf`);
    
    console.log('✓ PDF export complete!');
    alert('PDF berhasil di-download!');
    
  } catch (error) {
    console.error('PDF export error:', error);
    alert('Gagal export PDF: ' + error.message);
  }
}

// ===================================
// QUICK EXPORT FUNCTIONS
// ===================================
function exportToday() {
  const today = new Date().toISOString().split('T')[0];
  exportHourlyDataToExcel(today);
}

function exportThisMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const startDate = `${year}-${month}-01`;
  const endDate = `${year}-${month}-${new Date(year, now.getMonth() + 1, 0).getDate()}`;
  exportDailyDataToExcel(startDate, endDate);
}

function exportLast7Days() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 6);
  exportDailyDataToExcel(start.toISOString().split('T')[0], end.toISOString().split('T')[0]);
}

function exportLast30Days() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 29);
  exportDailyDataToExcel(start.toISOString().split('T')[0], end.toISOString().split('T')[0]);
}

console.log('✓ Export functions loaded!');