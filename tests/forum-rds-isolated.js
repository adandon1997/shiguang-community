'use strict';

// Run only on the EC2 host. This creates a randomly named isolated RDS schema,
// starts a separate application on loopback, then deletes only that schema.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

const host = process.env.FORUM_TEST_DB_HOST;
const caFile = process.env.FORUM_TEST_DB_CA_FILE;
const trustStore = process.env.FORUM_TEST_TRUSTSTORE;
const rdsPasswordFile = process.env.FORUM_TEST_RDS_PASSWORD_FILE;
if (!host || !caFile || !trustStore || !rdsPasswordFile) {
  throw new Error('请设置 FORUM_TEST_DB_HOST、FORUM_TEST_DB_CA_FILE、FORUM_TEST_TRUSTSTORE 和 FORUM_TEST_RDS_PASSWORD_FILE');
}
const jar = process.env.FORUM_TEST_JAR;
const schemaFile = process.env.FORUM_TEST_SCHEMA;
if (!jar || !schemaFile || !fs.existsSync(jar) || !fs.existsSync(schemaFile)) {
  throw new Error('请设置 FORUM_TEST_JAR 和 FORUM_TEST_SCHEMA，指向待测程序和表结构文件');
}

const database = 'forum_test_' + crypto.randomBytes(8).toString('hex');
const adminPassword = crypto.randomBytes(20).toString('hex');
const viewerPassword = crypto.randomBytes(20).toString('hex');
const viewer = 'test_viewer';
const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'forum-isolated-'));
fs.chmodSync(temporaryDirectory, 0o700);
let connection;
let child;
let databaseCreated = false;
let interrupted = false;

function timeout(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function freePort() {
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  return port;
}
async function stopChild() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const result = await Promise.race([once(child, 'exit').then(() => 'exited'), timeout(10000).then(() => 'timeout')]);
  if (result === 'timeout') { child.kill('SIGKILL'); await once(child, 'exit'); }
}
function client(base) {
  let cookie = '';
  return async function request(method, endpoint, data) {
    const headers = { Origin: base };
    if (cookie) headers.Cookie = cookie;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + endpoint, {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(10000)
    });
    const updated = response.headers.get('set-cookie');
    if (updated) cookie = updated.split(';')[0];
    const text = await response.text();
    let body;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return { status: response.status, body };
  };
}
async function runChecks(base) {
  const guest = client(base);
  const viewerClient = client(base);
  const adminClient = client(base);
  assert.equal((await guest('GET', '/api/forum/topics')).status, 200, '游客应能查询话题');
  assert.equal((await guest('GET', '/api/forum/posts')).status, 200, '游客应能查询文章摘要');
  assert.equal((await guest('POST', '/api/forum/topics', {name:'forbidden', description:'test'})).status, 401, '游客不能创建话题');
  assert.equal((await viewerClient('POST', '/api/viewer/register', {username:viewer, password:viewerPassword})).status, 201, '用户注册');
  assert.equal((await viewerClient('POST', '/api/viewer/login', {username:viewer, password:viewerPassword})).status, 200, '用户登录');
  assert.equal((await adminClient('POST', '/api/admin/login', {username:'test_admin', password:adminPassword})).status, 200, '管理员登录');
  assert.equal((await viewerClient('POST', '/api/admin/forum/topics/1/review', {approved:true})).status, 403, '普通用户不能审核');
  assert.equal((await viewerClient('POST', '/api/forum/topics', {name:'测试话题', description:'联调验证'})).status, 200, '提交话题');
  assert.equal((await guest('GET', '/api/forum/topics')).body.length, 0, '未审核话题不可见');
  const pending = await adminClient('GET', '/api/admin/forum/topics/pending');
  assert.equal(pending.status, 200, '查看待审核话题');
  assert.equal(pending.body.length, 1, '待审核话题数量');
  const topicId = pending.body[0].id;
  assert.equal((await adminClient('POST', `/api/admin/forum/topics/${topicId}/review`, {approved:true, reason:''})).status, 200, '审核话题');
  assert.equal((await guest('GET', '/api/forum/topics')).body.length, 1, '审核后话题可见');
  assert.equal((await viewerClient('POST', `/api/forum/topics/${topicId}/follow`, {follow:true})).status, 200, '关注话题');
  assert.equal((await viewerClient('GET', '/api/forum/follows')).body.length, 1, '关注列表');
  const longBody = '联调验证正文' + '字'.repeat(180);
  assert.equal((await viewerClient('POST', '/api/forum/posts', {topicId, title:'测试文章', body:longBody})).status, 200, '提交文章');
  assert.equal((await guest('GET', '/api/forum/posts')).body.length, 0, '待审核文章不可见');
  const pendingPosts = await adminClient('GET', '/api/admin/forum/posts/pending');
  assert.equal(pendingPosts.status, 200, '查看待审核文章');
  assert.equal(pendingPosts.body.length, 1, '待审核文章数量');
  const postId = pendingPosts.body[0].id;
  assert.equal((await adminClient('POST', `/api/admin/forum/posts/${postId}/review`, {approved:true, reason:''})).status, 200, '审核文章');
  const summaries = await guest('GET', '/api/forum/posts');
  assert.equal(summaries.body.length, 1, '审核后文章列表');
  assert.ok(summaries.body[0].summary.length <= 100, '游客摘要应截断');
  assert.equal((await guest('GET', `/api/forum/posts/${postId}`)).status, 401, '游客不能读取全文');
  assert.equal((await viewerClient('GET', `/api/forum/posts/${postId}`)).body.body, longBody, '登录用户读取全文');
  assert.equal((await viewerClient('POST', '/api/forum/privacy', {showPosts:false, showFollows:false})).status, 200, '更新隐私');
  const [users] = await connection.execute(`SELECT id FROM \`${database}\`.resource_users WHERE username=?`, [viewer]);
  const profile = await guest('GET', `/api/forum/users/${users[0].id}`);
  assert.equal(profile.status, 200, '查询用户主页');
  assert.equal(profile.body.showPosts, false, '文章隐私设置');
  assert.equal(profile.body.showFollows, false, '关注隐私设置');
  assert.equal(profile.body.posts.length, 0, '隐藏文章');
  assert.equal(profile.body.topics.length, 0, '隐藏关注');
  console.log('通过：注册登录、话题审核、关注、文章审核、游客摘要及隐私设置');
}
async function main() {
  const adminSecret = fs.readFileSync(rdsPasswordFile, 'utf8').trim();
  connection = await mysql.createConnection({ host, user:'admin', password:adminSecret,
    ssl:{ ca:fs.readFileSync(caFile), rejectUnauthorized:true, verifyIdentity:true }, connectTimeout:10000 });
  try {
    const [existing] = await connection.execute('SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME=?', [database]);
    if (existing.length) throw new Error('随机测试数据库名称冲突');
    await connection.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    databaseCreated = true;
    await connection.query(`USE \`${database}\``);
    await connection.query('CREATE TABLE resource_users (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, username VARCHAR(64) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, role VARCHAR(16) NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, avatar MEDIUMBLOB NULL, avatar_type VARCHAR(32) NULL)');
    const schema = fs.readFileSync(schemaFile, 'utf8').replace(/^--.*$/gm, '');
    for (const statement of schema.split(';').map(value => value.trim()).filter(Boolean)) await connection.query(statement);
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const logFile = fs.openSync(path.join(temporaryDirectory, 'server.log'), 'w', 0o600);
    const jdbc = `jdbc:mysql://${host}:3306/${database}?sslMode=VERIFY_IDENTITY&trustCertificateKeyStoreUrl=file:${trustStore}&trustCertificateKeyStorePassword=changeit`;
    child = spawn('/usr/lib/jvm/java-17-amazon-corretto/bin/java', ['-Xmx128m', '-jar', jar, `--server.port=${port}`], {
      cwd: temporaryDirectory,
      env: { PATH:process.env.PATH, RESOURCE_DB_URL:jdbc, RESOURCE_DB_USER:'admin', RESOURCE_DB_PASSWORD:adminSecret,
        RESOURCE_BOOTSTRAP_ADMIN:'test_admin', RESOURCE_BOOTSTRAP_PASSWORD:adminPassword,
        RESOURCE_STORAGE_ROOT:path.join(temporaryDirectory,'storage'), FASTDFS_UPLOAD_COMMAND:'/bin/false', FASTDFS_DOWNLOAD_COMMAND:'/bin/false', FASTDFS_DELETE_COMMAND:'/bin/false' },
      stdio:['ignore', logFile, logFile]
    });
    fs.closeSync(logFile);
    for (let i=0; i<60; i++) {
      if (child.exitCode !== null) throw new Error('测试应用启动失败，请检查隔离日志');
      try { if ((await fetch(base + '/api/viewer/session', {signal:AbortSignal.timeout(1000)})).ok) break; } catch { }
      if (i === 59) throw new Error('测试应用启动超时');
      await timeout(500);
    }
    await runChecks(base);
  } finally {
    await stopChild();
    if (databaseCreated) {
      if (!/^forum_test_[a-f0-9]{16}$/.test(database)) throw new Error('拒绝清理非测试数据库');
      await connection.query(`DROP DATABASE \`${database}\``);
      console.log('隔离测试数据库已清理');
    }
    await connection.end();
    fs.rmSync(temporaryDirectory, { recursive:true, force:true });
  }
}
process.on('SIGINT', () => { interrupted=true; child?.kill('SIGTERM'); });
process.on('SIGTERM', () => { interrupted=true; child?.kill('SIGTERM'); });
main().catch(error => { console.error('隔离联调失败:', error.message); if (interrupted) console.error('测试被中断'); process.exitCode = 1; });
