'use strict';

// 在 EC2 上运行，使用正式服务与正式 RDS 完成生产端到端验收。
// 测试数据带随机标识，结束后按测试用户、话题和文章 ID 精确清理。
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

const base = process.env.FORUM_E2E_BASE || 'http://127.0.0.1:8084';
const settings = readEnvFile(process.env.FORUM_E2E_SETTINGS_FILE);
const dbSettings = readEnvFile(process.env.FORUM_E2E_DB_SETTINGS_FILE);
const adminUsername = dbSettings.RESOURCE_BOOTSTRAP_ADMIN;
const adminPassword = settings.RESOURCE_ADMIN_PASSWORD;
const rdsAdminPassword = fs.readFileSync(process.env.FORUM_E2E_RDS_PASSWORD_FILE, 'utf8').trim();
const jdbcUrl = dbSettings.RESOURCE_DB_URL;
const databaseUrl = new URL(jdbcUrl.replace(/^jdbc:/, ''));
const database = databaseUrl.pathname.replace(/^\//, '');
const unique = Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
const username = `e2e_${unique}`;
const password = crypto.randomBytes(24).toString('hex');
const managedViewer = `cust_${unique}`;
const managedAdmin = `back_${unique}`;
const managedPassword = crypto.randomBytes(24).toString('hex');
const topicName = `E2E验收话题-${unique}`;
const topicDescription = '生产环境自动验收临时话题';
const postTitle = `E2E验收文章-${unique}`;
const postBody = '生产端到端验收正文：' + '时光社区全文权限验证。'.repeat(12);
const flaggedPostTitle = `E2E风险内容文章-${unique}`;
const flaggedPostBody = '生产环境自动审核风险词验证：赌博内容不应直接公开。';
const created = {
  userId: null,
  topicId: null,
  postId: null
};
let connection;
let viewer;
let admin;
let managedViewerClient;
let managedAdminClient;
let completed = false;

function readEnvFile(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const index = line.indexOf('=');
    if (index < 1) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function client() {
  let cookie = '';
  return async function request(method, endpoint, data) {
    const headers = {
      Origin: base,
      Referer: base + '/forum.html'
    };
    if (cookie) headers.Cookie = cookie;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + endpoint, {
      method,
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'manual',
      signal: AbortSignal.timeout(15000)
    });
    const updatedCookie = response.headers.get('set-cookie');
    if (updatedCookie) cookie = updatedCookie.split(';')[0];
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: response.status, body, text };
  };
}

function passed(name) {
  console.log(`通过：${name}`);
}

async function runChecks() {
  const guest = client();
  viewer = client();
  admin = client();

  for (const endpoint of ['/api/forum/slides', '/api/forum/topics', '/api/forum/posts']) {
    assert.equal((await guest('GET', endpoint)).status, 200, `游客接口异常：${endpoint}`);
  }
  passed('游客访问轮播、话题和文章摘要');

  assert.equal((await guest('POST', '/api/forum/topics', {
    name: '游客不应创建的临时话题',
    description: '权限验证'
  })).status, 401, '游客写接口未被拦截');
  passed('游客写操作权限拦截');

  assert.equal((await viewer('POST', '/api/viewer/register', {
    username,
    password
  })).status, 201, '注册失败');
  assert.equal((await viewer('POST', '/api/viewer/login', {
    username,
    password
  })).status, 200, '登录失败');
  assert.equal((await viewer('GET', '/api/viewer/session')).body.authenticated, true, '登录会话无效');
  passed('注册、登录与登录态');

  assert.equal((await admin('POST', '/api/admin/login', {
    username: adminUsername,
    password: adminPassword
  })).status, 200, '管理员登录失败');
  assert.equal((await admin('GET', '/api/admin/session')).body.authenticated, true, '管理员会话无效');
  assert.equal((await viewer('GET', '/api/admin/forum/topics/pending')).status, 403, '普通用户可访问审核接口');
  passed('管理员登录与审核权限隔离');

  managedViewerClient = client();
  managedAdminClient = client();
  assert.equal((await admin('POST', '/api/admin/users', {
    username: managedViewer,
    password: managedPassword,
    role: 'viewer'
  })).status, 200, '新增前台客户失败');
  assert.equal((await admin('POST', '/api/admin/users', {
    username: managedAdmin,
    password: managedPassword,
    role: 'admin'
  })).status, 200, '新增后台客户失败');
  assert.equal((await admin('POST', '/api/admin/users', {
    username: managedViewer,
    password: managedPassword,
    role: 'viewer'
  })).status, 409, '重复客户未被拦截');
  const managedUsers = (await admin('GET', '/api/admin/users')).body;
  const viewerAccount = managedUsers.find(item => item.username === managedViewer);
  const adminAccount = managedUsers.find(item => item.username === managedAdmin);
  assert.ok(viewerAccount && viewerAccount.role === 'viewer', '前台客户类型不正确');
  assert.ok(adminAccount && adminAccount.role === 'admin', '后台客户类型不正确');
  assert.equal((await managedViewerClient('POST', '/api/viewer/login', {
    username: managedViewer,
    password: managedPassword
  })).status, 200, '前台客户无法登录');
  assert.equal((await managedAdminClient('POST', '/api/admin/login', {
    username: managedAdmin,
    password: managedPassword
  })).status, 200, '后台客户无法登录');
  passed('新增前台客户与后台客户');

  assert.equal((await admin('PATCH', `/api/admin/users/${viewerAccount.id}/enabled`, {
    enabled: false
  })).status, 200, '禁用前台客户失败');
  assert.equal((await managedViewerClient('GET', '/api/viewer/session')).body.authenticated, false, '禁用后已有会话未失效');
  assert.equal((await managedViewerClient('POST', '/api/viewer/login', {
    username: managedViewer,
    password: managedPassword
  })).status, 401, '禁用账号仍可登录');
  assert.equal((await admin('PATCH', `/api/admin/users/${viewerAccount.id}/enabled`, {
    enabled: true
  })).status, 200, '重新启用前台客户失败');
  assert.equal((await managedViewerClient('POST', '/api/viewer/login', {
    username: managedViewer,
    password: managedPassword
  })).status, 200, '启用后前台客户无法登录');

  assert.equal((await admin('PATCH', `/api/admin/users/${adminAccount.id}/enabled`, {
    enabled: false
  })).status, 200, '禁用后台客户失败');
  assert.equal((await managedAdminClient('GET', '/api/admin/session')).body.authenticated, false, '禁用后后台客户会话未失效');
  assert.equal((await admin('PATCH', `/api/admin/users/${adminAccount.id}/enabled`, {
    enabled: true
  })).status, 200, '重新启用后台客户失败');
  passed('客户禁用、会话即时失效与重新启用');

  const currentAdmin = managedUsers.find(item => item.username === adminUsername);
  assert.ok(currentAdmin, '未找到当前后台账号');
  assert.equal((await admin('PATCH', `/api/admin/users/${currentAdmin.id}/enabled`, {
    enabled: false
  })).status, 400, '当前后台账号可被自禁用');
  passed('当前账号自禁用保护');

  assert.equal((await viewer('POST', '/api/forum/topics', {
    name: topicName,
    description: topicDescription
  })).status, 200, '提交话题失败');
  let topics = (await guest('GET', '/api/forum/topics')).body;
  assert.equal(topics.some(item => item.name === topicName), false, '未审核话题提前公开');
  passed('话题进入待审核状态');

  const pendingTopics = (await admin('GET', '/api/admin/forum/topics/pending')).body;
  const pendingTopic = pendingTopics.find(item => item.name === topicName);
  assert.ok(pendingTopic, '待审核话题未出现');
  created.topicId = Number(pendingTopic.id);
  assert.equal((await admin('POST', `/api/admin/forum/topics/${created.topicId}/review`, {
    approved: true,
    reason: ''
  })).status, 200, '审核通过话题失败');
  topics = (await guest('GET', '/api/forum/topics')).body;
  assert.ok(topics.some(item => Number(item.id) === created.topicId), '审核后话题未公开');
  passed('管理员审核话题并公开');

  assert.equal((await viewer('POST', `/api/forum/topics/${created.topicId}/follow`, {
    follow: true
  })).status, 200, '关注话题失败');
  const follows = (await viewer('GET', '/api/forum/follows')).body;
  assert.ok(follows.some(item => Number(item.topic_id ?? item) === created.topicId), '关注列表缺少话题');
  passed('关注话题');

  const submittedPost = await viewer('POST', '/api/forum/posts', {
    topicId: created.topicId,
    title: postTitle,
    body: postBody
  });
  assert.equal(submittedPost.status, 200, '提交文章失败');
  assert.equal(submittedPost.body.pending, false, '普通文章未自动审核公开');
  let posts = (await guest('GET', '/api/forum/posts')).body;
  const published = posts.find(item => item.title === postTitle);
  assert.ok(published, '自动审核通过的文章未公开');
  created.postId = Number(published.id);
  assert.ok(String(published.summary).length <= 100, '游客摘要未截断');
  assert.equal((await guest('GET', `/api/forum/posts/${created.postId}`)).status, 401, '游客可读取全文');
  const fullPost = await viewer('GET', `/api/forum/posts/${created.postId}`);
  assert.equal(fullPost.status, 200, '登录用户无法读取全文');
  assert.equal(fullPost.body.body, postBody, '文章正文不一致');
  passed('普通文章自动审核并公开');

  const flaggedSubmit = await viewer('POST', '/api/forum/posts', {
    topicId: created.topicId,
    title: flaggedPostTitle,
    body: flaggedPostBody
  });
  assert.equal(flaggedSubmit.status, 200, '提交风险内容文章失败');
  assert.equal(flaggedSubmit.body.pending, true, '风险内容文章未转人工审核');
  const pendingPosts = (await admin('GET', '/api/admin/forum/posts/pending')).body;
  const pendingPost = pendingPosts.find(item => item.title === flaggedPostTitle);
  assert.ok(pendingPost, '风险内容文章未出现在待审核列表');
  assert.equal((await admin('POST', `/api/admin/forum/posts/${pendingPost.id}/review`, {
    approved: true,
    reason: ''
  })).status, 200, '人工审核风险内容文章失败');
  posts = (await guest('GET', '/api/forum/posts')).body;
  assert.ok(posts.some(item => item.title === flaggedPostTitle), '人工审核后风险内容文章未公开');
  passed('命中风险规则的文章转人工审核');

  const [[userRow]] = await connection.execute(
    'SELECT id FROM resource_users WHERE username = ?',
    [username]
  );
  assert.ok(userRow, '测试用户未写入数据库');
  created.userId = Number(userRow.id);
  assert.equal((await viewer('POST', '/api/forum/privacy', {
    showPosts: false,
    showFollows: false
  })).status, 200, '更新隐私设置失败');
  const publicProfile = await guest('GET', `/api/forum/users/${created.userId}`);
  assert.equal(publicProfile.status, 200, '公开主页无法访问');
  assert.equal(publicProfile.body.showPosts, false, '文章隐私未关闭');
  assert.equal(publicProfile.body.showFollows, false, '关注隐私未关闭');
  assert.equal(publicProfile.body.posts.length, 0, '隐私关闭后仍展示文章');
  assert.equal(publicProfile.body.topics.length, 0, '隐私关闭后仍展示关注');
  passed('公开主页隐私设置');

  for (const page of ['/forum.html', '/admin.html', '/profile.html']) {
    const response = await fetch(base + page, { signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200, `页面不可访问：${page}`);
  }
  const adminPage = await (await fetch(base + '/admin.html', { signal: AbortSignal.timeout(15000) })).text();
  assert.ok(adminPage.includes('用户管理'), '后台缺少用户管理菜单');
  assert.ok(adminPage.includes('前台客户'), '后台缺少前台客户类型');
  assert.ok(adminPage.includes('后台客户'), '后台缺少后台客户类型');
  assert.ok(!adminPage.includes('前台用户管理'), '后台仍残留前台用户管理');
  assert.equal((await viewer('POST', '/api/viewer/logout')).status, 200, '退出登录失败');
  assert.equal((await viewer('GET', '/api/viewer/session')).body.authenticated, false, '退出后会话仍有效');
  assert.equal((await admin('POST', '/api/admin/logout')).status, 200, '管理员退出失败');
  passed('论坛、管理和个人页面及退出登录');

  completed = true;
}

async function cleanup() {
  if (!connection) return;
  const [[userRow]] = await connection.execute(
    'SELECT id FROM resource_users WHERE username = ?',
    [username]
  );
  if (!userRow) return;
  const userId = Number(userRow.id);
  const [postRows] = await connection.execute(
    'SELECT id FROM forum_posts WHERE author_id = ?',
    [userId]
  );
  const [topicRows] = await connection.execute(
    'SELECT id FROM forum_topics WHERE creator_id = ?',
    [userId]
  );
  const postIds = postRows.map(row => Number(row.id));
  const topicIds = topicRows.map(row => Number(row.id));
  await connection.beginTransaction();
  try {
    if (postIds.length) {
      const postMarks = postIds.map(() => '?').join(',');
      await connection.query(`DELETE FROM forum_post_reviews WHERE post_id IN (${postMarks})`, postIds);
      await connection.query(`DELETE FROM forum_post_images WHERE post_id IN (${postMarks})`, postIds);
      await connection.query(`DELETE FROM forum_post_topics WHERE post_id IN (${postMarks})`, postIds);
      await connection.query(`DELETE FROM forum_posts WHERE id IN (${postMarks})`, postIds);
    }
    if (topicIds.length) {
      const topicMarks = topicIds.map(() => '?').join(',');
      await connection.query(`DELETE FROM forum_topic_reviews WHERE topic_id IN (${topicMarks})`, topicIds);
      await connection.query(`DELETE FROM forum_topic_follows WHERE topic_id IN (${topicMarks})`, topicIds);
      await connection.query(`DELETE FROM forum_post_topics WHERE topic_id IN (${topicMarks})`, topicIds);
      await connection.query(`DELETE FROM forum_topics WHERE id IN (${topicMarks})`, topicIds);
    }
    await connection.execute('DELETE FROM forum_assets WHERE owner_id = ?', [userId]);
    await connection.execute('DELETE FROM forum_user_privacy WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM forum_topic_follows WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM resource_users WHERE id = ?', [userId]);
    await connection.execute(
      'DELETE FROM resource_users WHERE username IN (?, ?)',
      [managedViewer, managedAdmin]
    );
    await connection.commit();
    console.log('测试数据已清理');
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}

(async () => {
  assert.ok(adminUsername, '缺少管理员用户名配置');
  assert.ok(adminPassword, '缺少管理员密码配置');
  assert.equal(database, 'resource_manager', '拒绝连接非正式数据库');
  connection = await mysql.createConnection({
    host: databaseUrl.hostname,
    port: Number(databaseUrl.port || 3306),
    user: 'admin',
    password: rdsAdminPassword,
    database,
    ssl: {
      ca: fs.readFileSync(process.env.FORUM_E2E_RDS_CA_FILE),
      rejectUnauthorized: true
    },
    connectTimeout: 10000
  });
  try {
    await runChecks();
  } finally {
    try {
      await cleanup();
    } finally {
      await connection.end();
    }
  }
  console.log(JSON.stringify({
    ok: true,
    completed,
    checks: 14,
    cleanup: 'done'
  }));
})().catch(error => {
  console.error('生产端到端测试失败：', error.message);
  process.exitCode = 1;
});
