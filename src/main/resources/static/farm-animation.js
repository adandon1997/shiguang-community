'use strict';

(() => {
  const INSTANCE_PREFIX = 'farm-animation';
  const ASSET_ROOT = '/lottie';
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const state = {
    initialized: false,
    hasGsap: Boolean(window.gsap),
    hasLottie: Boolean(window.lottie),
    reducedMotion: motionQuery.matches,
    worker: null,
    workerSprite: null,
    effectsLayer: null,
    loaderOverlay: null,
    loaderElement: null,
    activeLoaderAnimation: null,
    plotTweens: [],
    panelTween: null,
    workerTimeline: null,
    lastPlotId: null,
    assetCache: new Map(),
    instanceIndex: 0
  };

  function getWorld() {
    return document.getElementById('farm-world');
  }

  function getPlot(plotId) {
    const id = Number(plotId);
    if (!Number.isFinite(id)) {
      return null;
    }
    return document.querySelector(`.plot-card[data-plot="${id}"]`);
  }

  function getPurse() {
    return document.querySelector('.coin-purse');
  }

  function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString('zh-CN') : '0';
  }

  function numberValue(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function nextFrame() {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    });
  }

  function setMotionPreference(event) {
    state.reducedMotion = event.matches;
    if (state.reducedMotion && state.hasGsap) {
      state.plotTweens.forEach((tween) => tween.kill());
      state.plotTweens = [];
      if (state.workerTimeline) {
        state.workerTimeline.kill();
      }
      if (state.panelTween) {
        state.panelTween.kill();
      }
    }
  }

  function injectWorker() {
    const world = getWorld();
    if (!world || document.getElementById('farm-worker')) {
      return;
    }
    const worker = document.createElement('div');
    worker.id = 'farm-worker';
    worker.className = 'farm-worker';
    worker.setAttribute('aria-hidden', 'true');
    worker.innerHTML = `
      <span class="farm-worker-shadow"></span>
      <span class="farm-worker-sprite">
        <svg viewBox="0 0 72 104" role="presentation">
          <defs>
            <linearGradient id="farm-worker-shirt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#d98153"/>
              <stop offset="1" stop-color="#a9533e"/>
            </linearGradient>
            <linearGradient id="farm-worker-overalls" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#4f7890"/>
              <stop offset="1" stop-color="#34576d"/>
            </linearGradient>
          </defs>
          <g class="farm-worker-leg farm-worker-leg-left">
            <path d="M25 78 26 96l-7 3" fill="none" stroke="#3e5260" stroke-width="9" stroke-linecap="round"/>
            <path d="M17 98h9" fill="none" stroke="#5d4031" stroke-width="5" stroke-linecap="round"/>
          </g>
          <g class="farm-worker-leg farm-worker-leg-right">
            <path d="m45 78 1 18 7 3" fill="none" stroke="#3e5260" stroke-width="9" stroke-linecap="round"/>
            <path d="M50 98h10" fill="none" stroke="#5d4031" stroke-width="5" stroke-linecap="round"/>
          </g>
          <g class="farm-worker-body">
            <path d="M23 50c2-10 8-15 13-15s11 5 13 15l-4 31H27Z" fill="url(#farm-worker-shirt)"/>
            <path d="M26 55h20l2 26H24Z" fill="url(#farm-worker-overalls)"/>
            <path d="M31 55v26M42 55v26M29 58h6M38 58h6" fill="none" stroke="#d2ad63" stroke-width="2" stroke-linecap="round"/>
            <path d="m22 55-13 17M50 55l13 16" fill="none" stroke="#c9754b" stroke-width="8" stroke-linecap="round"/>
            <circle cx="9" cy="73" r="4" fill="#ecc49d"/>
            <circle cx="63" cy="72" r="4" fill="#ecc49d"/>
            <rect x="31" y="23" width="5" height="13" rx="2" fill="#e5bb91"/>
            <circle cx="36" cy="24" r="15" fill="#f1c69d"/>
            <path d="M22 24c1-12 9-18 17-17 9 1 14 7 15 17-7-3-21-4-32 0Z" fill="#704a32"/>
            <path d="M18 19c9-8 29-9 37 0-8 3-28 4-37 0Z" fill="#d9b269"/>
            <path d="M22 18c7-11 21-12 29 0-9-2-19-2-29 0Z" fill="#f0d18e"/>
            <circle cx="31" cy="26" r="1.4" fill="#4c4134"/>
            <circle cx="41" cy="26" r="1.4" fill="#4c4134"/>
            <path d="M32 32c3 2 6 2 9 0" fill="none" stroke="#9a5f48" stroke-width="1.4" stroke-linecap="round"/>
            <path d="M31 41c4 4 8 4 12 0" fill="none" stroke="#e7b287" stroke-width="2" stroke-linecap="round"/>
          </g>
          <g class="farm-worker-tool">
            <path d="m54 55 8-24" fill="none" stroke="#8c6940" stroke-width="3" stroke-linecap="round"/>
            <path d="m58 33 10-3 1 8-10 3Z" fill="#b9c4a1" stroke="#6e795f" stroke-width="1.5"/>
          </g>
        </svg>
      </span>
    `;
    world.appendChild(worker);
    state.worker = worker;
    state.workerSprite = worker.querySelector('.farm-worker-sprite');
  }

  function injectEffectsLayer() {
    const world = getWorld();
    if (!world || document.getElementById('farm-animation-layer')) {
      return;
    }
    const layer = document.createElement('div');
    layer.id = 'farm-animation-layer';
    layer.className = 'farm-animation-layer';
    layer.setAttribute('aria-hidden', 'true');
    world.appendChild(layer);
    state.effectsLayer = layer;
  }

  function injectLoader() {
    if (document.getElementById('farm-loader-overlay')) {
      state.loaderOverlay = document.getElementById('farm-loader-overlay');
      state.loaderElement = document.getElementById('farm-loader-lottie');
      return;
    }
    const overlay = document.createElement('div');
    overlay.id = 'farm-loader-overlay';
    overlay.className = 'farm-loader-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML = `
      <div class="farm-loader-card">
        <div class="farm-loader-lottie" id="farm-loader-lottie"></div>
        <strong id="farm-loader-title">正在走进农场</strong>
        <small id="farm-loader-copy">风会把你带到想去的地方</small>
      </div>
    `;
    document.body.appendChild(overlay);
    state.loaderOverlay = overlay;
    state.loaderElement = document.getElementById('farm-loader-lottie');
  }

  function setInitialWorkerPosition() {
    const world = getWorld();
    if (!world || !state.worker) {
      return;
    }
    const x = Math.max(58, world.clientWidth * 0.095);
    const y = world.clientHeight - 82;
    if (state.hasGsap) {
      window.gsap.set(state.worker, {
        x,
        y,
        xPercent: -50,
        yPercent: -100,
        transformOrigin: '50% 100%'
      });
      return;
    }
    state.worker.style.left = `${x}px`;
    state.worker.style.top = `${y}px`;
    state.worker.style.transform = 'translate(-50%, -100%)';
  }

  function plotPoint(plotId, verticalRatio = 0.5) {
    const world = getWorld();
    const plot = getPlot(plotId);
    if (!world || !plot) {
      return null;
    }
    const worldRect = world.getBoundingClientRect();
    const plotRect = plot.getBoundingClientRect();
    return {
      x: plotRect.left - worldRect.left + plotRect.width / 2,
      y: plotRect.top - worldRect.top + plotRect.height * verticalRatio,
      viewportX: plotRect.left + plotRect.width / 2,
      viewportY: plotRect.top + plotRect.height * verticalRatio
    };
  }

  function addPlotPoint(point) {
    if (!point || !state.effectsLayer) {
      return null;
    }
    const element = document.createElement('span');
    element.className = 'farm-plot-point';
    element.style.left = `${point.x}px`;
    element.style.top = `${point.y}px`;
    state.effectsLayer.appendChild(element);
    if (state.hasGsap) {
      window.gsap.fromTo(
        element,
        { scale: 0, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.25,
          ease: 'back.out(2)',
          onComplete: () => {
            window.gsap.to(element, {
              scale: 1.8,
              opacity: 0,
              duration: 0.45,
              ease: 'power2.out',
              onComplete: () => element.remove()
            });
          }
        }
      );
    } else {
      window.setTimeout(() => element.remove(), 500);
    }
    return element;
  }

  function moveCharacter(plotId, options = {}) {
    const world = getWorld();
    const plot = getPlot(plotId);
    if (!world || !plot || !state.worker) {
      return;
    }
    state.lastPlotId = numberValue(plotId);
    const point = plotPoint(plotId, 0.96);
    if (!point) {
      return;
    }
    const targetX = Math.max(34, Math.min(world.clientWidth - 34, point.x));
    const targetY = Math.max(118, Math.min(world.clientHeight - 45, point.y));
    if (!state.hasGsap) {
      state.worker.style.left = `${targetX}px`;
      state.worker.style.top = `${targetY}px`;
      return;
    }
    if (state.reducedMotion) {
      window.gsap.set(state.worker, { x: targetX, y: targetY });
      addPlotPoint(point);
      return;
    }
    if (state.workerTimeline) {
      state.workerTimeline.kill();
    }
    const currentX = numberValue(window.gsap.getProperty(state.worker, 'x'), targetX);
    const currentY = numberValue(window.gsap.getProperty(state.worker, 'y'), targetY);
    const distance = Math.hypot(targetX - currentX, targetY - currentY);
    if (distance < 3) {
      window.gsap.set(state.worker, { x: targetX, y: targetY });
      return;
    }
    const duration = Math.max(0.42, Math.min(1.05, distance / 360));
    const stepCount = Math.max(2, Math.round(duration / 0.16));
    state.worker.classList.add('is-walking');
    state.workerTimeline = window.gsap.timeline({
      onComplete: () => {
        state.worker.classList.remove('is-walking');
        window.gsap.set(state.workerSprite, { y: 0, rotation: 0 });
        window.gsap.fromTo(
          state.worker,
          { scaleX: 1 },
          { scaleX: 1.03, duration: 0.12, yoyo: true, repeat: 1, ease: 'sine.inOut' }
        );
        addPlotPoint(point);
        const plotArt = plot.querySelector('.plot-art');
        if (plotArt) {
          window.gsap.fromTo(
            plotArt,
            { scale: 0.96 },
            { scale: 1, duration: 0.3, ease: 'back.out(2)' }
          );
        }
      }
    });
    state.workerTimeline.to(
      state.worker,
      {
        x: targetX,
        y: targetY,
        duration,
        ease: 'power2.inOut'
      },
      0
    );
    state.workerTimeline.to(
      state.workerSprite,
      {
        y: -4,
        duration: 0.16,
        repeat: stepCount,
        yoyo: true,
        ease: 'sine.inOut'
      },
      0
    );
    state.workerTimeline.to(
      state.worker.querySelector('.farm-worker-leg-left'),
      {
        rotation: 13,
        transformOrigin: '50% 15%',
        duration: 0.16,
        repeat: stepCount,
        yoyo: true,
        ease: 'sine.inOut'
      },
      0
    );
    state.workerTimeline.to(
      state.worker.querySelector('.farm-worker-leg-right'),
      {
        rotation: -13,
        transformOrigin: '50% 15%',
        duration: 0.16,
        repeat: stepCount,
        yoyo: true,
        ease: 'sine.inOut'
      },
      0
    );
  }

  function plotsRendered() {
    if (!state.initialized || !state.hasGsap) {
      if (state.lastPlotId) {
        moveCharacter(state.lastPlotId);
      }
      return;
    }
    state.plotTweens.forEach((tween) => tween.kill());
    state.plotTweens = [];
    const cards = Array.from(document.querySelectorAll('.plot-card'));
    if (!cards.length) {
      return;
    }
    if (state.reducedMotion) {
      window.gsap.set(cards, { clearProps: 'transform,opacity,visibility' });
      return;
    }
    window.gsap.set(cards, {
      autoAlpha: 0,
      y: 12,
      scale: 0.96,
      transformOrigin: '50% 100%'
    });
    const entrance = window.gsap.timeline();
    entrance.to(cards, {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.4,
      stagger: 0.045,
      ease: 'back.out(1.35)',
      clearProps: 'transform,opacity,visibility'
    });
    const arts = cards.map((card) => card.querySelector('.plot-art')).filter(Boolean);
    entrance.fromTo(
      arts,
      { scaleY: 0.58, opacity: 0.25, transformOrigin: '50% 100%' },
      {
        scaleY: 1,
        opacity: 1,
        duration: 0.45,
        stagger: 0.035,
        ease: 'power2.out',
        clearProps: 'transform,opacity'
      },
      0.08
    );
    cards.forEach((card) => {
      const art = card.querySelector('.plot-art');
      if (!art || !card.classList.contains('is-mature')) {
        return;
      }
      const sway = window.gsap.to(art, {
        rotation: 0.8,
        y: -1.5,
        duration: 2.1 + Math.random() * 0.7,
        delay: 0.45 + Math.random() * 0.3,
        yoyo: true,
        repeat: -1,
        ease: 'sine.inOut',
        transformOrigin: '50% 100%'
      });
      state.plotTweens.push(sway);
    });
    state.plotTweens.push(entrance);
    if (state.lastPlotId) {
      moveCharacter(state.lastPlotId);
    }
  }

  function switchPanel(panelName) {
    if (!state.hasGsap || state.reducedMotion) {
      return;
    }
    const panel = document.getElementById(`panel-${panelName}`);
    if (!panel) {
      return;
    }
    if (state.panelTween) {
      state.panelTween.kill();
    }
    state.panelTween = window.gsap.fromTo(
      panel,
      { autoAlpha: 0, y: 10 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.32,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility'
      }
    );
    const activeRail = document.querySelector(`.rail-button[data-panel="${panelName}"]`);
    if (activeRail) {
      window.gsap.fromTo(
        activeRail,
        { scale: 0.9 },
        { scale: 1, duration: 0.32, ease: 'back.out(2.2)', clearProps: 'transform' }
      );
    }
  }

  async function loadLottieData(name) {
    if (!state.hasLottie) {
      return null;
    }
    if (!state.assetCache.has(name)) {
      const request = fetch(`${ASSET_ROOT}/${name}.json`, {
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json'
        }
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error(`Lottie 资源加载失败：${name}`);
          }
          return response.json();
        })
        .catch(() => null);
      state.assetCache.set(name, request);
    }
    return state.assetCache.get(name);
  }

  async function mountLottie(container, name, options = {}) {
    if (!state.hasLottie || !container) {
      return null;
    }
    const animationData = await loadLottieData(name);
    if (!animationData || !container.isConnected) {
      return null;
    }
    const animation = window.lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: Boolean(options.loop),
      autoplay: options.autoplay !== false,
      animationData: JSON.parse(JSON.stringify(animationData)),
      rendererSettings: {
        preserveAspectRatio: 'xMidYMid meet',
        progressiveLoad: true
      }
    });
    animation.setSubframe(false);
    return animation;
  }

  function createEffectElement(className, point, width, height) {
    if (!state.effectsLayer || !point) {
      return null;
    }
    const element = document.createElement('div');
    element.className = `farm-lottie-effect ${className}`.trim();
    element.style.left = `${point.x}px`;
    element.style.top = `${point.y}px`;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    state.effectsLayer.appendChild(element);
    return element;
  }

  function playFallbackEffect(element, symbol = '✦') {
    if (!element) {
      return;
    }
    const mark = document.createElement('span');
    mark.className = 'farm-effect-fallback';
    mark.textContent = symbol;
    element.appendChild(mark);
    if (!state.hasGsap || state.reducedMotion) {
      window.setTimeout(() => element.remove(), 650);
      return;
    }
    window.gsap.fromTo(
      mark,
      { scale: 0.2, opacity: 0, y: 8 },
      {
        scale: 1,
        opacity: 1,
        y: 0,
        duration: 0.28,
        ease: 'back.out(2)',
        onComplete: () => {
          window.gsap.to(mark, {
            y: -20,
            opacity: 0,
            duration: 0.45,
            delay: 0.25,
            onComplete: () => element.remove()
          });
        }
      }
    );
  }

  async function playCare(action, plotId) {
    const point = plotPoint(plotId, 0.42);
    if (!point) {
      return;
    }
    const assetMap = {
      WATER: 'water',
      WEED: 'weed',
      PEST: 'pest',
      FERTILIZE: 'fertilize'
    };
    const labelMap = {
      WATER: '水分 +10%',
      WEED: '杂草清除',
      PEST: '害虫清除',
      FERTILIZE: '养分 +20%'
    };
    const asset = assetMap[action] || 'water';
    const effect = createEffectElement('care-effect', point, 108, 108);
    if (!effect) {
      return;
    }
    const label = document.createElement('span');
    label.className = 'farm-effect-label';
    label.textContent = labelMap[action] || '照料完成';
    effect.appendChild(label);
    const animation = await mountLottie(effect, asset, { loop: false });
    if (!animation) {
      playFallbackEffect(effect, action === 'WATER' ? '水' : '✦');
    }
    const plot = getPlot(plotId);
    const art = plot?.querySelector('.plot-art');
    if (state.hasGsap && !state.reducedMotion) {
      window.gsap.fromTo(
        effect,
        { scale: 0.3, opacity: 0, rotation: -8 },
        {
          scale: 1,
          opacity: 1,
          rotation: 0,
          duration: 0.34,
          ease: 'back.out(2)'
        }
      );
      if (art) {
        window.gsap.timeline()
          .to(art, {
            scaleX: 1.08,
            scaleY: 0.93,
            duration: 0.16,
            ease: 'power2.out'
          })
          .to(art, {
            scaleX: 1,
            scaleY: 1,
            duration: 0.4,
            ease: 'elastic.out(1, 0.35)',
            clearProps: 'transform'
          });
      }
      window.setTimeout(() => {
        if (!effect.isConnected) {
          return;
        }
        window.gsap.to(effect, {
          y: -18,
          opacity: 0,
          scale: 0.86,
          duration: 0.32,
          ease: 'power2.in',
          onComplete: () => {
            animation?.destroy();
            effect.remove();
          }
        });
      }, 1050);
    } else {
      window.setTimeout(() => {
        animation?.destroy();
        effect.remove();
      }, 900);
    }
  }

  function playPlant(plotId) {
    const point = plotPoint(plotId, 0.74);
    if (!point || state.reducedMotion) {
      return;
    }
    const effect = createEffectElement('plant-effect', point, 78, 78);
    if (!effect) {
      return;
    }
    effect.innerHTML = '<span class="farm-seed">●</span><span class="farm-sprout">⌁</span>';
    if (!state.hasGsap) {
      window.setTimeout(() => effect.remove(), 550);
      return;
    }
    window.gsap.timeline({
      onComplete: () => effect.remove()
    })
      .fromTo(
        effect.querySelector('.farm-seed'),
        { y: -46, scale: 0.4, opacity: 0 },
        { y: 4, scale: 1, opacity: 1, duration: 0.32, ease: 'power2.in' }
      )
      .to(effect.querySelector('.farm-seed'), {
        scale: 0.3,
        opacity: 0,
        duration: 0.12
      })
      .fromTo(
        effect.querySelector('.farm-sprout'),
        { scale: 0.2, opacity: 0, y: 8 },
        { scale: 1.35, opacity: 1, y: -5, duration: 0.35, ease: 'back.out(2)' }
      )
      .to(effect.querySelector('.farm-sprout'), {
        scale: 0.8,
        opacity: 0,
        duration: 0.28
      });
    const art = getPlot(plotId)?.querySelector('.plot-art');
    if (art) {
      window.gsap.fromTo(
        art,
        { scale: 0.72, opacity: 0, transformOrigin: '50% 100%' },
        {
          scale: 1,
          opacity: 1,
          duration: 0.55,
          delay: 0.35,
          ease: 'back.out(1.8)',
          clearProps: 'transform,opacity'
        }
      );
    }
  }

  function rollCoinCounter(amount) {
    const counter = document.getElementById('coin-count');
    if (!counter || !state.hasGsap || state.reducedMotion) {
      return;
    }
    const end = numberValue(counter.textContent.replace(/[^\d.-]/g, ''));
    const start = Math.max(0, end - numberValue(amount));
    if (start === end) {
      return;
    }
    const value = { current: start };
    counter.textContent = formatNumber(start);
    window.gsap.to(value, {
      current: end,
      duration: 0.7,
      ease: 'power2.out',
      onUpdate: () => {
        counter.textContent = formatNumber(Math.round(value.current));
      },
      onComplete: () => {
        counter.textContent = formatNumber(end);
        window.gsap.fromTo(
          counter,
          { scale: 1.28, color: '#f8dc79' },
          {
            scale: 1,
            color: '',
            duration: 0.45,
            ease: 'back.out(2)',
            clearProps: 'transform,color'
          }
        );
      }
    });
  }

  function getOriginPoint(origin) {
    if (origin && typeof origin === 'object' && 'x' in origin && 'y' in origin) {
      return origin;
    }
    if (origin && origin.nodeType === 1) {
      const rect = origin.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };
    }
    const world = getWorld();
    const rect = world?.getBoundingClientRect();
    if (!rect) {
      return {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2
      };
    }
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    };
  }

  async function animateCoins(amount, options = {}) {
    const earned = Math.max(0, numberValue(amount));
    if (!earned) {
      return;
    }
    const origin = getOriginPoint(options.origin);
    const purse = getPurse();
    const targetRect = purse?.getBoundingClientRect();
    const target = targetRect
      ? { x: targetRect.left + targetRect.width / 2, y: targetRect.top + targetRect.height / 2 }
      : { x: window.innerWidth - 110, y: 38 };
    if (!state.hasGsap || state.reducedMotion) {
      rollCoinCounter(earned);
      return;
    }
    rollCoinCounter(earned);
    const flightCount = Math.max(4, Math.min(9, Math.ceil(earned / 18)));
    const flights = [];
    for (let index = 0; index < flightCount; index += 1) {
      const coin = document.createElement('div');
      coin.className = 'farm-flying-coin';
      coin.style.left = `${origin.x}px`;
      coin.style.top = `${origin.y}px`;
      document.body.appendChild(coin);
      const animationPromise = mountLottie(coin, 'coin', { loop: false });
      const spreadX = (Math.random() - 0.5) * 42;
      const spreadY = -30 - Math.random() * 28;
      const delay = index * 0.055;
      const flight = window.gsap.timeline({
        delay,
        onComplete: () => {
          coin.remove();
          animationPromise.then((animation) => animation?.destroy());
        }
      });
      flight.fromTo(
        coin,
        { x: 0, y: 0, scale: 0.32, opacity: 0, rotation: -20 },
        {
          x: spreadX,
          y: spreadY,
          scale: 0.92,
          opacity: 1,
          rotation: 12,
          duration: 0.34,
          ease: 'back.out(2)'
        }
      );
      flight.to(coin, {
        x: target.x - origin.x,
        y: target.y - origin.y,
        scale: 0.2,
        opacity: 0,
        rotation: 18,
        duration: 0.62,
        ease: 'power2.in'
      });
      flights.push(flight);
      animationPromise.then((animation) => {
        if (!animation) {
          coin.classList.add('is-fallback');
          coin.innerHTML = '<span>¥</span>';
        }
      });
    }
    await Promise.all(flights.map((flight) => flight.then()));
  }

  async function playHarvest(plotId, amount, options = {}) {
    const point = plotPoint(plotId, 0.38);
    if (!point || state.reducedMotion) {
      if (!state.reducedMotion) {
        await animateCoins(amount, { origin: getPlot(plotId) });
      }
      return;
    }
    const effect = createEffectElement('harvest-effect', point, 178, 150);
    if (!effect) {
      return;
    }
    const title = document.createElement('span');
    title.className = 'farm-harvest-label';
    title.textContent = `${options.label || '丰收'} +${formatNumber(amount)} 金币`;
    effect.appendChild(title);
    const animation = await mountLottie(effect, 'harvest', { loop: false });
    if (!animation) {
      playFallbackEffect(effect, '丰');
    }
    if (state.hasGsap) {
      window.gsap.fromTo(
        effect,
        { y: 18, scale: 0.35, opacity: 0, rotation: -6 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          rotation: 0,
          duration: 0.46,
          ease: 'back.out(1.8)'
        }
      );
      window.setTimeout(() => {
        if (effect.isConnected) {
          window.gsap.to(effect, {
            y: -28,
            opacity: 0,
            scale: 1.08,
            duration: 0.35,
            ease: 'power2.in',
            onComplete: () => {
              animation?.destroy();
              effect.remove();
            }
          });
        }
      }, 1350);
    } else {
      window.setTimeout(() => {
        animation?.destroy();
        effect.remove();
      }, 1400);
    }
    window.setTimeout(() => {
      void animateCoins(amount, { origin: getPlot(plotId) || effect });
    }, 380);
  }

  function playLoader(message = '正在走进农场', copy = '风会把你带到想去的地方') {
    injectLoader();
    const overlay = state.loaderOverlay;
    if (!overlay) {
      return { hide: () => {} };
    }
    overlay.hidden = false;
    const title = document.getElementById('farm-loader-title');
    const copyElement = document.getElementById('farm-loader-copy');
    if (title) {
      title.textContent = message;
    }
    if (copyElement) {
      copyElement.textContent = copy;
    }
    if (state.activeLoaderAnimation) {
      state.activeLoaderAnimation.destroy();
      state.activeLoaderAnimation = null;
    }
    if (state.loaderElement) {
      state.loaderElement.replaceChildren();
    }
    void mountLottie(state.loaderElement, 'loader', { loop: true }).then((animation) => {
      if (!animation) {
        return;
      }
      if (overlay.hidden) {
        animation.destroy();
        return;
      }
      state.activeLoaderAnimation = animation;
    });
    if (state.hasGsap && !state.reducedMotion) {
      window.gsap.fromTo(
        overlay,
        { opacity: 0 },
        { opacity: 1, duration: 0.28, ease: 'power2.out' }
      );
    }
    let closed = false;
    return {
      hide: () => {
        if (closed) {
          return Promise.resolve();
        }
        closed = true;
        const finish = () => {
          overlay.hidden = true;
          state.activeLoaderAnimation?.destroy();
          state.activeLoaderAnimation = null;
          state.loaderElement?.replaceChildren();
        };
        if (!state.hasGsap || state.reducedMotion) {
          finish();
          return Promise.resolve();
        }
        return new Promise((resolve) => {
          window.gsap.to(overlay, {
            opacity: 0,
            duration: 0.32,
            ease: 'power2.in',
            onComplete: () => {
              finish();
              resolve();
            }
          });
        });
      }
    };
  }

  async function transitionScene(task, options = {}) {
    if (typeof task !== 'function') {
      return undefined;
    }
    if (!state.initialized || !state.hasGsap || state.reducedMotion) {
      return task();
    }
    const world = getWorld();
    const loader = playLoader(
      options.message || '正在走进农场',
      options.copy || '风会把你带到想去的地方'
    );
    if (world) {
      window.gsap.set(world, { transformOrigin: '50% 50%' });
      await window.gsap.to(world, {
        scale: 0.985,
        opacity: 0.52,
        filter: 'blur(3px)',
        duration: 0.35,
        ease: 'power2.in'
      }).then();
    }
    let result;
    try {
      result = await task();
      await nextFrame();
    } finally {
      if (world) {
        await window.gsap.to(world, {
          scale: 1,
          opacity: 1,
          filter: 'blur(0px)',
          duration: 0.52,
          ease: 'power2.out',
          clearProps: 'transform,opacity,filter'
        }).then();
      }
      await loader.hide();
    }
    return result;
  }

  function playEntrance() {
    if (!state.hasGsap || state.reducedMotion) {
      return;
    }
    const heading = document.querySelector('.world-heading');
    const topbar = document.querySelector('.farm-topbar');
    const rail = document.querySelector('.farm-rail');
    const panel = document.querySelector('.control-panel');
    window.gsap.timeline()
      .from(topbar, {
        y: -16,
        opacity: 0,
        duration: 0.45,
        ease: 'power2.out',
        clearProps: 'transform,opacity'
      })
      .from(
        [heading, rail, panel],
        {
          y: 14,
          opacity: 0,
          duration: 0.5,
          stagger: 0.07,
          ease: 'power2.out',
          clearProps: 'transform,opacity'
        },
        0.08
      );
  }

  function init() {
    if (state.initialized) {
      return;
    }
    state.initialized = true;
    document.documentElement.classList.toggle('gsap-enabled', state.hasGsap);
    document.documentElement.classList.toggle('lottie-enabled', state.hasLottie);
    if (state.hasLottie) {
      window.lottie.setQuality('medium');
    }
    injectWorker();
    injectEffectsLayer();
    injectLoader();
    setInitialWorkerPosition();
    playEntrance();
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', setMotionPreference);
    } else if (typeof motionQuery.addListener === 'function') {
      motionQuery.addListener(setMotionPreference);
    }
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (state.lastPlotId) {
          moveCharacter(state.lastPlotId);
        } else {
          setInitialWorkerPosition();
        }
      }, 140);
    });
  }

  window.FarmAnimations = Object.freeze({
    init,
    moveCharacter,
    plotsRendered,
    switchPanel,
    playCare,
    playHarvest,
    playPlant,
    playLoader,
    transitionScene,
    animateCoins
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
