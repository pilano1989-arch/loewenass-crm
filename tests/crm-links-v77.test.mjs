import assert from 'node:assert/strict';
import test from 'node:test';
import {crmLinksApi} from '../worker/crm-links-api.mjs';

const userId = '11111111-1111-4111-8111-111111111111';
const env = {SUPABASE_URL: 'https://synthetic.supabase.test', SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable-key'};
const request = (headers = {}, method = 'GET') => new Request('https://pillig-koeln.de/api/crm/links', {method, headers});
const authorized = {authorization: 'Bearer synthetic-existing-employee-session'};
const fixture = (role = 'advisor', active = true) => {
  const calls = [];
  return {calls, fetch: async (url, options) => {
    calls.push({url, options});
    if(url.endsWith('/rpc/la_management_v100'))return Response.json(JSON.parse(options.body).p_data.documents.map(d=>({...d,state:'unreviewed',allowed:true})));
    if (url.endsWith('/auth/v1/user')) return Response.json({id: userId, user_metadata: {role: 'admin'}});
    return Response.json([{id: userId, role, is_active: active}]);
  }};
};

test('no directory or upstream request is exposed to anonymous, cross-site or mutation requests', async () => {
  const upstream = fixture();
  for (const [req, status] of [[request(), 401], [request({...authorized, origin: 'https://other.test'}), 403], [request({...authorized, 'sec-fetch-site': 'cross-site'}), 403], [request(authorized, 'POST'), 405]]) {
    const response = await crmLinksApi(req, env, upstream.fetch);
    assert.equal(response.status, status);
    assert.ok(!('groups' in await response.json()));
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  assert.equal(upstream.calls.length, 0);
});

test('all active internal roles receive the same directory after live session and own-profile verification', async () => {
  for (const role of ['advisor', 'backoffice', 'admin']) {
    const upstream = fixture(role);
    const response = await crmLinksApi(request(authorized), env, upstream.fetch);
    assert.equal(response.status, 200);
    const {groups} = await response.json();
    assert.equal(groups.flatMap(group => group.links).length, 6);
    assert.ok(groups.every(group => group.links.every(link => new URL(link.href).protocol === 'https:')));
    assert.equal(upstream.calls.length, 3);
    assert.equal(upstream.calls[0].options.headers.authorization, authorized.authorization);
    const profileQuery = new URL(upstream.calls[1].url);
    assert.equal(profileQuery.searchParams.get('id'), 'eq.' + userId);
    assert.equal(profileQuery.searchParams.get('select'), 'id,role,is_active');
  }
});

test('customer, inactive and unrecognized roles cannot gain link access through editable auth metadata', async () => {
  for (const [role, active] of [['customer', true], ['advisor', false], ['admin', false], ['unexpected', true]]) {
    const upstream = fixture(role, active);
    const response = await crmLinksApi(request(authorized), env, upstream.fetch);
    assert.equal(response.status, 403);
    assert.ok(!('groups' in await response.json()));
  }
});

test('expired sessions and unavailable upstream services fail without exposing directory contents', async () => {
  for (const [fetcher, status] of [[async () => Response.json({error: 'expired'}, {status: 401}), 401], [async () => {throw Error('offline');}, 503]]) {
    const response = await crmLinksApi(request(authorized), env, fetcher);
    assert.equal(response.status, status);
    assert.ok(!('groups' in await response.json()));
  }
  assert.equal(await crmLinksApi(new Request('https://pillig-koeln.de/other'), env), null);
});
