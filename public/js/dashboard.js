// Dashboard & File Management Logic

let stagedFiles = [];
let userFiles = [];
let userFolders = [];
let trashFiles = [];
let currentFolderId = 'root';
let isStarredFilterActive = false;
let isTrashViewActive = false;
let selectedFileIds = new Set();
let movingFile = { fileId: null, fileName: '' };
let batchMoveMode = false;
let healthCheckTimer = null;

function initDashboard() {
  setupDropZone();
  loadUserFolders();
  loadUserFiles();
  loadStats();
  checkDbHealth();
  syncNavigationState();
  if (!healthCheckTimer) {
    healthCheckTimer = setInterval(checkDbHealth, 30000);
  }
}

// Keyboard Accessibility: Escape closes any open modal
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  ['modal-profile', 'modal-preview', 'modal-share', 'modal-folder-create', 'modal-folder-rename', 'modal-file-move'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) {
      el.classList.add('hidden');
      if (id === 'modal-preview') {
        const area = document.getElementById('preview-content-area');
        if (area) area.innerHTML = '';
      }
    }
  });
});

// Navigation helpers for Laptop Left Sidebar + Mobile Bottom Nav
function navToSection(section) {
  if (section === 'home') {
    if (isTrashViewActive) toggleTrashView(false);
    if (isStarredFilterActive) toggleStarredFilter();
    navigateToFolder('root');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (section === 'upload') {
    const uploadPanel = document.getElementById('upload-panel');
    uploadPanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (section === 'starred') {
    if (isTrashViewActive) toggleTrashView(false);
    if (!isStarredFilterActive) toggleStarredFilter();
    document.getElementById('files-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (section === 'trash') {
    if (!isTrashViewActive) {
      toggleTrashView(true);
    }
    document.getElementById('files-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  syncNavigationState(section);
}

function triggerQuickUpload() {
  const uploadPanel = document.getElementById('upload-panel');
  uploadPanel?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const fileInput = document.getElementById('file-input');
  if (fileInput) fileInput.click();
}

function setSidebarCategory(category) {
  const select = document.getElementById('select-filter-category');
  if (select) {
    select.value = category;
  }
  syncCategoryButtons(category);
  filterFiles();
}

function onCategorySelectChange() {
  const select = document.getElementById('select-filter-category');
  if (select) {
    syncCategoryButtons(select.value);
  }
  filterFiles();
}

function syncCategoryButtons(activeCat) {
  document.querySelectorAll('.sidebar-cat-btn').forEach((btn) => {
    const isMatch = btn.dataset.cat === activeCat;
    if (isMatch) {
      btn.className = 'sidebar-cat-btn w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 bg-cyan-500/15 text-cyan-200 border border-cyan-400/30 transition';
    } else {
      btn.className = 'sidebar-cat-btn w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 text-slate-300 hover:bg-slate-800/70 border border-transparent transition';
    }
  });
}

function syncNavigationState(explicitSection) {
  let active = explicitSection;
  if (!active) {
    if (isTrashViewActive) active = 'trash';
    else if (isStarredFilterActive) active = 'starred';
    else active = 'home';
  }

  document.querySelectorAll('.sidebar-nav-btn').forEach((btn) => {
    const isMatch = btn.dataset.nav === active;
    if (isMatch) {
      btn.className = 'sidebar-nav-btn w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between bg-cyan-500/15 text-cyan-200 border border-cyan-400/30 transition';
    } else {
      btn.className = 'sidebar-nav-btn w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent transition';
    }
    // Re-wrap non-trash buttons nicely (only trash has badge child on right)
    if (btn.dataset.nav !== 'trash') {
      btn.classList.remove('justify-between');
      btn.classList.add('gap-3');
    }
  });

  document.querySelectorAll('.mobile-nav-btn').forEach((btn) => {
    const isMatch = btn.dataset.nav === active;
    if (isMatch) {
      btn.className = 'mobile-nav-btn relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-cyan-300 bg-cyan-500/15 transition';
    } else {
      btn.className = 'mobile-nav-btn relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-400 transition';
    }
  });
}

// Check Database Ping & Health
async function checkDbHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const badge = document.getElementById('db-health-badge');
    const text = document.getElementById('db-status-text');

    if (data.status === 'online') {
      badge.className = 'hidden sm:inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs bg-emerald-500/10 text-emerald-300 border border-emerald-400/25';
      text.innerText = `Valkey Cloud: Online (${data.latencyMs}ms)`;
    } else {
      badge.className = 'hidden sm:inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs bg-amber-500/10 text-amber-300 border border-amber-400/25';
      text.innerText = 'Valkey: Degraded';
    }
  } catch (err) {
    const text = document.getElementById('db-status-text');
    if (text) text.innerText = 'Valkey: Offline';
  }
}

// Setup Drag & Drop File Upload
function setupDropZone() {
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');

  if (!dropZone || !fileInput) return;

  dropZone.onclick = () => fileInput.click();

  fileInput.onchange = (e) => {
    handleFilesSelected(Array.from(e.target.files));
    fileInput.value = '';
  };

  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('dropzone-active');
    }, false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('dropzone-active');
    }, false);
  });

  dropZone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = Array.from(dt.files);
    handleFilesSelected(files);
  }, false);
}

// Handle Staged Files
function handleFilesSelected(newFiles) {
  if (!newFiles || newFiles.length === 0) return;

  stagedFiles = [...stagedFiles, ...newFiles];
  renderStagedFiles();
}

function renderStagedFiles() {
  const container = document.getElementById('staging-container');
  const list = document.getElementById('staging-list');
  const countSpan = document.getElementById('staging-count');

  if (stagedFiles.length === 0) {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  countSpan.innerText = stagedFiles.length;

  list.innerHTML = stagedFiles.map((file, idx) => `
    <div class="flex items-center justify-between p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl text-xs">
      <div class="flex items-center gap-2.5 truncate max-w-[82%]">
        <i class="${getFileIconClass(file.name)} text-sm shrink-0"></i>
        <span class="font-medium text-slate-200 truncate">${escapeHtml(file.name)}</span>
        <span class="text-slate-400 text-[11px] font-mono shrink-0">(${formatBytes(file.size)})</span>
      </div>
      <button type="button" onclick="removeStagedFile(${idx})" aria-label="Remove staged file" class="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
  `).join('');
}

function removeStagedFile(index) {
  stagedFiles.splice(index, 1);
  renderStagedFiles();
}

function clearStagedFiles() {
  stagedFiles = [];
  renderStagedFiles();
}

// Upload Staged Files with Live Progress + 3D Cloud Flight
function startFileUpload() {
  if (stagedFiles.length === 0) {
    showToast('Please select at least one file to backup', 'warning');
    return;
  }

  const progressContainer = document.getElementById('upload-progress-container');
  const progressBar = document.getElementById('upload-progress-bar');
  const progressText = document.getElementById('upload-progress-percentage');
  const btn = document.getElementById('btn-start-upload');

  const formData = new FormData();
  for (const file of stagedFiles) {
    formData.append('files', file);
  }
  const targetFolder = document.getElementById('upload-target-folder')?.value || currentFolderId || 'root';
  formData.append('folderId', targetFolder);

  progressContainer.classList.remove('hidden');
  progressBar.style.width = '0%';
  progressText.innerText = '0%';
  btn.disabled = true;
  btn.classList.add('opacity-50', 'cursor-not-allowed');

  if (window.Vault3D) {
    window.Vault3D.setUploadProgress(5, stagedFiles.length);
  }

  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/files/upload', true);

  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) {
      const percent = Math.round((e.loaded / e.total) * 100);
      progressBar.style.width = percent + '%';
      progressText.innerText = percent + '%';
      if (window.Vault3D) {
        window.Vault3D.setUploadProgress(percent, stagedFiles.length);
      }
    }
  };

  xhr.onload = () => {
    btn.disabled = false;
    btn.classList.remove('opacity-50', 'cursor-not-allowed');
    progressContainer.classList.add('hidden');

    if (xhr.status >= 200 && xhr.status < 300) {
      if (window.Vault3D) window.Vault3D.completeUpload();
      try {
        const res = JSON.parse(xhr.responseText);
        showToast(res.message || 'Files backed up successfully to Valkey Redis!', 'success');
        clearStagedFiles();
        loadUserFiles();
        loadUserFolders();
        loadStats();
      } catch (e) {
        showToast('Uploaded successfully', 'success');
      }
    } else {
      if (window.Vault3D) window.Vault3D.resetUpload();
      let errMsg = 'Upload failed';
      try {
        const errRes = JSON.parse(xhr.responseText);
        errMsg = errRes.message || errMsg;
      } catch (e) {}
      showToast(errMsg, 'error');
    }
  };

  xhr.onerror = () => {
    if (window.Vault3D) window.Vault3D.resetUpload();
    btn.disabled = false;
    btn.classList.remove('opacity-50', 'cursor-not-allowed');
    progressContainer.classList.add('hidden');
    showToast('Network error while backing up file', 'error');
  };

  xhr.send(formData);
}

// Load Files List
async function loadUserFiles() {
  const loading = document.getElementById('files-loading');
  const empty = document.getElementById('files-empty');
  const grid = document.getElementById('files-grid');

  loading.classList.remove('hidden');
  empty.classList.add('hidden');
  grid.classList.add('hidden');

  try {
    const res = await fetch('/api/files', { cache: 'no-store' });
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Could not fetch files');
    }

    userFiles = data.files || [];
    filterFiles();

    const lastSync = document.getElementById('stat-last-sync');
    if (lastSync) {
      lastSync.innerText = `Updated at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }

  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    loading.classList.add('hidden');
  }
}

function syncTrashBadges(count) {
  const numeric = Number(count) || 0;
  ['trash-badge-count', 'sidebar-trash-badge', 'mobile-trash-badge'].forEach((badgeId) => {
    const badge = document.getElementById(badgeId);
    if (!badge) return;
    badge.innerText = String(numeric);
    if (numeric > 0) {
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  });
}

// Load Stats & Update 3D Storage Ring
async function loadStats() {
  try {
    const res = await fetch('/api/files/stats', { cache: 'no-store' });
    const data = await res.json();
    if (res.ok && data.success && data.stats) {
      const s = data.stats;
      document.getElementById('stat-total-files').innerText = s.totalFiles || 0;
      document.getElementById('stat-total-size').innerText = s.totalSizeFormatted || '0 B';

      const quotaEl = document.getElementById('stat-quota-total');
      if (quotaEl) quotaEl.innerText = `/ ${s.quotaFormatted || '500 MB'}`;

      const pct = s.usagePercent || 0;
      const progressEl = document.getElementById('stat-storage-progress');
      if (progressEl) progressEl.style.width = `${pct}%`;

      if (window.Vault3D) {
        window.Vault3D.setStorageUsage(pct);
      }

      syncTrashBadges(s.trashCount);
    }
  } catch (e) {
    console.error('Failed to load stats', e);
  }
}

// Filter and Render Files
function filterFiles() {
  const empty = document.getElementById('files-empty');
  const grid = document.getElementById('files-grid');

  const filtered = getVisibleFilteredFiles();

  if (filtered.length === 0) {
    empty.classList.remove('hidden');
    grid.classList.add('hidden');
    if (isTrashViewActive) {
      empty.querySelector('h4').innerText = 'Trash Bin is empty';
      empty.querySelector('p').innerText = 'No deleted files currently in Trash.';
    } else {
      empty.querySelector('h4').innerText = 'No backup files found';
      empty.querySelector('p').innerText = 'Upload documents or adjust your search filter.';
    }
    return;
  }

  empty.classList.add('hidden');
  grid.classList.remove('hidden');

  grid.innerHTML = filtered.map(file => {
    const iconClass = getFileIconClass(file.originalName);
    const dateFormatted = new Date(file.trashedAt || file.uploadDate).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });

    if (isTrashViewActive) {
      return `
        <div class="vault-card-3d bg-slate-900/75 border border-rose-500/35 rounded-2xl p-4 flex flex-col justify-between">
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/25 flex items-center justify-center text-rose-400 text-lg">
              <i class="${iconClass}"></i>
            </div>
            <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/25">
              TRASHED
            </span>
          </div>

          <div class="mb-4">
            <h4 class="text-xs font-bold text-white truncate" title="${escapeHtml(file.originalName)}">
              ${escapeHtml(file.originalName)}
            </h4>
            <div class="flex items-center gap-2 text-[11px] text-slate-400 mt-1 font-mono">
              <span>${formatBytes(file.size)}</span>
              <span>•</span>
              <span class="text-rose-300 font-sans">Trashed ${dateFormatted}</span>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-800 flex items-center gap-2">
            <button onclick="restoreSingleFile('${file.fileId}')" class="touch-target flex-1 py-2 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
              <i class="fa-solid fa-rotate-left text-xs"></i>
              <span>Restore</span>
            </button>
            <button onclick="deletePermanently('${file.fileId}', '${escapeHtml(file.originalName)}')" class="touch-target py-2 px-3 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
              <i class="fa-solid fa-trash-can text-xs"></i>
              <span>Purge</span>
            </button>
          </div>
        </div>
      `;
    }

    const isSelected = selectedFileIds.has(file.fileId);

    return `
      <div class="group vault-card-3d bg-slate-900/70 border ${isSelected ? 'border-cyan-400 ring-2 ring-cyan-400/25 shadow-[0_0_24px_rgba(34,211,238,0.2)]' : 'border-slate-800/90'} rounded-2xl p-4 flex flex-col justify-between">

        <!-- Top File Header -->
        <div class="flex items-start justify-between gap-2 mb-3">
          <div class="flex items-center gap-2.5">
            <label class="touch-target flex items-center justify-center cursor-pointer -m-1.5 p-1.5">
              <input type="checkbox" aria-label="Select ${escapeHtml(file.originalName)}" onchange="toggleSelectFile('${file.fileId}', event)" ${isSelected ? 'checked' : ''} class="w-4 h-4 rounded accent-cyan-400 cursor-pointer" />
            </label>
            <div class="w-10 h-10 rounded-xl bg-slate-950/80 border border-slate-700/80 flex items-center justify-center text-lg">
              <i class="${iconClass}"></i>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <button onclick="toggleStar('${file.fileId}')" aria-label="${file.isStarred ? 'Remove from favorites' : 'Mark as favorite'}" title="${file.isStarred ? 'Remove from favorites' : 'Mark as favorite'}" class="touch-target w-9 h-9 rounded-xl hover:bg-amber-500/15 flex items-center justify-center transition ${file.isStarred ? 'text-amber-400' : 'text-slate-500 hover:text-amber-300'}">
              <i class="${file.isStarred ? 'fa-solid' : 'fa-regular'} fa-star text-sm"></i>
            </button>
            <span class="text-[10px] font-bold font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-950/80 border border-slate-700/70 text-cyan-200">
              ${escapeHtml(file.extension || 'FILE')}
            </span>
          </div>
        </div>

        <!-- File Name & Meta -->
        <div class="mb-4">
          <h4 class="text-xs sm:text-sm font-bold text-white truncate" title="${escapeHtml(file.originalName)}">
            ${escapeHtml(file.originalName)}
          </h4>
          <div class="flex items-center gap-2 text-[11px] text-slate-400 mt-1 font-mono">
            <span>${formatBytes(file.size)}</span>
            <span>•</span>
            <span>${dateFormatted}</span>
          </div>
        </div>

        <!-- Action Buttons (Always visible on mobile & desktop; no hover-only actions) -->
        <div class="pt-3 border-t border-slate-800/90 flex items-center justify-between gap-1.5">
          <button onclick="previewFile('${file.fileId}', '${escapeHtml(file.originalName)}', '${file.mimeType}', ${file.size})" title="Preview" class="touch-target flex-1 py-2 px-2.5 bg-slate-950/70 hover:bg-cyan-500/15 hover:text-cyan-200 border border-slate-800 hover:border-cyan-400/35 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5">
            <i class="fa-regular fa-eye text-xs"></i>
            <span>View</span>
          </button>

          <button onclick="openShareModal('${file.fileId}', '${escapeHtml(file.originalName)}')" aria-label="Share ${escapeHtml(file.originalName)}" title="Share link with expiry & password" class="touch-target w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-950/70 border border-slate-800 hover:bg-cyan-500/15 hover:text-cyan-200 hover:border-cyan-400/35 text-slate-300 flex items-center justify-center transition text-xs">
            <i class="fa-solid fa-share-nodes"></i>
          </button>

          <button onclick="openMoveModal('${file.fileId}', '${escapeHtml(file.originalName)}')" aria-label="Move ${escapeHtml(file.originalName)}" title="Move to folder" class="touch-target w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-950/70 border border-slate-800 hover:bg-cyan-500/15 hover:text-cyan-200 hover:border-cyan-400/35 text-slate-300 flex items-center justify-center transition text-xs">
            <i class="fa-solid fa-folder-tree"></i>
          </button>

          <a href="/api/files/${file.fileId}/download" download aria-label="Download ${escapeHtml(file.originalName)}" title="Download file from Valkey" class="touch-target w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-950/70 border border-slate-800 hover:bg-emerald-500/15 hover:text-emerald-300 hover:border-emerald-400/35 text-slate-300 flex items-center justify-center transition text-xs">
            <i class="fa-solid fa-download"></i>
          </a>

          <button onclick="confirmDeleteFile('${file.fileId}', '${escapeHtml(file.originalName)}')" aria-label="Move ${escapeHtml(file.originalName)} to Trash" title="Move to Trash" class="touch-target w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-950/70 border border-slate-800 hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-400/35 text-slate-300 flex items-center justify-center transition text-xs">
            <i class="fa-regular fa-trash-can"></i>
          </button>
        </div>

      </div>
    `;
  }).join('');

  if (window.Vault3D) {
    window.Vault3D.refreshCardTilt();
  }
}

// Preview File Modal
function previewFile(fileId, filename, mimeType, size) {
  const modal = document.getElementById('modal-preview');
  const filenameEl = document.getElementById('preview-filename');
  const filesizeEl = document.getElementById('preview-filesize');
  const iconEl = document.getElementById('preview-icon');
  const contentArea = document.getElementById('preview-content-area');
  const downloadBtn = document.getElementById('preview-download-btn');

  filenameEl.innerText = filename;
  filesizeEl.innerText = `(${formatBytes(size)})`;
  iconEl.innerHTML = `<i class="${getFileIconClass(filename)}"></i>`;
  downloadBtn.href = `/api/files/${fileId}/download`;

  const previewUrl = `/api/files/${fileId}/preview`;

  if (mimeType.startsWith('image/')) {
    contentArea.innerHTML = `<img src="${previewUrl}" alt="${escapeHtml(filename)}" class="max-h-[65vh] max-w-full rounded-xl object-contain shadow-lg" />`;
  } else if (mimeType.startsWith('audio/')) {
    contentArea.innerHTML = `
      <div class="text-center p-6 sm:p-8 vault-glass rounded-2xl w-full max-w-md">
        <i class="fa-solid fa-music text-4xl text-cyan-400 mb-4"></i>
        <audio controls class="w-full">
          <source src="${previewUrl}" type="${mimeType}">
          Your browser does not support audio playback.
        </audio>
      </div>`;
  } else if (mimeType.startsWith('video/')) {
    contentArea.innerHTML = `
      <video controls class="max-h-[65vh] max-w-full rounded-xl shadow-lg">
        <source src="${previewUrl}" type="${mimeType}">
        Your browser does not support video playback.
      </video>`;
  } else if (mimeType === 'application/pdf') {
    contentArea.innerHTML = `<iframe src="${previewUrl}" class="w-full h-[65vh] rounded-xl border border-slate-700 bg-white"></iframe>`;
  } else if (mimeType.startsWith('text/') || mimeType.includes('json') || mimeType.includes('javascript') || mimeType.includes('xml')) {
    contentArea.innerHTML = `<div class="p-4 text-center text-slate-400"><i class="fa-solid fa-circle-notch fa-spin text-xl text-cyan-400"></i> Loading text...</div>`;
    fetch(previewUrl)
      .then(res => res.text())
      .then(txt => {
        contentArea.innerHTML = `<pre class="w-full h-[65vh] overflow-auto p-4 bg-slate-950 text-cyan-100 border border-slate-800 rounded-xl font-mono text-xs select-text text-left">${escapeHtml(txt.slice(0, 50000))}</pre>`;
      })
      .catch(() => {
        contentArea.innerHTML = `<p class="text-rose-400 text-xs">Could not load text preview.</p>`;
      });
  } else {
    contentArea.innerHTML = `
      <div class="text-center p-6 sm:p-8 vault-glass rounded-2xl max-w-sm">
        <div class="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center mx-auto mb-4 text-2xl">
          <i class="${getFileIconClass(filename)}"></i>
        </div>
        <p class="font-bold text-white text-sm mb-1 break-all">${escapeHtml(filename)}</p>
        <p class="text-xs text-slate-400 mb-4">This binary file format is safely backed up in Valkey Redis. Download to view.</p>
        <a href="${previewUrl}" download class="touch-target inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 rounded-xl text-xs font-bold shadow transition">
          <i class="fa-solid fa-download"></i>
          <span>Download File</span>
        </a>
      </div>`;
  }

  modal.classList.remove('hidden');
}

function closePreviewModal() {
  document.getElementById('modal-preview').classList.add('hidden');
  document.getElementById('preview-content-area').innerHTML = '';
}

// Helpers
function getFileCategory(ext) {
  ext = (ext || '').toLowerCase();
  const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'bmp', 'ico'];
  const docExts = ['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'md'];
  const archiveExts = ['zip', 'rar', '7z', 'tar', 'gz', 'bz2'];
  const mediaExts = ['mp3', 'wav', 'ogg', 'mp4', 'mov', 'avi', 'mkv', 'webm', 'flac'];

  if (imageExts.includes(ext)) return 'images';
  if (docExts.includes(ext)) return 'documents';
  if (archiveExts.includes(ext)) return 'archives';
  if (mediaExts.includes(ext)) return 'media';
  return 'other';
}

function getFileIconClass(filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  switch (ext) {
    case 'pdf': return 'fa-solid fa-file-pdf text-rose-400';
    case 'doc':
    case 'docx': return 'fa-solid fa-file-word text-sky-400';
    case 'xls':
    case 'xlsx':
    case 'csv': return 'fa-solid fa-file-excel text-emerald-400';
    case 'ppt':
    case 'pptx': return 'fa-solid fa-file-powerpoint text-orange-400';
    case 'zip':
    case 'rar':
    case '7z':
    case 'tar':
    case 'gz': return 'fa-solid fa-file-zipper text-amber-400';
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
    case 'webp':
    case 'svg': return 'fa-solid fa-file-image text-purple-400';
    case 'mp3':
    case 'wav':
    case 'ogg': return 'fa-solid fa-file-audio text-pink-400';
    case 'mp4':
    case 'mov':
    case 'avi':
    case 'webm': return 'fa-solid fa-file-video text-red-400';
    case 'js':
    case 'ts':
    case 'py':
    case 'html':
    case 'css':
    case 'json': return 'fa-solid fa-file-code text-cyan-400';
    default: return 'fa-solid fa-file text-slate-400';
  }
}

function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================
// 🔗 SHAREABLE LINKS FEATURE
// ==========================================

let currentShareFile = { fileId: null, fileName: '' };

function openShareModal(fileId, fileName) {
  currentShareFile = { fileId, fileName };
  document.getElementById('share-modal-filename').innerText = fileName;
  document.getElementById('share-result-container').classList.add('hidden');
  document.getElementById('share-password-toggle').checked = false;
  document.getElementById('share-password-input-group').classList.add('hidden');
  document.getElementById('share-password-input').value = '';
  document.getElementById('share-expiry-select').value = '86400';
  document.getElementById('share-downloads-select').value = '0';
  document.getElementById('modal-share').classList.remove('hidden');

  loadActiveShares(fileId);
}

function openShareFromPreview() {
  const previewFilename = document.getElementById('preview-filename').innerText;
  const file = userFiles.find(f => f.originalName === previewFilename);
  if (file) {
    closePreviewModal();
    openShareModal(file.fileId, file.originalName);
  }
}

function closeShareModal() {
  document.getElementById('modal-share').classList.add('hidden');
  currentShareFile = { fileId: null, fileName: '' };
}

function toggleSharePasswordInput() {
  const isChecked = document.getElementById('share-password-toggle').checked;
  const inputGroup = document.getElementById('share-password-input-group');
  if (isChecked) {
    inputGroup.classList.remove('hidden');
    document.getElementById('share-password-input').focus();
  } else {
    inputGroup.classList.add('hidden');
    document.getElementById('share-password-input').value = '';
  }
}

async function handleCreateShareLink() {
  if (!currentShareFile.fileId) return;

  const btn = document.getElementById('btn-create-share');
  const expiry = document.getElementById('share-expiry-select').value;
  const maxDl = document.getElementById('share-downloads-select').value;
  const hasPwd = document.getElementById('share-password-toggle').checked;
  const pwd = hasPwd ? document.getElementById('share-password-input').value.trim() : '';

  if (hasPwd && !pwd) {
    showToast('Please enter a password or uncheck the password option', 'warning');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Generating...`;

  try {
    const res = await fetch('/api/shares/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId: currentShareFile.fileId,
        expiresIn: parseInt(expiry),
        maxDownloads: parseInt(maxDl),
        password: pwd
      })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to create share link');
    }

    const resultBox = document.getElementById('share-result-container');
    const resultUrl = document.getElementById('share-result-url');
    const badges = document.getElementById('share-result-badges');

    resultUrl.value = data.shareUrl;
    badges.innerHTML = [
      data.share.hasPassword ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 font-semibold"><i class="fa-solid fa-lock text-[9px]"></i> Password</span>' : '',
      data.share.maxDownloads > 0 ? `<span class="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 font-semibold">Max ${data.share.maxDownloads} DL</span>` : '',
      `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 font-semibold">${data.share.expiresIn > 0 ? formatExpiryBadge(data.share.expiresIn) : 'No Expiry'}</span>`
    ].filter(Boolean).join(' ');

    resultBox.classList.remove('hidden');
    showToast('Secure share link created!', 'success');

    loadActiveShares(currentShareFile.fileId);

  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i class="fa-solid fa-link"></i> <span>Create Secure Link</span>`;
  }
}

function formatExpiryBadge(seconds) {
  if (seconds <= 3600) return '1h Expiry';
  if (seconds <= 86400) return '24h Expiry';
  if (seconds <= 259200) return '3d Expiry';
  if (seconds <= 604800) return '7d Expiry';
  return 'Limited Expiry';
}

function copyGeneratedShareLink() {
  const input = document.getElementById('share-result-url');
  copyToClipboard(input.value);
  const copyBtn = document.getElementById('btn-copy-share');
  const copyText = document.getElementById('copy-btn-text');
  copyText.innerText = 'Copied!';
  copyBtn.classList.add('bg-emerald-400');
  setTimeout(() => {
    copyText.innerText = 'Copy';
    copyBtn.classList.remove('bg-emerald-400');
  }, 2000);
}

function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text);
  } else {
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }
  showToast('Link copied to clipboard!', 'info');
}

async function loadActiveShares(fileId) {
  const container = document.getElementById('active-shares-list');
  const countEl = document.getElementById('active-shares-count');
  container.innerHTML = `<div class="text-center py-4 text-slate-400 text-xs"><i class="fa-solid fa-circle-notch fa-spin mr-1 text-cyan-400"></i> Loading active links...</div>`;

  try {
    const res = await fetch(`/api/shares/file/${fileId}`);
    const data = await res.json();

    if (!res.ok || !data.success || !data.shares || data.shares.length === 0) {
      container.innerHTML = `<div class="text-center py-4 text-slate-400 text-xs">No active links for this file</div>`;
      countEl.innerText = '0';
      return;
    }

    countEl.innerText = data.shares.length;
    const origin = window.location.origin;

    container.innerHTML = data.shares.map(s => {
      const shareUrl = `${origin}/share/${s.shareId}`;
      const expiresFormatted = s.expiresAt === 'never' ? 'Never' : new Date(s.expiresAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      const dlInfo = s.maxDownloads > 0 ? `${s.downloadsCount}/${s.maxDownloads} downloads` : `${s.downloadsCount} downloads`;

      return `
        <div class="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl text-xs flex items-center justify-between gap-2">
          <div class="truncate flex-1">
            <div class="flex items-center gap-1.5">
              <span class="font-mono text-cyan-200 font-semibold truncate">${s.shareId}</span>
              ${s.hasPassword ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold"><i class="fa-solid fa-lock text-[8px]"></i> PWD</span>' : ''}
              ${s.maxDownloads > 0 ? `<span class="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">Burn</span>` : ''}
            </div>
            <div class="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5">
              <span><i class="fa-solid fa-download text-[9px]"></i> ${dlInfo}</span>
              <span>•</span>
              <span><i class="fa-regular fa-clock text-[9px]"></i> Exp: ${expiresFormatted}</span>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button onclick="copyToClipboard('${shareUrl}')" aria-label="Copy share link" title="Copy share link" class="touch-target w-9 h-9 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40 flex items-center justify-center transition text-xs">
              <i class="fa-regular fa-copy"></i>
            </button>
            <button onclick="revokeShare('${s.shareId}', '${fileId}')" aria-label="Revoke share link" title="Revoke this link immediately" class="touch-target w-9 h-9 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-rose-300 hover:border-rose-400/40 hover:bg-rose-500/15 flex items-center justify-center transition text-xs">
              <i class="fa-regular fa-trash-can"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');

  } catch (err) {
    container.innerHTML = `<div class="text-center py-4 text-rose-400 text-xs">Error loading active links</div>`;
  }
}

async function revokeShare(shareId, fileId) {
  if (!confirm('Are you sure you want to revoke this share link? Anyone with this link will immediately lose access.')) {
    return;
  }

  try {
    const res = await fetch(`/api/shares/${shareId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to revoke link');
    }
    showToast('Share link revoked successfully', 'info');
    loadActiveShares(fileId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// 📁 3D FOLDERS & ⭐ STARRED FAVORITES FEATURE
// ==========================================

async function loadUserFolders() {
  try {
    const res = await fetch('/api/folders', { cache: 'no-store' });
    const data = await res.json();
    if (res.ok && data.success && Array.isArray(data.folders)) {
      userFolders = data.folders;
      renderFolders();
      updateUploadFolderSelect();
    }
  } catch (err) {
    console.error('Failed to load folders:', err);
  }
}

function getFolder3DPalette(color) {
  switch (color) {
    case 'emerald':
      return { back: '#065f46', front: 'linear-gradient(155deg, #34d399, #059669)', tab: '#10b981', glow: 'hover:border-emerald-400/50' };
    case 'amber':
      return { back: '#92400e', front: 'linear-gradient(155deg, #fbbf24, #d97706)', tab: '#f59e0b', glow: 'hover:border-amber-400/50' };
    case 'rose':
      return { back: '#9f1239', front: 'linear-gradient(155deg, #fb7185, #e11d48)', tab: '#f43f5e', glow: 'hover:border-rose-400/50' };
    case 'purple':
      return { back: '#5b21b6', front: 'linear-gradient(155deg, #a78bfa, #7c3aed)', tab: '#8b5cf6', glow: 'hover:border-purple-400/50' };
    case 'blue':
      return { back: '#1e40af', front: 'linear-gradient(155deg, #60a5fa, #2563eb)', tab: '#3b82f6', glow: 'hover:border-blue-400/50' };
    default:
      return { back: '#3730a3', front: 'linear-gradient(155deg, #818cf8, #4f46e5)', tab: '#6366f1', glow: 'hover:border-indigo-400/50' };
  }
}

function openFolderWithAnimation(cardEl, folderId) {
  if (cardEl) {
    cardEl.classList.add('folder-opening');
  }
  setTimeout(() => {
    navigateToFolder(folderId);
  }, 160);
}

function renderFolders() {
  const section = document.getElementById('folders-section');
  const grid = document.getElementById('folders-grid');
  if (!section || !grid) return;

  if (currentFolderId !== 'root' || isStarredFilterActive || isTrashViewActive || userFolders.length === 0) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  grid.innerHTML = userFolders.map(folder => {
    const p = getFolder3DPalette(folder.color);
    return `
      <div
        role="button"
        tabindex="0"
        aria-label="Open folder ${escapeHtml(folder.name)}"
        onclick="openFolderWithAnimation(this, '${folder.folderId}')"
        onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openFolderWithAnimation(this, '${folder.folderId}');}"
        class="folder-3d-card vault-card-3d touch-target cursor-pointer bg-slate-900/75 border border-slate-800 ${p.glow} rounded-2xl p-3.5 transition flex items-center gap-3.5 group"
      >
        <div class="folder-3d-icon" aria-hidden="true">
          <div class="folder-3d-tab" style="background: ${p.tab};"></div>
          <div class="folder-3d-back" style="background: ${p.back};"></div>
          <div class="folder-3d-paper"></div>
          <div class="folder-3d-front" style="background: ${p.front};"></div>
        </div>
        <div class="truncate flex-1">
          <h5 class="text-xs sm:text-sm font-bold text-white truncate" title="${escapeHtml(folder.name)}">${escapeHtml(folder.name)}</h5>
          <span class="text-[11px] text-slate-400 font-medium">${folder.fileCount || 0} file${(folder.fileCount === 1) ? '' : 's'}</span>
        </div>
      </div>
    `;
  }).join('');

  if (window.Vault3D) {
    window.Vault3D.refreshCardTilt();
  }
}

function navigateToFolder(folderId) {
  currentFolderId = folderId;
  const sep = document.getElementById('breadcrumb-separator');
  const currentBadge = document.getElementById('breadcrumb-current-folder');
  const currentName = document.getElementById('breadcrumb-folder-name');
  const actionsBar = document.getElementById('folder-actions-bar');

  if (folderId === 'root') {
    sep?.classList.add('hidden');
    currentBadge?.classList.add('hidden');
    actionsBar?.classList.add('hidden');
  } else {
    const f = userFolders.find(x => x.folderId === folderId);
    if (f) {
      currentName.innerText = f.name;
      sep?.classList.remove('hidden');
      currentBadge?.classList.remove('hidden');
      actionsBar?.classList.remove('hidden');
    }
  }

  updateUploadFolderSelect();
  renderFolders();
  filterFiles();
  syncNavigationState();
}

function updateUploadFolderSelect() {
  const select = document.getElementById('upload-target-folder');
  if (!select) return;

  const options = [
    `<option value="root">📁 Home (Root)</option>`,
    ...userFolders.map(f => `<option value="${f.folderId}" ${currentFolderId === f.folderId ? 'selected' : ''}>📁 ${escapeHtml(f.name)}</option>`)
  ];
  select.innerHTML = options.join('');
  if (currentFolderId && currentFolderId !== 'root') {
    select.value = currentFolderId;
  }
}

function toggleStarredFilter() {
  isStarredFilterActive = !isStarredFilterActive;
  const btn = document.getElementById('btn-filter-starred');
  const icon = document.getElementById('filter-star-icon');

  if (isStarredFilterActive) {
    btn.className = 'touch-target px-3 py-2 text-xs font-semibold bg-amber-500/20 text-amber-200 rounded-xl transition flex items-center gap-1.5 border border-amber-400/45';
    icon.className = 'fa-solid fa-star text-amber-400';
  } else {
    btn.className = 'touch-target px-3 py-2 text-xs font-semibold bg-slate-900/70 text-slate-300 hover:bg-amber-500/15 hover:text-amber-300 rounded-xl transition flex items-center gap-1.5 border border-slate-700/80';
    icon.className = 'fa-regular fa-star text-amber-400';
  }

  renderFolders();
  filterFiles();
  syncNavigationState();
}

async function toggleStar(fileId) {
  const file = userFiles.find(f => f.fileId === fileId);
  if (!file) return;

  file.isStarred = !file.isStarred;
  filterFiles();

  try {
    const res = await fetch(`/api/files/${fileId}/star`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to update favorite status');
    }
    showToast(data.message || (file.isStarred ? 'Added to Starred' : 'Removed from Starred'), 'info');
  } catch (err) {
    file.isStarred = !file.isStarred;
    filterFiles();
    showToast(err.message, 'error');
  }
}

// Folder Modals
function openCreateFolderModal() {
  document.getElementById('input-folder-name').value = '';
  document.getElementById('modal-folder-create').classList.remove('hidden');
  document.getElementById('input-folder-name').focus();
}

function closeCreateFolderModal() {
  document.getElementById('modal-folder-create').classList.add('hidden');
}

async function handleCreateFolder() {
  const name = document.getElementById('input-folder-name').value.trim();
  const color = document.querySelector('input[name="folder-color"]:checked')?.value || 'indigo';

  if (!name) return;

  const btn = document.getElementById('btn-save-folder');
  btn.disabled = true;
  btn.innerText = 'Creating...';

  try {
    const res = await fetch('/api/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to create folder');
    }

    showToast(`Folder "${data.folder.name}" created!`, 'success');
    closeCreateFolderModal();
    await loadUserFolders();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerText = 'Create Folder';
  }
}

function openRenameCurrentFolderModal() {
  const f = userFolders.find(x => x.folderId === currentFolderId);
  if (!f) return;
  document.getElementById('input-rename-folder-name').value = f.name;
  document.getElementById('modal-folder-rename').classList.remove('hidden');
  document.getElementById('input-rename-folder-name').focus();
}

function closeRenameFolderModal() {
  document.getElementById('modal-folder-rename').classList.add('hidden');
}

async function handleRenameFolder() {
  const newName = document.getElementById('input-rename-folder-name').value.trim();
  if (!newName) return;

  try {
    const res = await fetch(`/api/folders/${currentFolderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to rename folder');
    }

    showToast('Folder renamed successfully', 'success');
    closeRenameFolderModal();
    await loadUserFolders();
    navigateToFolder(currentFolderId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteCurrentFolder() {
  const f = userFolders.find(x => x.folderId === currentFolderId);
  if (!f) return;

  if (!confirm(`Delete folder "${f.name}"? Any files inside will be safely moved to Home.`)) {
    return;
  }

  try {
    const res = await fetch(`/api/folders/${currentFolderId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to delete folder');
    }

    showToast(data.message || 'Folder deleted', 'info');
    navigateToFolder('root');
    await Promise.all([loadUserFolders(), loadUserFiles()]);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Move File Modal
function openMoveModal(fileId, fileName) {
  batchMoveMode = false;
  movingFile = { fileId, fileName };
  document.getElementById('move-file-name').innerText = fileName;

  const currentFile = userFiles.find(f => f.fileId === fileId);
  const currentFId = currentFile?.folderId || 'root';

  const container = document.getElementById('move-folder-options');
  const destinations = [
    { folderId: 'root', name: 'Home (Root)', icon: 'fa-house', isCurrent: currentFId === 'root' },
    ...userFolders.map(f => ({
      folderId: f.folderId,
      name: f.name,
      icon: 'fa-folder',
      color: f.color,
      isCurrent: currentFId === f.folderId
    }))
  ];

  container.innerHTML = destinations.map(d => `
    <button type="button" onclick="handleMoveFile('${d.folderId}')" class="w-full touch-target p-3 rounded-xl border ${d.isCurrent ? 'border-cyan-400/50 bg-cyan-500/10 cursor-default' : 'border-slate-800 bg-slate-950/60 hover:border-cyan-400/40 hover:bg-slate-900 cursor-pointer'} transition flex items-center justify-between text-left">
      <div class="flex items-center gap-2.5 min-w-0">
        <i class="fa-solid ${d.icon} ${d.isCurrent ? 'text-cyan-400' : 'text-slate-400'} text-base shrink-0"></i>
        <span class="text-xs font-semibold truncate ${d.isCurrent ? 'text-cyan-200' : 'text-slate-200'}">${escapeHtml(d.name)}</span>
      </div>
      ${d.isCurrent ? '<span class="text-[10px] font-bold text-cyan-300 uppercase tracking-wider shrink-0">Current</span>' : '<span class="text-xs text-cyan-300 font-semibold shrink-0">Move Here →</span>'}
    </button>
  `).join('');

  document.getElementById('modal-file-move').classList.remove('hidden');
}

function closeMoveModal() {
  document.getElementById('modal-file-move').classList.add('hidden');
  movingFile = { fileId: null, fileName: '' };
  batchMoveMode = false;
}

async function handleMoveFile(targetFolderId) {
  if (batchMoveMode) {
    try {
      const res = await fetch('/api/files/batch/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: Array.from(selectedFileIds), folderId: targetFolderId })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to move files');
      }

      showToast(data.message || 'Files moved successfully', 'success');
      closeMoveModal();
      clearSelectedFiles();
      await Promise.all([loadUserFolders(), loadUserFiles()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
    return;
  }

  if (!movingFile.fileId) return;

  const currentFile = userFiles.find(f => f.fileId === movingFile.fileId);
  if (currentFile && (currentFile.folderId || 'root') === targetFolderId) {
    closeMoveModal();
    return;
  }

  try {
    const res = await fetch(`/api/files/${movingFile.fileId}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: targetFolderId })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to move file');
    }

    showToast(data.message || 'File moved successfully', 'success');
    closeMoveModal();
    await Promise.all([loadUserFolders(), loadUserFiles()]);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function refreshDashboardData() {
  await Promise.all([loadStats(), loadUserFolders(), loadUserFiles()]);
  showToast('Dashboard updated', 'info');
}

// ==========================================
// 📦 MULTI-SELECT & BATCH ACTIONS
// ==========================================

function toggleSelectFile(fileId, event) {
  if (event) event.stopPropagation();
  if (selectedFileIds.has(fileId)) {
    selectedFileIds.delete(fileId);
  } else {
    selectedFileIds.add(fileId);
  }
  updateBatchUI();
  filterFiles();
}

function toggleSelectAllFiles() {
  const visibleFiles = getVisibleFilteredFiles();
  if (visibleFiles.length === 0) return;

  const allSelected = visibleFiles.every(f => selectedFileIds.has(f.fileId));
  if (allSelected) {
    visibleFiles.forEach(f => selectedFileIds.delete(f.fileId));
  } else {
    visibleFiles.forEach(f => selectedFileIds.add(f.fileId));
  }
  updateBatchUI();
  filterFiles();
}

function clearSelectedFiles() {
  selectedFileIds.clear();
  updateBatchUI();
  filterFiles();
}

function updateBatchUI() {
  const bar = document.getElementById('batch-action-bar');
  const countSpan = document.getElementById('batch-selected-count');
  const selectAllIcon = document.getElementById('select-all-icon');
  const selectAllText = document.getElementById('select-all-text');

  const count = selectedFileIds.size;
  if (count > 0) {
    bar?.classList.remove('hidden');
    if (countSpan) countSpan.innerText = `${count} file${count === 1 ? '' : 's'}`;
    if (selectAllText) selectAllText.innerText = `${count} selected`;
    if (selectAllIcon) selectAllIcon.className = 'fa-solid fa-square-check text-cyan-400';
  } else {
    bar?.classList.add('hidden');
    if (selectAllText) selectAllText.innerText = 'Select';
    if (selectAllIcon) selectAllIcon.className = 'fa-regular fa-square-check';
  }
}

function getVisibleFilteredFiles() {
  const searchQuery = document.getElementById('input-search-files').value.toLowerCase().trim();
  const category = document.getElementById('select-filter-category').value;

  const pool = isTrashViewActive ? trashFiles : userFiles;

  return pool.filter(file => {
    const matchesSearch = file.originalName.toLowerCase().includes(searchQuery);
    if (!matchesSearch) return false;

    if (category !== 'all' && getFileCategory(file.extension) !== category) {
      return false;
    }

    if (isTrashViewActive) return true;

    if (isStarredFilterActive) {
      return file.isStarred === true;
    }

    const fileFolder = file.folderId || 'root';
    return fileFolder === currentFolderId;
  });
}

function handleBatchDownloadZip() {
  if (selectedFileIds.size === 0) return;
  const ids = Array.from(selectedFileIds).join(',');
  window.location.href = `/api/files/batch/download-zip?ids=${encodeURIComponent(ids)}`;
  showToast('ZIP archive is generating and downloading...', 'info');
  clearSelectedFiles();
}

function handleBatchOpenMoveModal() {
  if (selectedFileIds.size === 0) return;
  batchMoveMode = true;
  movingFile = { fileId: 'batch', fileName: `${selectedFileIds.size} files` };
  document.getElementById('move-file-name').innerText = `${selectedFileIds.size} selected files`;

  const container = document.getElementById('move-folder-options');
  const destinations = [
    { folderId: 'root', name: 'Home (Root)', icon: 'fa-house', isCurrent: false },
    ...userFolders.map(f => ({
      folderId: f.folderId,
      name: f.name,
      icon: 'fa-folder',
      color: f.color,
      isCurrent: false
    }))
  ];

  container.innerHTML = destinations.map(d => `
    <button type="button" onclick="handleMoveFile('${d.folderId}')" class="w-full touch-target p-3 rounded-xl border border-slate-800 bg-slate-950/60 hover:border-cyan-400/40 hover:bg-slate-900 cursor-pointer transition flex items-center justify-between text-left">
      <div class="flex items-center gap-2.5 min-w-0">
        <i class="fa-solid ${d.icon} text-slate-400 text-base shrink-0"></i>
        <span class="text-xs font-semibold text-slate-200 truncate">${escapeHtml(d.name)}</span>
      </div>
      <span class="text-xs text-cyan-300 font-semibold shrink-0">Move Here →</span>
    </button>
  `).join('');

  document.getElementById('modal-file-move').classList.remove('hidden');
}

async function handleBatchTrashFiles() {
  if (selectedFileIds.size === 0) return;
  if (!confirm(`Move ${selectedFileIds.size} files to Trash?`)) return;

  try {
    const res = await fetch('/api/files/batch/trash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileIds: Array.from(selectedFileIds) })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Batch trash failed');

    showToast(data.message || `${selectedFileIds.size} files moved to Trash`, 'info');
    clearSelectedFiles();
    await Promise.all([loadStats(), loadUserFolders(), loadUserFiles()]);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// 🗑️ TRASH VIEW & MANAGEMENT
// ==========================================

async function toggleTrashView(forceState) {
  isTrashViewActive = (typeof forceState === 'boolean') ? forceState : !isTrashViewActive;

  const normalBreadcrumbs = document.getElementById('normal-breadcrumbs');
  const trashHeaderBar = document.getElementById('trash-header-bar');
  const foldersSection = document.getElementById('folders-section');
  const btnTrash = document.getElementById('btn-view-trash');

  if (isTrashViewActive) {
    normalBreadcrumbs?.classList.add('hidden');
    trashHeaderBar?.classList.remove('hidden');
    foldersSection?.classList.add('hidden');
    if (btnTrash) {
      btnTrash.className = 'touch-target px-3 py-2 text-xs font-semibold bg-rose-500/20 text-rose-200 rounded-xl transition flex items-center gap-1.5 border border-rose-400/45';
    }

    try {
      const res = await fetch('/api/files/trash', { cache: 'no-store' });
      const data = await res.json();
      trashFiles = (res.ok && data.success && Array.isArray(data.files)) ? data.files : [];
      syncTrashBadges(trashFiles.length);
    } catch (e) {
      trashFiles = [];
    }
  } else {
    normalBreadcrumbs?.classList.remove('hidden');
    trashHeaderBar?.classList.add('hidden');
    if (btnTrash) {
      btnTrash.className = 'touch-target px-3 py-2 text-xs font-semibold bg-slate-900/70 text-slate-300 hover:bg-rose-500/15 hover:text-rose-300 rounded-xl transition flex items-center gap-1.5 border border-slate-700/80';
    }
    renderFolders();
  }

  clearSelectedFiles();
  filterFiles();
  syncNavigationState();
}

async function restoreSingleFile(fileId) {
  try {
    const res = await fetch(`/api/files/${fileId}/restore`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Failed to restore file');

    showToast('File restored to vault', 'success');
    await Promise.all([loadStats(), loadUserFiles()]);
    if (isTrashViewActive) {
      await toggleTrashView(true);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deletePermanently(fileId, filename) {
  if (!confirm(`Permanently delete "${filename}"? This action CANNOT be undone and data is removed forever.`)) {
    return;
  }

  try {
    const res = await fetch(`/api/files/${fileId}/permanent`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Permanent delete failed');

    showToast('File permanently deleted', 'info');
    await loadStats();
    if (isTrashViewActive) {
      await toggleTrashView(true);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleEmptyTrash() {
  if (!confirm('Are you sure you want to permanently purge all files in Trash? This CANNOT be undone.')) {
    return;
  }

  try {
    const res = await fetch('/api/files/trash/empty', { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Failed to empty trash');

    showToast(data.message || 'Trash emptied', 'info');
    await loadStats();
    await toggleTrashView(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteFile(fileId, filename) {
  if (!confirm(`Move "${filename}" to Trash? You can restore it later.`)) {
    return;
  }

  try {
    const res = await fetch(`/api/files/${fileId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Failed to delete');
    showToast(`"${filename}" moved to Trash`, 'info');
    await Promise.all([loadStats(), loadUserFolders(), loadUserFiles()]);
  } catch (err) {
    showToast(err.message, 'error');
  }
}
