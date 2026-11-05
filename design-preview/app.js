'use strict';

const initialSlides = [
  { title: '在这里，\n遇见有趣的故事。', kicker: '记录生活，分享灵感', description: '分享日常、发现话题，让每个想法都有回应。', action: '开始探索', target: 'home' },
  { title: '每个好奇，\n都值得一个话题。', kicker: '发现你的兴趣', description: '找到同频的朋友，一起讨论喜欢的事情。', action: '浏览话题', target: 'topics' },
  { title: '留一点时间，\n给值得记录的生活。', kicker: '分享此刻', description: '把生活中的小事，写给未来的自己。', action: '发布文章', target: 'compose' }
];
const defaultTopics = [
  { name: '生活随手拍', description: '记录生活的细碎瞬间', status: '已通过' },
  { name: '我的周末', description: '把时间留给喜欢的事', status: '已通过' },
  { name: '生活灵感', description: '发现日常里的新鲜事', status: '已通过' }
];
const defaultPosts = [
  { id: 'sea', title: '第一次去海边，记录阳光和海风', author: '小满', topic: '生活随手拍', body: '今天带着相机出门，沿着海岸走了很久。风很轻，海面闪闪发光，生活里这些平凡的瞬间，都值得被认真记录。\n\n坐在沙滩上听浪声，才发现有时候最好的计划，就是慢慢走、慢慢看。希望以后还能和喜欢的人一起再来。', date: '今天 10:24' },
  { id: 'slow', title: '那些让人慢下来的小事', author: '木木', topic: '生活灵感', body: '最近开始留意生活中的细节：一杯热茶、窗外的树影，还有和朋友聊到深夜的周末。\n\n忙碌之余，也别忘了给自己留一点空白。', date: '昨天 18:06' }
];
function readState(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeState(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { notify('浏览器存储空间不足，请减少图片数量或大小'); return false; }
}
let topics = readState('forum-preview-topics', defaultTopics);
let posts = readState('forum-preview-posts', defaultPosts);
let follows = readState('forum-preview-follows', []);
let privacy = readState('forum-preview-privacy', { showPosts: true, showFollows: true });
let slides = readState('forum-preview-slides', initialSlides);
if (!Array.isArray(slides) || slides.length === 0) slides = initialSlides;
const dynamic = document.getElementById('dynamic-view');
const home = document.getElementById('home');
const toast = document.getElementById('toast');
let timer;
function notify(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => toast.classList.remove('show'), 2600); }
function escapeHtml(value) { const el = document.createElement('span'); el.textContent = String(value ?? ''); return el.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function safeImage(value) { return typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : ''; }
function topicIcon(topic) { const src = safeImage(topic?.icon); return src ? `<img class="topic-icon-image" src="${src}" alt="">` : '#'; }
function topicExists(name) { return topics.some(topic => topic.name === name && topic.status === '已通过'); }
function save() { writeState('forum-preview-topics', topics); writeState('forum-preview-posts', posts); writeState('forum-preview-follows', follows); }
function topicCards(list) {
  if (!list.length) return '<div class="empty-state">这里暂时没有话题。</div>';
  return list.map(topic => `<article class="directory-card"><div class="directory-mark">${topicIcon(topic)}</div><div class="directory-info"><button class="link-button" data-topic="${escapeHtml(topic.name)}">${escapeHtml(topic.name)}</button><p>${escapeHtml(topic.description)}</p><small>${posts.filter(post => post.topic === topic.name).length} 篇内容 · ${escapeHtml(topic.status)}</small></div><button class="follow-button" data-follow="${escapeHtml(topic.name)}">${follows.includes(topic.name) ? '已关注' : '＋ 关注'}</button><button class="share-small" data-share="${escapeHtml(topic.name)}">分享</button></article>`).join('');
}
function postCards(list) {
  if (!list.length) return '<div class="empty-state">还没有相关内容，来分享第一篇吧。</div>';
  return list.map(post => `<article class="directory-post"><div class="post-author"><button class="avatar avatar-apricot avatar-link" data-user="${escapeHtml(post.author)}" aria-label="查看${escapeHtml(post.author)}的主页">${escapeHtml(post.author.slice(0,1))}</button><div><button class="author-link" data-user="${escapeHtml(post.author)}">${escapeHtml(post.author)}</button><span>${escapeHtml(post.date)}</span></div></div><button class="post-title-button" data-post="${escapeHtml(post.id)}">${escapeHtml(post.title)}</button><p>${escapeHtml(post.body.slice(0,90))}${post.body.length > 90 ? '…' : ''}</p><button class="post-topic" data-topic="${escapeHtml(post.topic)}"># ${escapeHtml(post.topic)}</button><button class="read-more" data-post="${escapeHtml(post.id)}">查看全文 ↗</button></article>`).join('');
}
function render(page, data) {
  home.hidden = page !== 'home';
  dynamic.hidden = page === 'home';
  if (page === 'home') { window.scrollTo({top: 0}); return; }
  const back = '<button class="back-button" data-page="home">← 返回首页</button>';
  if (page === 'topics') dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">DISCOVER TOPICS</span><h1>话题广场</h1><p>发现感兴趣的讨论，找到同频的朋友。</p><button class="button button-dark" data-create>＋ 创建话题</button></div><div class="directory-list">${topicCards(topics.filter(topic => topic.status === '已通过'))}</div>`;
  if (page === 'follow') dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">YOUR INTERESTS</span><h1>我的关注</h1><p>收藏你感兴趣的话题，随时回来看看。</p></div><div class="directory-list">${topicCards(topics.filter(topic => follows.includes(topic.name) && topic.status === '已通过'))}</div>`;
  if (page === 'topic') {
    const topic = topics.find(item => item.name === data);
    if (!topic || topic.status !== '已通过') { render('topics'); return; }
    dynamic.innerHTML = `${back}<div class="topic-hero"><span class="topic-hero-hash">${topicIcon(topic)}</span><div><span class="eyebrow">TOPIC COMMUNITY</span><h1>${escapeHtml(topic.name)}</h1><p>${escapeHtml(topic.description)}</p><div class="topic-actions"><button class="button button-dark" data-follow="${escapeHtml(topic.name)}">${follows.includes(topic.name) ? '已关注' : '＋ 关注话题'}</button><button class="button button-light" data-share="${escapeHtml(topic.name)}">分享话题 ↗</button></div></div></div><div class="view-section-head"><h2>话题动态</h2><button class="small-link" data-compose>＋ 发布文章</button></div>${postCards(posts.filter(post => post.topic === topic.name))}`;
  }
  if (page === 'post') {
    const post = posts.find(item => item.id === data);
    if (!post) { render('home'); return; }
    dynamic.innerHTML = `${back}<article class="article-page"><div class="post-author"><button class="avatar avatar-apricot avatar-link" data-user="${escapeHtml(post.author)}" aria-label="查看${escapeHtml(post.author)}的主页">${escapeHtml(post.author.slice(0,1))}</button><div><button class="author-link" data-user="${escapeHtml(post.author)}">${escapeHtml(post.author)}</button><span>${escapeHtml(post.date)}</span></div></div><h1>${escapeHtml(post.title)}</h1><div class="article-text">${escapeHtml(post.body).replace(/\n/g, '<br>')}</div>${(post.images || []).map(src => `<img class="article-image" src="${escapeHtml(src)}" alt="文章配图">`).join('')}<button class="post-topic" data-topic="${escapeHtml(post.topic)}"># ${escapeHtml(post.topic)}</button><div class="article-bottom"><button class="button button-light" data-share="${escapeHtml(post.topic)}">分享话题 ↗</button></div></article>`;
  }
  if (page === 'compose') dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">CREATE A POST</span><h1>发布文章</h1><p>记录此刻，也和大家分享你的故事。</p></div><form id="compose-form" class="editor-card"><label>文章标题<input name="title" maxlength="100" required placeholder="写一个吸引人的标题"></label><label>选择话题<select name="topic" required>${topics.filter(topic => topic.status === '已通过').map(topic => `<option>${escapeHtml(topic.name)}</option>`).join('')}</select></label><label>文章正文<textarea name="body" rows="9" required placeholder="分享你的故事，可以输入 #话题"></textarea></label><label>上传图片<input name="images" type="file" accept="image/*" multiple></label><small>预览版图片仅保存在当前浏览器，请控制大小。</small><div class="editor-actions"><button class="button button-dark" type="submit">提交文章</button><span>正式版将接入自动审核</span></div></form>`;
  if (page === 'create') dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">START A TOPIC</span><h1>创建话题</h1><p>话题提交后进入审核，通过后即可参与讨论。</p></div><form id="topic-form" class="editor-card"><label>话题名称<input name="name" maxlength="40" required placeholder="例如：生活随手拍"></label><label>话题简介<textarea name="description" rows="4" maxlength="200" required placeholder="介绍一下大家可以在这里聊什么"></textarea></label><div class="field-label">话题图标</div><label class="file-picker"><span class="file-picker-symbol">＋</span><span><strong>选择话题图标</strong><small data-file-name>支持 JPG、PNG、WebP，最大 1 MB</small></span><input name="icon" type="file" accept="image/png,image/jpeg,image/webp"></label><div class="editor-actions"><button class="button button-dark" type="submit">提交审核</button></div></form>`;
  if (page === 'profile') dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">MY COMMUNITY</span><h1>个人中心</h1><p>管理你的文章和关注的话题。</p></div><div class="profile-card-demo"><span class="avatar avatar-apricot">我</span><div><strong>社区用户</strong><p>这是预览账号，正式版将支持登录。</p></div><button class="button button-light" data-page="follow">我的关注</button><button class="button button-light" data-page="admin">后台预览</button><button class="button button-light" data-user="我">以访客视角查看</button></div><button class="settings-entry" data-page="privacy"><span class="settings-entry-icon" aria-hidden="true">◈</span><span class="settings-entry-copy"><strong>隐私设置</strong><small>管理主页内容的公开范围</small></span><span aria-hidden="true">→</span></button><div class="view-section-head"><h2>我的文章</h2><button class="small-link" data-compose>＋ 发布文章</button></div>${postCards(posts.filter(post => post.author === '我'))}<div class="view-section-head"><h2>我的话题申请</h2></div>${topicCards(topics.filter(topic => topic.status !== '已通过'))}`;
  if (page === 'privacy') dynamic.innerHTML = `<div class="privacy-page"><button class="back-button" data-page="profile">← 返回个人中心</button><div class="page-heading"><span class="eyebrow">PRIVACY SETTINGS</span><h1>隐私设置</h1><p>选择其他人访问你的主页时可以看到的内容。</p></div><section class="settings-card"><div class="settings-card-heading"><div><h2>主页展示</h2><p>你的设置仅影响别人查看你的个人主页。</p></div><span class="settings-card-icon" aria-hidden="true">◈</span></div><label class="privacy-setting"><span><strong>展示最近发布</strong><small>允许其他人查看你最近发布的文章</small></span><input type="checkbox" role="switch" data-privacy="showPosts" ${privacy.showPosts ? 'checked' : ''}></label><label class="privacy-setting"><span><strong>展示关注的话题</strong><small>允许其他人查看你关注的话题</small></span><input type="checkbox" role="switch" data-privacy="showFollows" ${privacy.showFollows ? 'checked' : ''}></label><div class="privacy-footer"><span>设置更改后自动保存</span><button class="button button-light" data-user="我">查看访客视角 ↗</button></div></section></div>`;
  if (page === 'user') {
    const author = ['小满', '木木', '我'].includes(data) ? data : null;
    if (!author) { render('home'); return; }
    const visiblePosts = author !== '我' || privacy.showPosts;
    const visibleFollows = author !== '我' || privacy.showFollows;
    const userTopics = author === '我' ? topics.filter(topic => follows.includes(topic.name)) : topics.filter(topic => topic.status === '已通过' && (author === '小满' ? ['生活随手拍', '我的周末'] : ['生活灵感']).includes(topic.name));
    dynamic.innerHTML = `${back}<div class="user-hero"><span class="user-hero-avatar">${escapeHtml(author.slice(0,1))}</span><div><span class="eyebrow">COMMUNITY MEMBER</span><h1>${author === '我' ? '我的主页 · 访客视角' : escapeHtml(author)}</h1><p>${author === '我' ? '这是你设置对外展示后的效果。' : '在这里分享生活中的小事。'}</p></div></div><div class="view-section-head"><h2>最近发布</h2></div>${visiblePosts ? postCards(posts.filter(post => post.author === author)) : '<div class="empty-state">该用户未公开最近发布的内容。</div>'}<div class="view-section-head"><h2>关注的话题</h2></div>${visibleFollows ? topicCards(userTopics) : '<div class="empty-state">该用户未公开关注的话题。</div>'}`;
  }
  if (page === 'admin') dynamic.innerHTML = `${back}<div class="page-heading"><span class="eyebrow">MANAGEMENT PREVIEW</span><h1>后台管理</h1><p>预览话题审核与首页轮播设置，内容仅保存在当前浏览器。</p></div><section class="editor-card"><h2>话题审核</h2><div class="directory-list">${topics.filter(topic => topic.status === '待审核').map(topic => `<div class="review-row"><div><strong># ${escapeHtml(topic.name)}</strong><p>${escapeHtml(topic.description)}</p></div><button class="button button-light" data-approve="${escapeHtml(topic.name)}">审核通过</button></div>`).join('') || '<p class="empty-state">暂无待审核话题</p>'}</div></section><section class="editor-card"><h2>首页轮播设置</h2><p class="muted-copy">编辑轮播文字，保存后首页会立即更新。可修改文字和背景图，预览设置保存在本机浏览器。</p><form id="slides-form">${slides.map((slide,index) => `<fieldset><legend>轮播 ${index+1}</legend><label>标题<input name="title-${index}" value="${escapeHtml(slide.title.replace(/\n/g,' '))}" required></label><label>说明<input name="description-${index}" value="${escapeHtml(slide.description)}" required></label><div class="field-label">背景图片</div><label class="file-picker"><span class="file-picker-symbol">↑</span><span><strong>选择图片</strong><small data-file-name>JPG、PNG、WebP，最大 1 MB</small></span><input name="image-${index}" type="file" accept="image/png,image/jpeg,image/webp"></label><small>留空保留现有图片。</small></fieldset>`).join('')}<button class="button button-dark" type="submit">保存轮播</button></form></section>`;
  window.scrollTo({top: 0});
}
function route(page, data) {
  const hash = page === 'home' ? '#home' : `#${page}${data ? '/' + encodeURIComponent(data) : ''}`;
  if (location.hash === hash) render(page, data); else location.hash = hash;
}
function fromHash() {
  const [page, ...rest] = location.hash.slice(1).split('/');
  let data = '';
  try { data = decodeURIComponent(rest.join('/')); } catch { data = ''; }
  const known = ['home','topics','topic','post','compose','create','profile','follow','admin','user','privacy'];
  render(known.includes(page) ? page : 'home', data);
}
window.addEventListener('hashchange', fromHash);
document.addEventListener('click', async event => {
  const button = event.target.closest('button, a');
  if (!button) return;
  if (button.matches('[data-page]')) { event.preventDefault(); route(button.dataset.page); }
  else if (button.matches('[data-create]')) route('create');
  else if (button.matches('[data-compose]')) route('compose');
  else if (button.matches('[data-user]')) route('user', button.dataset.user);
  else if (button.matches('[data-topic]')) route('topic', button.dataset.topic);
  else if (button.matches('[data-post]')) route('post', button.dataset.post);
  else if (button.matches('[data-article]')) route('post', button.closest('article').dataset.order === '2' ? 'sea' : 'slow');
  else if (button.matches('[data-follow]')) { const name=button.dataset.follow; follows = follows.includes(name) ? follows.filter(item => item !== name) : [...follows,name]; save(); fromHash(); notify(follows.includes(name) ? '已关注话题' : '已取消关注'); }
  else if (button.matches('[data-approve]')) { const topic=topics.find(item => item.name === button.dataset.approve); if (topic) { topic.status='已通过'; save(); render('admin'); notify('话题已通过审核'); } }
  else if (button.matches('[data-share]')) { const url=new URL(location.href); url.hash='#topic/'+encodeURIComponent(button.dataset.share); try { await navigator.clipboard.writeText(url.href); notify('话题链接已复制'); } catch { notify('请复制地址栏中的话题链接'); route('topic', button.dataset.share); } }
  else if (button.matches('[data-all-topics]')) route('topics');
  else if (button.matches('[data-login]')) route('profile');
});
document.addEventListener('change', event => {
  if (event.target.matches('.file-picker input[type=file]')) {
    const name = event.target.closest('.file-picker').querySelector('[data-file-name]');
    name.textContent = event.target.files[0]?.name || '支持 JPG、PNG、WebP，最大 1 MB';
  }
  if (event.target.matches('[data-privacy]')) {
    privacy = {...privacy, [event.target.dataset.privacy]: event.target.checked};
    writeState('forum-preview-privacy', privacy);
    notify('隐私设置已保存（预览）');
  }
});
document.addEventListener('submit', async event => {
  if (event.target.id === 'topic-form') {
    event.preventDefault(); const form = new FormData(event.target); const name=String(form.get('name')).trim(); const description=String(form.get('description')).trim();
    if (!name || !description) { notify('请填写话题名称和简介'); return; }
    if (topics.some(topic => topic.name.toLowerCase() === name.toLowerCase())) { notify('话题名称已存在'); return; }
    const iconFile = form.get('icon');
    if (iconFile instanceof File && iconFile.size > 1024 * 1024) { notify('话题图标不能超过 1 MB'); return; }
    if (iconFile instanceof File && iconFile.size && !['image/jpeg','image/png','image/webp'].includes(iconFile.type)) { notify('请选择 JPG、PNG 或 WebP 图标'); return; }
    let icon = '';
    if (iconFile instanceof File && iconFile.size) {
      try { icon = await new Promise((resolve,reject) => { const reader=new FileReader(); reader.onload=()=>resolve(reader.result); reader.onerror=reject; reader.readAsDataURL(iconFile); }); }
      catch { notify('图标读取失败'); return; }
    }
    const next = [...topics, {name,description,icon,status:'待审核'}];
    if (!writeState('forum-preview-topics', next)) return;
    topics = next; notify('话题已提交审核（预览）'); route('profile');
  }
  if (event.target.id === 'compose-form') {
    event.preventDefault(); const form=new FormData(event.target); const title=String(form.get('title')).trim(), body=String(form.get('body')).trim(), topic=String(form.get('topic'));
    if (!title || !body || !topicExists(topic)) { notify('请填写完整内容并选择有效话题'); return; }
    const files=form.getAll('images').filter(file => file instanceof File && file.size);
    if (files.reduce((sum,file)=>sum+file.size,0) > 1024*1024) { notify('预览图片总大小请控制在 1 MB 以内'); return; }
    const images=await Promise.all(files.map(file => new Promise((resolve,reject)=>{const reader=new FileReader(); reader.onload=()=>resolve(reader.result); reader.onerror=reject; reader.readAsDataURL(file);}))).catch(()=>null);
    if (!images) { notify('图片读取失败'); return; }
    const post={id:crypto.randomUUID(),title,body,topic,images,author:'我',date:'刚刚'}; const next=[post,...posts];
    if (!writeState('forum-preview-posts',next)) return;
    posts=next; notify('文章已发布（预览）'); route('post',post.id);
  }
  if (event.target.id === 'slides-form') {
    event.preventDefault(); const form=new FormData(event.target); slides=slides.map((slide,index)=>({...slide,title:String(form.get(`title-${index}`)).trim(),description:String(form.get(`description-${index}`)).trim()}));
    if (slides.some(slide=>!slide.title || !slide.description)) { notify('请完整填写轮播文字'); return; }
    const files=slides.map((_,index)=>form.get(`image-${index}`));
    if (files.some(file=>file instanceof File && file.size>1024*1024)) { notify('轮播图片请控制在 1 MB 以内'); return; }
    try {
      const images=await Promise.all(files.map(file=>file instanceof File && file.size ? new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);}) : Promise.resolve(null)));
      slides=slides.map((slide,index)=>images[index]?({...slide,image:images[index]}):slide);
      if (writeState('forum-preview-slides',slides)) { updateSlide(); notify('轮播设置已保存'); }
    } catch { notify('图片读取失败'); }
  }
});
let slideIndex = 0;
let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function updateSlide() {
  const slide=slides[slideIndex];
  const welcome=document.querySelector('.welcome');
  welcome.style.backgroundImage=slide.image && /^data:image\/(png|jpeg|webp);base64,/.test(slide.image) ? `linear-gradient(90deg, rgba(232,241,229,.97), rgba(232,241,229,.7)), url("${slide.image}")` : '';
  welcome.style.backgroundSize='cover';
  welcome.style.backgroundPosition='center';
  document.getElementById('slide-kicker').textContent=slide.kicker;
  const title=document.getElementById('slide-title'); title.replaceChildren();
  const lines=slide.title.split('\n'); title.append(document.createTextNode(lines[0]));
  if(lines.length>1){ title.append(document.createElement('br')); const em=document.createElement('em'); em.textContent=lines.slice(1).join(' '); title.append(em); }
  document.getElementById('slide-description').textContent=slide.description;
  document.getElementById('slide-link').textContent=slide.action+' ↗';
  const dots = document.getElementById('carousel-dots');
  dots.replaceChildren();
  slides.forEach((_, index) => { const dot=document.createElement('button'); dot.type='button'; dot.className='carousel-dot'+(index===slideIndex?' active':''); dot.setAttribute('aria-label',`查看第 ${index+1} 张轮播`); if(index===slideIndex)dot.setAttribute('aria-current','true'); dot.addEventListener('click',()=>{slideIndex=index; updateSlide();}); dots.append(dot); });
}
document.getElementById('slide-link').addEventListener('click',()=>slides[slideIndex].target==='home'?document.getElementById('feed').scrollIntoView({behavior:'smooth'}):route(slides[slideIndex].target));
setInterval(()=>{if(!paused && !document.hidden && !home.hidden && !document.querySelector('.welcome').matches(':hover, :focus-within')){slideIndex=(slideIndex+1)%slides.length;updateSlide();}},6000);
document.querySelectorAll('.feed-tab').forEach(tab=>tab.addEventListener('click',()=>{if(tab.dataset.filter==='follow'){route('follow');return;}document.querySelectorAll('.feed-tab').forEach(item=>{item.classList.toggle('active',item===tab);item.setAttribute('aria-selected',String(item===tab));});const list=document.getElementById('post-list');[...list.querySelectorAll('.post')].sort((a,b)=>tab.dataset.filter==='latest'?Number(a.dataset.order)-Number(b.dataset.order):Number(b.dataset.order)-Number(a.dataset.order)).forEach(post=>list.append(post));}));
updateSlide(); fromHash();
