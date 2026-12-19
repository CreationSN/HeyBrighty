import test from 'node:test';
import assert from 'node:assert/strict';

const api = 'http://127.0.0.1:8000';
const mail = 'http://127.0.0.1:8026';

test('email code creates, verifies and refreshes a session', async () => {
  const email = `pilot-${Date.now()}@example.fi`;
  const codeResponse = await fetch(api + '/v1/auth/codes', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email}),
  });
  assert.equal(codeResponse.status, 202);

  const mailbox = await (await fetch(mail + '/api/v1/messages')).json();
  const message = mailbox.messages.find(item =>
    item.To?.some(recipient => recipient.Address === email));
  assert.ok(message);

  const body = await (await fetch(mail + `/api/v1/message/${message.ID}`)).json();
  const text = body.Text || body.TextBody || '';
  const code = text.match(/\b\d{6}\b/)?.[0];
  assert.ok(code);

  assert.equal((await fetch(api+'/v1/auth/verify',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,code}),
  })).status,422);
  const verifyResponse = await fetch(api + '/v1/auth/verify', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email, code, accepted_policy:'pilot-1'}),
  });
  assert.equal(verifyResponse.status, 200);
  const session = await verifyResponse.json();
  assert.ok(session.access_token);

  const auth = {authorization: `Bearer ${session.access_token}`};
  assert.equal((await fetch(api + '/v1/admin/health')).status, 401);
  assert.equal((await fetch(api + '/v1/admin/health', {headers: auth})).status, 403);
  assert.equal((await fetch(api + '/v1/admin/operations', {headers: auth})).status, 403);
  const meResponse = await fetch(api + '/v1/me', {headers: auth});
  assert.equal(meResponse.status, 200);
  const me = await meResponse.json();
  assert.equal(me.email, email);
  assert.equal(me.profile.language, 'fi');

  const profileResponse = await fetch(api + '/v1/me/profile', {
    method: 'PATCH',
    headers: {...auth, 'content-type': 'application/json'},
    body: JSON.stringify({display_name: 'Pilot Customer', avatar_url: 'https://example.fi/avatar.png'}),
  });
  assert.equal(profileResponse.status, 200);
  assert.equal((await profileResponse.json()).profile.display_name, 'Pilot Customer');

  const preferenceResponse = await fetch(api + '/v1/me/preferences', {
    method: 'PATCH',
    headers: {...auth, 'content-type': 'application/json'},
    body: JSON.stringify({language: 'en', time_zone: 'Europe/Helsinki'}),
  });
  assert.equal(preferenceResponse.status, 200);
  assert.equal((await preferenceResponse.json()).profile.language, 'en');

  const consentResponse = await fetch(api + '/v1/me/consents', {
    method: 'POST',
    headers: {...auth, 'content-type': 'application/json'},
    body: JSON.stringify({purpose: 'marketing', granted: false, policy_version: 'pilot-1'}),
  });
  assert.equal(consentResponse.status, 201);
  assert.equal((await consentResponse.json()).granted, false);

  const deviceResponse = await fetch(api + '/v1/devices', {
    method: 'POST',
    headers: {...auth, 'content-type': 'application/json'},
    body: JSON.stringify({platform: 'android', token: `ExpoPushToken[${email}]`}),
  });
  assert.equal(deviceResponse.status, 201);
  const device = await deviceResponse.json();
  assert.equal(device.platform, 'android');

  const refreshResponse = await fetch(api + '/v1/auth/refresh', {
    method: 'POST',
    headers: {authorization: 'Bearer ' + session.refresh_token},
  });
  assert.equal(refreshResponse.status, 200);
  const refreshed = await refreshResponse.json();
  assert.ok(refreshed.refresh_token);
  assert.notEqual(refreshed.refresh_token, session.refresh_token);
  for (const token of [session.refresh_token, refreshed.access_token]) {
    assert.equal((await fetch(api + '/v1/auth/refresh', {
      method:'POST', headers:{authorization:'Bearer ' + token},
    })).status,401);
  }
  assert.notEqual(refreshed.access_token, session.access_token);

  const sessionsResponse = await fetch(api + '/v1/sessions', {
    headers: {authorization: `Bearer ${refreshed.access_token}`},
  });
  assert.equal(sessionsResponse.status, 200);
  assert.ok((await sessionsResponse.json()).length >= 1);

  const exportResponse = await fetch(api + '/v1/me/export', {
    method: 'POST',
    headers: {authorization: `Bearer ${refreshed.access_token}`},
  });
  assert.equal(exportResponse.status, 200);
  const exported = await exportResponse.json();
  assert.equal(exported.account.email, email);
  assert.equal(exported.profile.display_name, 'Pilot Customer');
  assert.equal(exported.devices[0].platform, 'android');

  const removeDeviceResponse = await fetch(api + `/v1/devices/${device.id}`, {
    method: 'DELETE',
    headers: {authorization: `Bearer ${refreshed.access_token}`},
  });
  assert.equal(removeDeviceResponse.status, 200);

  const logoutResponse = await fetch(api + '/v1/auth/logout', {
    method: 'POST',
    headers: {authorization: `Bearer ${refreshed.access_token}`},
  });
  assert.equal(logoutResponse.status, 200);
  assert.equal((await logoutResponse.json()).ok, true);

  const recoveryResponse = await fetch(api + '/v1/auth/recovery', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email}),
  });
  assert.equal(recoveryResponse.status, 202);
  const recoveryMessages = await (await fetch(mail + '/api/v1/messages')).json();
  const recoveryMessage = [...recoveryMessages.messages]
    .sort((left, right) => Date.parse(right.Created) - Date.parse(left.Created))
    .find(item => item.To?.some(recipient => recipient.Address === email));
  assert.ok(recoveryMessage);
  const recoveryBody = await (await fetch(mail + `/api/v1/message/${recoveryMessage.ID}`)).json();
  const recoveryCode = (recoveryBody.Text || recoveryBody.TextBody || '').match(/\b\d{6}\b/)?.[0];
  assert.ok(recoveryCode);
  const recoverySession = await (await fetch(api + '/v1/auth/verify', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email, code: recoveryCode}),
  })).json();
  assert.ok(recoverySession.access_token);

  const deleteResponse = await fetch(api + '/v1/me', {
    method: 'DELETE',
    headers: {authorization: `Bearer ${recoverySession.access_token}`, 'content-type': 'application/json'},
    body: JSON.stringify({email_confirmation: email}),
  });
  assert.equal(deleteResponse.status, 202);
  assert.equal((await deleteResponse.json()).status, 'queued');
});

test('invalid codes are rejected', async () => {
  const response = await fetch(api + '/v1/auth/verify', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email: 'invalid@example.fi', code: '000000'}),
  });
  assert.equal(response.status, 401);
});

test('email-code verification attempts are limited', async () => {
  const email = `attempt-limit-${Date.now()}@example.fi`;
  const request = await fetch(api + '/v1/auth/codes', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email}),
  });
  assert.equal(request.status, 202);
  const mailbox = await (await fetch(mail + '/api/v1/messages')).json();
  const message = mailbox.messages.find(item =>
    item.To?.some(recipient => recipient.Address === email));
  assert.ok(message);
  const detail = await (await fetch(mail + `/api/v1/message/${message.ID}`)).json();
  const code = (detail.Text || detail.TextBody || '').match(/\b\d{6}\b/)?.[0];
  assert.ok(code);
  const incorrectCode = code === '999999' ? '999998' : '999999';

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(api + '/v1/auth/verify', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({email, code: incorrectCode}),
    });
    assert.equal(response.status, 401);
  }
  const exhausted = await fetch(api + '/v1/auth/verify', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email, code}),
  });
  assert.equal(exhausted.status, 401);
});

test('email-code requests are rate limited', async () => {
  const email = `request-limit-${Date.now()}@example.fi`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(api + '/v1/auth/codes', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({email}),
    });
    assert.equal(response.status, 202);
  }
  const limited = await fetch(api + '/v1/auth/codes', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email}),
  });
  assert.equal(limited.status, 429);
});
