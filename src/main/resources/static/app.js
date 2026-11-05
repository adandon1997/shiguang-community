'use strict';

const elements = {
  categories: document.getElementById('categories'),
  createDirectoryForm: document.getElementById('create-directory-form'),
  directoryName: document.getElementById('directory-name'),
  createDirectoryButton: document.getElementById('create-directory-button'),
  directoryFeedback: document.getElementById('directory-feedback'),
  connectionStatus: document.getElementById('connection-status'),
  selectedLabel: document.getElementById('selected-label'),
  dropZone: document.getElementById('drop-zone'),
  fileInput: document.getElementById('file-input'),
  uploadHint: document.getElementById('upload-hint'),
  selectedFiles: document.getElementById('selected-files'),
  selectedCount: document.getElementById('selected-count'),
  queue: document.getElementById('queue'),
  clearFiles: document.getElementById('clear-files'),
  uploadButton: document.getElementById('upload-button'),
  progressWrap: document.getElementById('progress-wrap'),
  progressLabel: document.getElementById('progress-label'),
  progressNumber: document.getElementById('progress-number'),
  progressBar: document.getElementById('progress-bar'),
  feedback: document.getElementById('feedback'),
  fileCount: document.getElementById('file-count'),
  fileList: document.getElementById('file-list'),
  libraryDescription: document.getElementById('library-description'),
  refreshButton: document.getElementById('refresh-button')
};

const icons = { images: '▧', documents: '▤', videos: '▷' };
const labels = { images: '图片素材', documents: '文档资料', videos: '视频文件' };
const totalLimit = 200 * 1024 * 1024;
let categories = [];
let selectedCategory = null;
let queuedFiles = [];
let uploading = false;
let creatingDirectory = false;
let listRequest = 0;

function formatSize(size) {
  if (!Number.isFinite(Number(size))) return '—';
  const value = Number(size);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function createElement(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function showFeedback(message, type = '') {
  elements.feedback.textContent = message;
  elements.feedback.className = `feedback ${type}`;
}

async function readResponse(response) {
  if (response.ok) return response.json();
  let message = `请求失败（${response.status}）`;
  try {
    const data = await response.json();
    message = data.message || data.error || message;
  } catch (_) {
    // Some server errors do not have a JSON body.
  }
  throw new Error(message);
}

function renderCategories() {
  elements.categories.replaceChildren();
  for (const category of categories) {
    const button = createElement('button', 'category');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(category.code === selectedCategory?.code));
    if (category.code === selectedCategory?.code) button.classList.add('active');
    const icon = createElement('span', 'category-icon', icons[category.code] || '▦');
    const content = createElement('span', 'category-copy');
    content.append(
      createElement('span', 'category-name', category.name),
      createElement('span', 'category-desc', labels[category.code] || '资源文件')
    );
    button.append(icon, content, createElement('span', 'category-check', '●'));
    button.addEventListener('click', () => selectCategory(category));
    button.disabled = uploading || creatingDirectory;
    elements.categories.append(button);
  }
}

async function createDirectory(event) {
  event.preventDefault();
  if (uploading || creatingDirectory) return;

  const name = elements.directoryName.value.trim();
  if (!name || name.length > 80 || name === '.' || name === '..' || /[/\\\x00-\x1f\x7f-\x9f]/.test(name)) {
    elements.directoryFeedback.textContent = '请输入有效目录名称，不能包含斜杠或控制字符。';
    elements.directoryFeedback.className = 'directory-feedback error';
    return;
  }

  creatingDirectory = true;
  elements.createDirectoryButton.disabled = true;
  elements.directoryName.disabled = true;
  elements.directoryFeedback.textContent = '正在创建目录…';
  elements.directoryFeedback.className = 'directory-feedback';
  renderCategories();
  try {
    const response = await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const category = await readResponse(response);
    categories.push(category);
    elements.directoryName.value = '';
    elements.directoryFeedback.textContent = `目录“${category.name}”已创建。`;
    elements.directoryFeedback.className = 'directory-feedback success';
    selectCategory(category);
  } catch (error) {
    elements.directoryFeedback.textContent = `创建失败：${error.message}`;
    elements.directoryFeedback.className = 'directory-feedback error';
  } finally {
    creatingDirectory = false;
    elements.createDirectoryButton.disabled = uploading;
    elements.directoryName.disabled = false;
    renderCategories();
  }
}

function selectCategory(category) {
  selectedCategory = category;
  queuedFiles = [];
  elements.fileInput.value = '';
  elements.fileInput.accept = category.extensions.map(extension => `.${extension}`).join(',');
  elements.selectedLabel.textContent = category.name;
  elements.uploadHint.textContent = `支持 ${category.extensions.map(extension => extension.toUpperCase()).join('、')} · 单个文件不超过 ${formatSize(category.maxBytes)}`;
  elements.libraryDescription.textContent = `正在查看「${category.name}」目录下的文件。`;
  showFeedback('');
  renderCategories();
  renderQueue();
  loadFiles();
}

function renderQueue() {
  elements.selectedFiles.hidden = queuedFiles.length === 0;
  elements.selectedCount.textContent = `(${queuedFiles.length})`;
  elements.queue.replaceChildren();
  for (const file of queuedFiles) {
    const row = document.createElement('li');
    row.append(createElement('span', '', file.name), createElement('span', '', formatSize(file.size)));
    elements.queue.append(row);
  }
  elements.uploadButton.disabled = !selectedCategory || queuedFiles.length === 0 || uploading;
  elements.clearFiles.disabled = uploading;
}

function chooseFiles(files) {
  if (!selectedCategory || uploading) return;
  const incoming = Array.from(files);
  if (!incoming.length) return;
  const allowed = new Set(selectedCategory.extensions.map(extension => extension.toLowerCase()));
  for (const file of incoming) {
    const dot = file.name.lastIndexOf('.');
    const extension = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : '';
    if (!allowed.has(extension)) {
      showFeedback(`“${file.name}”的格式不属于当前目录，请重新选择。`, 'error');
      return;
    }
    if (file.size > selectedCategory.maxBytes) {
      showFeedback(`“${file.name}”超过单个文件 ${formatSize(selectedCategory.maxBytes)} 的限制。`, 'error');
      return;
    }
  }
  if (incoming.reduce((sum, file) => sum + file.size, 0) >= totalLimit) {
    showFeedback('一次上传的文件总大小需小于 200 MB。', 'error');
    return;
  }
  queuedFiles = incoming;
  showFeedback('');
  renderQueue();
}

function renderEmpty(message = '这个目录还没有文件') {
  const empty = createElement('div', 'empty');
  empty.append(
    createElement('div', 'empty-icon', '▤'),
    createElement('strong', '', message),
    createElement('p', '', '上传后，文件会出现在这里')
  );
  elements.fileList.replaceChildren(empty);
}

async function loadFiles() {
  if (!selectedCategory) return;
  const requestId = ++listRequest;
  const category = selectedCategory;
  try {
    const response = await fetch(`/api/files?category=${encodeURIComponent(category.code)}`);
    const files = await readResponse(response);
    if (requestId !== listRequest) return;
    elements.fileCount.textContent = String(files.length);
    elements.fileList.replaceChildren();
    if (!files.length) {
      renderEmpty();
      return;
    }
    for (const file of files) {
      const row = createElement('div', 'file-row');
      const details = createElement('div', 'file-details');
      const date = file.uploadedAt ? new Date(file.uploadedAt) : null;
      const dateText = date && !Number.isNaN(date.getTime()) ? date.toLocaleString('zh-CN') : '—';
      details.append(createElement('div', 'file-name', file.name), createElement('div', 'file-meta', `${formatSize(file.size)} · ${dateText}`));
      const link = createElement('a', 'download', '下载 ↓');
      const url = new URL(file.downloadUrl, location.origin);
      if (url.origin === location.origin && ['http:', 'https:'].includes(url.protocol)) {
        link.href = url.href;
        link.download = '';
        row.append(createElement('span', 'file-icon', icons[category.code] || '▤'), details, link);
      } else {
        row.append(createElement('span', 'file-icon', '▤'), details);
      }
      elements.fileList.append(row);
    }
  } catch (error) {
    if (requestId !== listRequest) return;
    elements.fileCount.textContent = '—';
    const message = createElement('div', 'empty', `读取文件失败：${error.message}`);
    elements.fileList.replaceChildren(message);
  }
}

function upload() {
  if (!selectedCategory || !queuedFiles.length || uploading) return;
  const category = selectedCategory;
  const files = queuedFiles.slice();
  const form = new FormData();
  form.append('category', category.code);
  for (const file of files) form.append('files', file);
  uploading = true;
  elements.createDirectoryButton.disabled = true;
  elements.directoryName.disabled = true;
  renderCategories();
  renderQueue();
  showFeedback('');
  elements.progressWrap.hidden = false;
  elements.progressBar.style.width = '0%';
  elements.progressNumber.textContent = '0%';
  elements.progressLabel.textContent = '正在上传';
  const request = new XMLHttpRequest();
  request.open('POST', '/api/files');
  request.upload.addEventListener('progress', event => {
    if (!event.lengthComputable) return;
    const percent = Math.round(event.loaded / event.total * 100);
    elements.progressBar.style.width = `${percent}%`;
    elements.progressNumber.textContent = `${percent}%`;
    elements.progressLabel.textContent = percent === 100 ? '正在保存文件' : '正在上传';
  });
  request.addEventListener('load', () => {
    if (request.status >= 200 && request.status < 300) {
      queuedFiles = [];
      elements.fileInput.value = '';
      showFeedback(`已成功上传 ${files.length} 个文件。`, 'success');
      elements.progressLabel.textContent = '上传完成';
      loadFiles();
    } else {
      let message = `上传失败（${request.status}）`;
      try {
        const body = JSON.parse(request.responseText);
        message = body.message || body.error || message;
      } catch (_) {
        // Keep the status-based message if the response is not JSON.
      }
      showFeedback(message, 'error');
      elements.progressLabel.textContent = '上传未完成';
    }
    uploading = false;
    elements.createDirectoryButton.disabled = false;
    elements.directoryName.disabled = false;
    renderCategories();
    renderQueue();
  });
  request.addEventListener('error', () => {
    uploading = false;
    elements.createDirectoryButton.disabled = false;
    elements.directoryName.disabled = false;
    elements.progressLabel.textContent = '上传未完成';
    showFeedback('无法连接服务，请检查网络或服务状态。', 'error');
    renderCategories();
    renderQueue();
  });
  request.send(form);
}

async function initialize() {
  try {
    categories = await readResponse(await fetch('/api/categories'));
    elements.connectionStatus.textContent = '服务已连接';
    if (categories.length) selectCategory(categories[0]);
    else elements.categories.textContent = '暂无可用目录，请先创建';
  } catch (error) {
    elements.connectionStatus.textContent = '服务连接失败';
    elements.categories.textContent = `目录加载失败：${error.message}`;
  }
}

elements.dropZone.addEventListener('click', () => {
  if (selectedCategory && !uploading) elements.fileInput.click();
});
elements.dropZone.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (selectedCategory && !uploading) elements.fileInput.click();
  }
});
elements.dropZone.addEventListener('dragover', event => {
  event.preventDefault();
  if (!uploading) elements.dropZone.classList.add('dragging');
});
elements.dropZone.addEventListener('dragleave', () => elements.dropZone.classList.remove('dragging'));
elements.dropZone.addEventListener('drop', event => {
  event.preventDefault();
  elements.dropZone.classList.remove('dragging');
  chooseFiles(event.dataTransfer.files);
});
elements.fileInput.addEventListener('change', event => chooseFiles(event.target.files));
elements.clearFiles.addEventListener('click', () => {
  queuedFiles = [];
  elements.fileInput.value = '';
  showFeedback('');
  renderQueue();
});
elements.uploadButton.addEventListener('click', upload);
elements.createDirectoryForm.addEventListener('submit', createDirectory);
elements.refreshButton.addEventListener('click', loadFiles);
initialize();
