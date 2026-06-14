// ===================================
// Authentication Logic (auth.js)
// ===================================

// ═══════════════════════════════════
// TABEL TARIF PLN — dari config.js (centralized, single source of truth)
// ═══════════════════════════════════
const PLN_TARIF = (typeof SEMS_TARIF_PLN !== 'undefined') ? SEMS_TARIF_PLN : {
  450:  415.00,
  900:  1352.00,
  1300: 1444.70,
  2200: 1444.70,
  3500: 1699.53,
  5500: 1699.53
};

// DOM Elements
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const forgotForm = document.getElementById('forgotForm');
const successMessage = document.getElementById('successMessage');
const errorMessage = document.getElementById('errorMessage');
const loadingIndicator = document.getElementById('loadingIndicator');

// Switch buttons
const switchToRegister = document.getElementById('switchToRegister');
const linkToRegister = document.getElementById('linkToRegister');
const switchToLogin = document.getElementById('switchToLogin');
const linkToLogin = document.getElementById('linkToLogin');
const linkToForgot = document.getElementById('linkToForgot');
const switchToLoginFromForgot = document.getElementById('switchToLoginFromForgot');

// Helper Functions
function showLoading() {
  if (loadingIndicator) loadingIndicator.style.display = 'flex';
}

function hideLoading() {
  if (loadingIndicator) loadingIndicator.style.display = 'none';
}

function showSuccess(message) {
  if (successMessage) {
    successMessage.textContent = message;
    successMessage.style.display = 'block';
    setTimeout(() => {
      successMessage.style.display = 'none';
    }, 5000);
  }
}

function showError(message) {
  if (errorMessage) {
    errorMessage.textContent = message;
    errorMessage.style.display = 'block';
    setTimeout(() => {
      errorMessage.style.display = 'none';
    }, 5000);
  }
}

function hideMessages() {
  if (successMessage) successMessage.style.display = 'none';
  if (errorMessage) errorMessage.style.display = 'none';
}

// Switch between Forms
function showRegisterForm() {
  hideMessages();
  if (loginForm) loginForm.style.display = 'none';
  if (forgotForm) forgotForm.style.display = 'none';
  if (registerForm) registerForm.style.display = 'flex';
}

function showLoginForm() {
  hideMessages();
  if (registerForm) registerForm.style.display = 'none';
  if (forgotForm) forgotForm.style.display = 'none';
  if (loginForm) loginForm.style.display = 'flex';
}

function showForgotForm() {
  hideMessages();
  if (loginForm) loginForm.style.display = 'none';
  if (registerForm) registerForm.style.display = 'none';
  if (forgotForm) forgotForm.style.display = 'flex';
}

// Event Listeners for switching forms
if (switchToRegister) switchToRegister.addEventListener('click', showRegisterForm);
if (linkToRegister) linkToRegister.addEventListener('click', showRegisterForm);
if (switchToLogin) switchToLogin.addEventListener('click', showLoginForm);
if (linkToLogin) linkToLogin.addEventListener('click', showLoginForm);
if (linkToForgot) linkToForgot.addEventListener('click', showForgotForm);
if (switchToLoginFromForgot) switchToLoginFromForgot.addEventListener('click', showLoginForm);

// Toggle Password Visibility
document.querySelectorAll('.eye-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const targetId = btn.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;
    
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    
    btn.innerHTML = isPassword 
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
           <path d="M17.94 17.94A10.97 10.97 0 0 1 12 19c-6 0-10-7-10-7a20.24 20.24 0 0 1 5.11-4.11"></path>
           <path d="M1 1l22 22"></path>
         </svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
           <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"></path>
           <circle cx="12" cy="12" r="3"></circle>
         </svg>`;
  });
});

// ═══════════════════════════════════
// DAYA SELECT → TAMPILKAN TARIF OTOMATIS
// ═══════════════════════════════════
const regDayaSelect = document.getElementById('regDaya');
const tarifInfo = document.getElementById('tarifInfo');
if (regDayaSelect) {
  regDayaSelect.addEventListener('change', () => {
    const daya = parseInt(regDayaSelect.value);
    if (daya && PLN_TARIF[daya]) {
      tarifInfo.textContent = `⚡ Tarif PLN: Rp ${PLN_TARIF[daya].toLocaleString('id-ID')}/kWh`;
    } else {
      tarifInfo.textContent = '';
    }
  });
}

// LOGIN HANDLER
if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMessages();
    showLoading();

    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value.trim();
    const customerId = document.getElementById('loginCustomerId').value.trim();

    // Validation
    if (!email || !password || !customerId) {
      hideLoading();
      showError('❌ Lengkapi semua field!');
      return;
    }

    if (customerId.length < 11) {
      hideLoading();
      showError('❌ ID Pelanggan minimal 11 digit!');
      return;
    }

    try {
      // Login dengan Firebase Auth
      const userCredential = await auth.signInWithEmailAndPassword(email, password);
      const user = userCredential.user;

      // Verify customer ID dari database
      const userDataSnapshot = await database.ref('users/' + user.uid).once('value');
      const userData = userDataSnapshot.val();

      if (!userData || userData.customerId !== customerId) {
        hideLoading();
        showError('❌ Nomor ID salah. Pastikan Nomor ID Pelanggan PLN sesuai.');
        await auth.signOut();
        return;
      }

      // Login berhasil! Simpan waktu login untuk session timeout
      hideLoading();
      console.log('✓ Login success!', user);
      
      // Simpan timestamp login (untuk deteksi 1 jam)
      sessionStorage.setItem('sems_login_time', Date.now().toString());
      
      // Redirect ke dashboard
      window.location.href = 'dashboard.html';

    } catch (error) {
      hideLoading();
      console.error('Login error:', error);
      
      let errorMsg = '❌ Login gagal! ';
      if (error.code === 'auth/user-not-found') {
        errorMsg += 'Email salah atau coba daftar.';
      } else if (error.code === 'auth/wrong-password') {
        errorMsg += 'Kata sandi salah.';
      } else if (error.code === 'auth/invalid-email') {
        errorMsg += 'Format email tidak valid.';
      } else if (error.code === 'auth/invalid-login-credentials' || error.code === 'auth/invalid-credential') {
        // Fallback catch-all for newer Firebase versions with Email Enumeration Protection
        errorMsg = '❌ Email salah atau kata sandi salah. Jika belum ada akun, coba daftar.';
      } else {
        errorMsg += error.message;
      }
      
      showError(errorMsg);
    }
  });
}

// REGISTER HANDLER
// PENTING: Setelah registrasi, user HARUS login manual!
if (registerForm) {
  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    isRegistering = true;  // Prevent auto-redirect during registration
    hideMessages();
    showLoading();

    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value.trim();
    const customerId = document.getElementById('regCustomerId').value.trim();

    const dayaValStr = document.getElementById('regDaya').value;

    // Validation
    if (!name || !email || !password || !customerId || !dayaValStr) {
      hideLoading();
      showError('❌ Lengkapi semua field termasuk Daya Listrik!');
      return;
    }

    if (password.length < 6) {
      hideLoading();
      showError('❌ Password minimal 6 karakter!');
      return;
    }

    if (customerId.length < 11) {
      hideLoading();
      showError('❌ ID Pelanggan minimal 11 digit!');
      return;
    }

    // Variable to track if we need to sign out
    let needsSignOut = false;
    let userId = null;

    try {
      // 1. Cek apakah Nomor ID sudah digunakan di Realtime DB
      try {
        const idCheck = await database.ref('used_customer_ids/' + customerId).once('value');
        if (idCheck.exists()) {
          hideLoading();
          showError('❌ Nomor ID sudah digunakan. Silakan periksa kembali.');
          isRegistering = false;
          return;
        }
      } catch (e) {
        console.warn('ID check read error (expected if no node exists):', e);
      }

      // 2. Create user dengan Firebase Auth
      const userCredential = await auth.createUserWithEmailAndPassword(email, password);
      const user = userCredential.user;
      userId = user.uid;
      needsSignOut = true; // Mark that we need to sign out

      console.log('✓ User created:', user.uid);

      // Simpan data user ke Realtime Database (dengan daya & tarif)
      const dayaVal = parseInt(dayaValStr) || 1300;
      const tarifVal = PLN_TARIF[dayaVal] || 1444.70;

      await database.ref('users/' + user.uid).set({
        name: name,
        email: email,
        customerId: customerId,
        daya: dayaVal,
        tarif: tarifVal,
        createdAt: new Date().toISOString()
      });

      // Tandai Nomor ID ini sudah terpakai
      try {
        await database.ref('used_customer_ids/' + customerId).set(true);
      } catch (e) {
        console.warn('Failed to save used_customer_ids:', e);
      }

      console.log('✓ User data saved with daya:', dayaVal, 'tarif:', tarifVal);

    } catch (error) {
      hideLoading();
      console.error('Register error:', error);
      
      let errorMsg = '';
      if (error.code === 'auth/email-already-in-use') {
        errorMsg = '❌ Email sudah terdaftar. Silakan gunakan email lain atau coba masuk.';
      } else if (error.code === 'auth/invalid-email') {
        errorMsg = '❌ Format email tidak valid.';
      } else if (error.code === 'auth/weak-password') {
        errorMsg = '❌ Password terlalu lemah.';
      } else {
        errorMsg = '❌ Pendaftaran gagal! ' + error.message;
      }
      
      showError(errorMsg);
      isRegistering = false;
      return; // Exit early on error
    }

    // ========================================
    // PENTING: LOGOUT USER SETELAH REGISTRASI
    // ========================================
    if (needsSignOut) {
      try {
        await auth.signOut();
        console.log('✓ User signed out after registration');
      } catch (signOutError) {
        console.error('Error signing out:', signOutError);
        // Continue anyway - show success even if signout fails
      }
    }

    // Register berhasil!
    hideLoading();
    
    // Reset form
    registerForm.reset();
    
    // Show success message
    showSuccess('✓ Pendaftaran berhasil! Silakan login dengan email dan password Anda.');
    
    // Switch to login form after 2 seconds
    setTimeout(() => {
      showLoginForm();
    }, 2000);
  });
}

// FORGOT PASSWORD HANDLER
if (forgotForm) {
  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMessages();
    showLoading();

    const email = document.getElementById('forgotEmail').value.trim();

    if (!email) {
      hideLoading();
      showError('❌ Masukkan email Anda!');
      return;
    }

    try {
      await auth.sendPasswordResetEmail(email);
      hideLoading();
      // Reset form and show success using the same generic showSuccess method
      forgotForm.reset();
      showSuccess('✓ Tautan reset kata sandi telah dikirim. Silakan cek masuk atau spam Anda.');
      
      // Auto back to login page
      setTimeout(() => {
        showLoginForm();
      }, 4000);

    } catch (error) {
      hideLoading();
      console.error('Forgot password error:', error);
      let errorMsg = '❌ Gagal mengirim tautan! ';
      
      if (error.code === 'auth/user-not-found') {
        errorMsg += 'Email tidak terdaftar.';
      } else if (error.code === 'auth/invalid-email') {
        errorMsg += 'Format email tidak valid.';
      } else {
        errorMsg += error.message;
      }
      
      showError(errorMsg);
    }
  });
}

// Check if user already logged in
// Hanya redirect jika user SUDAH login sebelumnya DAN form register tidak aktif
let isRegistering = false;

auth.onAuthStateChanged((user) => {
  // Don't redirect if we're in the middle of registration
  if (isRegistering) {
    console.log('Registration in progress, skipping auto-redirect');
    return;
  }

  if (user) {
    // User sudah login, redirect ke dashboard
    console.log('User already logged in:', user.email);
    
    // Cek apakah kita di halaman login
    const currentPage = window.location.pathname;
    if (currentPage.includes('index.html') || currentPage === '/' || currentPage.endsWith('/public/')) {
      console.log('Redirecting to dashboard...');
      window.location.href = 'dashboard.html';
    }
  } else {
    console.log('No user logged in');
    isRegistering = false; // Reset flag when logged out
  }
});

console.log('✓ Auth.js loaded successfully!');