'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {describe,createFeed} = require('../extension/network.js');

function request(name='items', body='[]') {
  return {
    startedDateTime: '2026-01-01T00:00:00Z',
    request: { method:'GET',url:'https://foo:bar@api.example.org/'+name+'?secret=x#fragment' },
    response: { status:200,content:{size:body.length,mimeType:'application/problem+json'} },
    getContent(cb){cb(body,'');}
  };
}
function mock() {
  const hooks = {};
  const api = {
    onNavigated: { addListener(fn){hooks.nav=fn;} },
    onRequestFinished: { addListener(fn){hooks.push=fn;} },
    getHAR(fn){hooks.done=fn;}
  };
  const feed = createFeed(api,rows=>{hooks.rows=rows;});
  return {hooks,feed};
}
test('request listing is lazy and strips user info, search and hash',async()=>{
  const req = request();
  let read = false;
  req.getContent = cb=>{read=true;cb('{"id":1}','');};
  const row = describe(req);
  assert.equal(read,false);
  assert.equal(row.name,'api.example.org/items');
  assert.equal(await row.content(200),'{"id":1}');
  assert.equal(read,true);
});
test('recognizes line feeds by file suffix or MIME type, ignoring query strings',async()=>{
  for (const [name,mime,expected] of [
    ['log.JSONL','text/plain',true], ['logs/a.ndjson','application/octet-stream',true],
    ['log','application/x-ndjson; charset=UTF-8',true], ['log','APPLICATION/JSONL',true],
    ['log','text/jsonlines',true], ['log.json','application/json',false],
    ['path?name=log.jsonl','application/problem+json',false]
  ]) {
    const req = request(name);
    req.response.content.mimeType = mime;
    assert.equal(describe(req).jsonl,expected);
  }
  const raw = '\ufeff\ufeff{"id":1}\n{"id":2}';
  const req = request('events.ndjson',raw);
  req.getContent = done=>done(Buffer.from(raw).toString('base64'),'base64');
  assert.equal(await describe(req).content(1024),raw);
});
test('only JSON, XHR, and fetch traffic over HTTP(S) qualify',()=>{
  const req = request();
  req.response.content.mimeType='text/html';
  assert.equal(describe(req),null);
  req._resourceType='xhr';
  assert(describe(req));
  req.request.method='OPTIONS';
  assert.equal(describe(req),null);
  req.request.method='POST';
  req.request.url='file:///local.json';
  assert.equal(describe(req),null);
});
test('decodes UTF-8 base64 and handles missing or oversize responses',async()=>{
  const req = request(), body='{"名":"测试"}';
  req.getContent=cb=>cb(Buffer.from(body).toString('base64'),'base64');
  assert.equal(await describe(req).content(100),body);
  req.getContent=()=>Promise.resolve([body,'']);
  assert.equal(await describe(req).content(100),body);
  await assert.rejects(describe(req).content(2),/INPUT_LIMIT/);
  req.getContent=cb=>cb(undefined);
  await assert.rejects(describe(req).content(100),/NO_BODY/);
  delete req.getContent;
  await assert.rejects(describe(req).content(100),/NO_BODY/);
});
test('a stale HAR callback cannot resurrect requests after clear or navigation',async()=>{
  const {feed,hooks}=mock();
  for(const reset of [feed.clear,hooks.nav]) {
    const pending=feed.refresh();
    reset();
    hooks.done({entries:[request()]});
    await pending;
    assert.deepEqual(hooks.rows,[]);
  }
});
test('live requests survive concurrent HAR loading, then respect the cap',async()=>{
  const {feed,hooks}=mock();
  const pending=feed.refresh();
  hooks.push(request('live'));
  hooks.done({entries:[request('old'),request('live')]});
  await pending;
  assert.deepEqual(hooks.rows.map(r=>r.name),['api.example.org/live','api.example.org/old']);
  for(let i=0;i<150;i++)hooks.push(request(i));
  assert.equal(hooks.rows.length,100);
  assert.equal(hooks.rows[0].name,'api.example.org/149');
});
