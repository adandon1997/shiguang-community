'use strict';

// 仅清理本轮生产验收产生的 e2e_ 临时用户及其内容。
const fs = require('node:fs');
const mysql = require('mysql2/promise');

const dbSettings = readEnvFile(process.env.FORUM_E2E_DB_SETTINGS_FILE);
const databaseUrl = new URL(dbSettings.RESOURCE_DB_URL.replace(/^jdbc:/, ''));
const database = databaseUrl.pathname.replace(/^\//, '');
const rdsAdminPassword = fs.readFileSync(process.env.FORUM_E2E_RDS_PASSWORD_FILE, 'utf8').trim();

function readEnvFile(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const index = line.indexOf('=');
    if (index < 1) continue;
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[line.slice(0, index).trim()] = value;
  }
  return values;
}

function marks(values) {
  return values.map(() => '?').join(',');
}

(async () => {
  if (database !== 'resource_manager') {
    throw new Error('拒绝连接非正式数据库');
  }
  const connection = await mysql.createConnection({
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
    const [users] = await connection.query(
      "SELECT id, username FROM resource_users WHERE username REGEXP '^e2e_[a-z0-9]{16}$' AND created_at >= NOW() - INTERVAL 1 DAY"
    );
    if (!users.length) {
      console.log('未发现待清理的临时测试用户');
      return;
    }
    const userIds = users.map(user => Number(user.id));
    const [topics] = await connection.query(
      `SELECT id FROM forum_topics WHERE creator_id IN (${marks(userIds)})`,
      userIds
    );
    const [posts] = await connection.query(
      `SELECT id FROM forum_posts WHERE author_id IN (${marks(userIds)})`,
      userIds
    );
    const topicIds = topics.map(topic => Number(topic.id));
    const postIds = posts.map(post => Number(post.id));
    await connection.beginTransaction();
    try {
      if (postIds.length) {
        const postMarks = marks(postIds);
        await connection.query(`DELETE FROM forum_post_reviews WHERE post_id IN (${postMarks})`, postIds);
        await connection.query(`DELETE FROM forum_post_images WHERE post_id IN (${postMarks})`, postIds);
        await connection.query(`DELETE FROM forum_post_topics WHERE post_id IN (${postMarks})`, postIds);
        await connection.query(`DELETE FROM forum_posts WHERE id IN (${postMarks})`, postIds);
      }
      if (topicIds.length) {
        const topicMarks = marks(topicIds);
        await connection.query(`DELETE FROM forum_topic_reviews WHERE topic_id IN (${topicMarks})`, topicIds);
        await connection.query(`DELETE FROM forum_topic_follows WHERE topic_id IN (${topicMarks})`, topicIds);
        await connection.query(`DELETE FROM forum_post_topics WHERE topic_id IN (${topicMarks})`, topicIds);
        await connection.query(`DELETE FROM forum_topics WHERE id IN (${topicMarks})`, topicIds);
      }
      const userMarks = marks(userIds);
      await connection.query(`DELETE FROM forum_assets WHERE owner_id IN (${userMarks})`, userIds);
      await connection.query(`DELETE FROM forum_user_privacy WHERE user_id IN (${userMarks})`, userIds);
      await connection.query(`DELETE FROM forum_topic_follows WHERE user_id IN (${userMarks})`, userIds);
      await connection.query(`DELETE FROM resource_users WHERE id IN (${userMarks})`, userIds);
      await connection.commit();
      console.log(JSON.stringify({
        cleanup: 'done',
        users: users.map(user => user.username),
        topicCount: topicIds.length,
        postCount: postIds.length
      }));
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  } finally {
    await connection.end();
  }
})().catch(error => {
  console.error('临时测试数据清理失败：', error.message);
  process.exitCode = 1;
});
