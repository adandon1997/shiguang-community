'use strict';
const byId = id => document.getElementById(id);
async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || '操作失败，请稍后重试');
  return data;
}
async function loadProfile() {
  const response = await fetch('/api/profile');
  if (response.status === 401) { location.replace('/'); return; }
  const profile = await readJson(response);
  byId('profile-name').textContent = profile.username;
  byId('profile-username').textContent = profile.username;
  byId('profile-role').textContent = profile.role === 'admin' ? '管理员' : '前台用户';
  const image = byId('profile-avatar');
  image.onload = () => { image.hidden = false; byId('avatar-fallback').hidden = true; };
  image.onerror = () => { image.hidden = true; byId('avatar-fallback').hidden = false; };
  image.src = '/api/profile/avatar?v=' + Date.now();
  byId('profile-loading').hidden = true;
  byId('profile-content').hidden = false;
}
byId('avatar-form').addEventListener('submit', async event => {
  event.preventDefault();
  const message = byId('avatar-message');
  const file = byId('avatar-file').files[0];
  if (!file || file.size > 1048576) { message.textContent = '请选择不超过 1 MB 的图片'; return; }
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    const body = new FormData(); body.append('file', file);
    await readJson(await fetch('/api/profile/avatar', { method: 'POST', body }));
    event.target.reset(); await loadProfile(); message.textContent = '头像已更新';
  } catch (error) { message.textContent = error.message; }
  finally { button.disabled = false; }
});
byId('password-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  const message = byId('password-message');
  button.disabled = true;
  try {
    await readJson(await fetch('/api/profile/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oldPassword: byId('old-password').value, newPassword: byId('new-password').value }) }));
    location.replace('/?passwordChanged=1');
  } catch (error) { message.textContent = error.message; }
  finally { button.disabled = false; }
});
loadProfile().catch(() => { byId('profile-loading').textContent = '个人资料加载失败，请刷新重试。'; });
