import test from 'node:test';
import assert from 'node:assert/strict';

const api = 'http://127.0.0.1:8000';
const mail = 'http://127.0.0.1:8026';

async function createAccount(email) {
  const requested = await fetch(api + '/v1/auth/register', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email}),
  });
  assert.equal(requested.status, 202);

  const mailbox = await (await fetch(mail + '/api/v1/messages')).json();
  const message = [...mailbox.messages]
    .filter(item => item.To?.some(recipient => recipient.Address === email))
    .sort((left, right) => Date.parse(right.Created) - Date.parse(left.Created))[0];
  assert.ok(message);
  const detail = await (await fetch(mail + `/api/v1/message/${message.ID}`)).json();
  const code = (detail.Text || detail.TextBody || '').match(/\b\d{6}\b/)?.[0];
  assert.ok(code);

  const verified = await fetch(api + '/v1/auth/verify', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({email, code, accepted_policy:'pilot-1'}),
  });
  assert.equal(verified.status, 200);
  const session = await verified.json();
  return {email, refresh: session.refresh_token, authorization: `Bearer ${session.access_token}`};
}

test('business ownership, locations, hours and staff invitation are tenant-scoped', async context => {
  const suffix = Date.now();
  const owner = await createAccount(`owner-${suffix}@example.fi`);
  const staff = await createAccount(`staff-${suffix}@example.fi`);
  const outsider = await createAccount(`outsider-${suffix}@example.fi`);

  const createBusiness = await fetch(api + '/v1/businesses', {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      name: 'Pilot Café',
      description: 'Local test business',
      description_fi: 'Paikallinen testikahvila',
      description_en: 'Local test café',
      category: 'cafe',
      price_level: 2,
    }),
  });
  assert.equal(createBusiness.status, 201);
  const business = await createBusiness.json();
  assert.equal(business.role, 'owner');

  const ownerDeleteBlocked = await fetch(api + '/v1/me', {
    method: 'DELETE',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({email_confirmation: owner.email}),
  });
  assert.equal(ownerDeleteBlocked.status, 409);

  const list = await (await fetch(api + '/v1/businesses', {
    headers: {authorization: owner.authorization},
  })).json();
  assert.ok(list.some(item => item.id === business.id));

  const forbidden = await fetch(api + `/v1/businesses/${business.id}`, {
    headers: {authorization: outsider.authorization},
  });
  assert.equal(forbidden.status, 404);

  const locationResponse = await fetch(api + `/v1/businesses/${business.id}/locations`, {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      name: 'Kuopio Centre',
      address: 'Example Street 1',
      city: 'Kuopio',
      postal_code: '70100',
      country: 'FI',
      time_zone: 'Europe/Helsinki',
      latitude: 62.8924,
      longitude: 27.6782,
    }),
  });
  assert.equal(locationResponse.status, 201);
  const location = await locationResponse.json();

  context.after(async () => {
    for(const user of [owner,staff]) {
      const result=await fetch(api+'/v1/businesses/'+business.id,{
        method:'PATCH', headers:{authorization:user.authorization,'content-type':'application/json'},
        body:JSON.stringify({published:false}),
      });
      if(result.ok) return;
    }
    assert.fail('Failed to unpublish test business');
  });
  const publishOffer = (user,confirm) => fetch(api+'/v1/businesses/'+business.id+'/offers',{
    method:'POST',headers:{authorization:user.authorization,'content-type':'application/json'},
    body:JSON.stringify({title_fi:'Etu',title_en:'Offer',description_fi:'Kaksi yhden hinnalla',description_en:'Two for one',days:1,confirm}),
  });
  assert.equal((await publishOffer(outsider,true)).status,404);
  assert.equal((await publishOffer(owner,false)).status,422);
  assert.equal((await publishOffer(owner,true)).status,201);
  const publishLocation = await fetch(api + `/v1/businesses/${business.id}/locations/${location.id}`, {
    method: 'PATCH',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({published: true}),
  });
  assert.equal(publishLocation.status, 200);
  const publishBusiness = await fetch(api + `/v1/businesses/${business.id}`, {
    method: 'PATCH',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({published: true}),
  });
  assert.equal(publishBusiness.status, 200);

  const filteredDiscovery = await fetch(
    api + '/v1/discover?lang=fi&city=Kuopio&category=cafe&price_min=2&price_max=2',
  );
  assert.equal(filteredDiscovery.status, 200);
  const filteredVenues = await filteredDiscovery.json();
  const pilotVenue = filteredVenues.find(item => item.location_id === location.id);
  assert.equal(pilotVenue.description, 'Paikallinen testikahvila');
  assert.equal(pilotVenue.price_level, 2);

  const nearby = await (await fetch(
    api + '/v1/discover?latitude=62.8925&longitude=27.6783&radius_km=2',
  )).json();
  assert.ok(nearby.some(item => item.location_id === location.id && item.distance_km < 1));

  const publicLocation = await fetch(api + `/v1/public/locations/${location.slug}?lang=en`);
  assert.equal(publicLocation.status, 200);
  assert.equal((await publicLocation.json()).description, 'Local test café');

  const localTime = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Helsinki',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date()).map(part => [part.type, part.value]));
  const weekday = {Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6}[localTime.weekday];
  const minuteOfDay = Number(localTime.hour) * 60 + Number(localTime.minute);
  const opening = Math.max(0, minuteOfDay - 2);
  const closing = Math.min(1439, minuteOfDay + 8);
  const todayHours = await fetch(
    api + `/v1/businesses/${business.id}/locations/${location.id}/hours`,
    {
      method: 'PUT',
      headers: {authorization: owner.authorization, 'content-type': 'application/json'},
      body: JSON.stringify([{
        weekday,
        closed: false,
        opens_at: `${String(Math.floor(opening / 60)).padStart(2, '0')}:${String(opening % 60).padStart(2, '0')}`,
        closes_at: `${String(Math.floor(closing / 60)).padStart(2, '0')}:${String(closing % 60).padStart(2, '0')}`,
      }]),
    },
  );
  assert.equal(todayHours.status, 200);
  if (minuteOfDay < 1431) {
    const openNow = await (await fetch(
      api + '/v1/discover?city=Kuopio&category=cafe&open_now=true',
    )).json();
    assert.ok(openNow.some(item => item.location_id === location.id));
  }
  const hoursResponse = await fetch(
    api + `/v1/businesses/${business.id}/locations/${location.id}/hours`,
    {
      method: 'PUT',
      headers: {authorization: owner.authorization, 'content-type': 'application/json'},
      body: JSON.stringify([
        {weekday: 0, closed: false, opens_at: '09:00', closes_at: '17:00'},
        {weekday: 6, closed: true, opens_at: null, closes_at: null},
      ]),
    },
  );
  assert.equal(hoursResponse.status, 200);
  const hours = await hoursResponse.json();
  assert.equal(hours.find(item => item.weekday === 0).opens_at, '09:00:00');
  assert.equal(hours.find(item => item.weekday === 6).closed, true);

  const inviteResponse = await fetch(api + `/v1/businesses/${business.id}/invitations`, {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({email: staff.email, role: 'staff', location_ids: [location.id]}),
  });
  assert.equal(inviteResponse.status, 201);

  const mailbox = await (await fetch(mail + '/api/v1/messages')).json();
  const inviteEmail = [...mailbox.messages]
    .filter(item => item.To?.some(recipient => recipient.Address === staff.email))
    .find(item => item.Subject.startsWith('Invitation to join'));
  assert.ok(inviteEmail);
  const inviteBody = await (await fetch(mail + `/api/v1/message/${inviteEmail.ID}`)).json();
  const token = (inviteBody.Text || inviteBody.TextBody || '').match(/[?&]token=([A-Za-z0-9_-]+)/)?.[1];
  assert.ok(token);

  const acceptResponse = await fetch(api + '/v1/invitations/accept', {
    method: 'POST',
    headers: {authorization: staff.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({token}),
  });
  assert.equal(acceptResponse.status, 200);
  assert.equal((await acceptResponse.json()).role, 'staff');

  const team = await (await fetch(api + `/v1/businesses/${business.id}/team`, {
    headers: {authorization: owner.authorization},
  })).json();
  assert.equal(team.find(member => member.email === staff.email).role, 'staff');

  const programResponse = await fetch(api + `/v1/businesses/${business.id}/programs`, {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      name: 'Coffee card',
      stamp_target: 10,
      max_stamps_per_visit: 2,
      reward_title_fi: 'Ilmainen kahvi',
      reward_title_en: 'Free coffee',
      reward_terms_fi: 'Yksi kahvi',
      reward_terms_en: 'One coffee',
      reward_valid_days: 90,
    }),
  });
  assert.equal(programResponse.status, 201);
  const program = await programResponse.json();
  const publicProgram = await fetch(api + `/v1/public/programs/${program.id}`);
  assert.equal(publicProgram.status, 200);

  const membershipResponse = await fetch(api + '/v1/memberships', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({program_id: program.id, marketing_consent: false}),
  });
  assert.equal(membershipResponse.status, 201);
  const membership = await membershipResponse.json();
  assert.equal(membership.marketing_consent, false);

  const consentResponse = await fetch(api + '/v1/me/consents', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      purpose: 'marketing',
      granted: true,
      policy_version: 'pilot-1',
      business_id: business.id,
      program_id: program.id,
    }),
  });
  assert.equal(consentResponse.status, 201);
  const updatedMembership = await (await fetch(api + '/v1/memberships', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({program_id: program.id, marketing_consent: false}),
  })).json();
  assert.equal(updatedMembership.marketing_consent, true);

  const withdrawConsent = await fetch(api + '/v1/me/consents', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      purpose: 'marketing',
      granted: false,
      policy_version: 'pilot-1',
      business_id: business.id,
      program_id: program.id,
    }),
  });
  assert.equal(withdrawConsent.status, 201);
  const withdrawnMembership = await (await fetch(api + '/v1/memberships', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({program_id: program.id, marketing_consent: true}),
  })).json();
  assert.equal(withdrawnMembership.marketing_consent, false);
  const consentHistory = await (await fetch(api + '/v1/me/consents', {
    headers: {authorization: outsider.authorization},
  })).json();
  assert.equal(
    consentHistory.find(item => item.business_id === business.id && item.program_id === program.id).granted,
    false,
  );
  await fetch(api + '/v1/me/consents', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      purpose: 'marketing',
      granted: true,
      policy_version: 'pilot-1',
      business_id: business.id,
      program_id: program.id,
    }),
  });

  async function earnStamps(reference, count) {
    const tokenResponse = await fetch(api + '/v1/scan-tokens', {
      method: 'POST',
      headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
      body: JSON.stringify({purpose: 'earn', location_id: location.id, program_id: program.id}),
    });
    assert.equal(tokenResponse.status, 201);
    const scan = await tokenResponse.json();

    const previewResponse = await fetch(api + '/v1/scans/preview', {
      method: 'POST',
      headers: {authorization: staff.authorization, 'content-type': 'application/json'},
      body: JSON.stringify({token: scan.token}),
    });
    assert.equal(previewResponse.status, 200);
    assert.equal((await previewResponse.json()).purpose, 'earn');

    const issueResponse = await fetch(api + '/v1/stamps', {
      method: 'POST',
      headers: {
        authorization: staff.authorization,
        'content-type': 'application/json',
        'Idempotency-Key': `visit-${reference}`,
      },
      body: JSON.stringify({
        token: scan.token,
        purchase_reference: reference,
        stamp_count: count,
      }),
    });
    assert.equal(issueResponse.status, 200);
    const result = await issueResponse.json();
    if (reference.endsWith('-1')) {
      const replay = await fetch(api + '/v1/stamps', {
        method: 'POST',
        headers: {
          authorization: staff.authorization,
          'content-type': 'application/json',
          'Idempotency-Key': `visit-${reference}`,
        },
        body: JSON.stringify({
          token: scan.token,
          purchase_reference: reference,
          stamp_count: count,
        }),
      });
      assert.equal(replay.status, 200);
      assert.equal((await replay.json()).visit_id, result.visit_id);
    }
    return result;
  }

  for (let visit = 1; visit <= 9; visit += 1) {
    const result = await earnStamps(`purchase-${suffix}-${visit}`, 1);
    assert.equal(result.stamp_balance, visit);
    assert.equal(result.rewards_unlocked.length, 0);
  }
  const doubleStamp = await earnStamps(`purchase-${suffix}-double`, 2);
  assert.equal(doubleStamp.rewards_unlocked.length, 1);
  assert.equal(doubleStamp.stamp_balance, 1);

  const wallet = await (await fetch(api + '/v1/me/wallet', {
    headers: {authorization: outsider.authorization},
  })).json();
  assert.equal(wallet.memberships.find(item => item.id === membership.id).stamp_balance, 1);
  assert.equal(wallet.rewards.filter(item => item.status === 'available').length, 1);

  const reward = doubleStamp.rewards_unlocked[0];
  const redeemTokenResponse = await fetch(api + '/v1/scan-tokens', {
    method: 'POST',
    headers: {authorization: outsider.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({purpose: 'redeem', location_id: location.id, reward_id: reward.id}),
  });
  assert.equal(redeemTokenResponse.status, 201);
  const redeemToken = await redeemTokenResponse.json();
  const redeemPreview = await fetch(api + '/v1/scans/preview', {
    method: 'POST',
    headers: {authorization: staff.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({token: redeemToken.token}),
  });
  assert.equal(redeemPreview.status, 200);
  assert.equal((await redeemPreview.json()).purpose, 'redeem');

  const redeemRequest = {
    method: 'POST',
    headers: {
      authorization: staff.authorization,
      'content-type': 'application/json',
      'Idempotency-Key': `redeem-${suffix}`,
    },
    body: JSON.stringify({token: redeemToken.token}),
  };
  const [redeemed, duplicateRedemption] = await Promise.all([
    fetch(api + `/v1/rewards/${reward.id}/redeem`, redeemRequest),
    fetch(api + `/v1/rewards/${reward.id}/redeem`, redeemRequest),
  ]);
  assert.equal(redeemed.status, 200);
  assert.equal(duplicateRedemption.status, 200);
  const redemption = await redeemed.json();
  assert.equal(redemption.status, 'redeemed');
  assert.equal((await duplicateRedemption.json()).redemption_id, redemption.redemption_id);

  const transactions = await (await fetch(api + '/v1/me/wallet/transactions', {
    headers: {authorization: outsider.authorization},
  })).json();
  assert.ok(transactions.some(entry => entry.type === 'reward_unlocked' && entry.amount === -10));
  assert.ok(transactions.some(entry => entry.type === 'reward_redeemed' && entry.amount === 0));
  const dataExport = await (await fetch(api + '/v1/me/export', {
    method: 'POST',
    headers: {authorization: outsider.authorization},
  })).json();
  assert.ok(dataExport.memberships.some(item => item.id === membership.id));
  assert.ok(dataExport.rewards.some(item => item.id === reward.id));
  assert.ok(dataExport.stamp_ledger.some(item => item.type === 'stamp_issued'));

  const metricsResponse = await fetch(api + `/v1/businesses/${business.id}/metrics`, {
    headers: {authorization: owner.authorization},
  });
  assert.equal(metricsResponse.status, 200);
  const metrics = await metricsResponse.json();
  assert.equal(metrics.visits, 10);
  assert.equal(metrics.unique_members, 1);
  assert.equal(metrics.stamps_issued, 11);
  assert.equal(metrics.revenue_eur, null);

  const reportResponse = await fetch(api + '/v1/ai-reports', {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({business_id: business.id, locale: 'en'}),
  });
  assert.equal(reportResponse.status, 200);
  const report = await reportResponse.json();
  assert.equal(report.provider, 'template');
  assert.equal(report.live_model_configured, false);
  assert.ok(report.evidence.some(item => item.source === 'loyalty.visits'));

  const todayResponse = await fetch(api + `/v1/businesses/${business.id}/today?locale=en`, {
    headers: {authorization: owner.authorization},
  });
  assert.equal(todayResponse.status, 200);
  assert.equal((await todayResponse.json()).provider, 'template');

  const seoResponse = await fetch(api + `/v1/businesses/${business.id}/seo`, {
    headers: {authorization: owner.authorization},
  });
  assert.equal(seoResponse.status, 200);
  assert.equal((await seoResponse.json()).provider, 'rule-based');

  const campaignResponse = await fetch(api + '/v1/campaigns', {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      business_id: business.id,
      title_fi: 'Tervetuloa takaisin',
      title_en: 'Welcome back',
      message_fi: 'Tule käymään tällä viikolla.',
      message_en: 'Visit us this week.',
      offer_fi: 'Yksi lisäleima.',
      offer_en: 'One bonus stamp.',
      audience_type: 'all_consented',
    }),
  });
  assert.equal(campaignResponse.status, 201);
  const campaign = await campaignResponse.json();
  const approvalResponse = await fetch(api + `/v1/campaigns/${campaign.id}/approve`, {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({confirm: true,version:campaign.version}),
  });
  assert.equal(approvalResponse.status, 200);
  assert.equal((await approvalResponse.json()).eligible_count, 1);
  const campaignResults = await (await fetch(api + `/v1/campaigns/${campaign.id}/results`, {
    headers: {authorization: owner.authorization},
  })).json();
  assert.equal(campaignResults.delivery_configured, false);
  assert.equal(campaignResults.sent, null);

  const editResponse = await fetch(api + `/v1/campaigns/${campaign.id}`, {
    method: 'PATCH',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({title_en: 'Updated offer'}),
  });
  assert.equal(editResponse.status, 200);
  assert.equal((await editResponse.json()).status, 'draft');

  const chatResponse = await fetch(api + '/v1/chat', {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({business_id: business.id, message: 'How did the week go?', locale: 'en'}),
  });
  assert.equal(chatResponse.status, 200);
  const chat = await chatResponse.json();
  assert.equal(chat.provider, 'template');
  assert.equal(chat.live_model_configured, false);
  const conversation = await fetch(api + `/v1/conversations/${chat.conversation_id}`, {
    headers: {authorization: owner.authorization},
  });
  assert.equal(conversation.status, 200);
  assert.equal((await conversation.json()).messages.length, 2);

  const feedbackResponse = await fetch(api + '/v1/ai-feedback', {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({
      conversation_id: chat.conversation_id,
      message_id: chat.message_id,
      reason: 'not_helpful',
      details: 'Local test feedback',
    }),
  });
  assert.equal(feedbackResponse.status, 201);

  const inboxResponse = await fetch(api + '/v1/me/inbox', {
    headers: {authorization: outsider.authorization},
  });
  assert.equal(inboxResponse.status, 200);
  const inbox = await inboxResponse.json();
  assert.ok(inbox.items.some(item => item.type === 'reward.unlocked'));
  const rewardMessage = inbox.items.find(item => item.type === 'reward.unlocked');
  const readResponse = await fetch(api + `/v1/me/inbox/${rewardMessage.id}/read`, {
    method: 'POST',
    headers: {authorization: outsider.authorization},
  });
  assert.equal(readResponse.status, 200);

  const staffForbidden = await fetch(api + `/v1/businesses/${business.id}/locations`, {
    method: 'POST',
    headers: {authorization: staff.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({name: 'Not allowed', city: 'Kuopio'}),
  });
  assert.equal(staffForbidden.status, 403);

  const staffId = team.find(member => member.email === staff.email).user_id;
  const hideLocation = await fetch(api + `/v1/businesses/${business.id}/locations/${location.id}`, {
    method: 'PATCH',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({published: false}),
  });
  assert.equal(hideLocation.status, 200);
  const hideBusiness = await fetch(api + `/v1/businesses/${business.id}`, {
    method: 'PATCH',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({published: false}),
  });
  assert.equal(hideBusiness.status, 200);
  const promote = await fetch(api + `/v1/businesses/${business.id}/team/${staffId}`, {
    method: 'PATCH',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({role: 'manager', location_ids: []}),
  });
  assert.equal(promote.status, 200);
  const transfer = await fetch(api + `/v1/businesses/${business.id}/transfer-ownership`, {
    method: 'POST',
    headers: {authorization: owner.authorization, 'content-type': 'application/json'},
    body: JSON.stringify({new_owner_user_id: staffId, confirm: true}),
  });
  assert.equal(transfer.status, 200);
  assert.equal((await transfer.json()).new_owner_user_id, staffId);

  const refreshedOwner = await (await fetch(api + '/v1/auth/refresh', {
    method: 'POST',
    headers: {authorization: 'Bearer '+owner.refresh},
  })).json();
  const deleteAfterTransfer = await fetch(api + '/v1/me', {
    method: 'DELETE',
    headers: {
      authorization: `Bearer ${refreshedOwner.access_token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({email_confirmation: owner.email}),
  });
  assert.equal(deleteAfterTransfer.status, 202);

  const revokedAccess = await fetch(api + `/v1/businesses/${business.id}`, {
    headers: {authorization: staff.authorization},
  });
  assert.equal(revokedAccess.status, 200);
});
