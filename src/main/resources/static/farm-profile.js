'use strict';

(() => {
  const $ = (id) => document.getElementById(id);

  const elements = {
    hero: $('profile-hero'),
    heroAvatar: $('hero-avatar'),
    heroName: $('hero-name'),
    heroLevel: $('hero-level'),
    heroPlots: $('hero-plots'),
    heroCoins: $('hero-coins'),
    heroExperience: $('hero-experience'),
    experienceBar: $('experience-bar'),
    levelExperience: $('level-experience'),
    levelTarget: $('level-target'),
    nextLevelExperience: $('next-level-experience'),
    statGrid: $('stat-grid'),
    statHarvests: $('stat-harvests'),
    statVisitors: $('stat-visitors'),
    statStolenFromMe: $('stat-stolen-from-me'),
    statHarvestCoins: $('stat-harvest-coins'),
    profileLayout: $('profile-layout'),
    recordBadge: $('record-badge'),
    harvestTabCount: $('harvest-tab-count'),
    stolenTabCount: $('stolen-tab-count'),
    stealByMeCount: $('steal-by-me-count'),
    historySummary: $('history-summary'),
    historyList: $('history-list'),
    todayVisits: $('today-visits'),
    visitorList: $('visitor-list'),
    messageTotal: $('message-total'),
    messageForm: $('message-form'),
    messageInput: $('message-input'),
    messageCount: $('message-count'),
    messageList: $('message-list'),
    loading: $('profile-loading'),
    error: $('profile-error'),
    errorCopy: $('profile-error-copy'),
    toast: $('toast')
  };

  const state = {
    profile: null,
    activeTab: 'harvests',
    toastTimer: null,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches
  };

  const TAB_EMPTY_COPY = {
    harvests: '还没有作物收获记录。完成第一次收获后，这里会留下时间和收成。',
    stolenFromMe: '还没有人来偷菜。你的农场目前很安全。',
    stolenByMe: '还没有偷过菜。去关注好友的农场逛逛吧。'
  };

  const TAB_SUMMARY = {
    harvests: '这里记录每次成熟作物的收成、金币与经验，最多展示最近 80 条。',
    stolenFromMe: '这里记录哪些朋友来过你的农场偷菜，以及被带走的作物。',
    stolenByMe: '这里记录你在关注好友农场里的偷菜经历。'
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

  function formatRelativeTime(value) {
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

  function formatDateTime(value) {
    const timestamp = numberValue(value);
    if (!timestamp) {
      return '';
    }
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(timestamp));
  }

  function avatarLetter(name) {
    return Array.from(String(name || '农')).slice(0, 1).join('');
  }

  function safeAccent(value) {
    const accent = String(value || '');
    return /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : '#cfae67';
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
    window.clearTimeout(state.toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add('show');
    state.toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove('show');
    }, 2600);
  }

  function renderOwner(profile) {
    const owner = profile.owner || {};
    const statistics = profile.statistics || {};
    const experienceTarget = Math.max(1, numberValue(owner.experienceForNextLevel, 180));
    const currentExperience = Math.min(
      experienceTarget,
      Math.max(0, numberValue(owner.experienceIntoLevel))
    );
    const progress = Math.min(100, (currentExperience / experienceTarget) * 100);

    document.title = `${owner.username || '我的'}的农场档案 | 时光农场`;
    elements.heroAvatar.textContent = avatarLetter(owner.username);
    elements.heroName.textContent = owner.username || '农场主';
    elements.heroLevel.textContent = formatNumber(owner.level || 1);
    elements.heroPlots.textContent = `${formatNumber(owner.plotCount)} 块土地`;
    elements.heroCoins.textContent = `${formatNumber(owner.coins)} 金币`;
    elements.heroExperience.textContent = formatNumber(owner.experience);
    elements.levelExperience.textContent = formatNumber(currentExperience);
    elements.levelTarget.textContent = formatNumber(experienceTarget);
    elements.nextLevelExperience.textContent = formatNumber(owner.experienceToNextLevel);
    elements.experienceBar.style.width = `${progress}%`;

    elements.statHarvests.textContent = formatNumber(statistics.totalHarvests);
    elements.statVisitors.textContent = formatNumber(statistics.uniqueVisitors);
    elements.statStolenFromMe.textContent = formatNumber(statistics.stolenFromMe);
    elements.statHarvestCoins.textContent = formatNumber(statistics.harvestCoins);

    elements.harvestTabCount.textContent = formatNumber((profile.harvests || []).length);
    elements.stolenTabCount.textContent = formatNumber((profile.steals?.fromMe || []).length);
    elements.stealByMeCount.textContent = formatNumber((profile.steals?.byMe || []).length);
    elements.todayVisits.textContent = formatNumber(profile.visits?.today);
    elements.messageTotal.textContent = `${formatNumber(statistics.messages)} 条`;
  }

  function historyRows() {
    if (!state.profile) {
      return [];
    }
    if (state.activeTab === 'stolenFromMe') {
      return state.profile.steals?.fromMe || [];
    }
    if (state.activeTab === 'stolenByMe') {
      return state.profile.steals?.byMe || [];
    }
    return state.profile.harvests || [];
  }

  function renderHistoryItem(item) {
    const cropName = item.crop_name || item.cropName || '作物';
    const accent = safeAccent(item.accent);
    const timestamp = item.harvested_at ?? item.created_at ?? item.createdAt;
    let title = cropName;
    let copy = '';
    let rewards = '';

    if (state.activeTab === 'harvests') {
      title = cropName;
      copy = `第 ${formatNumber(item.plot_index)} 块地 · 收获 ${formatNumber(item.quantity)} 份`;
      rewards = `
        <span class="reward-chip">+${formatNumber(item.coins)} 金币</span>
        <span class="reward-chip green">+${formatNumber(item.experience)} 经验</span>
      `;
    } else if (state.activeTab === 'stolenFromMe') {
      title = `被${item.thief_name || '朋友'}顺走了${cropName}`;
      copy = '成熟作物被来访的朋友悄悄摘走了一份。';
      rewards = `
        <span class="reward-chip red">${formatNumber(item.coins)} 金币收益</span>
        <span class="reward-chip">菜地被光顾</span>
      `;
    } else {
      title = `在${item.owner_name || '好友'}的农场收获${cropName}`;
      copy = '一次来自好友农场的小小丰收。';
      rewards = `
        <span class="reward-chip">+${formatNumber(item.coins)} 金币</span>
        <span class="reward-chip green">偷菜记录</span>
      `;
    }

    return `
      <article class="history-item">
        <span class="history-produce" style="--crop-color:${accent}">${escapeHtml(avatarLetter(cropName))}</span>
        <div class="history-copy">
          <div class="history-title-row">
            <strong>${escapeHtml(title)}</strong>
            <time datetime="${escapeHtml(new Date(numberValue(timestamp)).toISOString())}">${escapeHtml(formatDateTime(timestamp))}</time>
          </div>
          <p>${escapeHtml(copy)}</p>
          <div class="history-rewards">${rewards}</div>
        </div>
      </article>
    `;
  }

  function renderHistory(animate = false) {
    const rows = historyRows();
    elements.historySummary.textContent = TAB_SUMMARY[state.activeTab];
    elements.recordBadge.textContent = rows.length ? `最近 ${formatNumber(rows.length)} 条` : '等待第一条记录';
    elements.historyList.innerHTML = rows.length
      ? rows.map(renderHistoryItem).join('')
      : `<div class="section-empty">${escapeHtml(TAB_EMPTY_COPY[state.activeTab])}</div>`;

    document.querySelectorAll('[data-history-tab]').forEach((tab) => {
      const active = tab.dataset.historyTab === state.activeTab;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    if (animate && !state.reducedMotion && window.gsap) {
      window.gsap.fromTo(
        elements.historyList,
        { opacity: 0.35, y: 8 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' }
      );
    }
  }

  function renderVisitors() {
    const recent = state.profile?.visits?.recent || [];
    const total = formatNumber(state.profile?.visits?.total);
    const unique = formatNumber(state.profile?.visits?.uniqueVisitors);
    if (!recent.length) {
      elements.visitorList.innerHTML = `
        <div class="section-empty">还没有访客记录。有人来逛农场时会出现在这里。</div>
      `;
      return;
    }

    const cards = recent.slice(0, 8).map((visitor) => `
      <a class="visitor-item" href="/farm.html?user=${encodeURIComponent(numberValue(visitor.visitor_id))}" title="去${escapeHtml(visitor.visitor_name || '对方')}的农场看看">
        <span class="visitor-avatar">${escapeHtml(avatarLetter(visitor.visitor_name))}</span>
        <span class="visitor-copy">
          <strong>${escapeHtml(visitor.visitor_name || '农场访客')}</strong>
          <span>来过 ${formatNumber(visitor.visit_count)} 天</span>
        </span>
        <time class="visitor-time">${escapeHtml(formatRelativeTime(visitor.visited_at))}</time>
      </a>
    `).join('');

    elements.visitorList.innerHTML = `
      <div class="visitor-summary-copy">累计来访 ${total} 次 · ${unique} 位独立访客</div>
      ${cards}
    `;
  }

  function renderMessages() {
    const messages = state.profile?.messages || [];
    if (!messages.length) {
      elements.messageList.innerHTML = `
        <div class="section-empty">留言板还是空的。写下第一条问候，让这里热闹起来吧。</div>
      `;
      return;
    }

    elements.messageList.innerHTML = messages.map((message) => `
      <article class="message-item">
        <span class="message-avatar">${escapeHtml(avatarLetter(message.author_name))}</span>
        <div class="message-copy">
          <div class="message-copy-head">
            <strong>${escapeHtml(message.author_name || '农场访客')}</strong>
            <time>${escapeHtml(formatRelativeTime(message.created_at))}</time>
          </div>
          <p>${escapeHtml(message.content || '')}</p>
        </div>
      </article>
    `).join('');
  }

  function renderProfile(profile) {
    state.profile = profile;
    renderOwner(profile);
    renderHistory();
    renderVisitors();
    renderMessages();
    elements.loading.hidden = true;
    elements.error.hidden = true;
    elements.hero.hidden = false;
    elements.statGrid.hidden = false;
    elements.profileLayout.hidden = false;
  }

  function animateProfile() {
    if (state.reducedMotion || !window.gsap) {
      return;
    }
    const gsap = window.gsap;
    const progressWidth = elements.experienceBar.style.width;
    gsap.set(elements.experienceBar, { width: 0 });
    gsap.timeline({ defaults: { ease: 'power3.out' } })
      .from(elements.hero, { opacity: 0, y: 18, duration: 0.52 })
      .from('.hero-avatar', { opacity: 0, scale: 0.84, rotate: -5, duration: 0.45 }, '-=0.25')
      .from('.stat-card', { opacity: 0, y: 12, stagger: 0.055, duration: 0.35 }, '-=0.22')
      .from(elements.profileLayout, { opacity: 0, y: 14, duration: 0.4 }, '-=0.2')
      .to(elements.experienceBar, { width: progressWidth, duration: 0.75, ease: 'power2.out' }, '-=0.5');
  }

  async function loadProfile() {
    try {
      const profile = await api('/api/farm/profile');
      renderProfile(profile);
      window.requestAnimationFrame(animateProfile);
    } catch (error) {
      if (error.status === 401) {
        window.location.replace('/farm.html');
        return;
      }
      elements.loading.hidden = true;
      elements.hero.hidden = true;
      elements.statGrid.hidden = true;
      elements.profileLayout.hidden = true;
      elements.error.hidden = false;
      elements.errorCopy.textContent = error.message || '请稍后刷新重试。';
    }
  }

  async function loadMessages() {
    const ownerId = numberValue(state.profile?.owner?.id);
    if (!ownerId) {
      return;
    }
    const messages = await api(`/api/farm/users/${encodeURIComponent(ownerId)}/messages`);
    state.profile.messages = Array.isArray(messages) ? messages : [];
    renderMessages();
  }

  async function submitMessage(event) {
    event.preventDefault();
    const ownerId = numberValue(state.profile?.owner?.id);
    const content = elements.messageInput.value.trim();
    if (!ownerId) {
      return;
    }
    if (!content) {
      notify('写点什么再贴上去吧');
      elements.messageInput.focus();
      return;
    }

    const submitButton = elements.messageForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
      const result = await postJson(
        `/api/farm/users/${encodeURIComponent(ownerId)}/messages`,
        { content }
      );
      state.profile.statistics.messages = numberValue(state.profile.statistics.messages) + 1;
      elements.messageTotal.textContent = `${formatNumber(state.profile.statistics.messages)} 条`;
      elements.messageInput.value = '';
      elements.messageCount.textContent = '0';
      await loadMessages();
      notify(result.message || '留言已经贴到农场门口啦');
    } catch (error) {
      if (error.status === 401) {
        window.location.replace('/farm.html');
        return;
      }
      notify(error.message || '留言没有发出去，请稍后再试');
    } finally {
      submitButton.disabled = false;
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-history-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const nextTab = tab.dataset.historyTab;
        if (!nextTab || nextTab === state.activeTab) {
          return;
        }
        state.activeTab = nextTab;
        renderHistory(true);
      });
    });

    elements.messageInput.addEventListener('input', () => {
      elements.messageCount.textContent = String(elements.messageInput.value.length);
    });
    elements.messageForm.addEventListener('submit', submitMessage);
  }

  bindEvents();
  void loadProfile();
})();
