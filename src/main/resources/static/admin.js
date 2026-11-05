'use strict';

const $ = id => document.getElementById(id);
const VIEW_TITLES = {
  'dashboard-view': '工作台',
  'reviews-view': '内容审核',
  'users-view': '用户管理',
  'resources-view': '资源管理'
};
let categories = [];
let selected = null;
let pendingFiles = [];
let busy = false;
let listVersion = 0;
let currentUsername = '';
let currentView = 'dashboard-view';
let userListVersion = 0;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function message(id, text, success = false) {
  $(id).textContent = text;
  $(id).className = success ? 'message success' : 'message';
}

async function readJson(response) {
  if (response.ok) return response.status === 204 ? null : response.json();
  let text = `请求失败（${response.status}）`;
  try {
    const result = await response.json();
    text = result.message || result.error || text;
  } catch (_) {}
  if (response.status === 401) showLogin();
  throw new Error(text);
}

function showLogin() {
  currentUsername = '';
  $('startup-message').hidden = true;
  $('dashboard').hidden = true;
  $('logout').hidden = true;
  $('login-view').hidden = false;
  $('password').value = '';
}

async function showDashboard(session = null) {
  if (session?.username) currentUsername = session.username;
  $('startup-message').hidden = true;
  $('login-view').hidden = true;
  $('dashboard').hidden = false;
  $('logout').hidden = false;
  const hashView = location.hash.slice(1);
  const initialView = VIEW_TITLES[hashView] ? hashView : currentView;
  switchView(initialView, false);
  await loadCategories();
}

function switchView(viewId, updateHash = true) {
  if (!VIEW_TITLES[viewId]) return;
  currentView = viewId;
  for (const view of document.querySelectorAll('.admin-view')) {
    view.hidden = view.id !== viewId;
  }
  for (const item of document.querySelectorAll('.nav-item')) {
    const active = item.dataset.view === viewId;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  $('view-title').textContent = VIEW_TITLES[viewId];
  if (updateHash) history.replaceState(null, '', `#${viewId}`);
  if (viewId === 'dashboard-view') {
    loadUsers().catch(() => message('user-message', '用户列表加载失败'));
    loadForumReviews().catch(() => message('forum-message', '论坛审核列表加载失败'));
  } else if (viewId === 'users-view') {
    loadUsers().catch(error => message('user-message', error.message));
  } else if (viewId === 'reviews-view') {
    loadForumReviews().catch(error => message('forum-message', error.message));
  }
}

function formatSize(bytes) {
  const size = Number(bytes);
  if (size < 1024) return `${size} B`;
  if (size < 1048576) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1048576).toFixed(1)} MB`;
}

function renderCategories() {
  $('directory-count').textContent = categories.length;
  $('directories').replaceChildren();
  for (const category of categories) {
    const button = element('button', `directory${selected?.code === category.code ? ' active' : ''}`);
    button.type = 'button';
    button.disabled = busy;
    button.setAttribute('aria-pressed', String(selected?.code === category.code));
    button.append(element('span', '', `▧  ${category.name}`), element('span', '', '→'));
    button.addEventListener('click', () => selectCategory(category));
    $('directories').append(button);
  }
}

async function loadCategories() {
  try {
    categories = await readJson(await fetch('/api/categories'));
    const match = categories.find(category => category.code === selected?.code);
    await selectCategory(match || categories[0] || null);
  } catch (error) {
    message('directory-message', error.message);
  }
}

async function selectCategory(category) {
  selected = category;
  pendingFiles = [];
  $('files').value = '';
  $('selected-name').textContent = category?.name || '请选择目录';
  $('upload-hint').textContent = category ? `支持 ${category.extensions.join('、')}，单个文件不超过 ${formatSize(category.maxBytes)}` : '请先选择目录';
  $('files').accept = category ? category.extensions.map(extension => `.${extension}`).join(',') : '';
  $('file-description').textContent = category ? `正在查看「${category.name}」` : '请选择目录';
  message('upload-message', '');
  renderCategories();
  renderSelectedFiles();
  await loadFiles();
}

function renderSelectedFiles() {
  $('selection').hidden = pendingFiles.length === 0;
  $('selected-count').textContent = `待上传 ${pendingFiles.length} 个文件`;
  $('selected-files').replaceChildren();
  for (const file of pendingFiles) $('selected-files').append(element('li', '', `${file.name} · ${formatSize(file.size)}`));
  $('upload-button').disabled = busy || !selected || pendingFiles.length === 0;
}

function setFiles(files) {
  if (!selected || busy) return;
  const next = Array.from(files);
  const invalid = next.find(file => {
    const extension = file.name.split('.').pop().toLowerCase();
    return !selected.extensions.some(value => value.toLowerCase() === extension) || file.size === 0 || file.size > selected.maxBytes;
  });
  if (invalid) {
    message('upload-message', `“${invalid.name}”的格式或大小不符合所选目录要求。`);
    return;
  }
  if (next.reduce((sum, file) => sum + file.size, 0) > 200 * 1024 * 1024) {
    message('upload-message', '一次上传的文件总大小不能超过 200 MB。');
    return;
  }
  pendingFiles = next;
  message('upload-message', '');
  renderSelectedFiles();
}

async function loadFiles() {
  const current = selected;
  const version = ++listVersion;
  $('file-list').replaceChildren();
  if (!current) return;
  try {
    const files = await readJson(await fetch(`/api/files?category=${encodeURIComponent(current.code)}`));
    if (version !== listVersion) return;
    $('file-count').textContent = files.length;
    if (!files.length) $('file-list').append(element('div', 'empty', '这个目录还没有文件'));
    for (const file of files) {
      const row = element('div', 'file-row');
      const info = element('div', 'file-info');
      info.append(element('span', 'file-name', file.name), element('span', 'file-meta', `${formatSize(file.size)} · ${new Date(file.uploadedAt).toLocaleString('zh-CN')}`));
      const download = element('a', 'file-download', '下载');
      const url = new URL(file.downloadUrl, location.origin);
      if (url.origin === location.origin && url.pathname.startsWith('/api/files/')) {
        download.href = url.href;
        download.setAttribute('download', '');
      }
      const remove = element('button', 'delete-button', '删除');
      remove.type = 'button';
      remove.addEventListener('click', () => deleteFile(current.code, file));
      const icon = element('span', 'file-icon', 'FILE');
      if (/\.(jpe?g|png|gif|webp)$/i.test(file.name)) {
        const image = document.createElement('img');
        image.className = 'file-thumbnail';
        image.alt = '';
        image.loading = 'lazy';
        image.onerror = () => image.remove();
        image.src = file.downloadUrl + '/thumbnail';
        icon.append(image);
      }
      row.append(icon, info, download, remove);
      $('file-list').append(row);
    }
  } catch (error) {
    if (version === listVersion) $('file-list').append(element('div', 'empty', error.message));
  }
}

async function deleteFile(category, file) {
  if (!window.confirm(`确定删除文件“${file.name}”吗？删除后无法在页面中恢复。`)) return;
  try {
    await readJson(await fetch(`/api/files/${encodeURIComponent(category)}/${encodeURIComponent(file.id)}`, { method: 'DELETE' }));
    message('upload-message', '文件已删除。', true);
    await loadFiles();
  } catch (error) {
    message('upload-message', error.message);
  }
}

$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    await readJson(await fetch('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('admin-username').value, password: $('password').value })
    }));
    $('password').value = '';
    message('login-message', '');
    const session = await readJson(await fetch('/api/admin/session'));
    await showDashboard(session);
  } catch (error) {
    message('login-message', error.message);
  } finally {
    button.disabled = false;
  }
});

$('logout').addEventListener('click', async () => {
  try {
    await readJson(await fetch('/api/admin/logout', { method: 'POST' }));
    selected = null;
    categories = [];
    currentView = 'dashboard-view';
    history.replaceState(null, '', location.pathname);
    showLogin();
  } catch (error) {
    message('upload-message', error.message);
  }
});

$('directory-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('directory-name').value.trim();
  if (!name || name.length > 80 || name === '.' || name === '..' || /[/\\\x00-\x1f\x7f-\x9f]/.test(name)) {
    message('directory-message', '请输入有效目录名称，不能包含斜杠或控制字符。');
    return;
  }
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    const category = await readJson(await fetch('/api/categories', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name })
    }));
    categories.push(category);
    $('directory-name').value = '';
    message('directory-message', '目录已创建。', true);
    await selectCategory(category);
  } catch (error) {
    message('directory-message', error.message);
  } finally {
    button.disabled = false;
  }
});

$('files').addEventListener('change', event => setFiles(event.target.files));
$('clear-files').addEventListener('click', () => { pendingFiles = []; $('files').value = ''; renderSelectedFiles(); });
for (const type of ['dragenter', 'dragover']) $('drop-zone').addEventListener(type, event => { event.preventDefault(); $('drop-zone').classList.add('dragging'); });
for (const type of ['dragleave', 'drop']) $('drop-zone').addEventListener(type, event => { event.preventDefault(); $('drop-zone').classList.remove('dragging'); });
$('drop-zone').addEventListener('drop', event => setFiles(event.dataTransfer.files));
$('refresh').addEventListener('click', loadFiles);
$('upload-button').addEventListener('click', () => {
  if (!selected || !pendingFiles.length || busy) return;
  const data = new FormData();
  data.append('category', selected.code);
  for (const file of pendingFiles) data.append('files', file);
  const request = new XMLHttpRequest();
  busy = true;
  renderCategories();
  renderSelectedFiles();
  $('progress').hidden = false;
  $('progress-value').textContent = '0%';
  $('progress-bar').style.width = '0%';
  message('upload-message', '');
  request.upload.onprogress = event => {
    if (event.lengthComputable) {
      const percent = Math.round(event.loaded / event.total * 100);
      $('progress-value').textContent = `${percent}%`;
      $('progress-bar').style.width = `${percent}%`;
    }
  };
  request.onload = async () => {
    if (request.status >= 200 && request.status < 300) {
      pendingFiles = [];
      $('files').value = '';
      message('upload-message', '上传完成。', true);
      await loadFiles();
    } else {
      let text = `上传失败（${request.status}）`;
      try { const result = JSON.parse(request.responseText); text = result.message || result.error || text; } catch (_) {}
      if (request.status === 401) showLogin();
      message('upload-message', text);
    }
  };
  request.onerror = () => message('upload-message', '上传失败，请检查网络连接。');
  request.onloadend = () => { busy = false; renderCategories(); renderSelectedFiles(); };
  request.open('POST', '/api/files');
  request.send(data);
});

(async () => {
  try {
    const session = await readJson(await fetch('/api/admin/session'));
    if (session?.authenticated) await showDashboard(session);
    else showLogin();
  } catch (_) {
    $('startup-message').textContent = '无法连接管理服务，请检查应用是否启动。';
  }
})();

function roleLabel(role) {
  return role === 'admin' ? '后台客户' : '前台客户';
}

function isUserEnabled(user) {
  return user.enabled === true || user.enabled === 1 || user.enabled === '1';
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('zh-CN', { hour12: false });
}

async function loadUsers() {
  const version = ++userListVersion;
  const users = await readJson(await fetch('/api/admin/users'));
  if (version !== userListVersion) {
    return;
  }
  const list = $('user-list');
  list.replaceChildren();
  $('user-count').textContent = users.length;
  $('total-user-count').textContent = users.length;
  if (!users.length) {
    list.append(element('div', 'empty', '暂无客户账号'));
    return;
  }

  const table = element('table', 'user-table');
  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const title of ['客户账号', '客户类型', '状态', '创建时间', '操作']) {
    headRow.append(element('th', '', title));
  }
  head.append(headRow);
  const body = document.createElement('tbody');

  for (const user of users) {
    const enabled = isUserEnabled(user);
    const row = document.createElement('tr');
    const username = element('td', '', user.username);
    if (user.username === currentUsername) {
      username.append(element('span', 'user-status enabled', ' 当前账号'));
    }
    const role = element('td');
    role.append(element('span', `user-role ${user.role === 'admin' ? 'admin' : 'viewer'}`, roleLabel(user.role)));
    const status = element('td');
    status.append(element('span', `user-status ${enabled ? 'enabled' : 'disabled'}`, enabled ? '已启用' : '已禁用'));
    const created = element('td', '', formatDateTime(user.created_at));
    const action = element('td');
    const toggle = element(
      'button',
      `user-action ${enabled ? 'disable' : 'enable'}`,
      enabled ? '禁用' : '启用'
    );
    toggle.type = 'button';
    toggle.disabled = enabled && user.username === currentUsername;
    if (toggle.disabled) toggle.title = '不能禁用当前登录账号';
    toggle.addEventListener('click', () => setUserEnabled(user, !enabled));
    action.append(toggle);
    row.append(username, role, status, created, action);
    body.append(row);
  }

  table.append(head, body);
  list.append(table);
}

async function setUserEnabled(user, enabled) {
  if (!enabled && !window.confirm(`确定禁用客户“${user.username}”吗？禁用后该账号将立即无法继续使用。`)) {
    return;
  }
  try {
    await readJson(await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/enabled`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled })
    }));
    message('user-message', enabled ? '客户已启用。' : '客户已禁用。', true);
    await loadUsers();
  } catch (error) {
    message('user-message', error.message);
  }
}

$('user-form').addEventListener('submit', async event => {
  event.preventDefault();
  const role = $('new-role').value;
  try {
    await readJson(await fetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('new-username').value,
        password: $('new-password').value,
        role
      })
    }));
    $('new-password').value = '';
    $('new-username').value = '';
    message('user-message', `${roleLabel(role)}已创建。`, true);
    await loadUsers();
  } catch (error) {
    message('user-message', error.message);
  }
});
$('user-refresh').addEventListener('click', () => loadUsers().catch(error => message('user-message', error.message)));

async function loadForumReviews() {
  const [topics, posts] = await Promise.all([
    readJson(await fetch('/api/admin/forum/topics/pending')),
    readJson(await fetch('/api/admin/forum/posts/pending'))
  ]);
  renderReviews('pending-topics', topics, 'topics');
  renderReviews('pending-posts', posts, 'posts');
  $('pending-topic-count').textContent = topics.length;
  $('pending-post-count').textContent = posts.length;
  $('topic-review-count').textContent = topics.length;
  $('post-review-count').textContent = posts.length;
  const pendingTotal = topics.length + posts.length;
  $('review-badge').textContent = pendingTotal;
  $('review-badge').hidden = pendingTotal === 0;
}
function renderReviews(target, items, type) {
  const container = $(target);
  container.replaceChildren();
  if (!items.length) { container.append(element('div', 'empty', '暂无待审核内容')); return; }
  for (const item of items) {
    const row = element('article', 'forum-review');
    const content = element('div', 'forum-review-content');
    content.append(element('strong', '', type === 'topics' ? item.name : item.title));
    content.append(element('p', 'muted', type === 'topics' ? item.description : item.body));
    const approve = element('button', 'outline small', '通过');
    approve.type = 'button';
    approve.addEventListener('click', () => reviewForum(type, item.id, true));
    const reject = element('button', 'outline small', '驳回');
    reject.type = 'button';
    reject.addEventListener('click', () => reviewForum(type, item.id, false));
    row.append(content, approve, reject);
    container.append(row);
  }
}
async function reviewForum(type, id, approved) {
  const reason = approved ? '' : window.prompt('请输入驳回原因');
  if (!approved && !reason?.trim()) return;
  try {
    await readJson(await fetch(`/api/admin/forum/${type}/${encodeURIComponent(id)}/review`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({approved, reason})
    }));
    message('forum-message', '审核已完成。', true);
    await loadForumReviews();
  } catch (error) { message('forum-message', error.message); }
}
$('forum-refresh').addEventListener('click', () => loadForumReviews().catch(error => message('forum-message', error.message)));

for (const item of document.querySelectorAll('.nav-item')) {
  item.addEventListener('click', () => switchView(item.dataset.view));
}
for (const item of document.querySelectorAll('[data-open-view]')) {
  item.addEventListener('click', () => switchView(item.dataset.openView));
}
window.addEventListener('hashchange', () => {
  const viewId = location.hash.slice(1);
  if (VIEW_TITLES[viewId]) switchView(viewId, false);
});
