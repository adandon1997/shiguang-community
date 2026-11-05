'use strict';

const elements = {
  categories: document.getElementById('categories'),
  connection: document.getElementById('connection'),
  fileList: document.getElementById('file-list'),
  refresh: document.getElementById('refresh'),
  search: document.getElementById('search'),
  searchForm: document.getElementById('search-form'),
  selectedTitle: document.getElementById('selected-title'),
  summary: document.getElementById('results-summary'),
  login: document.getElementById('viewer-login'),
  loginForm: document.getElementById('viewer-login-form'),
  loginButton: document.getElementById('viewer-login-button'),
  loginError: document.getElementById('viewer-login-error'),
  viewerPassword: document.getElementById('viewer-password'),
  viewerContent: document.getElementById('viewer-content'),
  viewerFooter: document.getElementById('viewer-footer'),
  logout: document.getElementById('logout')
};
let categories = [];
let files = [];
let currentCategory = '';
let searchTerm = '';
let loadVersion = 0;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function formatSize(bytes) {
  if (!Number.isFinite(Number(bytes))) return '—';
  const size = Number(bytes);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function renderCategories() {
  elements.categories.replaceChildren();
  const all = [{ code: '', name: '全部' }, ...categories];
  for (const category of all) {
    const button = element('button', `category${category.code === currentCategory ? ' active' : ''}`, category.name);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(category.code === currentCategory));
    button.addEventListener('click', () => {
      currentCategory = category.code;
      renderCategories();
      renderFiles();
    });
    elements.categories.append(button);
  }
}

function renderFiles() {
  const names = new Map(categories.map(category => [category.code, category.name]));
  const visible = files.filter(file => (!currentCategory || file.category === currentCategory)
    && file.name.toLocaleLowerCase().includes(searchTerm));
  elements.selectedTitle.textContent = currentCategory ? (names.get(currentCategory) || '当前目录') : '全部资源';
  elements.summary.textContent = searchTerm ? `找到 ${visible.length} 个匹配文件` : `共 ${visible.length} 个文件`;
  elements.fileList.replaceChildren();
  if (!visible.length) {
    elements.fileList.append(element('div', 'placeholder', searchTerm ? '没有找到匹配的资源，请尝试其他关键词。' : '这个目录还没有资源。'));
    return;
  }
  for (const file of visible) {
    const row = element('div', 'file-row');
    const main = element('div', 'file-main');
    const extension = (file.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 5);
    const icon = element('span', 'file-icon', extension);
    if (/\.(jpe?g|png|gif|webp)$/i.test(file.name)) {
      const image = document.createElement('img');
      image.className = 'file-thumbnail';
      image.alt = '';
      image.loading = 'lazy';
      image.onerror = () => image.remove();
      image.src = file.downloadUrl + '/thumbnail';
      icon.append(image);
    }
    main.append(icon, element('span', 'file-name', file.name));
    const category = element('span', 'file-meta category-name', names.get(file.category) || '—');
    const size = element('span', 'file-meta file-size', formatSize(file.size));
    const date = new Date(file.uploadedAt);
    const uploaded = element('span', 'file-meta file-date', Number.isNaN(date.valueOf()) ? '—' : date.toLocaleDateString('zh-CN'));
    const link = element('a', 'download', '下载 ↓');
    try {
      const url = new URL(file.downloadUrl, location.origin);
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/files/')) throw new Error('无效下载地址');
      link.href = url.pathname + url.search;
      link.setAttribute('download', '');
      link.setAttribute('aria-label', `下载 ${file.name}`);
      row.append(main, category, size, uploaded, link);
    } catch {
      row.append(main, category, size, uploaded, element('span', 'file-meta', '不可下载'));
    }
    elements.fileList.append(row);
  }
}

async function getJSON(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (response.status === 401) { showLogin(); throw new Error('登录已失效'); }
  if (!response.ok) throw new Error(`服务返回 ${response.status}`);
  return response.json();
}

async function loadResources() {
  const version = ++loadVersion;
  elements.connection.classList.remove('online');
  elements.connection.lastChild.textContent = '正在连接';
  elements.fileList.replaceChildren(element('div', 'placeholder', '正在加载资源…'));
  try {
    const nextCategories = await getJSON('/api/categories');
    const lists = await Promise.all(nextCategories.map(category => getJSON(`/api/files?category=${encodeURIComponent(category.code)}`)));
    if (version !== loadVersion) return;
    categories = nextCategories;
    files = lists.flat().sort((left, right) => String(right.uploadedAt).localeCompare(String(left.uploadedAt)));
    if (currentCategory && !categories.some(category => category.code === currentCategory)) currentCategory = '';
    elements.connection.classList.add('online');
    elements.connection.lastChild.textContent = '服务连接正常';
    renderCategories();
    renderFiles();
  } catch (error) {
    if (version !== loadVersion) return;
    elements.connection.lastChild.textContent = '连接失败';
    elements.summary.textContent = '暂时无法获取资源';
    elements.fileList.replaceChildren(element('div', 'placeholder', '资源加载失败，请检查服务后点击刷新。'));
  }
}

elements.searchForm.addEventListener('submit', event => {
  event.preventDefault();
  searchTerm = elements.search.value.trim().toLocaleLowerCase();
  renderFiles();
  document.getElementById('resources').scrollIntoView({ behavior: 'smooth' });
});
elements.search.addEventListener('input', () => {
  searchTerm = elements.search.value.trim().toLocaleLowerCase();
  renderFiles();
});
function showLogin() {
  elements.login.hidden = false;
  elements.viewerContent.hidden = true;
  elements.viewerFooter.hidden = true;
  elements.logout.hidden = true;
  document.getElementById('account-link').hidden = true;
  files = [];
  categories = [];
}

function showResources() {
  loadHeaderAvatar();
  elements.login.hidden = true;
  elements.viewerContent.hidden = false;
  elements.viewerFooter.hidden = false;
  elements.logout.hidden = false;
  document.getElementById('account-link').hidden = false;
  loadResources();
}

elements.loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  elements.loginButton.disabled = true;
  elements.loginError.textContent = '';
  try {
    const response = await fetch('/api/viewer/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: document.getElementById('viewer-username').value, password: elements.viewerPassword.value })
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || data.error || '登录失败，请检查密码');
    }
    elements.viewerPassword.value = '';
    showResources();
  } catch (error) {
    elements.loginError.textContent = error.message || '登录失败，请重试';
  } finally {
    elements.loginButton.disabled = false;
  }
});

elements.logout.addEventListener('click', async () => {
  try {
    const response = await fetch('/api/viewer/logout', { method: 'POST' });
    if (!response.ok) throw new Error('退出失败，请重试');
    showLogin();
  } catch (error) {
    elements.connection.lastChild.textContent = error.message;
  }
});

elements.refresh.addEventListener('click', loadResources);
(async () => {
  try {
    const response = await fetch('/api/viewer/session');
    if (!response.ok) throw new Error('获取会话失败');
    const session = await response.json();
    if (session.authenticated) showResources();
    else showLogin();
  } catch {
    showLogin();
    elements.loginError.textContent = '连接服务失败，请稍后重试。';
  }
})();

const registerForm = document.getElementById('register-form');
document.getElementById('show-register').addEventListener('click', () => {
  registerForm.hidden = !registerForm.hidden;
});
registerForm.addEventListener('submit', async event => {
  event.preventDefault();
  const username = document.getElementById('register-username').value.trim();
  const password = document.getElementById('register-password').value;
  const message = document.getElementById('register-message');
  if (password !== document.getElementById('register-confirm').value) {
    message.textContent = '两次输入的密码不一致';
    return;
  }
  const button = registerForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const response = await fetch('/api/viewer/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || '注册失败');
    registerForm.reset();
    registerForm.hidden = true;
    document.getElementById('viewer-username').value = username;
    elements.loginError.textContent = '注册成功，请登录。';
  } catch (error) {
    message.textContent = error.message || '注册失败，请稍后重试';
  } finally {
    button.disabled = false;
  }
});


function loadHeaderAvatar() {
  const avatar = document.getElementById('header-avatar');
  const fallback = document.getElementById('header-avatar-fallback');
  avatar.onload = () => { avatar.hidden = false; fallback.hidden = true; };
  avatar.onerror = () => { avatar.hidden = true; fallback.hidden = false; };
  avatar.src = '/api/profile/avatar?v=' + Date.now();
}
