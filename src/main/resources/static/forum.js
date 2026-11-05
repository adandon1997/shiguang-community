'use strict';

const $ = id => document.getElementById(id);
const home = $('home');
const dynamic = $('dynamic-view');
const toast = $('toast');
let topics = [];
let posts = [];
let follows = [];
let session = false;
let pendingRoute = '';
let toastTimer;

function syncSessionUi(username = '') {
  const accountButton = $('header-account-button');
  if (!accountButton) return;
  if (session) {
    accountButton.textContent = username || '我的账号';
    accountButton.title = '当前账号，点击进入个人中心';
  } else {
    accountButton.textContent = '登录 / 注册';
    accountButton.title = '登录或注册时光社区账号';
  }
}

function escapeText(value) {
  const node = document.createElement('span');
  node.textContent = String(value ?? '');
  return node.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function notice(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}
async function api(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || data.error || `请求失败（${response.status}）`);
    error.status = response.status;
    throw error;
  }
  return data;
}
function jsonPost(url, data) {
  return api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}
function route(page, id) {
  const hash = page === 'home' ? '#home' : `#${page}${id ? '/' + encodeURIComponent(id) : ''}`;
  if (location.hash === hash) render(); else location.hash = hash;
}
function requireLogin() {
  if (session) return true;
  pendingRoute = location.hash || '#home';
  openLogin();
  return false;
}
function openLogin() {
  const dialog = $('dialog');
  $('dialog-title').textContent = '登录时光社区';
  $('dialog-description').textContent = '登录后查看全文、发布文章并关注话题。';
  $('dialog-fields').innerHTML = '<form id="login-form"><label class="dialog-field">用户名<input name="username" autocomplete="username" required></label><label class="dialog-field">密码<input type="password" name="password" autocomplete="current-password" required></label><p id="login-error" role="alert"></p><button class="button button-dark" type="submit">登录</button><button class="button button-light" type="button" data-register>注册账号</button></form>';
  $('dialog-confirm').hidden = true;
  $('dialog-cancel').textContent = '关闭';
  if (!dialog.open) dialog.showModal();
}
function topicName(id) {
  return topics.find(topic => String(topic.id) === String(id))?.name || '话题';
}
function topicCards(items) {
  if (!items.length) return '<div class="empty-state">还没有话题，欢迎提交第一个话题。</div>';
  return items.map(topic => `<article class="directory-card"><div class="directory-mark">#</div><div class="directory-info"><button class="link-button" data-topic="${Number(topic.id)}">${escapeText(topic.name)}</button><p>${escapeText(topic.description)}</p></div><button class="follow-button" data-follow="${Number(topic.id)}">${follows.includes(Number(topic.id)) ? '已关注' : '＋ 关注'}</button><button class="share-small" data-share="${Number(topic.id)}">分享</button></article>`).join('');
}
function renderBody(body) {
  const text = String(body || '');
  const names = topics.map(topic => topic.name).filter(Boolean).sort((a,b) => b.length-a.length);
  if (!names.length) return escapeText(text).replace(/\n/g, '<br>');
  const pattern = new RegExp('#(' + names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g');
  let output = '';
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    output += escapeText(text.slice(offset, match.index)).replace(/\n/g, '<br>');
    const topic = topics.find(item => item.name === match[1]);
    output += `<button class="post-topic" data-topic="${Number(topic.id)}">#${escapeText(topic.name)}</button>`;
    offset = match.index + match[0].length;
  }
  return output + escapeText(text.slice(offset)).replace(/\n/g, '<br>');
}
function postCards(items) {
  if (!items.length) return '<div class="empty-state">这里还没有公开文章。</div>';
  return items.map(post => `<article class="directory-post"><div class="post-author"><button class="avatar avatar-apricot avatar-link" data-user="${Number(post.author_id)}" aria-label="查看用户主页">${escapeText(String(post.author_name || '用户').slice(0, 1))}</button><div><button class="author-link" data-user="${Number(post.author_id)}">${escapeText(post.author_name || '社区用户')}</button><span>${escapeText(post.created_at || '')}</span></div></div><button class="post-title-button" data-post="${Number(post.id)}">${escapeText(post.title)}</button><p>${escapeText(post.summary || '')}…</p><button class="post-topic" data-topic="${Number(post.primary_topic_id)}"># ${escapeText(topicName(post.primary_topic_id))}</button><button class="read-more" data-post="${Number(post.id)}">阅读全文 ↗</button></article>`).join('');
}
async function refreshData() {
  [topics, posts] = await Promise.all([api('/api/forum/topics'), api('/api/forum/posts')]);
  const chips = document.querySelector('.topic-chips');
  if (chips) chips.innerHTML = topics.slice(0, 6).map(topic => `<button data-topic="${Number(topic.id)}"># ${escapeText(topic.name)}</button>`).join('') || '<span class="muted-copy">暂无话题</span>';
  if (session) {
    try { follows = (await api('/api/forum/follows')).map(item => Number(item.topic_id ?? item)); } catch { follows = []; }
  } else follows = [];
}
async function render() {
  const [page = 'home', id] = location.hash.slice(1).split('/');
  const current = page || 'home';
  home.hidden = current !== 'home';
  dynamic.hidden = current === 'home';
  if (current === 'home') {
    $('post-list').innerHTML = postCards(posts);
    $('hot-topics').innerHTML = topicCards(topics.slice(0, 4));
    return;
  }
  const back = '<button class="back-button" data-page="home">← 返回首页</button>';
  if (current === 'topics' || current === 'follow') {
    if (current === 'follow' && !requireLogin()) return;
    const list = current === 'follow' ? topics.filter(topic => follows.includes(Number(topic.id))) : topics;
    dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">DISCOVER TOPICS</span><h1>${current === 'follow' ? '我的关注' : '话题广场'}</h1><p>发现感兴趣的讨论，找到同频的朋友。</p><button class="button button-dark" data-create>＋ 创建话题</button></div><div class="directory-list">${topicCards(list)}</div>`;
  } else if (current === 'topic') {
    const topic = topics.find(item => String(item.id) === id);
    if (!topic) { dynamic.innerHTML = `${back}<div class="empty-state">话题不存在或尚未通过审核。</div>`; return; }
    let topicPosts;
    try { topicPosts = await api(`/api/forum/topics/${encodeURIComponent(id)}/posts`); }
    catch (error) { dynamic.innerHTML = `${back}<div class="empty-state">${escapeText(error.message)}</div>`; return; }
    dynamic.innerHTML = `${back}<div class="topic-hero"><span class="topic-hero-hash">#</span><div><span class="eyebrow">TOPIC COMMUNITY</span><h1>${escapeText(topic.name)}</h1><p>${escapeText(topic.description)}</p><div class="topic-actions"><button class="button button-dark" data-follow="${Number(topic.id)}">${follows.includes(Number(topic.id)) ? '已关注' : '＋ 关注话题'}</button><button class="button button-light" data-share="${Number(topic.id)}">分享话题 ↗</button></div></div></div><div class="view-section-head"><h2>话题动态</h2><button class="small-link" data-compose>＋ 发布文章</button></div>${postCards(topicPosts)}`;
  } else if (current === 'post') {
    if (!session) {
      const post = posts.find(item => String(item.id) === id);
      dynamic.innerHTML = `${back}<article class="article-page"><h1>${escapeText(post?.title || '文章详情')}</h1><div class="article-text">${escapeText(post?.summary || '')}…</div><button class="button button-dark" data-open-login>登录后查看完整内容</button></article>`;
      return;
    }
    try {
      const post = await api(`/api/forum/posts/${encodeURIComponent(id)}`);
      dynamic.innerHTML = `${back}<article class="article-page"><h1>${escapeText(post.title)}</h1><div class="article-text">${renderBody(post.body)}</div><button class="post-topic" data-topic="${Number(post.primary_topic_id)}"># ${escapeText(topicName(post.primary_topic_id))}</button></article>`;
    } catch (error) { dynamic.innerHTML = `${back}<div class="empty-state">${escapeText(error.message)}</div>`; }
  } else if (current === 'compose') {
    if (!requireLogin()) return;
    dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">CREATE A POST</span><h1>发布文章</h1><p>记录此刻，也和大家分享你的故事。</p></div><form id="compose-form" class="editor-card"><label>文章标题<input name="title" maxlength="200" required></label><label>选择话题<select name="topicId" required>${topics.map(topic => `<option value="${Number(topic.id)}">${escapeText(topic.name)}</option>`).join('')}</select></label><label>文章正文<textarea name="body" rows="9" maxlength="50000" required placeholder="分享你的故事，可以输入 #话题"></textarea></label><div class="editor-actions"><button class="button button-dark" type="submit">发布文章</button></div><p id="form-message" role="status"></p></form>`;
  } else if (current === 'create') {
    if (!requireLogin()) return;
    dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">START A TOPIC</span><h1>创建话题</h1><p>话题提交后进入审核，通过后即可参与讨论。</p></div><form id="topic-form" class="editor-card"><label>话题名称<input name="name" maxlength="80" required></label><label>话题简介<textarea name="description" rows="4" maxlength="500" required></textarea></label><button class="button button-dark" type="submit">提交审核</button><p id="form-message" role="status"></p></form>`;
  } else if (current === 'profile') {
    if (!requireLogin()) return;
    try {
      const profile = await api('/api/profile');
      dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">MY COMMUNITY</span><h1>个人中心</h1><p>管理你的账户和社区内容。</p></div><div class="profile-card-demo"><span class="avatar avatar-apricot">${escapeText(profile.username.slice(0,1))}</span><div><strong>${escapeText(profile.username)}</strong></div><a class="button button-light" href="/profile.html">账号与头像</a><button class="button button-light" data-page="follow">我的关注</button><button class="button button-light" data-page="privacy">隐私设置</button></div>`;
    } catch (error) { dynamic.innerHTML = `${back}<div class="empty-state">${escapeText(error.message)}</div>`; }
  } else if (current === 'privacy') {
    if (!requireLogin()) return;
    try {
      const privacy = await api('/api/forum/privacy');
      dynamic.innerHTML = `<button class="back-button" data-page="profile">← 返回个人中心</button><div class="page-heading"><h1>隐私设置</h1><p>选择其他人访问主页时可以看到的内容。</p></div><form id="privacy-form" class="settings-card"><label class="privacy-setting"><span><strong>展示最近发布</strong><small>允许其他人查看你最近发布的文章</small></span><input type="checkbox" name="showPosts" role="switch" ${privacy.showPosts ? 'checked' : ''}></label><label class="privacy-setting"><span><strong>展示关注的话题</strong><small>允许其他人查看你关注的话题</small></span><input type="checkbox" name="showFollows" role="switch" ${privacy.showFollows ? 'checked' : ''}></label><button class="button button-dark" type="submit">保存设置</button><p id="form-message" role="status"></p></form>`;
    } catch (error) { dynamic.innerHTML = `${back}<div class="empty-state">${escapeText(error.message)}</div>`; }
  } else if (current === 'user') {
    try {
      const data = await api(`/api/forum/users/${encodeURIComponent(id)}`);
      dynamic.innerHTML = `${back}<div class="user-hero"><span class="user-hero-avatar">${escapeText(data.user.username.slice(0,1))}</span><div><span class="eyebrow">COMMUNITY MEMBER</span><h1>${escapeText(data.user.username)}</h1></div></div><div class="view-section-head"><h2>最近发布</h2></div>${data.showPosts ? postCards(data.posts) : '<div class="empty-state">该用户未公开最近发布的内容。</div>'}<div class="view-section-head"><h2>关注的话题</h2></div>${data.showFollows ? topicCards(data.topics) : '<div class="empty-state">该用户未公开关注的话题。</div>'}`;
    } catch (error) { dynamic.innerHTML = `${back}<div class="empty-state">${escapeText(error.message)}</div>`; }
  } else if (current === 'admin') location.href = '/admin.html';
  else route('home');
  window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', () => { render().catch(error => notice(error.message)); });
document.addEventListener('click', async event => {
  const button = event.target.closest('button, a');
  if (!button) return;
  if (button.matches('[data-page]')) { event.preventDefault(); route(button.dataset.page); }
  else if (button.matches('[data-create]')) route('create');
  else if (button.matches('[data-compose]')) route('compose');
  else if (button.matches('[data-topic]')) route('topic', button.dataset.topic);
  else if (button.matches('[data-post]')) route('post', button.dataset.post);
  else if (button.matches('[data-user]')) route('user', button.dataset.user);
  else if (button.matches('[data-login]')) { if (session) route('profile'); else { pendingRoute='#home'; openLogin(); } }
  else if (button.matches('[data-follow]')) {
    if (!requireLogin()) return;
    try { const id = Number(button.dataset.follow); await jsonPost(`/api/forum/topics/${id}/follow`, {follow: !follows.includes(id)}); await refreshData(); await render(); } catch (error) { notice(error.message); }
  } else if (button.matches('[data-share]')) {
    const url = new URL(location.href); url.hash = '#topic/' + button.dataset.share;
    try { await navigator.clipboard.writeText(url.href); notice('话题链接已复制'); } catch { notice('请复制地址栏链接'); route('topic', button.dataset.share); }
  } else if (button.matches('[data-all-topics]')) route('topics');
  else if (button.matches('[data-open-login]')) {
    if (session) {
      route('profile');
      return;
    }
    pendingRoute = location.hash || '#home';
    openLogin();
  }
  else if (button.matches('[data-register]')) {
    $('dialog-title').textContent = '注册账号';
    $('dialog-fields').innerHTML = '<form id="register-form"><label class="dialog-field">用户名<input name="username" required minlength="3" maxlength="64" autocomplete="username"></label><label class="dialog-field">密码（至少12位）<input name="password" type="password" required minlength="12" maxlength="256" autocomplete="new-password"></label><p id="login-error" role="alert"></p><button class="button button-dark" type="submit">注册</button><button class="button button-light" type="button" data-open-login>返回登录</button></form>';
  }
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (!['login-form', 'register-form', 'topic-form', 'compose-form', 'privacy-form'].includes(form.id)) return;
  event.preventDefault();
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  const values = new FormData(form);
  try {
    if (form.id === 'login-form') {
      const viewerSession = await jsonPost('/api/viewer/login', {username: values.get('username'), password: values.get('password')});
      session = true;
      syncSessionUi(viewerSession.username);
      $('dialog').close();
      await refreshData();
      if (pendingRoute) location.hash = pendingRoute;
      await render();
    } else if (form.id === 'register-form') {
      await jsonPost('/api/viewer/register', {username: values.get('username'), password: values.get('password')});
      openLogin(); $('login-error').textContent = '注册成功，请登录';
    } else if (form.id === 'privacy-form') {
      await jsonPost('/api/forum/privacy', {showPosts: values.has('showPosts'), showFollows: values.has('showFollows')});
      form.querySelector('#form-message').textContent = '隐私设置已保存';
    } else if (form.id === 'topic-form') {
      await jsonPost('/api/forum/topics', {name: values.get('name'), description: values.get('description')});
      notice('话题已提交，等待管理员审核'); route('topics');
    } else {
      const result = await jsonPost('/api/forum/posts', {
        topicId: Number(values.get('topicId')),
        title: values.get('title'),
        body: values.get('body')
      });
      notice(result.pending ? '文章包含风险内容，等待人工审核' : '文章发布成功');
      route('home');
    }
  } catch (error) { const target = form.querySelector('#login-error, #form-message'); if (target) target.textContent = error.message; else notice(error.message); }
  finally { button.disabled = false; }
});
$('close-dialog').addEventListener('click', () => $('dialog').close());
$('dialog-cancel').addEventListener('click', () => $('dialog').close());
$('dialog-confirm').hidden = true;
const carousel = [
  { title:'在这里，遇见有趣的故事。', kicker:'记录生活，分享灵感', description:'分享日常、发现话题，让每个想法都有回应。', action:'开始探索', target:'home' },
  { title:'每个好奇，都值得一个话题。', kicker:'发现你的兴趣', description:'找到同频的朋友，一起讨论喜欢的事情。', action:'浏览话题', target:'topics' },
  { title:'留一点时间，给值得记录的生活。', kicker:'分享此刻', description:'把生活中的小事，写给未来的自己。', action:'发布文章', target:'compose' }
];
let slideIndex = 0;
function showSlide() {
  const slide = carousel[slideIndex];
  $('slide-kicker').textContent = slide.kicker; $('slide-title').textContent = slide.title;
  $('slide-description').textContent = slide.description; $('slide-link').textContent = slide.action + ' ↗';
  $('carousel-dots').replaceChildren();
  carousel.forEach((item, index) => { const dot = document.createElement('button'); dot.type='button'; dot.className='carousel-dot'+(index===slideIndex?' active':''); dot.setAttribute('aria-label', `查看第 ${index+1} 张轮播`); dot.addEventListener('click',()=>{slideIndex=index;showSlide();}); $('carousel-dots').append(dot); });
}
$('slide-link').addEventListener('click', () => { if (carousel[slideIndex].target === 'home') $('feed').scrollIntoView(); else route(carousel[slideIndex].target); });
setInterval(() => { if (!document.hidden && !home.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.querySelector('.welcome').matches(':hover, :focus-within')) { slideIndex=(slideIndex+1)%carousel.length; showSlide(); } }, 6000);
document.querySelectorAll('.feed-tab').forEach(tab => tab.addEventListener('click', () => { if (tab.dataset.filter === 'follow') route('follow'); else { document.querySelectorAll('.feed-tab').forEach(item => { item.classList.toggle('active', item === tab); item.setAttribute('aria-selected', String(item === tab)); }); $('post-list').innerHTML = postCards(posts); } }));
(async () => {
  showSlide();
  try {
    const viewerSession = await api('/api/viewer/session');
    session = Boolean(viewerSession.authenticated);
    syncSessionUi(viewerSession.username);
    await refreshData();
    await render();
  }
  catch (error) { $('post-list').innerHTML = `<div class="empty-state">${escapeText(error.message)}</div>`; }
})();
