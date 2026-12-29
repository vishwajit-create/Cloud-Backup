/**
 * CloudVault 3D Engine (Vanilla Three.js)
 * - Lazy-loaded after initial HTML paint so forms work immediately
 * - Graceful 2D fallback when WebGL is unavailable or prefers-reduced-motion is enabled
 * - Pauses rendering on hidden tabs and caps pixelRatio at 1.5 on mobile
 */
(function () {
  const THREE_CDNS = [
    '/js/vendor/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js'
  ];

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  const state = {
    initialized: false,
    loaded: false,
    fallbackMode: false,
    mode: 'auth', // 'auth' | 'dashboard'
    tabHidden: document.hidden,
    storagePercent: 0,
    uploadPercent: 0,
    isUploading: false,
    uploadBurst: 0,
    vaultOpenProgress: 0,
    vaultTargetOpen: 0,
    pointerX: 0,
    pointerY: 0,
    rafId: null,
    clock: null,
    scenes: {
      bg: null,
      auth: null,
      ring: null,
      upload: null
    }
  };

  function isMobileViewport() {
    return window.innerWidth < 768;
  }

  function getCappedDPR() {
    const dpr = window.devicePixelRatio || 1;
    return Math.min(dpr, isMobileViewport() ? 1.5 : 2);
  }

  function hasWebGLSupport() {
    try {
      const canvas = document.createElement('canvas');
      return !!(
        window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
      );
    } catch (e) {
      return false;
    }
  }

  function shouldUseFallback() {
    return reducedMotionQuery.matches || !hasWebGLSupport();
  }

  function activate2DFallback(reason) {
    state.fallbackMode = true;
    document.body.classList.add('vault-2d-fallback');

    const authFallback = document.getElementById('vault-auth-2d-fallback');
    if (authFallback) authFallback.classList.remove('hidden');

    const ringFallback = document.getElementById('storage-ring-2d-fallback');
    if (ringFallback) ringFallback.classList.remove('hidden');

    const uploadFallback = document.getElementById('upload-3d-fallback');
    if (uploadFallback) uploadFallback.classList.remove('hidden');

    const bgCanvas = document.getElementById('vault-bg-canvas');
    if (bgCanvas) bgCanvas.style.display = 'none';

    update2DRing(state.storagePercent);

    if (reason) {
      console.info('[Vault3D] Running in 2D mode:', reason);
    }
  }

  function update2DRing(percent) {
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    const arc = document.getElementById('storage-ring-svg-arc');
    if (arc) {
      const circumference = 2 * Math.PI * 38; // r=38 -> ~238.76
      const offset = circumference - (clamped / 100) * circumference;
      arc.style.strokeDasharray = `${circumference}`;
      arc.style.strokeDashoffset = `${offset}`;
    }
    const label = document.getElementById('storage-ring-percent-label');
    if (label) {
      label.textContent = `${Math.round(clamped)}%`;
    }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      if (src.startsWith('http')) {
        script.crossOrigin = 'anonymous';
      }
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(script);
    });
  }

  async function loadThreeJS() {
    if (window.THREE) return window.THREE;
    for (const url of THREE_CDNS) {
      try {
        await loadScript(url);
        if (window.THREE) return window.THREE;
      } catch (_) {
        // try next CDN
      }
    }
    throw new Error('Could not load Three.js from CDN');
  }

  // ──────────────────────────────────────────────────────────────
  // Scene 1: Background Star/Node Field (Subtle Ambient 3D)
  // ──────────────────────────────────────────────────────────────
  function initBackgroundScene(THREE) {
    const canvas = document.getElementById('vault-bg-canvas');
    if (!canvas) return null;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'low-power'
    });
    renderer.setPixelRatio(getCappedDPR());
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.z = 16;

    // Low-poly particle cloud
    const count = isMobileViewport() ? 110 : 190;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 32;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 14 - 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.09,
      transparent: true,
      opacity: 0.55
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);

    // Two subtle low-poly wireframe cloud halos
    const haloGeo = new THREE.IcosahedronGeometry(3.8, 1);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      wireframe: true,
      transparent: true,
      opacity: 0.08
    });
    const halo1 = new THREE.Mesh(haloGeo, haloMat);
    halo1.position.set(-7.5, 3.5, -6);
    const halo2 = new THREE.Mesh(haloGeo, haloMat.clone());
    halo2.position.set(8.2, -3.2, -7);
    halo2.scale.setScalar(1.25);
    scene.add(halo1, halo2);

    return {
      renderer,
      scene,
      camera,
      resize() {
        renderer.setPixelRatio(getCappedDPR());
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
      },
      update(dt, elapsed) {
        const speedFactor = state.mode === 'dashboard' ? 0.45 : 0.9;
        points.rotation.y += dt * 0.025 * speedFactor;
        points.rotation.x = Math.sin(elapsed * 0.15) * 0.04;
        halo1.rotation.y += dt * 0.09 * speedFactor;
        halo1.rotation.x += dt * 0.05 * speedFactor;
        halo2.rotation.y -= dt * 0.07 * speedFactor;
        mat.opacity = state.mode === 'dashboard' ? 0.32 : 0.55;
        camera.position.x += (state.pointerX * 0.6 - camera.position.x) * 0.04;
        camera.position.y += (state.pointerY * 0.4 - camera.position.y) * 0.04;
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
      }
    };
  }

  // ──────────────────────────────────────────────────────────────
  // Scene 2: Login Page Interactive 3D Vault + Cloud + Floating Files
  // ──────────────────────────────────────────────────────────────
  function initAuthVaultScene(THREE) {
    const container = document.getElementById('vault-auth-stage');
    if (!container) return null;

    const width = container.clientWidth || 340;
    const height = container.clientHeight || 280;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(getCappedDPR());
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const fallbackEl = document.getElementById('vault-auth-2d-fallback');
    if (fallbackEl) fallbackEl.classList.add('hidden');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);
    camera.position.set(0, 0.4, 7.6);

    // Lighting
    const ambient = new THREE.AmbientLight(0x94a3b8, 0.9);
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 2.2);
    keyLight.position.set(4, 5, 6);
    const rimLight = new THREE.PointLight(0x22d3ee, 2.8, 18);
    rimLight.position.set(-4, -2, 4);
    const coreGlow = new THREE.PointLight(0x60a5fa, 0.5, 8);
    coreGlow.position.set(0, 0, 0.2);
    scene.add(ambient, keyLight, rimLight, coreGlow);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Stylized Low-Poly Cloud cradling the vault
    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0x0f274a,
      emissive: 0x07264a,
      roughness: 0.35,
      metalness: 0.35,
      flatShading: true,
      transparent: true,
      opacity: 0.9
    });
    const cloudWireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.22
    });
    const puffs = [
      { x: 0, y: -1.35, z: -0.3, r: 1.15 },
      { x: -1.15, y: -1.5, z: -0.1, r: 0.88 },
      { x: 1.15, y: -1.48, z: -0.1, r: 0.9 },
      { x: -1.9, y: -1.72, z: -0.35, r: 0.62 },
      { x: 1.9, y: -1.7, z: -0.35, r: 0.64 }
    ];
    puffs.forEach((p) => {
      const geo = new THREE.IcosahedronGeometry(p.r, 1);
      const mesh = new THREE.Mesh(geo, cloudMat);
      mesh.position.set(p.x, p.y, p.z);
      const wire = new THREE.Mesh(geo, cloudWireMat);
      wire.scale.setScalar(1.02);
      mesh.add(wire);
      cloudGroup.add(mesh);
    });
    rootGroup.add(cloudGroup);

    // Digital Vault Chassis
    const vaultGroup = new THREE.Group();
    vaultGroup.position.y = 0.25;
    rootGroup.add(vaultGroup);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x0c1936,
      metalness: 0.78,
      roughness: 0.28,
      flatShading: true
    });
    const chassisGeo = new THREE.CylinderGeometry(1.52, 1.52, 0.9, 8);
    chassisGeo.rotateX(Math.PI / 2);
    const chassis = new THREE.Mesh(chassisGeo, chassisMat);
    vaultGroup.add(chassis);

    // Outer Cyan Neon Ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.88
    });
    const ringGeo = new THREE.TorusGeometry(1.42, 0.045, 10, 36);
    const frontRing = new THREE.Mesh(ringGeo, ringMat);
    frontRing.position.z = 0.46;
    vaultGroup.add(frontRing);

    // Inner Glowing Core (revealed when door opens!)
    const vaultCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true })
    );
    vaultCore.position.z = 0.1;
    vaultGroup.add(vaultCore);

    // Hinged Vault Door Group (pivots from left edge x = -1.25)
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-1.25, 0, 0.46);
    vaultGroup.add(doorPivot);

    const doorPanel = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.22, 0.14, 8),
      new THREE.MeshStandardMaterial({
        color: 0x15294e,
        metalness: 0.82,
        roughness: 0.22,
        flatShading: true
      })
    );
    doorPanel.rotation.x = Math.PI / 2;
    doorPanel.position.set(1.25, 0, 0);
    doorPivot.add(doorPanel);

    // Lock Wheel & Spokes attached to Door Center
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(1.25, 0, 0.14);
    doorPivot.add(wheelGroup);

    const wheelRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.055, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.2 })
    );
    wheelGroup.add(wheelRim);

    const spokeMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, metalness: 0.8, roughness: 0.2 });
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.06), spokeMat);
      spoke.rotation.z = (i * Math.PI) / 3;
      wheelGroup.add(spoke);
    }
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.9 })
    );
    hub.rotation.x = Math.PI / 2;
    wheelGroup.add(hub);

    // Floating 3D File Icons orbiting the Vault
    const floatingFiles = [];
    const filePalette = [0x38bdf8, 0x818cf8, 0x34d399, 0x22d3ee, 0x60a5fa, 0xa78bfa];
    const fileGeo = new THREE.BoxGeometry(0.34, 0.44, 0.06);
    const edgeGeo = new THREE.EdgesGeometry(fileGeo);

    for (let i = 0; i < 6; i++) {
      const color = filePalette[i % filePalette.length];
      const fMat = new THREE.MeshStandardMaterial({
        color: 0x0f1f3d,
        emissive: color,
        emissiveIntensity: 0.32,
        roughness: 0.3,
        metalness: 0.5
      });
      const fileMesh = new THREE.Mesh(fileGeo, fMat);
      const wire = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 })
      );
      fileMesh.add(wire);

      const angle = (i / 6) * Math.PI * 2;
      const radius = 2.35 + (i % 2) * 0.4;
      const yOffset = ((i % 3) - 1) * 0.72;
      scene.add(fileMesh);
      floatingFiles.push({ mesh: fileMesh, angle, radius, yOffset, speed: 0.32 + (i % 3) * 0.08 });
    }

    // Touch / pointer drag support directly on stage without blocking vertical page scroll
    let localTargetX = 0;
    let localTargetY = 0;
    const onStageMove = (e) => {
      const rect = container.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      if (typeof clientX !== 'number') return;
      localTargetX = ((clientX - rect.left) / rect.width - 0.5) * 2;
      localTargetY = -((clientY - rect.top) / rect.height - 0.5) * 2;
    };
    container.addEventListener('pointermove', onStageMove, { passive: true });
    container.addEventListener('touchmove', onStageMove, { passive: true });

    return {
      renderer,
      scene,
      camera,
      resize() {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(getCappedDPR());
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      },
      update(dt, elapsed) {
        if (state.mode !== 'auth') return;

        // Smoothly interpolate vault door opening
        state.vaultOpenProgress += (state.vaultTargetOpen - state.vaultOpenProgress) * Math.min(1, dt * 4.5);

        // Rotate wheel when opening, swing door open
        const openEase = state.vaultOpenProgress;
        wheelGroup.rotation.z = openEase * Math.PI * 2.5 + elapsed * 0.25;
        doorPivot.rotation.y = -openEase * (Math.PI * 0.62);
        coreGlow.intensity = 0.5 + openEase * 5.0;
        vaultCore.rotation.y += dt * (0.8 + openEase * 4.0);
        vaultCore.rotation.x += dt * 0.4;
        ringMat.opacity = 0.72 + Math.sin(elapsed * 2.2) * 0.14 + openEase * 0.2;

        // React to mouse (desktop) and touch (mobile)
        const rx = (localTargetY || state.pointerY * 0.7) * 0.24;
        const ry = (localTargetX || state.pointerX * 0.7) * 0.38;
        rootGroup.rotation.x += (rx - rootGroup.rotation.x) * 0.08;
        rootGroup.rotation.y += (ry - rootGroup.rotation.y) * 0.08;
        rootGroup.position.y = Math.sin(elapsed * 1.4) * 0.08;

        // Orbit floating file icons
        floatingFiles.forEach((f, idx) => {
          const a = f.angle + elapsed * f.speed;
          f.mesh.position.x = Math.cos(a) * f.radius;
          f.mesh.position.z = Math.sin(a) * (f.radius * 0.42);
          f.mesh.position.y = f.yOffset + Math.sin(elapsed * 1.8 + idx) * 0.18 + 0.15;
          f.mesh.rotation.y = -a + Math.PI / 2;
          f.mesh.rotation.z = Math.sin(elapsed + idx) * 0.15;
        });

        renderer.render(scene, camera);
      }
    };
  }

  // ──────────────────────────────────────────────────────────────
  // Scene 3: Dashboard 3D Storage Ring (Used / 500 MB)
  // ──────────────────────────────────────────────────────────────
  function initStorageRingScene(THREE) {
    const container = document.getElementById('storage-ring-3d');
    if (!container) return null;

    const size = container.clientWidth || 104;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(getCappedDPR());
    renderer.setSize(size, size, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const fallback = document.getElementById('storage-ring-2d-fallback');
    if (fallback) fallback.classList.add('hidden');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 20);
    camera.position.z = 3.9;

    const ambient = new THREE.AmbientLight(0x94a3b8, 1.0);
    const light = new THREE.DirectionalLight(0x38bdf8, 2.2);
    light.position.set(2, 3, 4);
    scene.add(ambient, light);

    const ringGroup = new THREE.Group();
    scene.add(ringGroup);

    // Track ring
    const trackMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.13, 12, 42),
      new THREE.MeshStandardMaterial({
        color: 0x0f2044,
        metalness: 0.65,
        roughness: 0.35
      })
    );
    ringGroup.add(trackMesh);

    // Active progress arc mesh
    const progressMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      metalness: 0.5,
      roughness: 0.2
    });
    let activeArcGeo = new THREE.TorusGeometry(1.05, 0.155, 12, 40, 0.08);
    const progressMesh = new THREE.Mesh(activeArcGeo, progressMat);
    progressMesh.rotation.z = Math.PI / 2;
    ringGroup.add(progressMesh);

    // Inner core gem
    const coreGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.8,
        wireframe: true
      })
    );
    ringGroup.add(coreGem);

    let renderedPercent = -1;

    function rebuildArc(percent) {
      const clamped = Math.max(0, Math.min(100, percent));
      const arcAngle = clamped <= 0 ? 0.001 : Math.max(0.14, (clamped / 100) * Math.PI * 2);
      const nextGeo = new THREE.TorusGeometry(1.05, 0.155, 12, Math.max(12, Math.round(clamped * 0.48) + 8), arcAngle);
      progressMesh.geometry.dispose();
      progressMesh.geometry = nextGeo;
      progressMesh.visible = clamped > 0;
      // Shift color toward amber/rose near full capacity
      if (clamped >= 90) {
        progressMat.color.setHex(0xf43f5e);
        progressMat.emissive.setHex(0xe11d48);
      } else if (clamped >= 70) {
        progressMat.color.setHex(0xf59e0b);
        progressMat.emissive.setHex(0xd97706);
      } else {
        progressMat.color.setHex(0x22d3ee);
        progressMat.emissive.setHex(0x0284c7);
      }
      renderedPercent = percent;
    }

    return {
      renderer,
      scene,
      camera,
      resize() {
        const s = container.clientWidth || 104;
        renderer.setPixelRatio(getCappedDPR());
        renderer.setSize(s, s, false);
      },
      update(dt, elapsed) {
        if (state.mode !== 'dashboard') return;
        if (Math.abs(state.storagePercent - renderedPercent) > 0.25) {
          rebuildArc(state.storagePercent);
        }
        ringGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.25;
        ringGroup.rotation.x = Math.cos(elapsed * 0.5) * 0.16;
        coreGem.rotation.y += dt * 1.1;
        coreGem.rotation.x += dt * 0.7;
        renderer.render(scene, camera);
      }
    };
  }

  // ──────────────────────────────────────────────────────────────
  // Scene 4: Upload Cloud Receiver (Files Fly Into Cloud by Progress)
  // ──────────────────────────────────────────────────────────────
  function initUploadCloudScene(THREE) {
    const container = document.getElementById('upload-3d-stage');
    if (!container) return null;

    const w = container.clientWidth || 260;
    const h = container.clientHeight || 110;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(getCappedDPR());
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const fallback = document.getElementById('upload-3d-fallback');
    if (fallback) fallback.classList.add('hidden');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 30);
    camera.position.set(0, 0.1, 5.2);

    const ambient = new THREE.AmbientLight(0x94a3b8, 0.9);
    const key = new THREE.DirectionalLight(0x22d3ee, 2.0);
    key.position.set(3, 4, 5);
    scene.add(ambient, key);

    // Target Cloud on the right side
    const cloudGroup = new THREE.Group();
    cloudGroup.position.set(1.35, 0.05, 0);
    scene.add(cloudGroup);

    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0x0f274a,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      flatShading: true,
      roughness: 0.3
    });
    const puffData = [
      { x: 0, y: 0, z: 0, r: 0.72 },
      { x: -0.62, y: -0.14, z: 0.08, r: 0.5 },
      { x: 0.62, y: -0.12, z: 0.08, r: 0.52 }
    ];
    puffData.forEach((p) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 1), cloudMat);
      m.position.set(p.x, p.y, p.z);
      cloudGroup.add(m);
    });

    // Flying File Packets driven by real upload progress
    const packets = [];
    const packetGeo = new THREE.BoxGeometry(0.28, 0.36, 0.05);
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.85,
      roughness: 0.25
    });
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(packetGeo, packetMat.clone());
      mesh.position.set(-2.0, (i % 2 === 0 ? 0.3 : -0.3), 0);
      mesh.visible = false;
      scene.add(mesh);
      packets.push({ mesh, offset: i / 6 });
    }

    return {
      renderer,
      scene,
      camera,
      resize() {
        const nw = container.clientWidth;
        const nh = container.clientHeight;
        if (!nw || !nh) return;
        renderer.setPixelRatio(getCappedDPR());
        renderer.setSize(nw, nh, false);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
      },
      update(dt, elapsed) {
        if (state.mode !== 'dashboard') return;

        // Pulse cloud intensity with upload progress or completion burst
        state.uploadBurst = Math.max(0, state.uploadBurst - dt * 1.4);
        const progressNorm = state.uploadPercent / 100;
        const pulseScale = 1 + state.uploadBurst * 0.18 + (state.isUploading ? Math.sin(elapsed * 8) * 0.04 : Math.sin(elapsed * 2) * 0.02);
        cloudGroup.scale.setScalar(pulseScale);
        cloudGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.22;
        cloudMat.emissiveIntensity = 0.3 + progressNorm * 0.7 + state.uploadBurst * 1.1;

        packets.forEach((p, idx) => {
          if (!state.isUploading) {
            p.mesh.visible = false;
            return;
          }
          p.mesh.visible = true;
          // Combine real progress with continuous packet stream toward cloud center
          const cycle = (progressNorm * 1.6 + elapsed * 0.85 + p.offset) % 1;
          const startX = -2.2;
          const endX = 1.25;
          const x = startX + (endX - startX) * cycle;
          const arcY = Math.sin(cycle * Math.PI) * (0.55 + (idx % 2) * 0.2) + ((idx % 3) - 1) * 0.18;
          const z = Math.sin(cycle * Math.PI) * 0.45;
          p.mesh.position.set(x, arcY, z);
          p.mesh.rotation.z = cycle * Math.PI * 2;
          p.mesh.rotation.y = cycle * Math.PI;
          const s = 1 - Math.pow(cycle, 2) * 0.65;
          p.mesh.scale.setScalar(s);
        });

        renderer.render(scene, camera);
      }
    };
  }

  // ──────────────────────────────────────────────────────────────
  // Main Animation Loop (Paused when Tab is Hidden)
  // ──────────────────────────────────────────────────────────────
  function startRenderLoop() {
    if (state.rafId !== null || state.fallbackMode) return;

    function tick() {
      state.rafId = null;
      if (state.tabHidden || state.fallbackMode) return;

      const dt = Math.min(state.clock.getDelta(), 0.05);
      const elapsed = state.clock.elapsedTime;

      if (state.scenes.bg) state.scenes.bg.update(dt, elapsed);
      if (state.scenes.auth) state.scenes.auth.update(dt, elapsed);
      if (state.scenes.ring) state.scenes.ring.update(dt, elapsed);
      if (state.scenes.upload) state.scenes.upload.update(dt, elapsed);

      state.rafId = requestAnimationFrame(tick);
    }

    state.rafId = requestAnimationFrame(tick);
  }

  function stopRenderLoop() {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  // Lightweight desktop 3D tilt for dashboard cards
  function attachCardTilt(selector = '.vault-card-3d') {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
    document.querySelectorAll(selector).forEach((card) => {
      if (card.dataset.tiltBound === '1') return;
      card.dataset.tiltBound = '1';

      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (e.clientX - rect.left) / rect.width - 0.5;
        const py = (e.clientY - rect.top) / rect.height - 0.5;
        const rx = (-py * 5).toFixed(2);
        const ry = (px * 5).toFixed(2);
        card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-2px)`;
      });

      card.addEventListener('pointerleave', () => {
        card.style.transform = '';
      });
    });
  }

  async function boot() {
    if (state.initialized) return;
    state.initialized = true;

    if (shouldUseFallback()) {
      activate2DFallback(reducedMotionQuery.matches ? 'prefers-reduced-motion' : 'WebGL unavailable');
      return;
    }

    try {
      const THREE = await loadThreeJS();
      if (shouldUseFallback()) {
        activate2DFallback('reduced motion toggled');
        return;
      }

      state.loaded = true;
      state.clock = new THREE.Clock();

      state.scenes.bg = initBackgroundScene(THREE);
      state.scenes.auth = initAuthVaultScene(THREE);
      state.scenes.ring = initStorageRingScene(THREE);
      state.scenes.upload = initUploadCloudScene(THREE);

      if (!state.tabHidden) {
        startRenderLoop();
      }
    } catch (err) {
      activate2DFallback(err.message);
    }
  }

  // Track pointer for subtle parallax without blocking clicks/scroll
  window.addEventListener(
    'pointermove',
    (e) => {
      state.pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      state.pointerY = -(e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    },
    { passive: true }
  );

  // Pause rendering when browser tab is hidden
  document.addEventListener('visibilitychange', () => {
    state.tabHidden = document.hidden;
    if (state.tabHidden) {
      stopRenderLoop();
    } else if (state.loaded && !state.fallbackMode) {
      if (state.clock) state.clock.getDelta();
      startRenderLoop();
    }
  });

  // Resize handlers (debounced)
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      Object.values(state.scenes).forEach((s) => s && s.resize && s.resize());
    }, 120);
  });

  // Lazy-load 3D after initial render so login form is immediately interactive
  window.addEventListener('DOMContentLoaded', () => {
    const schedule = window.requestIdleCallback
      ? (cb) => window.requestIdleCallback(cb, { timeout: 300 })
      : (cb) => setTimeout(cb, 60);
    schedule(() => {
      boot();
      attachCardTilt();
    });
  });

  // Public API for auth.js and dashboard.js
  window.Vault3D = {
    setMode(mode) {
      state.mode = mode === 'dashboard' ? 'dashboard' : 'auth';
      setTimeout(() => {
        Object.values(state.scenes).forEach((s) => s && s.resize && s.resize());
        attachCardTilt();
      }, 60);
    },
    openVaultDoor() {
      state.vaultTargetOpen = 1;
      const stage = document.getElementById('vault-auth-stage');
      if (stage) stage.classList.add('vault-unlocked');
      return new Promise((resolve) => {
        const delay = state.fallbackMode || reducedMotionQuery.matches ? 250 : 850;
        setTimeout(resolve, delay);
      });
    },
    resetVaultDoor() {
      state.vaultTargetOpen = 0;
      state.vaultOpenProgress = 0;
    },
    setStorageUsage(percent) {
      state.storagePercent = Math.max(0, Math.min(100, Number(percent) || 0));
      update2DRing(state.storagePercent);
    },
    setUploadProgress(percent, fileCount = 1) {
      state.isUploading = true;
      state.uploadPercent = Math.max(0, Math.min(100, Number(percent) || 0));
      const fallback = document.getElementById('upload-3d-fallback');
      if (fallback && state.fallbackMode) {
        fallback.dataset.uploading = '1';
      }
    },
    completeUpload() {
      state.isUploading = false;
      state.uploadPercent = 100;
      state.uploadBurst = 1.0;
      setTimeout(() => {
        state.uploadPercent = 0;
      }, 900);
    },
    resetUpload() {
      state.isUploading = false;
      state.uploadPercent = 0;
    },
    refreshCardTilt() {
      attachCardTilt();
    }
  };
})();
