// ===================================
// SEMS Global Configuration
// Centralized constants for all modules
// ===================================

// Device ID - konsisten dengan ESP32 firmware
const SEMS_DEVICE_ID = 'ESP32_001';

// ML API URL (Heroku)
const SEMS_ML_API_URL = "https://sems-ml-api-45df69bea4d6.herokuapp.com";

// API Key untuk autentikasi ke ML API
// Jika kosong, request tetap dikirim tanpa header (backward compatible)
const SEMS_API_KEY = '';  // Set ini sesuai SEMS_API_KEY yang di-set di Heroku env

// Tarif PLN per golongan daya (Rp/kWh) — Tahun 2025
const SEMS_TARIF_PLN = {
  450: 415,
  900: 1352,
  1300: 1444.70,
  2200: 1444.70,
  3500: 1699.53,
  5500: 1699.53
};

// Default tarif jika daya tidak diketahui
const SEMS_DEFAULT_TARIF = 1444.70;
const SEMS_DEFAULT_DAYA = 1300;

/**
 * Get tarif berdasarkan daya user.
 * Prioritas: parameter daya > Firebase user profile > default
 * @param {number} [daya] - Daya VA user (optional)
 * @returns {number} Tarif per kWh
 */
function getSemsUserTarif(daya) {
  if (daya && SEMS_TARIF_PLN[daya]) {
    return SEMS_TARIF_PLN[daya];
  }
  return SEMS_DEFAULT_TARIF;
}

/**
 * Get daya user dari Firebase user profile (cached via global)
 * @returns {number} Daya VA
 */
function getSemsUserDaya() {
  // dashboard.js sets this from Firebase on login
  return window._semsUserDaya || SEMS_DEFAULT_DAYA;
}

/**
 * Centralized fetch helper for ML API requests.
 * Automatically adds X-API-Key header if SEMS_API_KEY is set.
 * @param {string} endpoint - Path like '/predict' or '/recommend'
 * @param {Object} [options] - Standard fetch options (method, body, etc.)
 * @returns {Promise<Response>}
 */
function semsApiFetch(endpoint, options = {}) {
  const url = SEMS_ML_API_URL + endpoint;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  // Inject API key if configured
  if (SEMS_API_KEY) {
    headers['X-API-Key'] = SEMS_API_KEY;
  }

  return fetch(url, {
    ...options,
    headers
  });
}

/**
 * Escape HTML untuk mencegah XSS saat menampilkan konten dari API
 * @param {string} str - String yang mungkin mengandung HTML
 * @returns {string} String yang aman untuk innerHTML
 */
function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

console.log('✓ SEMS Config loaded (centralized tariff, API auth & constants)');
