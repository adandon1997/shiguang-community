'use strict';

(() => {
  const $ = (id) => document.getElementById(id);

  const elements = {
    coinCount: $('coin-count'),
    farmerAvatar: $('farmer-avatar'),
    farmerName: $('farmer-name'),
    farmerLevel: $('farmer-level'),
    farmerXp: $('farmer-xp'),
    worldKicker: $('world-kicker'),
    worldTitle: $('world-title'),
    worldSubtitle: $('world-subtitle'),
    visitBack: $('visit-back'),
    plotCount: $('plot-count'),
    matureHint: $('mature-hint'),
    harvestAllButton: $('harvest-all-button'),
    harvestAllCount: $('harvest-all-count'),
    plotGrid: $('plot-grid'),
    worldNoteTitle: $('world-note-title'),
    worldNoteCopy: $('world-note-copy'),
    coinRain: $('coin-rain'),
    totalHarvests: $('total-harvests'),
    dailySteals: $('daily-steals'),
    dailyStealLimit: $('daily-steal-limit'),
    expandLabel: $('expand-label'),
    expandCopy: $('expand-copy'),
    expandButton: $('expand-button'),
    panelOwnerLabel: $('panel-owner-label'),
    panelOwnerName: $('panel-owner-name'),
    panelLevel: $('panel-level'),
    panelActions: $('panel-actions'),
    panelSeeds: $('panel-seeds'),
    panelFriends: $('panel-friends'),
    panelMessages: $('panel-messages'),
    seedMarket: $('seed-market'),
    friendStealLeft: $('friend-steal-left'),
    friendList: $('friend-list'),
    messageOwnerIntro: $('message-owner-intro'),
    messageForm: $('message-form'),
    messageInput: $('message-input'),
    messageCount: $('message-count'),
    messageList: $('message-list'),
    toast: $('toast'),
    helpDialog: $('help-dialog'),
    authScreen: $('auth-screen'),
    farmLoginForm: $('farm-login-form'),
    authError: $('auth-error'),
    seedRailButton: document.querySelector('[data-panel="seeds"]')
  };

  const state = {
    dashboard: null,
    currentFarm: null,
    selectedPlotId: null,
    viewingUserId: null,
    activePanel: 'actions',
    myCoins: 0,
    clockOffset: 0,
    pending: false,
    messages: [],
    messageOwnerId: null,
    messagesLoaded: false,
    messagesLoading: false,
    recommendedSeed: null,
    refreshQueued: false,
    toastTimer: null
  };

  const CARE_ACTIONS = {
    WATER: {
      label: '浇水',
      hint: '+10% 生长',
      doneHint: '水分充足'
    },
    WEED: {
      label: '除草',
      hint: '+5% 生长',
      doneHint: '田间清爽'
    },
    PEST: {
      label: '除虫',
      hint: '+5% 生长',
      doneHint: '害虫清空'
    },
    FERTILIZE: {
      label: '施肥',
      hint: '+8% 生长',
      doneHint: '养分满满'
    }
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function numberValue(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function formatNumber(value) {
    return numberValue(value).toLocaleString('zh-CN');
  }

  function formatDuration(seconds) {
    const safeSeconds = Math.max(0, Math.round(numberValue(seconds)));
    if (safeSeconds >= 3600) {
      const hours = Math.floor(safeSeconds / 3600);
      const minutes = Math.ceil((safeSeconds % 3600) / 60);
      return `${hours}小时${minutes ? `${minutes}分` : ''}`;
    }
    const minutes = Math.floor(safeSeconds / 60);
    const rest = safeSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  }

  function formatMessageTime(value) {
    const timestamp = numberValue(value);
    if (!timestamp) {
      return '';
    }
    const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 60) {
      return '刚刚';
    }
    if (seconds < 3600) {
      return `${Math.floor(seconds / 60)}分钟前`;
    }
    if (seconds < 86400) {
      return `${Math.floor(seconds / 3600)}小时前`;
    }
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(timestamp));
  }

  function avatarLetter(name) {
    return Array.from(String(name || '农')).slice(0, 1).join('');
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(options.headers || {})
      },
      ...options
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || data.error || `请求失败（${response.status}）`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function postJson(url, body) {
    return api(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
  }

  function notify(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add('show');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove('show');
    }, 3200);
  }

  function showAuth(message = '') {
    elements.authScreen.hidden = false;
    elements.authError.textContent = message;
    document.body.classList.add('is-auth');
  }

  function hideAuth() {
    elements.authScreen.hidden = true;
    elements.authError.textContent = '';
    document.body.classList.remove('is-auth');
  }

  function serverNow() {
    return Date.now() + state.clockOffset;
  }

  function currentPlot() {
    if (!state.currentFarm) {
      return null;
    }
    return state.currentFarm.plots.find((plot) => numberValue(plot.id) === state.selectedPlotId) || null;
  }

  function selectDefaultPlot() {
    const plots = state.currentFarm?.plots || [];
    if (!plots.length) {
      state.selectedPlotId = null;
      return;
    }
    const preferred = plots.find((plot) => Boolean(plot.canSteal))
      || plots.find((plot) => Boolean(plot.mature))
      || plots.find((plot) => plot.status === 'GROWING')
      || plots[0];
    state.selectedPlotId = numberValue(preferred.id);
  }

  function updateDocumentUrl() {
    const self = Boolean(state.currentFarm?.isSelf);
    const nextUrl = self || !state.viewingUserId
      ? '/farm.html'
      : `/farm.html?user=${encodeURIComponent(state.viewingUserId)}`;
    window.history.replaceState({}, '', nextUrl);
  }

  function applyFarm(farm, options = {}) {
    const preserveSelection = options.preserveSelection !== false;
    const previousSelection = preserveSelection ? state.selectedPlotId : null;
    state.currentFarm = farm;
    state.clockOffset = numberValue(farm.serverTime, Date.now()) - Date.now();
    if (farm.isSelf) {
      state.myCoins = numberValue(farm.owner?.coins, state.myCoins);
    }
    state.selectedPlotId = numberValue(previousSelection, 0) || null;
    if (!farm.plots.some((plot) => numberValue(plot.id) === state.selectedPlotId)) {
      selectDefaultPlot();
    }
    if (!farm.isSelf && state.activePanel === 'seeds') {
      state.activePanel = 'actions';
    }
    const ownerId = numberValue(farm.owner?.id);
    if (state.messageOwnerId !== ownerId) {
      state.messageOwnerId = ownerId;
      state.messages = [];
      state.messagesLoaded = false;
    }
    renderAll();
  }

  async function loadDashboard(options = {}) {
    const data = await api('/api/farm');
    state.dashboard = data;
    state.viewingUserId = null;
    state.myCoins = numberValue(data.owner?.coins, state.myCoins);
    applyFarm(data, options);
    updateDocumentUrl();
    if (state.activePanel === 'messages') {
      await loadMessages(true);
    }
    return data;
  }

  async function loadFarm(userId, options = {}) {
    const normalizedId = numberValue(userId);
    if (!normalizedId) {
      return loadDashboard(options);
    }
    const farm = await api(`/api/farm/users/${encodeURIComponent(normalizedId)}`);
    state.viewingUserId = normalizedId;
    applyFarm(farm, {
      preserveSelection: false
    });
    updateDocumentUrl();
    return farm;
  }

  async function refreshCurrentFarm(options = {}) {
    if (!state.currentFarm) {
      return;
    }
    if (state.currentFarm.isSelf) {
      await loadDashboard({
        preserveSelection: options.preserveSelection !== false
      });
      return;
    }
    await loadFarm(state.currentFarm.owner.id, {
      preserveSelection: options.preserveSelection !== false
    });
  }

  function renderAll() {
    if (!state.currentFarm) {
      return;
    }
    renderTopbar();
    renderWorldHeading();
    renderFieldNotes();
    renderPlotGrid();
    renderActions();
    renderSeeds();
    renderFriends();
    renderMessageContext();
    switchPanel(state.activePanel, false);
  }

  function renderTopbar() {
    const dashboardOwner = state.dashboard?.owner || state.currentFarm?.owner || {};
    const username = dashboardOwner.username || '农场主';
    const level = numberValue(dashboardOwner.level, 1);
    const experienceIntoLevel = numberValue(dashboardOwner.experienceIntoLevel);
    const experienceForNextLevel = Math.max(1, numberValue(dashboardOwner.experienceForNextLevel, 100));
    const progress = Math.max(0, Math.min(100, (experienceIntoLevel / experienceForNextLevel) * 100));
    elements.coinCount.textContent = formatNumber(state.myCoins);
    elements.farmerAvatar.textContent = avatarLetter(username);
    elements.farmerName.textContent = username;
    elements.farmerLevel.textContent = String(level);
    elements.farmerXp.style.width = `${progress}%`;
    elements.farmerXp.title = `经验 ${experienceIntoLevel} / ${experienceForNextLevel}`;
  }

  function renderWorldHeading() {
    const farm = state.currentFarm;
    const owner = farm.owner || {};
    const hour = new Date().getHours();
    const selfKicker = farm.isSelf ? '我的小天地' : '拜访好友农场';
    let title = '清晨的农场';
    if (hour >= 6 && hour < 11) {
      title = '清晨的农场';
    } else if (hour >= 11 && hour < 14) {
      title = '午后的农场';
    } else if (hour >= 14 && hour < 18) {
      title = '暖阳里的农场';
    } else {
      title = '晚风里的农场';
    }
    elements.worldKicker.textContent = selfKicker;
    elements.worldTitle.textContent = farm.isSelf ? title : `${owner.username || '好友'}的农场`;
    elements.worldSubtitle.textContent = farm.isSelf
      ? '风从麦田吹来，今天也照顾好每一株作物。'
      : `轻轻走进${owner.username || '好友'}的农场，看看今天有什么新鲜收成。`;
    elements.visitBack.hidden = Boolean(farm.isSelf);
    elements.plotCount.textContent = String(farm.plots.length);
    elements.matureHint.textContent = numberValue(farm.stats?.matureCount) > 0
      ? `${farm.stats.matureCount} 块作物已经成熟`
      : farm.isSelf
        ? '点击土地开始照料'
        : '看看哪块地已经成熟';
    const matureCount = numberValue(farm.stats?.matureCount);
    elements.harvestAllButton.hidden = !farm.isSelf;
    elements.harvestAllButton.disabled = matureCount === 0;
    elements.harvestAllButton.title = matureCount > 0
      ? `一键收获 ${matureCount} 块成熟作物`
      : '暂时没有成熟作物';
    elements.harvestAllCount.textContent = formatNumber(matureCount);
    elements.harvestAllCount.hidden = matureCount === 0;
    elements.worldNoteTitle.textContent = numberValue(farm.stats?.matureCount) > 0
      ? (farm.isSelf ? '丰收就在眼前，记得及时收获。' : '成熟作物可以偷，但记得给农场主留一点。')
      : '慢慢来，土地会记住你的用心。';
    elements.worldNoteCopy.textContent = farm.isSelf
      ? '浇水、除草、除虫和施肥都能让作物更快成熟。'
      : '关注好友后可以来偷菜，也可以在留言板留下问候。';
  }

  function renderFieldNotes() {
    const farm = state.currentFarm;
    const stats = farm.stats || {};
    elements.totalHarvests.textContent = formatNumber(stats.totalHarvests);
    elements.dailySteals.textContent = formatNumber(farm.dailySteals);
    elements.dailyStealLimit.textContent = formatNumber(farm.dailyStealLimit);
    elements.friendStealLeft.textContent = formatNumber(Math.max(
      0,
      numberValue(farm.dailyStealLimit) - numberValue(farm.dailySteals)
    ));
    elements.panelOwnerLabel.textContent = farm.isSelf ? '我的农场' : '好友农场';
    elements.panelOwnerName.textContent = farm.isSelf
      ? `${farm.owner?.username || '我的'}的时光农场`
      : `${farm.owner?.username || '好友'}的农场`;
    elements.panelLevel.textContent = formatNumber(farm.owner?.level, 1);
    elements.seedRailButton.disabled = !farm.isSelf;
    elements.seedRailButton.title = farm.isSelf ? '种子铺' : '只能在自家农场播种';
    renderExpansion();
  }

  function renderExpansion() {
    const farm = state.currentFarm;
    if (!farm.isSelf || !farm.expansion) {
      elements.expandLabel.textContent = `${farm.plots.length} 块土地`;
      elements.expandCopy.textContent = '看看好友的收成，成熟作物可以偷菜';
      elements.expandButton.hidden = true;
      return;
    }
    const expansion = farm.expansion;
    elements.expandButton.hidden = false;
    if (expansion.maxed) {
      elements.expandLabel.textContent = '农场已达到最大规模';
      elements.expandCopy.textContent = `${expansion.maxPlots} 块土地全部开垦完成`;
      elements.expandButton.textContent = '已满';
      elements.expandButton.disabled = true;
      return;
    }
    const cost = numberValue(expansion.nextCost);
    elements.expandLabel.textContent = `下一块 ${formatNumber(cost)} 金币`;
    const missing = Math.max(0, cost - state.myCoins);
    elements.expandCopy.textContent = expansion.canAfford
      ? `最多可以拥有 ${expansion.maxPlots} 块土地`
      : `还差 ${formatNumber(missing)} 金币，成熟作物能带来更多收入`;
    elements.expandButton.textContent = '开垦';
    elements.expandButton.disabled = !expansion.canAfford;
  }

  function emptyPlotArt() {
    return `
      <svg viewBox="0 0 120 105" aria-hidden="true">
        <ellipse cx="60" cy="91" rx="43" ry="11" fill="#513526" opacity=".26"/>
        <ellipse cx="60" cy="85" rx="35" ry="9" fill="#a97a54"/>
        <path d="M42 83c7-5 29-7 38-1" fill="none" stroke="#c59568" stroke-width="2" stroke-linecap="round"/>
        <g fill="#79503a">
          <ellipse cx="49" cy="80" rx="3.1" ry="2.1" transform="rotate(-18 49 80)"/>
          <ellipse cx="58" cy="83" rx="3.1" ry="2.1" transform="rotate(12 58 83)"/>
          <ellipse cx="69" cy="79" rx="3.1" ry="2.1" transform="rotate(-8 69 79)"/>
        </g>
        <path d="M84 49v22" stroke="#d8b57b" stroke-width="4" stroke-linecap="round"/>
        <path d="m75 58 9-10 11 10" fill="#f2deac" stroke="#8e6b42" stroke-width="2" stroke-linejoin="round"/>
        <path d="M80 47h9" stroke="#8e6b42" stroke-width="3" stroke-linecap="round"/>
      </svg>
    `;
  }

  let artSerial = 0;

  function cropArt(cropCode, stage = 4) {
    const code = String(cropCode || 'WHEAT').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const safeStage = Math.max(0, Math.min(4, numberValue(stage)));
    const artId = `farm-art-${code.toLowerCase()}-${artSerial += 1}`;
    const body = safeStage === 0
      ? seedArtwork(artId)
      : cropBody(code, safeStage, artId);
    return `
      <svg viewBox="0 0 120 108" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="${artId}-stem" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stop-color="#35633d"/>
            <stop offset="1" stop-color="#73a45d"/>
          </linearGradient>
          <linearGradient id="${artId}-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#f4de8b"/>
            <stop offset="1" stop-color="#c18a28"/>
          </linearGradient>
        </defs>
        <ellipse cx="60" cy="96" rx="43" ry="9" fill="#4c3224" opacity=".22"/>
        <ellipse cx="60" cy="91" rx="31" ry="6" fill="#543728" opacity=".2"/>
        ${body}
      </svg>
    `;
  }

  function seedArtwork(artId) {
    return `
      <g class="crop-seedling">
        <ellipse cx="60" cy="90" rx="22" ry="6" fill="#704a32" opacity=".48"/>
        <path d="M60 90V78" fill="none" stroke="url(#${artId}-stem)" stroke-width="3" stroke-linecap="round"/>
        <path d="M60 82c-10-1-15-6-17-12 9 0 14 3 17 9Z" fill="#78a95b"/>
        <path d="M60 85c9-1 14-5 17-11-9 0-14 3-17 8Z" fill="#90ba68"/>
        <ellipse cx="60" cy="92" rx="4" ry="2.2" fill="#b28556"/>
      </g>
    `;
  }

  function cropBody(code, stage, artId) {
    const scale = [0, 0.45, 0.68, 0.86, 1][stage];
    const drawing = cropDrawing(code, stage, artId);
    return `<g transform="translate(60 94) scale(${scale}) translate(-60 -94)">${drawing}</g>`;
  }

  function cropDrawing(code, stage, artId) {
    switch (code) {
      case 'CARROT':
        return carrotDrawing(stage, artId);
      case 'CORN':
        return cornDrawing(stage, artId);
      case 'TOMATO':
        return tomatoDrawing(stage, artId);
      case 'STRAWBERRY':
        return strawberryDrawing(stage, artId);
      case 'SUNFLOWER':
        return sunflowerDrawing(stage, artId);
      case 'PUMPKIN':
        return pumpkinDrawing(stage, artId);
      case 'WATERMELON':
        return watermelonDrawing(stage, artId);
      case 'GRAPE':
        return grapeDrawing(stage, artId);
      case 'WHEAT':
      default:
        return wheatDrawing(stage, artId);
    }
  }

  function wheatDrawing(stage, artId) {
    const height = [20, 33, 49, 64, 74][stage];
    const stemColor = `url(#${artId}-stem)`;
    const headColor = `url(#${artId}-gold)`;
    const stalks = [40, 52, 64, 76];
    const sway = [4, 2, -2, -4];
    const heads = stalks.map((x, index) => {
      const top = 91 - height - (index % 2) * 4;
      const grains = [];
      for (let row = 0; row < 4; row += 1) {
        const y = top + 6 + row * 5;
        grains.push(`<ellipse cx="${x - 3 + sway[index]}" cy="${y}" rx="3.6" ry="4.6" fill="${headColor}" transform="rotate(-20 ${x - 3 + sway[index]} ${y})"/>`);
        grains.push(`<ellipse cx="${x + 3 + sway[index]}" cy="${y + 1}" rx="3.6" ry="4.6" fill="#d8ab44" transform="rotate(20 ${x + 3 + sway[index]} ${y + 1})"/>`);
      }
      return `
        <path d="M${x} 92C${x + sway[index] / 2} ${78} ${x + sway[index]} ${top + 19} ${x + sway[index]} ${top}" fill="none" stroke="${stemColor}" stroke-width="3" stroke-linecap="round"/>
        <path d="M${x - 1} ${top + 30}c-9-8-12-13-13-20 8 1 13 5 15 13Z" fill="#6f9f54"/>
        <g>${grains.join('')}</g>
      `;
    }).join('');
    return `
      <g>
        <ellipse cx="60" cy="92" rx="31" ry="6" fill="#7b5237" opacity=".48"/>
        ${stalks.map((x, index) => `<path d="M${x} 92c-2-8-1-13 1-20" fill="none" stroke="#5b8749" stroke-width="2" opacity=".55"/>`).join('')}
        ${heads}
      </g>
    `;
  }

  function carrotDrawing(stage, artId) {
    const leafColor = stage >= 3 ? '#4f8448' : '#78a75b';
    const rootVisible = stage >= 4;
    const leaves = [38, 47, 57, 68, 79].map((x, index) => {
      const top = 35 + (index % 3) * 5;
      return `
        <path d="M60 83C${x} ${70} ${x - 3} ${52} ${x + (index % 2 ? 3 : -2)} ${top}" fill="none" stroke="url(#${artId}-stem)" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M${x + 1} ${top + 12}c-7-3-11-8-12-13 7 0 12 3 15 8Z" fill="${leafColor}"/>
        <path d="M${x + 1} ${top + 7}c4-7 9-10 14-10-1 7-5 11-11 14Z" fill="#8fbe6c"/>
      `;
    }).join('');
    return `
      <g>
        ${leaves}
        ${rootVisible ? `
          <path d="M48 82c2-9 7-15 12-16 6 1 11 7 13 16-6 8-18 8-25 0Z" fill="#e88b37"/>
          <path d="M56 72c3 6 5 10 5 15" fill="none" stroke="#c96b2d" stroke-width="1.5" opacity=".7"/>
          <path d="M51 81h18M53 86h14" stroke="#f4ad56" stroke-width="1.3" stroke-linecap="round"/>
        ` : '<ellipse cx="60" cy="88" rx="15" ry="5" fill="#4e3426" opacity=".36"/>'}
      </g>
    `;
  }

  function cornDrawing(stage, artId) {
    const height = [36, 56, 72, 80][stage - 1] || 80;
    const cornVisible = stage >= 3;
    const stalk = (x, offset) => {
      const top = 91 - height + offset;
      return `
        <path d="M${x} 93C${x - 1} 74 ${x + 2} ${top + 25} ${x + 1} ${top}" fill="none" stroke="url(#${artId}-stem)" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M${x - 1} ${top + 32}c-15-1-21-7-23-17 12 1 20 6 23 14Z" fill="#4f874b"/>
        <path d="M${x + 1} ${top + 48}c15-1 22-7 25-17-13 0-21 5-25 14Z" fill="#6ca153"/>
        <path d="M${x + 1} ${top + 61}c-12 0-18-5-20-13 10-1 17 3 20 10Z" fill="#78aa5c"/>
        ${cornVisible ? `
          <path d="M${x + 5} ${top + 33}c9-3 12 2 11 9s-6 14-12 15c-5-2-5-17 1-24Z" fill="#e9b845"/>
          <path d="M${x + 5} ${top + 33}c8 1 11 5 11 10-4-4-8-5-13-5Z" fill="#8aa74f"/>
          <g fill="#c28e2f" opacity=".8">
            <circle cx="${x + 7}" cy="${top + 43}" r="1"/>
            <circle cx="${x + 11}" cy="${top + 45}" r="1"/>
            <circle cx="${x + 8}" cy="${top + 48}" r="1"/>
            <circle cx="${x + 13}" cy="${top + 50}" r="1"/>
          </g>
        ` : ''}
        ${stage >= 4 ? `<path d="M${x + 1} ${top}c-4-7-2-12 1-16m0 16c4-7 7-9 10-11m-10 11c-1-7-5-11-9-13" fill="none" stroke="#c9a85f" stroke-width="1.8" stroke-linecap="round"/>` : ''}
      `;
    };
    return `<g>${stalk(46, 4)}${stalk(66, 0)}${stage >= 3 ? stalk(80, 10) : ''}</g>`;
  }

  function tomatoDrawing(stage, artId) {
    const fruitCount = stage >= 4 ? 6 : stage >= 3 ? 3 : stage >= 2 ? 2 : 0;
    const fruits = [
      [40, 68, 6.5],
      [58, 62, 7.5],
      [76, 69, 6.2],
      [49, 79, 5.8],
      [70, 81, 6.5],
      [82, 58, 5.2]
    ];
    const fruitMarkup = fruits.slice(0, fruitCount).map(([x, y, radius], index) => {
      const matureColor = stage >= 4 || index < fruitCount - 1 ? '#d9573f' : '#e77a56';
      return `
        <g>
          <circle cx="${x}" cy="${y}" r="${radius}" fill="${matureColor}"/>
          <path d="M${x - 5} ${y - 4}c3 1 7 1 10 0M${x - 1} ${y - 6}v4" fill="none" stroke="#4f7e43" stroke-width="1.7" stroke-linecap="round"/>
          <path d="M${x - radius * .45} ${y - radius * .45}l1.7-1.8 1.7 1.8-1.7 1.7Z" fill="#4c7d43"/>
          <circle cx="${x - radius * .32}" cy="${y - radius * .28}" r="1.3" fill="#ffc2a6" opacity=".65"/>
        </g>
      `;
    }).join('');
    const flowers = stage === 2 ? `
      <g fill="#f5e6a3">
        <circle cx="44" cy="60" r="2.2"/><circle cx="72" cy="54" r="2.2"/><circle cx="62" cy="72" r="2.2"/>
      </g>
    ` : '';
    return `
      <g>
        <path d="M60 92V59M46 91c2-11 8-18 14-22M75 91c-1-12-6-20-15-25" fill="none" stroke="url(#${artId}-stem)" stroke-width="3.4" stroke-linecap="round"/>
        <g fill="#4f844b">
          <path d="M60 76C44 77 37 70 35 61c13-1 22 4 25 15Z"/>
          <path d="M60 69c16 0 23-7 26-16-14-1-23 5-26 16Z"/>
          <path d="M47 86c-12-1-19-7-21-15 10 0 18 5 21 15Z"/>
          <path d="M70 84c12-1 19-7 21-15-10 0-18 5-21 15Z"/>
          <path d="M60 88c-8-7-10-15-8-22 8 4 11 12 8 22Z"/>
        </g>
        <g fill="#6da35c" opacity=".85">
          <circle cx="43" cy="66" r="4"/><circle cx="77" cy="64" r="4"/><circle cx="56" cy="81" r="3.4"/><circle cx="69" cy="79" r="3.4"/>
        </g>
        ${flowers}
        ${fruitMarkup}
      </g>
    `;
  }

  function strawberryDrawing(stage, artId) {
    const berryCount = stage >= 4 ? 7 : stage >= 3 ? 4 : 0;
    const berries = [
      [42, 76, 5.2],
      [56, 84, 5.8],
      [70, 74, 5.4],
      [82, 82, 4.7],
      [49, 66, 4.2],
      [65, 62, 4.8],
      [76, 90, 4.2]
    ].slice(0, berryCount).map(([x, y, size]) => `
      <g transform="translate(${x} ${y})">
        <path d="M0 2c-7 0-10 8-3 13 2 2 4 3 4 4 2-2 4-3 6-5 5-5 2-12-4-12Z" fill="#df5f53" transform="rotate(${x % 3 ? -7 : 8})"/>
        <path d="M-5-1h10l-2 4H-3Z" fill="#4e8049"/>
        <g fill="#f4c28b">
          <circle cx="-2" cy="6" r=".7"/><circle cx="3" cy="8" r=".7"/><circle cx="0" cy="12" r=".7"/>
        </g>
      </g>
    `).join('');
    const flowers = stage >= 2 ? `
      <g>
        <g transform="translate(43 63)">
          <circle r="2.2" fill="#f0c757"/>
          <g fill="#fff9e9"><ellipse cy="-4" rx="2" ry="3"/><ellipse cx="4" rx="2" ry="3"/><ellipse cy="4" rx="2" ry="3"/><ellipse cx="-4" rx="2" ry="3"/></g>
        </g>
        <g transform="translate(75 68)">
          <circle r="2" fill="#f0c757"/>
          <g fill="#fff9e9"><ellipse cy="-3.5" rx="1.8" ry="2.7"/><ellipse cx="3.5" rx="1.8" ry="2.7"/><ellipse cy="3.5" rx="1.8" ry="2.7"/><ellipse cx="-3.5" rx="1.8" ry="2.7"/></g>
        </g>
      </g>
    ` : '';
    return `
      <g>
        <ellipse cx="60" cy="90" rx="38" ry="8" fill="#5d412d" opacity=".28"/>
        <g fill="#4d8448">
          <path d="M60 91C40 88 29 78 31 65c16 1 26 9 29 23Z"/>
          <path d="M60 91c20-3 31-13 29-26-16 1-26 9-29 23Z"/>
          <path d="M60 91C53 70 55 55 63 45c6 14 5 30-3 46Z"/>
          <path d="M47 90C36 81 33 70 38 60c10 4 16 15 13 27Z"/>
          <path d="M74 90c11-9 14-20 9-30-10 4-16 15-13 27Z"/>
        </g>
        <g fill="#76aa5d" opacity=".88">
          <ellipse cx="44" cy="71" rx="8" ry="4" transform="rotate(28 44 71)"/>
          <ellipse cx="76" cy="70" rx="8" ry="4" transform="rotate(-28 76 70)"/>
          <ellipse cx="60" cy="56" rx="4" ry="8" transform="rotate(12 60 56)"/>
        </g>
        ${flowers}
        ${berries}
      </g>
    `;
  }

  function sunflowerDrawing(stage, artId) {
    const flowerScale = stage >= 4 ? 1 : stage >= 3 ? 0.82 : 0.58;
    const centerY = 29;
    const petals = Array.from({ length: 16 }, (_, index) => {
      const angle = index * 22.5;
      return `<ellipse cx="0" cy="-21" rx="5.2" ry="13" fill="${index % 2 ? '#f2c84d' : '#ebaf35'}" transform="rotate(${angle})"/>`;
    }).join('');
    return `
      <g>
        <path d="M60 94C58 73 61 49 60 27" fill="none" stroke="url(#${artId}-stem)" stroke-width="5" stroke-linecap="round"/>
        <path d="M59 72C43 72 35 64 34 54c13 0 22 6 26 16Z" fill="#4f864a"/>
        <path d="M60 61c16 0 24-8 26-18-14 0-23 6-26 16Z" fill="#619852"/>
        <path d="M59 83c-10 0-16-5-18-12 9 0 15 4 18 11Z" fill="#70a55a"/>
        <g transform="translate(60 ${centerY}) scale(${flowerScale})">
          <g>${petals}</g>
          <circle r="16" fill="#6f4b2e"/>
          <circle r="12" fill="#8c6139"/>
          <g fill="#b1814b" opacity=".72">
            <circle cx="-6" cy="-5" r="1.5"/><circle cx="2" cy="-8" r="1.5"/><circle cx="8" cy="-2" r="1.5"/>
            <circle cx="-9" cy="4" r="1.5"/><circle cx="1" cy="7" r="1.5"/><circle cx="8" cy="7" r="1.5"/>
          </g>
        </g>
      </g>
    `;
  }

  function pumpkinDrawing(stage, artId) {
    const pumpkinScale = stage >= 4 ? 1 : stage >= 3 ? 0.78 : 0.48;
    const pumpkinColor = stage >= 3 ? '#df7e31' : '#7f9f52';
    return `
      <g>
        <path d="M30 88c9-12 15-15 27-13 13-10 28-6 35 7" fill="none" stroke="url(#${artId}-stem)" stroke-width="3.2" stroke-linecap="round"/>
        <g fill="#4d8549">
          <path d="M32 76c-4-12 4-19 15-17 1 11-5 18-15 17Z"/>
          <path d="M78 81c6-11 15-12 22-6-5 9-12 13-22 10Z"/>
          <path d="M50 75c-3-10 3-16 12-15 1 10-3 15-12 15Z"/>
        </g>
        <g transform="translate(59 76) scale(${pumpkinScale})">
          <path d="M0 15C-27 22-31-7-12-14-4-22 7-21 13-15 33-9 29 23 0 15Z" fill="${pumpkinColor}"/>
          <path d="M0 15c-14 5-20-4-19-13 0-7 7-13 19-16" fill="none" stroke="#c86628" stroke-width="2" opacity=".55"/>
          <path d="M0 15c14 5 20-4 19-13 0-7-7-13-19-16" fill="none" stroke="#c86628" stroke-width="2" opacity=".55"/>
          <path d="M0 15V-14" fill="none" stroke="#bd6128" stroke-width="2" opacity=".55"/>
          <path d="M-3-14c-2-7 1-12 7-14 1 6-1 11-7 14Z" fill="#587a3d"/>
          <path d="M-3-14c-6-4-8-8-7-12 6 1 9 5 10 10Z" fill="#6b9248"/>
        </g>
        <path d="M42 87c12-4 25-4 37 0" fill="none" stroke="#70503a" stroke-width="2" stroke-linecap="round" opacity=".52"/>
      </g>
    `;
  }

  function watermelonDrawing(stage, artId) {
    const melonScale = stage >= 4 ? 1 : stage >= 3 ? 0.76 : 0.48;
    return `
      <g>
        <path d="M26 86c14-11 23-11 35-3 13-14 29-9 37 4" fill="none" stroke="url(#${artId}-stem)" stroke-width="3.4" stroke-linecap="round"/>
        <g fill="#4c8348">
          <path d="M28 76c-6-11 1-19 13-18 2 10-4 18-13 18Z"/>
          <path d="M77 73c5-12 15-14 23-8-5 10-13 15-23 8Z"/>
          <path d="M49 68c-1-9 6-15 14-13 0 9-5 14-14 13Z"/>
        </g>
        <g transform="translate(60 78) scale(${melonScale})">
          <ellipse cx="0" cy="5" rx="29" ry="20" fill="#3e7e42"/>
          <ellipse cx="-3" cy="1" rx="26" ry="18" fill="#5d9e4c"/>
          <g fill="none" stroke="#28653b" stroke-width="3" stroke-linecap="round">
            <path d="M-16-12c-6 10-5 21 2 29"/>
            <path d="M-3-15c-5 11-4 23 3 31"/>
            <path d="M11-12c-2 10-1 20 4 28"/>
            <path d="M22-5c-1 7 0 13 3 19"/>
          </g>
          <ellipse cx="-11" cy="-7" rx="8" ry="4" fill="#9bc67b" opacity=".42" transform="rotate(-20 -11 -7)"/>
          <path d="M-21 15c13 7 30 6 41-1" fill="none" stroke="#326c3d" stroke-width="2" opacity=".45"/>
        </g>
      </g>
    `;
  }

  function grapeDrawing(stage, artId) {
    const grapesVisible = stage >= 3;
    const clusters = [
      [41, 58, 1],
      [64, 52, 1.12],
      [82, 63, 0.92]
    ];
    const clusterMarkup = clusters.slice(0, stage >= 4 ? 3 : 2).map(([x, y, scale]) => {
      const grapes = [];
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 3 - Math.floor(row / 2); column += 1) {
          const gx = x - 8 + column * 8 + (row % 2) * 4;
          const gy = y + row * 7;
          grapes.push(`<circle cx="${gx}" cy="${gy}" r="4.6" fill="${row % 2 ? '#74508d' : '#85619f'}"/><circle cx="${gx - 1.4}" cy="${gy - 1.4}" r="1.2" fill="#c9aadb" opacity=".55"/>`);
        }
      }
      return `<g transform="scale(${scale}) translate(${x * (1 / scale - 1)} ${y * (1 / scale - 1)})">${grapes.join('')}</g>`;
    }).join('');
    return `
      <g>
        <path d="M22 88V35h76v53" fill="none" stroke="#8b6340" stroke-width="4" stroke-linecap="round"/>
        <path d="M22 47h76" fill="none" stroke="#a2764c" stroke-width="3" stroke-linecap="round"/>
        <path d="M28 88C38 73 42 56 60 49c13-5 25 2 32 14" fill="none" stroke="url(#${artId}-stem)" stroke-width="3.4" stroke-linecap="round"/>
        <g fill="#4b8248">
          <path d="M38 59c-10-8-12-16-8-24 10 4 14 12 8 24Z"/>
          <path d="M65 50c5-12 14-16 23-13-3 10-11 16-23 13Z"/>
          <path d="M75 66c11-6 19-3 23 5-8 6-16 6-23-5Z"/>
          <path d="M49 49c-2-10 3-16 12-18 2 9-2 16-12 18Z"/>
        </g>
        <path d="M60 50c-5-8-4-14 1-19 5 5 5 12-1 19Z" fill="#6a9b55"/>
        ${grapesVisible ? clusterMarkup : `
          <g fill="#f2e6b8">
            <circle cx="45" cy="56" r="2"/><circle cx="66" cy="49" r="2"/><circle cx="82" cy="61" r="2"/>
          </g>
        `}
      </g>
    `;
  }

  function careIcon(action) {
    const icons = {
      WATER: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 15c.4 1.7 1.5 2.6 3.3 2.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
      WEED: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20v-8m0 3c-4 0-6-2-7-5 4 0 6 2 7 5Zm0-2c4 0 6-2 7-5-4 0-6 2-7 5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 20h12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
      PEST: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="13" rx="4.5" ry="6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7V4m-3 3L7 5m8 2 2-2M7 11H4m13 0h3M7 15l-3 2m13-2 3 2M9 19l-2 2m8-2 2 2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
      FERTILIZE: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14l-1 11H6L5 9Zm3 0c0-4 2-6 4-6s4 2 4 6M9 14h6m-3-3v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };
    return icons[action] || icons.WATER;
  }

  function renderPlotGrid() {
    const farm = state.currentFarm;
    const plots = farm.plots || [];
    if (!plots.length) {
      elements.plotGrid.innerHTML = '<div class="section-empty">还没有土地，先开垦一块吧。</div>';
      window.FarmAnimations?.plotsRendered?.();
      return;
    }
    elements.plotGrid.innerHTML = plots.map((plot) => {
      const crop = plot.crop;
      const isSelected = numberValue(plot.id) === state.selectedPlotId;
      const mature = Boolean(plot.mature);
      const empty = !crop;
      const percent = Math.max(0, Math.min(100, numberValue(plot.percent)));
      const cardClasses = [
        'plot-card',
        isSelected ? 'is-selected' : '',
        empty ? 'is-empty' : '',
        mature ? 'is-mature' : ''
      ].filter(Boolean).join(' ');
      const art = crop ? cropArt(crop.code, plot.stage) : emptyPlotArt();
      const statusCopy = empty
        ? '空地 · 点击播种'
        : mature
          ? (farm.isSelf ? '成熟待收' : (plot.canSteal ? '可以偷菜' : '已经成熟'))
          : `${plot.stageLabel} · ${formatDuration(plot.remainingSeconds)}`;
      const readyBadge = mature
        ? `<span class="plot-ready">${farm.isSelf ? '可以收获' : (plot.canSteal ? '可以偷菜' : '已成熟')}</span>`
        : '';
      const stolenBadge = numberValue(plot.stolenCount) > 0
        ? `<span class="plot-stolen">已被偷 ${formatNumber(plot.stolenCount)} 次</span>`
        : '';
      const weed = plot.care?.weedVisible ? '<span class="weed-cluster" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : '';
      const pest = plot.care?.pestVisible ? '<span class="pest-bug" aria-hidden="true"></span>' : '';
      const meta = empty
        ? `
          <div class="plot-meta">
            <div class="plot-meta-copy"><strong>空闲土地</strong><small>点开土地选一颗种子</small></div>
            <span class="plot-progress" style="--percent: 0%"><b>＋</b></span>
          </div>
        `
        : `
          <div class="plot-meta">
            <div class="plot-meta-copy"><strong>${escapeHtml(crop.name)}</strong><small class="plot-time">${escapeHtml(statusCopy)}</small></div>
            <span class="plot-progress" style="--percent: ${percent}%"><b>${percent}%</b></span>
          </div>
        `;
      const ariaLabel = empty
        ? `第${plot.index}块空地，点击选择种子`
        : `第${plot.index}块地，${crop.name}，${statusCopy}`;
      return `
        <button
          type="button"
          class="${cardClasses}"
          data-plot="${numberValue(plot.id)}"
          data-status="${escapeHtml(plot.status)}"
          data-ready-at="${numberValue(plot.readyAt)}"
          data-planted-at="${numberValue(plot.plantedAt)}"
          data-effective-grow="${numberValue(plot.effectiveGrowSeconds)}"
          data-stage-label="${escapeHtml(plot.stageLabel || '')}"
          style="--percent: ${percent}%"
          aria-label="${escapeHtml(ariaLabel)}"
          aria-pressed="${isSelected}"
        >
          ${readyBadge}
          ${stolenBadge}
          <span class="plot-index">${String(numberValue(plot.index)).padStart(2, '0')}</span>
          <span class="plot-seed-bed" aria-hidden="true"></span>
          <span class="plot-art">${art}</span>
          ${weed}
          ${pest}
          ${meta}
        </button>
      `;
    }).join('');
    window.FarmAnimations?.plotsRendered?.();
  }

  function safeAccent(value) {
    const color = String(value || '').trim();
    return /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#7c9b72';
  }

  function stealDisabledReason(plot) {
    const farm = state.currentFarm;
    if (!farm || farm.isSelf) {
      return '只能去好友农场偷菜';
    }
    if (!farm.isFollowing) {
      return '关注对方农场后才能偷菜';
    }
    if (plot.stolenByCurrent) {
      return '这块地你已经偷过一次了';
    }
    if (numberValue(plot.stolenCount) >= 2) {
      return '这块地已经被偷过两次了';
    }
    if (numberValue(farm.dailySteals) >= numberValue(farm.dailyStealLimit)) {
      return '今天的偷菜次数已经用完了';
    }
    return '这块地暂时不能偷';
  }

  function renderActions() {
    const farm = state.currentFarm;
    const plot = currentPlot();
    if (!farm || !plot) {
      elements.panelActions.innerHTML = `
        <div class="section-empty">
          还没有可操作的土地，先去种子铺看看，或扩建一块新田地。
        </div>
      `;
      return;
    }

    const crop = plot.crop;
    const self = Boolean(farm.isSelf);
    if (!crop) {
      if (!self) {
        elements.panelActions.innerHTML = `
          <div class="empty-plot-panel">
            <div class="empty-plot-heading">
              <span>PLOT ${String(numberValue(plot.index)).padStart(2, '0')} · RESTING</span>
              <h3>这块土地正在休整</h3>
              <p>好友的空地暂时不能播种，去留言板打个招呼吧。</p>
            </div>
          </div>
        `;
        return;
      }
      const availableSeeds = (farm.seeds || []).filter((seed) => seed.available).slice(0, 6);
      const seedChoices = availableSeeds.map((seed) => `
        <button
          class="seed-pick"
          type="button"
          data-plant-crop="${escapeHtml(seed.code)}"
          title="在选中的空地种下${escapeHtml(seed.name)}"
        >
          <span class="seed-pick-icon">${cropArt(seed.code, 4)}</span>
          <span class="seed-pick-copy">
            <strong>${escapeHtml(seed.name)}</strong>
            <small>${formatNumber(seed.growMinutes)} 分钟 · 产量 ${formatNumber(seed.baseYield)}</small>
            <b>${formatNumber(seed.seedCost)} 金币</b>
          </span>
        </button>
      `).join('');
      elements.panelActions.innerHTML = `
        <div class="empty-plot-panel">
          <div class="empty-plot-heading">
            <span>PLOT ${String(numberValue(plot.index)).padStart(2, '0')} · READY</span>
            <h3>第 ${formatNumber(plot.index)} 块地正等着种子</h3>
            <p>挑一颗喜欢的种子种下，浇水、除草和除虫能让它更快成熟。</p>
          </div>
          <div class="care-title">
            <span>推荐种子</span>
            <small>点击即可播种</small>
          </div>
          <div class="seed-pick-grid">${seedChoices || '<div class="section-empty">还没有解锁可种植的作物。</div>'}</div>
        </div>
      `;
      return;
    }

    const care = plot.care || {};
    const mature = Boolean(plot.mature);
    const statusLabel = mature ? '已经成熟' : escapeHtml(plot.stageLabel || '正在生长');
    const progress = Math.max(0, Math.min(100, numberValue(plot.percent)));
    const remainingCopy = mature
      ? (self ? '准备好收获这一季的果实' : '看看能不能悄悄摘走一点')
      : `${escapeHtml(plot.stageLabel || '正在生长')} · ${formatDuration(plot.remainingSeconds)} 后成熟`;
    const statusChips = [
      care.watered ? '<span>已浇水</span>' : '',
      care.weeded ? '<span>已除草</span>' : '',
      care.pestRemoved ? '<span>已除虫</span>' : '',
      care.fertilized ? '<span>已施肥 · 产量 +20%</span>' : ''
    ].filter(Boolean).join('');
    const careActions = [
      ['WATER', 'watered'],
      ['WEED', 'weeded'],
      ['PEST', 'pestRemoved'],
      ['FERTILIZE', 'fertilized']
    ];
    const careButtons = careActions.map(([action, careKey]) => {
      const definition = CARE_ACTIONS[action];
      const done = Boolean(care[careKey]);
      const needsAttention = (action === 'WEED' && care.weedVisible)
        || (action === 'PEST' && care.pestVisible);
      const shortage = action === 'FERTILIZE'
        && state.myCoins < numberValue(care.fertilizerCost);
      const disabled = done || shortage;
      const smallCopy = done
        ? definition.doneHint
        : shortage
          ? '金币不足'
          : action === 'FERTILIZE'
            ? `${formatNumber(care.fertilizerCost)} 金币`
            : definition.hint;
      return `
        <button
          class="care-button${done ? ' done' : ''}${needsAttention ? ' attention' : ''}"
          type="button"
          data-care-action="${action}"
          data-plot-id="${numberValue(plot.id)}"
          ${disabled ? 'disabled' : ''}
          title="${escapeHtml(done ? `${definition.label}已经完成` : `${definition.label}：${smallCopy}`)}"
        >
          <span class="care-icon">${careIcon(action)}</span>
          <strong>${definition.label}</strong>
          <small>${escapeHtml(smallCopy)}</small>
        </button>
      `;
    }).join('');

    let actionMarkup = '';
    if (!self) {
      actionMarkup = mature
        ? `
          <button
            class="steal-button"
            type="button"
            data-steal-plot="${numberValue(plot.id)}"
            ${plot.canSteal ? '' : 'disabled'}
          >
            ${plot.canSteal ? '悄悄偷一些回家' : escapeHtml(stealDisabledReason(plot))}
          </button>
          <p class="plot-help">每块地最多被偷两次，同一位访客只能偷一次。偷菜所得会自动存入你的金币袋。</p>
        `
        : `
          <div class="section-empty">好友的作物还在生长。成熟后可以偷菜，现在可以先留一句问候。</div>
        `;
    } else if (mature) {
      actionMarkup = `
        <button class="harvest-button" type="button" data-harvest-plot="${numberValue(plot.id)}">
          收获 ${escapeHtml(crop.name)} · 约 ${formatNumber(plot.estimatedHarvestCoins)} 金币
        </button>
        <p class="plot-help">收获会获得经验和金币。施肥后的作物产量更高，被偷走的份数会从最终收成中扣除。</p>
      `;
    } else {
      actionMarkup = `
        <div class="care-title">
          <span>照料作物</span>
          <small>每项农事只能完成一次</small>
        </div>
        <div class="care-grid">${careButtons}</div>
        <p class="plot-help">浇水、除草和除虫会缩短成熟时间；施肥额外花费金币，但能让最终产量提高 20%。</p>
      `;
    }

    elements.panelActions.innerHTML = `
      <div class="plot-focus">
        <div class="focus-heading">
          <span class="focus-art">${cropArt(crop.code, plot.stage)}</span>
          <div class="focus-copy">
            <span class="focus-kicker">PLOT ${String(numberValue(plot.index)).padStart(2, '0')} · ${mature ? 'HARVEST DAY' : 'GROWING'}</span>
            <h3>${escapeHtml(crop.name)}</h3>
            <p>${escapeHtml(crop.subtitle || crop.description || '一株认真长大的作物')}</p>
            <span class="focus-stage">${statusLabel} · ${remainingCopy}</span>
          </div>
        </div>
        <div class="focus-progress">
          <div class="progress-label"><span>生长进度</span><b>${progress}%</b></div>
          <div class="progress-track"><span style="width: ${progress}%"></span></div>
        </div>
        ${statusChips ? `<div class="care-status">${statusChips}</div>` : ''}
        ${actionMarkup}
      </div>
    `;
  }

  function renderSeeds() {
    const farm = state.currentFarm;
    if (!farm?.isSelf || !farm.seeds) {
      elements.seedMarket.innerHTML = `
        <div class="section-empty">种子铺只在自家农场开放。先回到自己的农场，再挑选今天想种下的作物。</div>
      `;
      return;
    }
    elements.seedMarket.innerHTML = farm.seeds.map((seed) => {
      const available = Boolean(seed.available);
      const accent = safeAccent(seed.accent);
      return `
        <article class="seed-card${available ? '' : ' locked'}">
          <span class="seed-art" style="--seed-accent: ${accent}">${cropArt(seed.code, 4)}</span>
          <div class="seed-copy">
            <div class="seed-copy-head">
              <strong>${escapeHtml(seed.name)}</strong>
              <span>${escapeHtml(seed.subtitle || '时令作物')}</span>
            </div>
            <p>${escapeHtml(seed.description || '认真照料，就会有好收成。')}</p>
            <div class="seed-stats">
              <span>成熟 <b>${formatNumber(seed.growMinutes)} 分</b></span>
              <span>产量 <b>${formatNumber(seed.baseYield)}</b></span>
              <span>经验 <b>+${formatNumber(seed.experience)}</b></span>
            </div>
          </div>
          <button
            class="seed-buy"
            type="button"
            data-plant-crop="${escapeHtml(seed.code)}"
            ${available ? '' : 'disabled'}
            title="${available ? `种下${escapeHtml(seed.name)}，花费${formatNumber(seed.seedCost)}金币` : `农场达到 Lv.${formatNumber(seed.unlockLevel)} 后解锁`}"
          >
            ${available ? `${formatNumber(seed.seedCost)} 金币` : `Lv.${formatNumber(seed.unlockLevel)} 解锁`}
          </button>
        </article>
      `;
    }).join('') || '<div class="section-empty">种子铺暂时没有作物。</div>';
  }

  function renderFriendCard(farmer, following) {
    const userId = numberValue(farmer.userId);
    return `
      <article class="friend-card">
        <span class="avatar-seed">${escapeHtml(avatarLetter(farmer.username))}</span>
        <div class="friend-card-copy">
          <strong>${escapeHtml(farmer.username)}</strong>
          <small>Lv.${formatNumber(farmer.level)} · ${formatNumber(farmer.plotCount)} 块土地</small>
          <span>
            <b>收获 ${formatNumber(farmer.totalHarvests)} 次</b>
            <b>在种 ${formatNumber(farmer.plantedCount)} 块</b>
          </span>
        </div>
        <div class="friend-actions">
          ${following ? `
            <button class="friend-action" type="button" data-visit-user="${userId}">进入</button>
            <button
              class="friend-action unfollow"
              type="button"
              data-follow-user="${userId}"
              data-follow-value="false"
              aria-label="取消关注${escapeHtml(farmer.username)}"
              title="取消关注"
            >×</button>
          ` : `
            <button class="friend-action" type="button" data-follow-user="${userId}" data-follow-value="true">关注</button>
          `}
        </div>
      </article>
    `;
  }

  function renderFriends() {
    const community = state.dashboard?.community;
    if (!community) {
      elements.friendList.innerHTML = '<div class="section-empty">好友农场正在整理中，稍后刷新看看。</div>';
      return;
    }
    const following = Array.isArray(community.following) ? community.following : [];
    const recommended = Array.isArray(community.recommended) ? community.recommended : [];
    const sections = [];
    if (!state.currentFarm?.isSelf) {
      sections.push('<button class="primary-button" type="button" data-return-home>返回我的农场</button>');
    }
    if (following.length) {
      sections.push(`
        <div class="friend-group-label">我的关注 <span>${formatNumber(following.length)} FARMS</span></div>
        ${following.map((farmer) => renderFriendCard(farmer, true)).join('')}
      `);
    } else {
      sections.push(`
        <div class="friend-group-label">我的关注 <span>0 FARMS</span></div>
        <div class="section-empty">还没有关注农场。关注后就能去对方农场偷菜和留言。</div>
      `);
    }
    if (recommended.length) {
      sections.push(`
        <div class="friend-group-label">发现农场主 <span>RECOMMENDED</span></div>
        ${recommended.map((farmer) => renderFriendCard(farmer, false)).join('')}
      `);
    }
    elements.friendList.innerHTML = sections.join('');
  }

  function renderMessageContext() {
    const farm = state.currentFarm;
    if (!farm) {
      return;
    }
    const ownerName = farm.owner?.username || '农场主';
    if (farm.isSelf) {
      elements.messageOwnerIntro.textContent = '这里是你的农场留言板。路过的朋友会在这里留下问候。';
      elements.messageInput.placeholder = '记下今天的心情，或给未来的自己留一句话……';
    } else {
      elements.messageOwnerIntro.textContent = `给${ownerName}的农场留一句温柔的话吧。`;
      elements.messageInput.placeholder = `对${ownerName}说点什么……`;
    }
    elements.messageCount.textContent = String(elements.messageInput.value.length);
    if (!state.messagesLoaded && !state.messagesLoading) {
      elements.messageList.innerHTML = '<div class="section-empty">正在翻开农场留言簿……</div>';
    }
  }

  function renderMessages() {
    if (state.messagesLoading) {
      elements.messageList.innerHTML = '<div class="section-empty">正在翻开农场留言簿……</div>';
      return;
    }
    if (state.messageError) {
      elements.messageList.innerHTML = `<div class="section-empty">${escapeHtml(state.messageError)}</div>`;
      return;
    }
    if (!state.messages.length) {
      elements.messageList.innerHTML = '<div class="section-empty">留言板还是空的。写下第一条问候，让这里热闹起来吧。</div>';
      return;
    }
    elements.messageList.innerHTML = state.messages.map((message) => `
      <article class="message-item">
        <span class="message-avatar">${escapeHtml(avatarLetter(message.author_name || message.authorName))}</span>
        <div class="message-copy">
          <div class="message-copy-head">
            <strong>${escapeHtml(message.author_name || message.authorName || '农场访客')}</strong>
            <time>${escapeHtml(formatMessageTime(message.created_at ?? message.createdAt))}</time>
          </div>
          <p>${escapeHtml(message.content || '')}</p>
        </div>
      </article>
    `).join('');
  }

  async function loadMessages(force = false) {
    const ownerId = numberValue(state.currentFarm?.owner?.id);
    if (!ownerId) {
      return;
    }
    if (!force && state.messageOwnerId === ownerId && state.messagesLoaded) {
      renderMessages();
      return;
    }
    state.messageOwnerId = ownerId;
    state.messagesLoading = true;
    state.messageError = '';
    renderMessages();
    try {
      const messages = await api(`/api/farm/users/${encodeURIComponent(ownerId)}/messages`);
      if (state.messageOwnerId === ownerId) {
        state.messages = Array.isArray(messages) ? messages : [];
        state.messagesLoaded = true;
      }
    } catch (error) {
      if (state.messageOwnerId === ownerId) {
        state.messages = [];
        state.messagesLoaded = true;
        state.messageError = error.message || '留言加载失败，请稍后重试';
      }
    } finally {
      if (state.messageOwnerId === ownerId) {
        state.messagesLoading = false;
        renderMessages();
      }
    }
  }

  function switchPanel(panel, load = true) {
    const farm = state.currentFarm;
    if (!farm) {
      return;
    }
    const previousPanel = state.activePanel;
    let nextPanel = panel || 'actions';
    if (!farm.isSelf && nextPanel === 'seeds') {
      nextPanel = 'actions';
    }
    if (!['actions', 'seeds', 'friends', 'messages'].includes(nextPanel)) {
      nextPanel = 'actions';
    }
    state.activePanel = nextPanel;
    [elements.panelActions, elements.panelSeeds, elements.panelFriends, elements.panelMessages]
      .forEach((section) => {
        section.hidden = section.id !== `panel-${nextPanel}`;
      });
    document.querySelectorAll('.rail-button[data-panel]').forEach((button) => {
      button.classList.toggle('active', button.dataset.panel === nextPanel);
    });
    if (previousPanel !== nextPanel) {
      window.FarmAnimations?.switchPanel?.(nextPanel);
    }
    if (nextPanel === 'messages') {
      if (load) {
        void loadMessages();
      } else {
        renderMessages();
      }
    }
    if (
      previousPanel !== nextPanel
      && nextPanel !== 'actions'
      && window.matchMedia('(max-width: 720px)').matches
    ) {
      window.setTimeout(() => {
        const activeSection = document.getElementById(`panel-${nextPanel}`);
        activeSection?.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      }, 80);
    }
  }

  function handleApiError(error) {
    if (error?.status === 401) {
      showAuth(error.message || '登录状态已过期，请重新登录');
      return;
    }
    notify(error?.message || '操作没有完成，请稍后再试');
  }

  function runWithSceneTransition(task, options) {
    const transitionScene = window.FarmAnimations?.transitionScene;
    return typeof transitionScene === 'function'
      ? transitionScene(task, options)
      : task();
  }

  async function performAction(button, task) {
    if (state.pending) {
      notify('正在处理上一个操作，请稍等片刻');
      return null;
    }
    state.pending = true;
    if (button) {
      button.disabled = true;
      button.classList.add('is-pending');
    }
    try {
      const result = await task();
      if (result?.message) {
        notify(result.message);
      }
      return result;
    } catch (error) {
      handleApiError(error);
      return null;
    } finally {
      state.pending = false;
      if (button?.isConnected) {
        button.classList.remove('is-pending');
      }
    }
  }

  async function plantSeed(cropCode, button) {
    if (!state.currentFarm?.isSelf) {
      notify('只能在自家农场播种');
      return;
    }
    let plot = currentPlot();
    if (!plot || plot.crop) {
      plot = (state.currentFarm.plots || []).find((item) => !item.crop);
    }
    if (!plot) {
      notify('没有空闲土地了，先收获或扩建一块新地吧');
      switchPanel('actions');
      return;
    }
    state.selectedPlotId = numberValue(plot.id);
    renderPlotGrid();
    renderActions();
    window.FarmAnimations?.moveCharacter?.(plot.id);
    const result = await performAction(button, async () => {
      const response = await postJson(
        `/api/farm/plots/${encodeURIComponent(plot.id)}/plant`,
        { cropCode }
      );
      state.myCoins = numberValue(response.coins, state.myCoins);
      await loadDashboard({ preserveSelection: true });
      return response;
    });
    if (result) {
      switchPanel('actions');
      window.FarmAnimations?.playPlant?.(plot.id);
    }
  }

  async function careForPlot(plotId, action, button) {
    const result = await performAction(button, async () => {
      const response = await postJson(
        `/api/farm/plots/${encodeURIComponent(plotId)}/actions`,
        { action }
      );
      state.myCoins = numberValue(response.coins, state.myCoins);
      await loadDashboard({ preserveSelection: true });
      return response;
    });
    if (result) {
      renderAll();
      window.FarmAnimations?.playCare?.(action, plotId);
    }
  }

  async function harvestPlot(plotId, button) {
    const result = await performAction(button, async () => {
      const response = await postJson(
        `/api/farm/plots/${encodeURIComponent(plotId)}/harvest`,
        {}
      );
      state.myCoins = numberValue(response.coins, state.myCoins);
      await loadDashboard({ preserveSelection: true });
      return response;
    });
    if (result) {
      switchPanel('actions');
      window.FarmAnimations?.playHarvest?.(
        plotId,
        numberValue(result.coinsEarned),
        { label: '丰收' }
      );
    }
  }

  async function harvestAllPlots(button) {
    if (!state.currentFarm?.isSelf) {
      notify('只能收获自己农场里的作物');
      return;
    }
    const result = await performAction(button, async () => {
      const response = await postJson('/api/farm/harvest-all', {});
      state.myCoins = numberValue(response.coins, state.myCoins);
      await loadDashboard({ preserveSelection: true });
      return response;
    });
    if (result) {
      switchPanel('actions');
      const harvestedPlotIds = Array.isArray(result.plotIds) ? result.plotIds : [];
      if (harvestedPlotIds.length > 0) {
        window.FarmAnimations?.playHarvest?.(
          harvestedPlotIds[0],
          numberValue(result.coinsEarned),
          { label: `一键丰收 ${formatNumber(result.harvestCount)} 块` }
        );
      }
    }
  }

  function selectPlot(plotId) {
    const normalizedId = numberValue(plotId);
    const plot = (state.currentFarm?.plots || [])
      .find((item) => numberValue(item.id) === normalizedId);
    if (!plot) {
      return;
    }
    state.selectedPlotId = normalizedId;
    elements.plotGrid.querySelectorAll('.plot-card').forEach((card) => {
      const selected = numberValue(card.dataset.plot) === normalizedId;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    });
    renderActions();
    window.FarmAnimations?.moveCharacter?.(normalizedId);
  }

  async function stealFromPlot(plotId, button) {
    const result = await performAction(button, async () => {
      const response = await postJson(
        `/api/farm/plots/${encodeURIComponent(plotId)}/steal`,
        {}
      );
      state.myCoins = numberValue(response.coins, state.myCoins);
      await refreshCurrentFarm({ preserveSelection: true });
      return response;
    });
    if (result) {
      renderAll();
      window.FarmAnimations?.playHarvest?.(
        plotId,
        numberValue(result.coinsEarned),
        { label: '偷菜成功' }
      );
    }
  }

  async function expandFarm(button) {
    const result = await performAction(button, async () => {
      const response = await postJson('/api/farm/expand', {});
      state.myCoins = numberValue(response.coins, state.myCoins);
      await loadDashboard({ preserveSelection: true });
      return response;
    });
    if (result) {
      switchPanel('actions');
    }
  }

  async function followFarmer(userId, follow, button) {
    const targetId = numberValue(userId);
    const result = await performAction(button, async () => {
      const response = await postJson(
        `/api/farm/users/${encodeURIComponent(targetId)}/follow`,
        { follow }
      );
      if (!follow && !state.currentFarm?.isSelf && numberValue(state.currentFarm?.owner?.id) === targetId) {
        await loadDashboard({ preserveSelection: false });
      } else if (state.currentFarm?.isSelf) {
        await loadDashboard({ preserveSelection: true });
      } else {
        await refreshCurrentFarm({ preserveSelection: true });
      }
      return response;
    });
    if (result) {
      switchPanel('friends');
    }
  }

  async function visitFarmer(userId, button) {
    const targetId = numberValue(userId);
    if (!targetId) {
      return;
    }
    const result = await performAction(
      button,
      () => runWithSceneTransition(
        () => loadFarm(targetId, {
          preserveSelection: false
        }),
        {
          message: '正在走进好友农场',
          copy: '看看今天谁家的作物熟了'
        }
      )
    );
    if (result) {
      switchPanel('actions');
    }
  }

  async function returnHome() {
    try {
      await runWithSceneTransition(
        () => loadDashboard({ preserveSelection: false }),
        {
          message: '正在回到我的农场',
          copy: '土地和作物都在等你回来'
        }
      );
      switchPanel('actions');
    } catch (error) {
      handleApiError(error);
    }
  }

  function celebrateCoins(amount) {
    if (window.FarmAnimations?.animateCoins) {
      void window.FarmAnimations.animateCoins(amount, {
        origin: elements.coinRain
      });
      return;
    }
    const count = Math.max(12, Math.min(30, Math.ceil(numberValue(amount) / 8)));
    elements.coinRain.replaceChildren();
    for (let index = 0; index < count; index += 1) {
      const coin = document.createElement('span');
      coin.className = 'coin-particle';
      coin.textContent = '¥';
      const angle = (Math.PI * 2 * index) / count + Math.random() * 0.4;
      const distance = 55 + Math.random() * 115;
      coin.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      coin.style.setProperty('--dy', `${Math.sin(angle) * distance - 75}px`);
      coin.style.setProperty('--rot', `${Math.round(Math.random() * 720 - 360)}deg`);
      coin.style.animationDelay = `${Math.random() * 0.16}s`;
      elements.coinRain.appendChild(coin);
    }
    window.setTimeout(() => {
      elements.coinRain.replaceChildren();
    }, 1700);
  }

  function tickFarmClocks() {
    if (!state.currentFarm || state.pending) {
      return;
    }
    let shouldRefresh = false;
    elements.plotGrid.querySelectorAll('.plot-card[data-status="GROWING"]').forEach((card) => {
      const readyAt = numberValue(card.dataset.readyAt);
      const plantedAt = numberValue(card.dataset.plantedAt);
      const effectiveGrow = numberValue(card.dataset.effectiveGrow);
      if (!readyAt || !plantedAt || !effectiveGrow) {
        return;
      }
      const remainingSeconds = Math.max(0, Math.ceil((readyAt - serverNow()) / 1000));
      const progress = Math.max(0, Math.min(100, ((serverNow() - plantedAt) / (effectiveGrow * 1000)) * 100));
      const timeLabel = card.querySelector('.plot-time');
      if (timeLabel) {
        timeLabel.textContent = `${card.dataset.stageLabel || '正在生长'} · ${formatDuration(remainingSeconds)}`;
      }
      const progressLabel = card.querySelector('.plot-progress b');
      if (progressLabel) {
        progressLabel.textContent = `${Math.round(progress)}%`;
      }
      card.style.setProperty('--percent', `${progress}%`);
      const progressRing = card.querySelector('.plot-progress');
      if (progressRing) {
        progressRing.style.setProperty('--percent', `${progress}%`);
      }
      if (remainingSeconds <= 0) {
        shouldRefresh = true;
      }
    });
    if (shouldRefresh && !state.refreshQueued) {
      state.refreshQueued = true;
      window.setTimeout(async () => {
        try {
          await refreshCurrentFarm({ preserveSelection: true });
        } catch (error) {
          handleApiError(error);
        } finally {
          state.refreshQueued = false;
        }
      }, 700);
    }
  }

  function openHelp() {
    if (typeof elements.helpDialog.showModal === 'function') {
      elements.helpDialog.showModal();
    } else {
      elements.helpDialog.setAttribute('open', '');
    }
  }

  function closeHelp() {
    if (typeof elements.helpDialog.close === 'function') {
      elements.helpDialog.close();
    } else {
      elements.helpDialog.removeAttribute('open');
    }
  }

  async function submitMessage(event) {
    event.preventDefault();
    const ownerId = numberValue(state.currentFarm?.owner?.id);
    const content = elements.messageInput.value.trim();
    if (!ownerId) {
      return;
    }
    if (!content) {
      notify('写点什么再发送吧');
      elements.messageInput.focus();
      return;
    }
    const submitButton = elements.messageForm.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    try {
      const result = await postJson(
        `/api/farm/users/${encodeURIComponent(ownerId)}/messages`,
        { content }
      );
      elements.messageInput.value = '';
      elements.messageCount.textContent = '0';
      await loadMessages(true);
      notify(result.message || '留言已经贴到农场门口啦');
    } catch (error) {
      handleApiError(error);
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
      }
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    const formData = new FormData(elements.farmLoginForm);
    const submitButton = elements.farmLoginForm.querySelector('button[type="submit"]');
    const username = String(formData.get('username') || '').trim();
    const password = String(formData.get('password') || '');
    if (!username || !password) {
      elements.authError.textContent = '请输入用户名和密码';
      return;
    }
    elements.authError.textContent = '';
    if (submitButton) {
      submitButton.disabled = true;
    }
    try {
      await postJson('/api/viewer/login', { username, password });
      hideAuth();
      await loadInitialFarm();
    } catch (error) {
      elements.authError.textContent = error.message || '登录失败，请稍后再试';
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
      }
    }
  }

  async function loadInitialFarm() {
    const requestedUserId = Number(new URLSearchParams(window.location.search).get('user'));
    await loadDashboard({ preserveSelection: false });
    if (requestedUserId > 0) {
      try {
        await loadFarm(requestedUserId, { preserveSelection: false });
      } catch (error) {
        if (error?.status === 403) {
          notify('你还没有关注这位农场主，先回到自己的农场关注对方吧');
          switchPanel('friends');
          return;
        }
        throw error;
      }
    }
    switchPanel('actions');
  }

  function bindEvents() {
    elements.plotGrid.addEventListener('click', (event) => {
      const plotButton = event.target.closest('[data-plot]');
      if (!plotButton) {
        return;
      }
      selectPlot(plotButton.dataset.plot);
      if (!state.currentFarm?.isSelf) {
        switchPanel('actions');
      }
    });

    document.addEventListener('click', (event) => {
      const plantButton = event.target.closest('[data-plant-crop]');
      if (plantButton) {
        event.preventDefault();
        void plantSeed(plantButton.dataset.plantCrop, plantButton);
        return;
      }
      const careButton = event.target.closest('[data-care-action]');
      if (careButton) {
        event.preventDefault();
        void careForPlot(
          careButton.dataset.plotId,
          careButton.dataset.careAction,
          careButton
        );
        return;
      }
      const harvestButton = event.target.closest('[data-harvest-plot]');
      if (harvestButton) {
        event.preventDefault();
        void harvestPlot(harvestButton.dataset.harvestPlot, harvestButton);
        return;
      }
      if (event.target.closest('[data-harvest-all]')) {
        event.preventDefault();
        void harvestAllPlots(elements.harvestAllButton);
        return;
      }
      const stealButton = event.target.closest('[data-steal-plot]');
      if (stealButton) {
        event.preventDefault();
        void stealFromPlot(stealButton.dataset.stealPlot, stealButton);
        return;
      }
      const followButton = event.target.closest('[data-follow-user]');
      if (followButton) {
        event.preventDefault();
        void followFarmer(
          followButton.dataset.followUser,
          followButton.dataset.followValue === 'true',
          followButton
        );
        return;
      }
      const visitButton = event.target.closest('[data-visit-user]');
      if (visitButton) {
        event.preventDefault();
        void visitFarmer(visitButton.dataset.visitUser, visitButton);
        return;
      }
      const panelButton = event.target.closest('[data-panel]');
      if (panelButton) {
        event.preventDefault();
        switchPanel(panelButton.dataset.panel);
        return;
      }
      if (event.target.closest('[data-expand]')) {
        event.preventDefault();
        void expandFarm(elements.expandButton);
        return;
      }
      if (event.target.closest('[data-refresh-messages]')) {
        event.preventDefault();
        void loadMessages(true);
        return;
      }
      if (event.target.closest('[data-refresh-dashboard]')) {
        event.preventDefault();
        performAction(null, () => refreshCurrentFarm({ preserveSelection: true }));
        return;
      }
      if (event.target.closest('[data-return-home]') || event.target.closest('#visit-back')) {
        event.preventDefault();
        void returnHome();
        return;
      }
      if (event.target.closest('[data-open-help]')) {
        event.preventDefault();
        openHelp();
        return;
      }
      if (event.target.closest('[data-close-help]')) {
        event.preventDefault();
        closeHelp();
      }
    });

    elements.messageForm.addEventListener('submit', submitMessage);
    elements.messageInput.addEventListener('input', () => {
      elements.messageCount.textContent = String(elements.messageInput.value.length);
    });
    elements.farmLoginForm.addEventListener('submit', handleLogin);
    window.setInterval(tickFarmClocks, 1000);
  }

  async function bootstrap() {
    bindEvents();
    try {
      const session = await api('/api/viewer/session');
      if (!session.authenticated) {
        showAuth();
        return;
      }
      hideAuth();
      await loadInitialFarm();
    } catch (error) {
      if (error?.status === 401) {
        showAuth(error.message || '请先登录后再进入农场');
        return;
      }
      showAuth(error?.message || '农场暂时无法加载，请稍后重新登录');
    }
  }

  void bootstrap();
})();
