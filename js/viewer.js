(function () {
  const cfg = window.ALMOTAHEDA_CONFIG;
  if (!cfg) return;

  const defaultId = document.documentElement.dataset.initialDesign || cfg.designs[0].id;
  const host = document.getElementById('stage-canvas-host');
  const loaderEl = document.getElementById('loader');
  const loaderTitle = document.getElementById('loaderTitle');
  const progressFill = document.getElementById('progressFill');
  const progressPct = document.getElementById('progressPct');
  const errorBox = document.getElementById('errorBox');
  const retryBtn = document.getElementById('retryBtn');
  const hintEl = document.getElementById('hint');
  const toastEl = document.getElementById('toast');

  const specsDrawer = document.getElementById('specsDrawer');
  const btnSpecs = document.getElementById('btnSpecs');
  const btnCloseSpecs = document.getElementById('btnCloseSpecs');
  const btnTheme = document.getElementById('btnTheme');
  const themeIcon = document.getElementById('themeIcon');

  const activePillTitle = document.getElementById('activePillTitle');
  const activePillSub = document.getElementById('activePillSub');
  const drawerProposalTitle = document.getElementById('drawerProposalTitle');
  const drawerProposalSub = document.getElementById('drawerProposalSub');

  const btnFront = document.getElementById('btnFront');
  const btnAngle = document.getElementById('btnAngle');
  const btnBack = document.getElementById('btnBack');
  const btnRotate = document.getElementById('btnRotate');
  const btnReset = document.getElementById('btnReset');
  const btnShot = document.getElementById('btnShot');
  const btnFull = document.getElementById('btnFull');

  const whatsappLinks = document.querySelectorAll('[data-whatsapp-cta]');
  const switchContainers = document.querySelectorAll('[data-proposal-switcher]');

  let currentDesign = cfg.designs.find((d) => d.id === defaultId) || cfg.designs[0];
  const modelCache = new Map();
  let activeModelRoot = null;
  let loadToken = 0;

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
  }

  // Build proposal switcher buttons in both desktop header and mobile bar
  function renderSwitchers() {
    switchContainers.forEach((container) => {
      container.innerHTML = '';
      cfg.designs.forEach((design) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'proposal-tab' + (design.id === currentDesign.id ? ' active' : '');
        btn.dataset.designId = design.id;
        btn.innerHTML = `<span class="badge-num">${design.code}</span><span>${design.label}</span>`;
        btn.addEventListener('click', () => selectDesign(design.id, true));
        container.appendChild(btn);
      });
    });
  }

  function buildWhatsAppUrl(design) {
    const text = `مرحباً فريق ${cfg.brand.nameAr}، قمت بمعاينة النموذج ثلاثي الأبعاد لعبوة ${cfg.product.nameEn} (${cfg.product.weight}) — ${design.label} (${design.title}) عبر رابط المعاينة، وأود مشاركة الملاحظات / تأكيد الاعتماد.`;
    return `https://wa.me/${cfg.brand.whatsapp}?text=${encodeURIComponent(text)}`;
  }

  function updateDesignUI(design) {
    document.querySelectorAll('.proposal-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.designId === design.id);
    });
    if (activePillTitle) activePillTitle.textContent = `${cfg.product.nameEn} · ${design.label}`;
    if (activePillSub) activePillSub.textContent = `${design.title}\u200F — ${cfg.product.weight}`;
    if (drawerProposalTitle) drawerProposalTitle.textContent = `${design.label}: ${design.title}`;
    if (drawerProposalSub) drawerProposalSub.textContent = design.subtitle;
    document.title = `${cfg.brand.nameAr} | ${cfg.product.nameEn} — ${design.label}`;

    const waUrl = buildWhatsAppUrl(design);
    whatsappLinks.forEach((a) => {
      a.href = waUrl;
    });
  }

  // Three.js WebGL Stage
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 10);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 0.44;
  controls.maxDistance = 1.85;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.2;

  // Studio PMREM reflection environment (crafted for realistic white laminated poly creases)
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x6e737d);
  [
    [-3.2, 1.8, 2.8, 1.4, 4.8, 3.6],
    [3.8, 1.2, 1.4, 0.9, 4.5, 3.2],
    [0, 4.8, 0.8, 4.4, 0.9, 3.0],
    [1.4, 1.0, -4.5, 3.6, 2.8, 2.8],
    [-2.5, 0.6, -3.5, 2.0, 3.2, 2.2]
  ].forEach(([x, y, z, w, h, b]) => {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(b, b, b), side: 2 })
    );
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  });
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.035).texture;

  // Studio Lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0x808794, 0.40));
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.62);
  keyLight.position.set(-1.2, 1.3, 1.8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xeef4ff, 0.28);
  rimLight.position.set(1.8, 0.8, -1.2);
  scene.add(rimLight);

  // Soft contact shadow
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 256;
  const sctx = shadowCanvas.getContext('2d');
  const sgrad = sctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  sgrad.addColorStop(0, 'rgba(12, 22, 58, 0.34)');
  sgrad.addColorStop(1, 'rgba(12, 22, 58, 0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 256, 256);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.12),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shadowCanvas),
      transparent: true,
      depthWrite: false
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.181;
  scene.add(shadow);

  let dist = 1.05;
  let camTargetPos = null;

  function updateSize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const isPortrait = h > w;
    dist = isPortrait
      ? Math.max(1.16, 0.78 / camera.aspect)
      : Math.max(1.02, 0.66 / camera.aspect);
  }

  window.addEventListener('resize', updateSize);
  updateSize();
  camera.position.set(Math.sin(0.35) * dist, 0.03, Math.cos(0.35) * dist);
  controls.target.set(0, -0.01, 0);
  controls.update();

  function moveToAngle(angle, immediate) {
    const goal = new THREE.Vector3(Math.sin(angle) * dist, 0.03, Math.cos(angle) * dist);
    if (immediate) {
      camera.position.copy(goal);
      camTargetPos = null;
      controls.update();
    } else {
      camTargetPos = goal;
    }
  }

  function setRotateUI(on) {
    controls.autoRotate = on;
    btnRotate.classList.toggle('accent-active', on);
  }

  function setActiveView(btn) {
    [btnFront, btnAngle, btnBack].forEach((b) => b.classList.toggle('active', b === btn));
  }

  let hintHidden = false;
  function hideHint() {
    if (!hintHidden && hintEl) {
      hintHidden = true;
      hintEl.classList.add('hidden');
    }
  }

  controls.addEventListener('start', () => {
    camTargetPos = null;
    hideHint();
  });

  // Model loading with in-memory cache
  const gltfLoader = new THREE.GLTFLoader();

  function mountModel(root) {
    if (activeModelRoot) {
      scene.remove(activeModelRoot);
    }
    activeModelRoot = root;
    scene.add(activeModelRoot);
  }

  function loadDesignModel(design, isSwitch) {
    const token = ++loadToken;
    errorBox.classList.remove('show');

    if (modelCache.has(design.id)) {
      mountModel(modelCache.get(design.id));
      loaderEl.classList.add('done');
      if (isSwitch) showToast(`تم عرض ${design.label}`);
      return;
    }

    loaderEl.classList.toggle('soft', Boolean(isSwitch));
    loaderEl.classList.remove('done');
    if (loaderTitle) loaderTitle.textContent = `${cfg.product.nameEn} · ${design.label}`;
    progressFill.style.width = '6%';
    progressPct.textContent = '6%';

    gltfLoader.load(
      design.glbUrl,
      (gltf) => {
        if (token !== loadToken) return;
        const maxAniso = renderer.capabilities.getMaxAnisotropy();
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            if (obj.material.map) obj.material.map.anisotropy = Math.min(8, maxAniso);
            if (obj.material.normalMap) obj.material.normalMap.anisotropy = Math.min(8, maxAniso);
            if (obj.material.name === 'bag') {
              obj.material.envMapIntensity = 0.88;
            } else {
              obj.material.envMapIntensity = 0.52;
            }
          }
        });
        modelCache.set(design.id, gltf.scene);
        mountModel(gltf.scene);
        progressFill.style.width = '100%';
        progressPct.textContent = '100%';
        setTimeout(() => {
          loaderEl.classList.add('done');
          if (isSwitch) showToast(`تم عرض ${design.label}`);
        }, 220);
      },
      (xhr) => {
        if (token !== loadToken) return;
        if (xhr.lengthComputable && xhr.total > 0) {
          const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
          progressFill.style.width = pct + '%';
          progressPct.textContent = pct + '%';
        }
      },
      () => {
        if (token !== loadToken) return;
        errorBox.classList.add('show');
      }
    );
  }

  function selectDesign(designId, updateHistory) {
    const next = cfg.designs.find((d) => d.id === designId);
    if (!next) return;
    const changed = next.id !== currentDesign.id;
    currentDesign = next;
    updateDesignUI(currentDesign);
    if (updateHistory && window.history && window.history.replaceState) {
      try {
        window.history.replaceState({ designId: currentDesign.id }, '', currentDesign.route);
      } catch (_) {}
    }
    loadDesignModel(currentDesign, changed);
  }

  // Initialize UI & Load initial model
  renderSwitchers();
  updateDesignUI(currentDesign);
  setRotateUI(true);
  loadDesignModel(currentDesign, false);

  retryBtn.addEventListener('click', () => loadDesignModel(currentDesign, false));

  // Dock events
  btnFront.addEventListener('click', () => {
    setRotateUI(false);
    setActiveView(btnFront);
    moveToAngle(0, false);
    hideHint();
  });

  btnAngle.addEventListener('click', () => {
    setRotateUI(false);
    setActiveView(btnAngle);
    moveToAngle(0.58, false);
    hideHint();
  });

  btnBack.addEventListener('click', () => {
    setRotateUI(false);
    setActiveView(btnBack);
    moveToAngle(Math.PI, false);
    hideHint();
  });

  btnRotate.addEventListener('click', () => {
    const next = !controls.autoRotate;
    setRotateUI(next);
    if (next) setActiveView(null);
    hideHint();
  });

  btnReset.addEventListener('click', () => {
    setActiveView(null);
    setRotateUI(true);
    moveToAngle(0.35, false);
    showToast('تمت إعادة ضبط الزاوية');
  });

  btnShot.addEventListener('click', () => {
    renderer.render(scene, camera);
    const a = document.createElement('a');
    a.download = currentDesign.downloadName;
    a.href = renderer.domElement.toDataURL('image/png');
    a.click();
    showToast('تم حفظ لقطة التصميم بنجاح');
  });

  btnFull.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Specs drawer toggle
  function toggleSpecs(force) {
    const willOpen = typeof force === 'boolean' ? force : !specsDrawer.classList.contains('open');
    specsDrawer.classList.toggle('open', willOpen);
    btnSpecs.classList.toggle('active', willOpen);
    btnSpecs.setAttribute('aria-expanded', String(willOpen));
  }

  btnSpecs.addEventListener('click', () => toggleSpecs());
  btnCloseSpecs.addEventListener('click', () => toggleSpecs(false));

  // Studio background toggle (Light Studio / Navy Dark Studio)
  btnTheme.addEventListener('click', () => {
    const dark = document.body.classList.toggle('dark-studio');
    themeIcon.innerHTML = dark
      ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      btnRotate.click();
    } else if (e.key === 'Escape' && specsDrawer.classList.contains('open')) {
      toggleSpecs(false);
    } else if (e.key === '1') {
      btnFront.click();
    } else if (e.key === '2') {
      btnAngle.click();
    } else if (e.key === '3') {
      btnBack.click();
    }
  });

  // Render loop
  renderer.setAnimationLoop(() => {
    if (camTargetPos) {
      camera.position.lerp(camTargetPos, 0.12);
      if (camera.position.distanceTo(camTargetPos) < 0.004) {
        camera.position.copy(camTargetPos);
        camTargetPos = null;
      }
    }
    controls.update();
    renderer.render(scene, camera);
  });
})();
