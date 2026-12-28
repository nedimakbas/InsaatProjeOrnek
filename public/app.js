(() => {
  const INITIAL_READY_FRAMES = 45;
  const BACKGROUND_BATCH_SIZE = 8;
  const LERP_FACTOR = 0.12;

  const preloaderEl = document.getElementById('preloader');
  const preloaderBarEl = document.getElementById('preloader-bar');
  const preloaderPercentEl = document.getElementById('preloader-percent');

  const tourStageEl = document.getElementById('tour-stage');
  const stageStickyEl = document.querySelector('.stage-sticky');
  const closingEl = document.getElementById('iletisim');
  const canvas = document.getElementById('tour-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });

  const railFillEl = document.getElementById('rail-fill');
  const railPercentEl = document.getElementById('rail-percent');
  const railReadoutEl = document.getElementById('rail-readout');

  const navButtons = Array.from(document.querySelectorAll('.nav-link[data-chapter]'));
  const railDots = Array.from(document.querySelectorAll('.rail-dot[data-chapter]'));
  const brandTrigger = document.querySelector('.brand[data-chapter]');

  const overlayEls = new Map();
  document.querySelectorAll('[data-cue]').forEach((el) => {
    overlayEls.set(el.getAttribute('data-cue'), el);
  });

  const replayBtn = document.getElementById('replay-tour-btn');
  const ctaScrollBtn = document.getElementById('cta-scroll-btn');
  const inquiryForm = document.getElementById('inquiry-form');
  const formFeedbackEl = document.getElementById('form-feedback');

  let manifest = null;
  let totalFrames = 0;
  let frames = [];
  let loadedFlags = [];
  let currentFrameFloat = 0;
  let targetFrameFloat = 0;
  let lastRenderedSignature = '';
  let cues = [];
  let chapterTargets = {};
  let seamTransitions = [];

  document.body.classList.add('is-loading');

  function formatFrameUrl(pattern, zeroBasedIndex) {
    const num = String(zeroBasedIndex + 1).padStart(4, '0');
    return pattern.replace('{index}', num);
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastRenderedSignature = '';
  }

  function drawImageCover(img, alpha = 1) {
    if (!img || !img.complete || img.naturalWidth === 0) return;

    const cw = window.innerWidth;
    const ch = window.innerHeight;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;

    const scale = Math.max(cw / iw, ch / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const offsetX = (cw - drawW) * 0.5;
    const offsetY = (ch - drawH) * 0.5;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    ctx.restore();
  }

  function findNearestLoadedIndex(targetIndex) {
    if (loadedFlags[targetIndex]) return targetIndex;
    for (let offset = 1; offset < totalFrames; offset += 1) {
      const backward = targetIndex - offset;
      if (backward >= 0 && loadedFlags[backward]) return backward;
      const forward = targetIndex + offset;
      if (forward < totalFrames && loadedFlags[forward]) return forward;
    }
    return -1;
  }

  function computeClipRanges(clips) {
    const v1 = clips.v1;
    const v2 = clips.v2;
    const v3 = clips.v3;

    const v1Len = v1.end - v1.start;
    const v2Len = v2.end - v2.start;
    const v3Len = v3.end - v3.start;

    const atV1 = (p) => v1.start + v1Len * p;
    const atV2 = (p) => v2.start + v2Len * p;
    const atV3 = (p) => v3.start + v3Len * p;

    cues = [
      { key: 'hero', start: atV1(0.0), end: atV1(0.38) },
      { key: 'facade', start: atV1(0.39), end: atV1(0.55) },
      { key: 'living', start: atV1(0.58), end: atV1(0.98) },
      { key: 'corridor', start: atV2(0.10), end: atV2(0.45) },
      { key: 'bath', start: atV2(0.55), end: atV2(0.96) },
      { key: 'bedroom', start: atV3(0.32), end: atV3(0.96) },
    ];

    chapterTargets = {
      exterior: atV1(0.04),
      living: atV1(0.80),
      bath: atV2(0.76),
      bedroom: atV3(0.72),
    };

    // Seamless crossfade windows across clip seams
    seamTransitions = [
      {
        outStart: Math.max(v1.start, v1.end - 4),
        outEnd: v1.end,
        inStart: v2.start,
        inEnd: Math.min(v2.end, v2.start + 4),
      },
      {
        outStart: Math.max(v2.start, v2.end - 3),
        outEnd: v2.end,
        inStart: v3.start,
        inEnd: Math.min(v3.end, v3.start + 3),
      },
    ];
  }

  function getStageProgress() {
    const scrollable = Math.max(1, tourStageEl.offsetHeight - window.innerHeight);
    const scrolled = Math.min(Math.max(window.scrollY, 0), scrollable);
    return scrolled / scrollable;
  }

  function updateUI(frameFloat, progress) {
    const pct = Math.round(progress * 100);
    if (railFillEl) railFillEl.style.height = `${pct}%`;
    if (railPercentEl) railPercentEl.textContent = `${pct}%`;

    if (stageStickyEl && closingEl) {
      const closingRect = closingEl.getBoundingClientRect();
      stageStickyEl.classList.toggle('is-dimmed', closingRect.top < window.innerHeight * 0.78);
    }

    // Active spatial readout & chapter highlight
    const { v1, v2, v3 } = manifest.clips;
    let activeChapter = 'exterior';
    let readout = 'CEPHEDEN GİRİŞ';

    if (frameFloat >= v3.start + (v3.end - v3.start) * 0.2) {
      activeChapter = 'bedroom';
      readout = 'KAT 04 • EBEVEYN SÜİTİ';
    } else if (frameFloat >= v2.start + (v2.end - v2.start) * 0.45) {
      activeChapter = 'bath';
      readout = 'KAT 04 • SPA BANYO';
    } else if (frameFloat >= v1.start + (v1.end - v1.start) * 0.56) {
      activeChapter = 'living';
      readout = 'KAT 04 • SALON & MUTFAK';
    }

    if (railReadoutEl && railReadoutEl.textContent !== readout) {
      railReadoutEl.textContent = readout;
    }

    navButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.chapter === activeChapter);
    });
    railDots.forEach((dot) => {
      dot.classList.toggle('is-active', dot.dataset.chapter === activeChapter);
    });

    for (const cue of cues) {
      const el = overlayEls.get(cue.key);
      if (!el) continue;
      const visible = frameFloat >= cue.start && frameFloat <= cue.end;
      el.classList.toggle('is-visible', visible);
    }
  }

  function renderFrame(frameFloat) {
    if (totalFrames === 0) return;

    const clamped = Math.min(Math.max(frameFloat, 0), totalFrames - 1);
    const baseIndex = Math.round(clamped);

    // Check if inside a clip-boundary crossfade window
    let seamBlend = null;
    for (const seam of seamTransitions) {
      if (clamped >= seam.outStart && clamped <= seam.inEnd) {
        const span = Math.max(1, seam.inEnd - seam.outStart);
        const t = Math.min(Math.max((clamped - seam.outStart) / span, 0), 1);
        const outIdx = findNearestLoadedIndex(Math.min(seam.outEnd, Math.max(seam.outStart, Math.floor(clamped))));
        const inIdx = findNearestLoadedIndex(Math.min(seam.inEnd, Math.max(seam.inStart, Math.ceil(clamped))));
        if (outIdx !== -1 && inIdx !== -1 && outIdx !== inIdx) {
          seamBlend = { outIdx, inIdx, t };
        }
        break;
      }
    }

    const signature = seamBlend
      ? `seam:${seamBlend.outIdx}:${seamBlend.inIdx}:${seamBlend.t.toFixed(2)}`
      : `frame:${findNearestLoadedIndex(baseIndex)}`;

    if (signature === lastRenderedSignature) return;
    lastRenderedSignature = signature;

    ctx.fillStyle = '#0B0D10';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    if (seamBlend) {
      drawImageCover(frames[seamBlend.outIdx], 1);
      drawImageCover(frames[seamBlend.inIdx], seamBlend.t);
    } else {
      const idx = findNearestLoadedIndex(baseIndex);
      if (idx !== -1) {
        drawImageCover(frames[idx], 1);
      }
    }
  }

  function scrollToTarget(y) {
    window.scrollTo({ top: y, behavior: 'smooth' });
  }

  function scrollToChapter(chapterKey) {
    const targetFrame = chapterTargets[chapterKey];
    if (typeof targetFrame !== 'number' || totalFrames <= 1) return;
    const progress = targetFrame / (totalFrames - 1);
    const scrollable = Math.max(1, tourStageEl.offsetHeight - window.innerHeight);
    scrollToTarget(scrollable * progress);
  }

  function loadImage(index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        loadedFlags[index] = true;
        lastRenderedSignature = '';
        resolve(true);
      };
      img.onerror = () => {
        resolve(false);
      };
      img.src = formatFrameUrl(manifest.pattern, index);
      frames[index] = img;
    });
  }

  async function loadInitialFrames() {
    const initialCount = Math.min(INITIAL_READY_FRAMES, totalFrames);
    let initialLoaded = 0;

    await Promise.all(
      Array.from({ length: initialCount }, (_, i) =>
        loadImage(i).then(() => {
          initialLoaded += 1;
          const pct = Math.round((initialLoaded / initialCount) * 100);
          if (preloaderBarEl) preloaderBarEl.style.width = `${pct}%`;
          if (preloaderPercentEl) preloaderPercentEl.textContent = `%${pct}`;
        })
      )
    );

    const initialProgress = getStageProgress();
    const initialFrame = initialProgress * Math.max(0, totalFrames - 1);
    currentFrameFloat = initialFrame;
    targetFrameFloat = initialFrame;

    renderFrame(currentFrameFloat);
    updateUI(currentFrameFloat, initialProgress);

    document.body.classList.remove('is-loading');
    if (preloaderEl) {
      preloaderEl.classList.add('is-done');
    }
  }

  async function loadRemainingFramesInBackground() {
    const initialCount = Math.min(INITIAL_READY_FRAMES, totalFrames);
    for (let start = initialCount; start < totalFrames; start += BACKGROUND_BATCH_SIZE) {
      const batch = [];
      const end = Math.min(start + BACKGROUND_BATCH_SIZE, totalFrames);
      for (let i = start; i < end; i += 1) {
        batch.push(loadImage(i));
      }
      await Promise.all(batch);
    }
  }

  function startAnimationLoop() {
    const progress = getStageProgress();
    targetFrameFloat = progress * Math.max(0, totalFrames - 1);
    currentFrameFloat += (targetFrameFloat - currentFrameFloat) * LERP_FACTOR;

    if (Math.abs(targetFrameFloat - currentFrameFloat) < 0.01) {
      currentFrameFloat = targetFrameFloat;
    }

    renderFrame(currentFrameFloat);
    updateUI(currentFrameFloat, progress);

    requestAnimationFrame(startAnimationLoop);
  }

  function bindEvents() {
    window.addEventListener(
      'scroll',
      () => {
        if (totalFrames > 0) {
          targetFrameFloat = getStageProgress() * Math.max(0, totalFrames - 1);
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      resizeCanvas();
      renderFrame(currentFrameFloat);
    });

    navButtons.forEach((btn) => {
      btn.addEventListener('click', () => scrollToChapter(btn.dataset.chapter));
    });

    railDots.forEach((dot) => {
      dot.addEventListener('click', () => scrollToChapter(dot.dataset.chapter));
    });

    if (brandTrigger) {
      brandTrigger.addEventListener('click', (e) => {
        e.preventDefault();
        scrollToTarget(0);
      });
    }

    if (replayBtn) {
      replayBtn.addEventListener('click', () => scrollToTarget(0));
    }

    if (ctaScrollBtn) {
      ctaScrollBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const contactEl = document.getElementById('iletisim');
        if (contactEl) {
          const top = contactEl.getBoundingClientRect().top + window.scrollY;
          scrollToTarget(top);
        }
      });
    }

    if (inquiryForm) {
      inquiryForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = inquiryForm.querySelector('.submit-btn');
        if (submitBtn) submitBtn.disabled = true;

        try {
          const formData = new FormData(inquiryForm);
          const encoded = new URLSearchParams(formData).toString();
          await fetch('/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: encoded,
          });
        } catch {
          // Static / offline preview still confirms cleanly
        } finally {
          if (formFeedbackEl) {
            formFeedbackEl.textContent =
              'Randevu talebiniz alındı. Mimari satış danışmanımız en kısa sürede sizinle iletişime geçecektir.';
          }
          inquiryForm.reset();
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
  }

  async function init() {
    resizeCanvas();
    bindEvents();

    try {
      const res = await fetch('frames/manifest.json');
      if (!res.ok) throw new Error('Manifest yüklenemedi');
      manifest = await res.json();
      totalFrames = manifest.totalFrames;
      frames = new Array(totalFrames);
      loadedFlags = new Array(totalFrames).fill(false);

      computeClipRanges(manifest.clips);
      await loadInitialFrames();
      requestAnimationFrame(startAnimationLoop);
      loadRemainingFramesInBackground();
    } catch (err) {
      console.error(err);
      document.body.classList.remove('is-loading');
      if (preloaderEl) preloaderEl.classList.add('is-done');
    }
  }

  init();
})();
