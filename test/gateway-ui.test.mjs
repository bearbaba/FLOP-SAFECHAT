import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../public/gateway.html',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../public/gateway.js',import.meta.url),'utf8');
test('gateway workspace has functional chat, sidebar, modes, composer and API panel with unique IDs',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const id of ['newChat','threads','freeMode','gatewayMode','settings','history','prompt','send','model','key','load','clear','lastModel','inputTokens','outputTokens'])assert.ok(ids.includes(id),id);
 for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.match(js,/\.textContent=m\.content/);assert.doesNotMatch(js,/localStorage|sessionStorage|innerHTML|indexedDB/);
});
test('gateway retains consent, bounded context and no automatic retry',()=>{
 assert.match(js,/window\.confirm\(mode==='free'/);assert.match(js,/confirm:true/);assert.match(js,/size\+content\.length>9500/);assert.match(js,/e\.isComposing/);assert.match(js,/không tự gửi lại/);
});