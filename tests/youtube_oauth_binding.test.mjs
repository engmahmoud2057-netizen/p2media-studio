import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet as start, signOAuthState, YOUTUBE_OAUTH_SCOPES } from '../functions/api/oauth/youtube/start.js';
import { onRequestGet as callback } from '../functions/api/oauth/youtube/callback.js';

test('OAuth start requests force-ssl and explicit analytics, upload and read scopes', async () => {
  const env={TAMANINA_YOUTUBE_CLIENT_ID:'fixture',TAMANINA_YOUTUBE_CLIENT_SECRET:'fixture-secret',FOUNDER_AUTH_TOKEN:'fixture-auth'};
  const req=new Request('https://fixture.invalid/api/oauth/youtube/start?channel_id=tamanina_space');
  const r=await start({request:req,env});
  assert.equal(r.status,302);
  const url=new URL(r.headers.get('location'));
  assert.equal(url.hostname,'accounts.google.com');
  for(const name of ['youtube.force-ssl','youtube.upload','youtube.readonly','yt-analytics.readonly']){
    assert.ok(url.searchParams.get('scope').split(' ').includes('https://www.googleapis.com/auth/'+name));
  }
});

test('OAuth callback rejects incompatible grants and keeps previous credentials when replacement cannot be verified', async t => {
  const expected='UC'+'a'.repeat(22), other='UC'+'b'.repeat(22);
  const writes=[];
  const env={TAMANINA_YOUTUBE_CLIENT_ID:'fixture',TAMANINA_YOUTUBE_CLIENT_SECRET:'fixture-secret',FOUNDER_AUTH_TOKEN:'fixture-auth',RESOURCE_ENCRYPTION_KEY:'fixture-encryption',
    DB:{prepare(sql){const q={bind(){return q;},async run(){if (/UPDATE|INSERT/i.test(sql)) writes.push(sql);return {success:true,meta:{changes:1}};},
      async first(){if (/SELECT id FROM studio_resources/.test(sql)) return null; return {id:'tamanina_space',youtube_channel_id:expected,character_bible_json:'{}'};},
      async all(){return {results:[{id:'old',assigned_channels_json:'["tamanina_space"]'}]};} };return q;},
      async batch(){return [];}}};
  const state=await signOAuthState(env,{ts:Date.now(),channel_id:'tamanina_space'});
  const doCallback=()=>callback({env,request:new Request('https://fixture.invalid/api/oauth/youtube/callback?'+new URLSearchParams({code:'fixture-code',state}))});
  let scope=YOUTUBE_OAUTH_SCOPES, googleChannel=other, mineCalls=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'manual');
    if (new URL(url).hostname==='oauth2.googleapis.com') return Response.json({access_token:'fake',refresh_token:'fake-ref',scope});
    mineCalls++;
    return Response.json({items:[{id:googleChannel}]});
  });
  const wrong=await doCallback();
  assert.equal(new URL(wrong.headers.get('location')).searchParams.get('oauth_error'),'youtube_channel_mismatch');
  assert.equal(mineCalls,1);
  assert.deepEqual(writes,[]);
  scope='https://www.googleapis.com/auth/youtube.readonly';
  googleChannel=expected;
  const insufficient=await doCallback();
  assert.equal(new URL(insufficient.headers.get('location')).searchParams.get('oauth_error'),'youtube_scopes_incomplete');
  assert.equal(mineCalls,1);
  assert.deepEqual(writes,[]);
  scope=YOUTUBE_OAUTH_SCOPES;
  const unwritten=await doCallback();
  assert.equal(new URL(unwritten.headers.get('location')).searchParams.get('oauth_error'),'youtube_replacement_unverified');
  assert.ok(writes.some(sql=>/INSERT INTO studio_resources/.test(sql)));
  assert.ok(!writes.some(sql=>/UPDATE studio_resources SET enabled = 0/.test(sql)));
});
