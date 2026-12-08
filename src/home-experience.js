const CHAPTERS = [
  { label: 'The space', view: 'overview', eyebrow: '01 / A FRESH PERSPECTIVE', title: 'Thoughtfully<br><em>designed.</em>', text: 'Start with the whole picture. A space with room for possibility.' },
  { label: 'The feeling', view: 'interior', eyebrow: '02 / THE ART OF EVERYDAY LIVING', title: 'A little calm.<br><em>A lot of character.</em>', text: 'Step closer. Light, texture, and the way a room makes you feel.' },
  { label: 'The details', view: 'detail', eyebrow: '03 / CONSIDERED FROM EVERY ANGLE', title: 'The big picture.<br><em>The smallest details.</em>', text: 'Natural grain. Tactile fabric. Good things, considered together.' },
];
const PALETTES = [
  { id: 'sand', name: 'Warm minimal', color: '#c2a786' },
  { id: 'sage', name: 'Quiet natural', color: '#8b9a7f' },
  { id: 'clay', name: 'Earth & warmth', color: '#bd8a70' },
  { id: 'mono', name: 'Soft contrast', color: '#535d56' },
];
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** Public-site storytelling; project editing and imported files stay in the design workspace. */
export function setupHomeExperience({ studio, getPalette = () => 'sand', onPaletteChange, icon, refreshIcons }) {
  const hero = document.querySelector('.hero');
  const visual = hero.querySelector('.hero-visual');
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motionEnabled = !reducedQuery.matches;
  let scene, scenePromise, sceneError = false, disposed = false;
  let live = true, inView = false, exploring = false, comparing = false;
  let palette = getPalette(), environment = 'day', chapter = 0, chapterRendered = false, compare = 50;
  let scrollFrame = 0, manualScrollY = null, autoProgress = 0;
  let comparisonVisible = false, comparisonKey = '', capturePromise = null, captureRequested = false;
  const disposers = [];
  const listen = (target, event, handler, options) => {
    target.addEventListener(event, handler, options);
    disposers.push(() => target.removeEventListener(event, handler, options));
  };

  hero.classList.add('has-3d-experience');
  visual.classList.add('is-live');
  visual.dataset.homeMode = 'live';
  visual.dataset.homeReady = 'false';
  visual.dataset.homeChapter = '0';
  visual.dataset.homeCompare = 'off';
  visual.dataset.homePalette = palette;
  visual.dataset.homeEnvironment = environment;

  const scrollStory = document.createElement('div');
  scrollStory.className = 'hx-scroll-story';
  const stickyStage = document.createElement('div');
  stickyStage.className = 'hx-sticky-stage';
  visual.before(scrollStory);
  scrollStory.append(stickyStage);
  stickyStage.append(visual);
  scrollStory.dataset.motion = String(motionEnabled);

  scrollStory.insertAdjacentHTML('beforebegin', `
    <div class="hero-experience-bar">
      <div class="hero-mode-switch" role="group" aria-label="Homepage viewing mode">
        <button class="active" data-hero-mode="live" aria-pressed="true">${icon('Box')} Live 3D <span class="status-dot"></span></button>
        <button data-hero-mode="photo" aria-pressed="false">${icon('Layers')} Inspiration</button>
      </div>
      <span class="hero-mode-description">A SPACE TO EXPERIENCE. A STORY TO MAKE YOUR OWN.</span>
      <a class="hx-skip" href="#projects">Explore our work ${icon('ArrowDownRight')}</a>
    </div>`);

  visual.insertAdjacentHTML('beforeend', `
    <div class="hx-shell">
      <div class="hx-stage" data-home-stage role="img" aria-label="Live 3D Studio Mint interior. Choose a chapter, change the palette, or explore the room."></div>
      <div class="hx-vignette" aria-hidden="true"></div>
      <div class="hx-topline"><span>STUDIO MINT / A LIVING STUDY</span><span class="hx-live-badge"><i></i> LIVE 3D</span></div>
      <div class="hx-story" aria-live="polite"><p class="eyebrow hx-eyebrow" data-home-eyebrow></p><h2 data-home-title></h2><p data-home-description></p><div class="hx-detail-tags" aria-hidden="true"><span>NATURAL LIGHT</span><span>TACTILE MATERIALS</span><span>THOUGHTFUL DETAILS</span></div></div>
      <div class="hx-compare-overlay" data-home-comparison hidden>
        <div class="hx-compare-labels"><span class="hx-compare-label-before">BEFORE / THE EMPTY ROOM</span><span class="hx-compare-label-after">AFTER / THE MINT PERSPECTIVE</span></div>
        <div class="hx-compare-divider" data-home-divider><span>${icon('ArrowLeft')}${icon('ArrowRight')}</span></div>
        <input class="hx-compare-range" type="range" min="0" max="100" value="50" data-home-compare aria-label="Compare before and after in 3D">
      </div>
      <div class="hx-bottom">
        <div class="hx-chapters" role="group" aria-label="Explore the 3D design story">${CHAPTERS.map((item, index) => `<button class="hx-chapter ${index === 0 ? 'is-active' : ''}" data-home-chapter="${index}" aria-pressed="${index === 0}"><span>0${index + 1}</span><strong>${item.label}</strong></button>`).join('')}</div>
        <div class="hx-controls">
          <button data-home-explore aria-pressed="false" title="Drag to rotate the room">${icon('Move3D')}<span>Explore</span></button>
          <button data-home-environment aria-pressed="false" title="Switch between daylight and evening">${icon('Sun')}<span data-home-environment-label>Daylight</span></button>
          <button data-home-compare-toggle aria-pressed="false">${icon('Layers')}<span>Before / after</span></button>
        </div>
      </div>
      <div class="hx-loading" data-home-loading><span class="loading-spinner"></span><strong>A fresh perspective is taking shape.</strong><span>Preparing your live 3D space…</span></div>
      <div class="hx-fallback" data-home-fallback hidden><span>${icon('Box')}</span><h3>A little room for possibility.</h3><p>The live room could not open on this device. You can still browse our design stories and prepare a project brief.</p><button class="button button-dark" data-home-retry>Try live 3D again ${icon('ArrowUpRight')}</button><button class="text-link" data-home-use-photo>Explore the photographs ${icon('ArrowRight')}</button></div>
    </div>`);

  stickyStage.insertAdjacentHTML('beforeend', `
    <div class="hx-dock">
      <div class="hx-palette-group"><span class="hx-palette-label">FIND YOUR FEELING</span><div class="hx-palette-buttons" role="group" aria-label="Live room material palette">${PALETTES.map(item => `<button data-home-palette="${item.id}" aria-label="${item.name} live room palette" title="${item.name}" aria-pressed="${item.id === palette}" style="--swatch:${item.color}"><i></i><span>${item.name}</span></button>`).join('')}</div></div>
      <p class="hx-help" data-home-help>Scroll to move through the space. Or choose a chapter.</p>
      <button class="hx-motion-button" data-home-motion aria-pressed="${motionEnabled}" title="Enable or pause automatic camera movement">${icon('SlidersHorizontal')}<span data-home-motion-label>${motionEnabled ? 'Pause motion' : 'Enable motion'}</span></button>
      <button class="hx-action text-link" data-home-open>Open design studio ${icon('ArrowUpRight')}</button>
    </div>
    <span class="hx-scroll-cue" aria-hidden="true">A DIFFERENT PERSPECTIVE, WITH EVERY STEP <i></i></span>`);

  document.querySelector('#approach').insertAdjacentHTML('afterend', `
    <section class="transformation-section container" id="transformation" aria-labelledby="transformation-heading">
      <div class="tx-layout">
        <div class="tx-copy"><p class="eyebrow">THE SAME SPACE. A FRESH PERSPECTIVE.</p><h2 id="transformation-heading">From a space.<br>To <em>your place.</em></h2><p>See what a considered design can change. Move between the empty room and our furnished direction, from exactly the same point of view.</p><div class="tx-legend"><span><i></i>Before the design</span><span><i></i>The Mint perspective</span></div><button class="text-link" data-transformation-live>Compare in live 3D ${icon('ArrowUpRight')}</button><p class="tx-disclaimer">A concept transformation of our 3D room, shown from one shared camera. Explore the design direction; imagine your own.</p></div>
        <div class="tx-visual" data-transformation-visual data-ready="false" style="--transformation:50%">
          <div class="tx-placeholder" data-transformation-placeholder><span class="tx-plan" aria-hidden="true"><i></i><i></i><i></i></span><strong>Every transformation starts with possibility.</strong><p data-transformation-status>Preparing the same room, before and after.</p><button class="text-link" data-transformation-retry hidden>Prepare the comparison ${icon('ArrowRight')}</button></div>
          <img class="tx-before-image" data-tx-before alt="The same 3D concept room before furnishing, with its original plain finishes" hidden>
          <div class="tx-after-image" data-transformation-after hidden><img data-tx-after alt="The 3D room after Studio Mint's material, furniture, and lighting design"></div>
          <div class="tx-image-labels" data-transformation-labels hidden><span class="tx-before-label">BEFORE</span><span class="tx-after-label">AFTER</span></div>
          <div class="tx-divider" data-transformation-divider hidden><span>${icon('ArrowLeft')}${icon('ArrowRight')}</span></div>
          <input class="tx-range" data-transformation-range type="range" min="0" max="100" value="50" aria-label="Compare the empty room and designed room" disabled>
          <span class="tx-drag-hint" data-transformation-hint hidden>DRAG TO REVEAL YOUR POSSIBILITIES</span>
        </div>
      </div>
    </section>`);

  const q = selector => hero.querySelector(selector);
  const all = selector => [...hero.querySelectorAll(selector)];
  const stage = q('[data-home-stage]');
  const tx = document.querySelector('[data-transformation-visual]');
  const studioOpen = () => Boolean(document.querySelector('.studio-editor:not([hidden])'));
  const allowAutomatic = () => motionEnabled && !reducedQuery.matches && !exploring && !comparing && window.innerWidth > 720;

  function syncSceneState() {
    if (!scene || disposed) return;
    const state = scene.getState();
    if (state.contextLost) {
      sceneError = true;
      scene.dispose(); scene = null; scenePromise = null;
      visual.dataset.homeReady = 'error';
      q('[data-home-loading]').hidden = true;
      q('[data-home-fallback]').hidden = false;
      return;
    }
    stage.dataset.state = JSON.stringify(state);
    visual.dataset.homeExploring = String(exploring);
    q('.hx-shell').dataset.exploring = String(exploring);
  }

  function syncActive() {
    const active = live && inView && !document.hidden && !studioOpen();
    scene?.setActive(active);
    if (active && !scene && !sceneError) void ensureScene();
  }

  async function ensureScene() {
    if (disposed || studioOpen()) return null;
    if (scene) return scene;
    if (scenePromise) return scenePromise;
    sceneError = false;
    q('[data-home-loading]').hidden = false;
    q('[data-home-fallback]').hidden = true;
    scenePromise = (async () => {
      try {
        const { createHomeScene } = await import('./home-scene.js');
        // Let navigation/editor clicks run before compiling the public scene.
        await new Promise(resolve => setTimeout(resolve, 450));
        if (disposed || studioOpen() || (!live && !comparisonVisible)) { scenePromise = null; return null; }
        const next = await createHomeScene(stage, { onChange: () => syncSceneState() });
        if (disposed) { next.dispose(); return null; }
        scene = next;
        scene.setReducedMotion(!motionEnabled || reducedQuery.matches);
        scene.setPalette(palette);
        scene.setEnvironment(environment);
        scene.setProgress(autoProgress);
        scene.setCompare(comparing ? compare / 100 : null);
        scene.setExploring(exploring);
        scene.resize();
        visual.dataset.homeReady = 'true';
        q('[data-home-loading]').hidden = true;
        syncSceneState();
        syncActive();
        if (comparisonVisible) void prepareComparison();
        return scene;
      } catch (error) {
        if (disposed) return null;
        sceneError = true;
        scenePromise = null;
        visual.dataset.homeReady = 'error';
        q('[data-home-loading]').hidden = true;
        q('[data-home-fallback]').hidden = false;
        document.querySelector('[data-transformation-status]').textContent = 'Open the live room to prepare this concept comparison.';
        document.querySelector('[data-transformation-retry]').hidden = false;
        console.warn('Live homepage room unavailable:', error);
        return null;
      }
    })();
    return scenePromise;
  }

  function updateChapter(next, { explicit = false } = {}) {
    const nextChapter = clamp(Math.round(Number(next)), 0, CHAPTERS.length - 1);
    if (!explicit && chapterRendered && nextChapter === chapter) return;
    chapter = nextChapter;
    chapterRendered = true;
    const item = CHAPTERS[chapter];
    q('[data-home-eyebrow]').textContent = item.eyebrow;
    q('[data-home-title]').innerHTML = item.title;
    q('[data-home-description]').textContent = item.text;
    visual.dataset.homeChapter = String(chapter);
    all('button[data-home-chapter]').forEach(button => {
      const active = Number(button.dataset.homeChapter) === chapter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    if (explicit) {
      manualScrollY = window.scrollY;
      autoProgress = chapter / (CHAPTERS.length - 1);
      setExploring(false);
      void ensureScene().then(engine => { engine?.setProgress(autoProgress); engine?.setView(item.view); syncSceneState(); });
    }
  }

  function setExploring(value) {
    exploring = Boolean(value);
    q('button[data-home-explore]').setAttribute('aria-pressed', String(exploring));
    q('[data-home-help]').textContent = exploring ? 'Drag to explore. Scroll still moves the page.' : comparing ? 'One room. One camera. Drag the divider to see the design.' : 'Scroll to move through the space. Or choose a chapter.';
    scene?.setExploring(exploring);
    syncSceneState();
  }

  function setComparison(value) {
    comparing = Boolean(value);
    setExploring(false);
    q('button[data-home-compare-toggle]').setAttribute('aria-pressed', String(comparing));
    q('[data-home-comparison]').hidden = !comparing;
    visual.classList.toggle('is-comparing', comparing);
    if (comparing) updateChapter(1, { explicit: true });
    visual.dataset.homeCompare = comparing ? String(compare) : 'off';
    scene?.setCompare(comparing ? compare / 100 : null);
    q('[data-home-help]').textContent = comparing ? 'One room. One camera. Drag the divider to see the design.' : 'Scroll to move through the space. Or choose a chapter.';
    syncSceneState();
  }

  function setPalette(id) {
    if (!PALETTES.some(item => item.id === id)) return;
    palette = id;
    visual.dataset.homePalette = palette;
    all('button[data-home-palette]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.homePalette === palette)));
    scene?.setPalette(palette);
    comparisonKey = '';
    if (comparisonVisible) void prepareComparison();
    syncSceneState();
  }

  function setMode(mode) {
    live = mode === 'live';
    visual.dataset.homeMode = live ? 'live' : 'photo';
    visual.classList.toggle('is-live', live);
    q('.hx-shell').hidden = !live;
    q('.hx-dock').hidden = !live;
    scrollStory.dataset.motion = String(live && motionEnabled);
    all('button[data-hero-mode]').forEach(button => {
      const active = button.dataset.heroMode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    if (live) void ensureScene();
    syncActive();
    scheduleScroll();
  }

  function updateScroll() {
    scrollFrame = 0;
    if (disposed || !allowAutomatic() || !live || !inView) return;
    if (manualScrollY !== null && Math.abs(window.scrollY - manualScrollY) < 80) return;
    manualScrollY = null;
    const bounds = scrollStory.getBoundingClientRect();
    const stickyTop = parseFloat(getComputedStyle(stickyStage).top) || 100;
    const travel = Math.max(1, bounds.height - stickyStage.getBoundingClientRect().height);
    autoProgress = clamp((stickyTop - bounds.top) / travel);
    scene?.setProgress(autoProgress);
    updateChapter(autoProgress < .3 ? 0 : autoProgress < .78 ? 1 : 2);
    syncSceneState();
  }
  function scheduleScroll() { if (!scrollFrame && !disposed) scrollFrame = requestAnimationFrame(updateScroll); }

  async function prepareComparison() {
    if (disposed || !comparisonVisible || studioOpen()) return;
    const key = `${palette}:${environment}`;
    if (comparisonKey === key) return;
    if (capturePromise) { captureRequested = true; return capturePromise; }
    capturePromise = (async () => {
      const engine = await ensureScene();
      if (!engine || !engine.captureComparison || disposed) return;
      try {
        await engine.whenAssetsReady?.();
        if (disposed || scene !== engine || studioOpen()) return;
        const pair = await engine.captureComparison({ width: 1200, height: 850 });
        if (disposed || !pair?.before || !pair?.after) return;
        document.querySelector('[data-tx-before]').src = pair.before;
        document.querySelector('[data-tx-after]').src = pair.after;
        await Promise.all([...tx.querySelectorAll('img')].map(image => image.decode()));
        if (disposed || scene !== engine || engine.getState().contextLost) return;
        tx.querySelectorAll('img,[data-transformation-after],[data-transformation-labels],[data-transformation-divider],[data-transformation-hint]').forEach(node => { node.hidden = false; });
        document.querySelector('[data-transformation-placeholder]').hidden = true;
        document.querySelector('[data-transformation-range]').disabled = false;
        tx.dataset.ready = 'true';
        comparisonKey = key;
      } catch (error) {
        if (disposed) return;
        tx.dataset.ready = 'error';
        document.querySelector('[data-transformation-placeholder]').hidden = false;
        document.querySelector('[data-transformation-range]').disabled = true;
        document.querySelector('[data-transformation-status]').textContent = 'The comparison could not refresh. Try again, or compare the room in live 3D above.';
        document.querySelector('[data-transformation-retry]').hidden = false;
        console.warn('Concept comparison unavailable:', error);
      }
    })().finally(() => {
      capturePromise = null;
      if (captureRequested) { captureRequested = false; void prepareComparison(); }
    });
    return capturePromise;
  }

  function syncMotion() {
    scrollStory.dataset.motion = String(motionEnabled && live);
    q('button[data-home-motion]').setAttribute('aria-pressed', String(motionEnabled));
    q('button[data-home-motion]').disabled = reducedQuery.matches;
    q('[data-home-motion-label]').textContent = reducedQuery.matches ? 'Reduced motion on' : motionEnabled ? 'Pause motion' : 'Enable motion';
    scene?.setReducedMotion(!motionEnabled || reducedQuery.matches);
    scheduleScroll();
  }

  all('button[data-hero-mode]').forEach(button => listen(button, 'click', () => setMode(button.dataset.heroMode)));
  all('button[data-home-chapter]').forEach(button => listen(button, 'click', () => updateChapter(button.dataset.homeChapter, { explicit: true })));
  all('button[data-home-palette]').forEach(button => listen(button, 'click', () => { setPalette(button.dataset.homePalette); onPaletteChange?.(palette); }));
  listen(q('button[data-home-explore]'), 'click', () => {
    if (comparing) setComparison(false);
    setExploring(!exploring);
    void ensureScene().then(engine => engine?.setExploring(exploring));
  });
  listen(q('button[data-home-environment]'), 'click', () => {
    environment = environment === 'day' ? 'evening' : 'day';
    visual.dataset.homeEnvironment = environment;
    q('button[data-home-environment]').setAttribute('aria-pressed', String(environment === 'evening'));
    q('[data-home-environment-label]').textContent = environment === 'evening' ? 'Evening' : 'Daylight';
    scene?.setEnvironment(environment);
    comparisonKey = '';
    if (comparisonVisible) void prepareComparison();
    syncSceneState();
  });
  listen(q('button[data-home-compare-toggle]'), 'click', () => setComparison(!comparing));
  listen(q('input[data-home-compare]'), 'input', event => {
    compare = clamp(Number(event.target.value), 0, 100);
    q('[data-home-divider]').style.left = `${compare}%`;
    visual.dataset.homeCompare = String(compare);
    scene?.setCompare(compare / 100);
    syncSceneState();
  });
  listen(q('button[data-home-motion]'), 'click', () => { motionEnabled = !motionEnabled; syncMotion(); });
  listen(q('button[data-home-open]'), 'click', () => studio.open({ template: 'living', palette }));
  listen(q('[data-home-use-photo]'), 'click', () => setMode('photo'));
  listen(q('[data-home-retry]'), 'click', () => { sceneError = false; void ensureScene(); });
  listen(document.querySelector('[data-transformation-retry]'), 'click', () => { sceneError = false; comparisonKey = ''; void prepareComparison(); });
  listen(document.querySelector('[data-transformation-live]'), 'click', () => {
    setMode('live');
    setComparison(true);
    stickyStage.scrollIntoView({ behavior: motionEnabled && !reducedQuery.matches ? 'smooth' : 'instant', block: 'start' });
    manualScrollY = window.scrollY;
    q('input[data-home-compare]').focus({ preventScroll: true });
  });
  listen(document.querySelector('[data-transformation-range]'), 'input', event => tx.style.setProperty('--transformation', `${event.target.value}%`));
  listen(window, 'scroll', scheduleScroll, { passive: true });
  listen(window, 'resize', () => { scene?.resize(); scheduleScroll(); }, { passive: true });
  listen(document, 'visibilitychange', syncActive);
  listen(reducedQuery, 'change', () => { motionEnabled = !reducedQuery.matches; syncMotion(); });

  const visibilityObserver = new IntersectionObserver(entries => {
    inView = entries[0]?.isIntersecting || false;
    syncActive();
    if (inView) scheduleScroll();
  }, { threshold: .02 });
  visibilityObserver.observe(visual);
  const comparisonObserver = new IntersectionObserver(entries => {
    comparisonVisible = entries[0]?.isIntersecting || false;
    if (comparisonVisible) void prepareComparison();
  }, { rootMargin: '200px' });
  comparisonObserver.observe(tx);

  // The editor is mounted lazily. Pause this scene while it owns the screen.
  let editorObserver;
  const bindEditor = () => {
    const editor = document.querySelector('.studio-editor');
    if (!editor || editorObserver) return;
    editorObserver = new MutationObserver(() => { syncActive(); if (!studioOpen() && comparisonVisible) void prepareComparison(); });
    editorObserver.observe(editor, { attributes: true, attributeFilter: ['hidden'] });
    mountObserver.disconnect();
    syncActive();
  };
  const mountObserver = new MutationObserver(bindEditor);
  mountObserver.observe(document.body, { childList: true });
  bindEditor();

  // A restrained physical response on the existing cards; their wording stays intact.
  document.querySelectorAll('.project-card,.material-board').forEach(card => {
    card.classList.add('hx-depth-card');
    listen(card, 'pointermove', event => {
      if (!motionEnabled || reducedQuery.matches || event.pointerType === 'touch') return;
      const bounds = card.getBoundingClientRect();
      card.style.setProperty('--pointer-x', String((event.clientX - bounds.left) / bounds.width - .5));
      card.style.setProperty('--pointer-y', String(-((event.clientY - bounds.top) / bounds.height - .5)));
    }, { passive: true });
    listen(card, 'pointerleave', () => { card.style.setProperty('--pointer-x', '0'); card.style.setProperty('--pointer-y', '0'); });
  });

  updateChapter(0);
  syncMotion();
  refreshIcons();

  return {
    setPalette,
    dispose() {
      disposed = true;
      cancelAnimationFrame(scrollFrame);
      visibilityObserver.disconnect(); comparisonObserver.disconnect(); mountObserver.disconnect(); editorObserver?.disconnect();
      disposers.forEach(dispose => dispose());
      scene?.dispose();
    },
  };
}
