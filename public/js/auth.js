// Auth State & Management
let currentAuthMode = 'login'; // 'login' or 'signup'
let currentAuthType = 'email'; // 'email' or 'mobile'
let pendingIdentifier = '';
let currentUser = null;
let resendTimer = null;
let resendCountdown = 60;

// Toast Notification
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'pointer-events-auto p-3.5 sm:p-4 rounded-xl shadow-2xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 transform transition-all duration-300 fade-in backdrop-blur-md';

  let icon = 'fa-solid fa-circle-info';
  let colors = 'bg-slate-900/95 text-cyan-100 border-cyan-400/35';

  if (type === 'success') {
    colors = 'bg-emerald-950/95 text-emerald-100 border-emerald-400/45';
    icon = 'fa-solid fa-circle-check text-emerald-400';
  } else if (type === 'error') {
    colors = 'bg-rose-950/95 text-rose-100 border-rose-400/45';
    icon = 'fa-solid fa-circle-exclamation text-rose-400';
  } else if (type === 'warning') {
    colors = 'bg-amber-950/95 text-amber-100 border-amber-400/45';
    icon = 'fa-solid fa-triangle-exclamation text-amber-400';
  }

  toast.className += ` ${colors}`;
  toast.innerHTML = `
    <div class="flex items-center gap-2.5 min-w-0">
      <i class="${icon} text-base shrink-0"></i>
      <span class="break-words">${message}</span>
    </div>
    <button onclick="this.parentElement.remove()" aria-label="Dismiss notification" class="min-w-[36px] min-h-[36px] flex items-center justify-center text-white/70 hover:text-white text-xs shrink-0">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-x-4');
    setTimeout(() => toast.remove(), 300);
  }, 5000);
}

// Switch between Login and Signup modes
function setAuthMode(mode) {
  currentAuthMode = mode;
  const btnSignin = document.getElementById('btn-mode-signin');
  const btnSignup = document.getElementById('btn-mode-signup');
  const containerLogin = document.getElementById('container-mode-login');
  const containerSignup = document.getElementById('container-mode-signup');
  const cardSubtitle = document.getElementById('auth-card-subtitle');

  if (mode === 'signup') {
    btnSignup.className = 'touch-target flex-1 py-3 text-xs sm:text-sm font-bold border-b-2 border-cyan-400 text-cyan-300 transition-all flex items-center justify-center gap-1.5';
    btnSignin.className = 'touch-target flex-1 py-3 text-xs sm:text-sm font-bold border-b-2 border-transparent text-slate-400 hover:text-slate-200 transition-all flex items-center justify-center gap-1.5';
    containerSignup.classList.remove('hidden');
    containerLogin.classList.add('hidden');
    if (cardSubtitle) cardSubtitle.innerText = 'Create your account to backup files';
  } else {
    btnSignin.className = 'touch-target flex-1 py-3 text-xs sm:text-sm font-bold border-b-2 border-cyan-400 text-cyan-300 transition-all flex items-center justify-center gap-1.5';
    btnSignup.className = 'touch-target flex-1 py-3 text-xs sm:text-sm font-bold border-b-2 border-transparent text-slate-400 hover:text-slate-200 transition-all flex items-center justify-center gap-1.5';
    containerLogin.classList.remove('hidden');
    containerSignup.classList.add('hidden');
    if (cardSubtitle) cardSubtitle.innerText = 'Sign in to access your file backup vault';
  }
}

// Tab Switching for Login Methods
document.addEventListener('DOMContentLoaded', () => {
  const tabEmail = document.getElementById('tab-email');
  const tabMobile = document.getElementById('tab-mobile');
  const fieldEmail = document.getElementById('field-email-container');
  const fieldMobile = document.getElementById('field-mobile-container');

  if (tabEmail && tabMobile) {
    tabEmail.addEventListener('click', () => {
      currentAuthType = 'email';
      tabEmail.className = 'touch-target flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 shadow-sm transition-all flex items-center justify-center gap-2';
      tabMobile.className = 'touch-target flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg text-slate-400 hover:text-slate-200 border border-transparent transition-all flex items-center justify-center gap-2';
      fieldEmail.classList.remove('hidden');
      fieldMobile.classList.add('hidden');
    });

    tabMobile.addEventListener('click', () => {
      currentAuthType = 'mobile';
      tabMobile.className = 'touch-target flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 shadow-sm transition-all flex items-center justify-center gap-2';
      tabEmail.className = 'touch-target flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg text-slate-400 hover:text-slate-200 border border-transparent transition-all flex items-center justify-center gap-2';
      fieldMobile.classList.remove('hidden');
      fieldEmail.classList.add('hidden');
    });
  }

  // Check existing session on load
  checkAuthSession();
});

// Request OTP (Handles both Login and Signup)
async function handleRequestOtp() {
  let btn;
  let payload = { mode: currentAuthMode };

  if (currentAuthMode === 'signup') {
    btn = document.getElementById('btn-signup-submit');
    const name = document.getElementById('signup-name').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const mobile = document.getElementById('signup-mobile').value.trim();
    const verifyChannel = document.querySelector('input[name="signup-channel"]:checked')?.value || 'email';

    if (!name) {
      showToast('Please enter your full name', 'warning');
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Please enter a valid email address', 'warning');
      return;
    }
    if (!mobile || mobile.replace(/\D/g, '').length < 8) {
      showToast('Please enter a valid mobile number with country code', 'warning');
      return;
    }

    currentAuthType = verifyChannel;
    pendingIdentifier = verifyChannel === 'email' ? email : mobile;

    payload.type = verifyChannel;
    payload.identifier = pendingIdentifier;
    payload.name = name;
    payload.email = email;
    payload.mobile = mobile;

  } else {
    // Mode is 'login'
    btn = document.getElementById('btn-send-otp');
    const inputEmail = document.getElementById('input-email');
    const inputMobile = document.getElementById('input-mobile');
    const identifier = currentAuthType === 'email' ? inputEmail.value.trim() : inputMobile.value.trim();

    if (!identifier) {
      showToast(`Please enter your ${currentAuthType === 'email' ? 'email address' : 'mobile number'}`, 'warning');
      return;
    }

    pendingIdentifier = identifier;
    payload.type = currentAuthType;
    payload.identifier = pendingIdentifier;
  }

  btn.disabled = true;
  const originalHtml = btn.innerHTML;
  btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-sm"></i> <span>Processing...</span>`;

  try {
    const res = await fetch('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to request verification code');
    }

    showToast(data.message || 'Verification code dispatched!', 'success');

    // Move to step 2: OTP screen
    document.getElementById('auth-step-input').classList.add('hidden');
    document.getElementById('auth-step-otp').classList.remove('hidden');
    document.getElementById('display-target-identifier').innerText = pendingIdentifier;
    document.getElementById('otp-header-subtitle').innerText = currentAuthMode === 'signup'
      ? 'Confirming your new account registration'
      : 'Sign in verification';

    // Handle preview OTP banner if in dev / preview mode
    const previewBanner = document.getElementById('preview-otp-banner');
    const previewValue = document.getElementById('preview-otp-value');
    if (data.previewOtp) {
      previewValue.innerText = data.previewOtp;
      previewValue.onclick = () => {
        document.getElementById('input-otp').value = data.previewOtp;
      };
      previewBanner.classList.remove('hidden');
    } else {
      previewBanner.classList.add('hidden');
    }

    document.getElementById('input-otp').value = '';
    document.getElementById('input-otp').focus();

    // Start resend countdown
    startResendTimer();

  } catch (err) {
    showToast(err.message, 'error');
    if (err.message.includes('already exists') && currentAuthMode === 'signup') {
      setTimeout(() => setAuthMode('login'), 1500);
    } else if (err.message.includes('sign up first') && currentAuthMode === 'login') {
      setTimeout(() => setAuthMode('signup'), 1500);
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

// Resend OTP
async function handleResendOtp() {
  if (resendCountdown > 0) return;
  await handleRequestOtp();
}

function startResendTimer() {
  clearInterval(resendTimer);
  resendCountdown = 60;
  const resendBtn = document.getElementById('btn-resend-otp');

  resendTimer = setInterval(() => {
    resendCountdown--;
    if (resendCountdown <= 0) {
      clearInterval(resendTimer);
      resendBtn.innerText = 'Resend Code';
      resendBtn.classList.remove('text-slate-500', 'cursor-not-allowed');
      resendBtn.classList.add('text-cyan-300', 'hover:text-cyan-200');
    } else {
      resendBtn.innerText = `Resend in ${resendCountdown}s`;
      resendBtn.classList.add('text-slate-500', 'cursor-not-allowed');
      resendBtn.classList.remove('text-cyan-300', 'hover:text-cyan-200');
    }
  }, 1000);
}

// Back to Step 1
function backToStepInput() {
  clearInterval(resendTimer);
  document.getElementById('auth-step-otp').classList.add('hidden');
  document.getElementById('auth-step-input').classList.remove('hidden');
}

// Verify OTP
async function handleVerifyOtp() {
  const code = document.getElementById('input-otp').value.trim();

  if (!code || code.length !== 6) {
    showToast('Please enter the 6-digit verification code', 'warning');
    return;
  }

  const btn = document.getElementById('btn-verify-otp');
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-sm"></i> <span>Unlocking Vault...</span>`;

  try {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: currentAuthType,
        identifier: pendingIdentifier,
        code,
        mode: currentAuthMode
      })
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Verification failed');
    }

    showToast(data.isNewUser ? 'Account registered! Opening vault...' : 'OTP verified! Opening vault...', 'success');

    // Animate 3D vault door opening before transitioning into the dashboard
    if (window.Vault3D && typeof window.Vault3D.openVaultDoor === 'function') {
      await window.Vault3D.openVaultDoor();
    }

    currentUser = data.user;
    updateUserInterface(currentUser);

  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i class="fa-solid fa-lock-open text-xs"></i> <span>Verify & Access Vault</span>`;
  }
}

// Check if user already has active session
async function checkAuthSession() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.user) {
        currentUser = data.user;
        updateUserInterface(currentUser);
      }
    }
  } catch (e) {
    // No active session
  }
}

// Update UI based on logged in user
function updateUserInterface(user) {
  if (!user) {
    document.getElementById('auth-section').classList.remove('hidden');
    document.getElementById('dashboard-section').classList.add('hidden');
    if (window.Vault3D) {
      window.Vault3D.resetVaultDoor();
      window.Vault3D.setMode('auth');
    }
    return;
  }

  document.getElementById('auth-section').classList.add('hidden');
  document.getElementById('dashboard-section').classList.remove('hidden');

  if (window.Vault3D) {
    window.Vault3D.setMode('dashboard');
  }

  const primaryText = user.name || user.email || user.mobile || 'User';
  const secondaryText = user.mobile ? `Phone: ${user.mobile}` : (user.email ? `Email: ${user.email}` : 'No phone linked');

  document.getElementById('user-display-primary').innerText = primaryText;
  document.getElementById('user-display-secondary').innerText = secondaryText;

  const initials = (user.name || primaryText).slice(0, 2).toUpperCase();
  document.getElementById('user-initials').innerText = initials;

  if (typeof initDashboard === 'function') {
    initDashboard();
  }
}

// Profile Modal Management
function openProfileModal() {
  if (!currentUser) return;
  document.getElementById('profile-input-name').value = currentUser.name || '';
  document.getElementById('profile-input-email').value = currentUser.email || '';
  document.getElementById('profile-input-mobile').value = currentUser.mobile || '';
  document.getElementById('modal-profile').classList.remove('hidden');
}

function closeProfileModal() {
  document.getElementById('modal-profile').classList.add('hidden');
}

// Update profile submit
async function handleUpdateProfile() {
  const name = document.getElementById('profile-input-name').value.trim();
  const email = document.getElementById('profile-input-email').value.trim();
  const mobile = document.getElementById('profile-input-mobile').value.trim();

  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, mobile })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to update profile');
    }

    currentUser = data.user;
    updateUserInterface(currentUser);
    closeProfileModal();
    showToast('Profile updated successfully!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Logout
async function handleLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (e) {
    console.error(e);
  }
  currentUser = null;
  location.reload();
}
