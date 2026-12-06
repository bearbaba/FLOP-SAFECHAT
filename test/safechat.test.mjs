import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import {POLICY,rawFlop,cleanPrompt,httpsEndpoint,validateMiners} from '../src/policy.mjs';
import {createEngine} from '../src/engine.mjs';
import {createLocalServer} from '../src/http.mjs';
import {connectToInjectedSubWallet,isSubstrateAccount} from '../public/wallet-adapter.mjs';
import {parseMinerDirectory,createMinerDiscovery} from '../src/miners.mjs';
const ADDR='5CuBAL9iwTyt15ZQA61oL9de2wZHzTmyCXTDkUjKhMdEhkvQ';
const CID='0x'+'9a'.repeat(32);
const miner={id:'public-1',label:'Demo public candidate',miner:ADDR,model:'qwen/qwen3-1.7b',endpoint:'https://no201.flopnode202.shop',minFlop:'0.35'};
const chain={
 genesisHash:{toHex:()=>POLICY.genesis},
 query:{system:{account:async()=>({data:{free:{toBigInt:()=>10000000000000000000n}}})},retainedBootstrap:{configuration:async()=>({toJSON:()=>({deployment:{instruments:[]}})})}},
 rpc:{chain:{getHeader:async()=>({number:{toString:()=> '123456'}})}}
};
function fixture(sdk={runDirectSession:async()=>({channelId:CID,reply:'yes',settleTx:CID})}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-'));
 const engine=createEngine({sdk,api:chain,decodeAddress:s=>s,encodeAddress:s=>s,miners:validateMiners([miner]),journalFile:path.join(dir,'journal.json')});
 return {dir,engine};
}
const sleep=t=>new Promise(r=>setTimeout(r,t));
test('strict decimal cap; no float rounding, no zero/overpay',()=>{
 assert.equal(rawFlop('0.95'),950000000000000000n);
 assert.equal(rawFlop('3.5'),3500000000000000000n);
 assert.equal(rawFlop('5'),5000000000000000000n);
 assert.equal(rawFlop('0.35'),350000000000000000n);
 assert.equal(rawFlop('2'),2000000000000000000n);
 for(const x of ['0','0.000001','5.000001','9.5','0.9500001','1e-1','-0.1','NaN','0.5 FLOP']) assert.throws(()=>rawFlop(x));
});
test('untrusted endpoint cannot be localhost, IP, HTTP, or credentials',()=>{
 for(const s of ['http://miner.com','https://localhost','https://127.0.0.1','https://[::1]','https://192.168.1.2','https://x.local','https://x.com/path','https://a:b@x.com','https://x.com/?x=1'])assert.throws(()=>httpsEndpoint(s));
 assert.equal(httpsEndpoint('https://no201.flopnode202.shop'),'https://no201.flopnode202.shop');
});
test('only listed miner IDs, allowlisted model and bounded prompts',()=>{
 assert.equal(validateMiners([miner]).length,1);
 assert.throws(()=>validateMiners([miner,miner]));
 assert.throws(()=>validateMiners([{...miner,model:'evil/model'}]));
 assert.throws(()=>cleanPrompt('x'.repeat(1001)));
 assert.throws(()=>cleanPrompt('hello\x00'));
});
test('wallet signature is requested only after explicit approval, correct address and Testnet genesis',async()=>{
 let captured;
 const sdk={runDirectSession:async args=>{
   captured=args;await args.onPrepared({channelId:CID});
   const signed=await args.signer.signer.signPayload({address:ADDR,genesisHash:POLICY.genesis,method:'0x1234'});
   assert.ok(signed.signature);return {channelId:CID,reply:'Answer',settleTx:CID};
 }};
 const {engine}=fixture(sdk);
 engine.connect(ADDR);
 assert.equal((await engine.status()).wallet,ADDR);
 await engine.send({minerId:'public-1',prompt:'Hello',flop:'0.35'});
 await sleep(20);
 const current=await engine.status();assert.equal(current.pending.kind,'payload');assert.equal(current.locked,true);
 const payload=engine.signRequest(current.pending.id);assert.equal(payload.payload.genesisHash,POLICY.genesis);
 assert.equal(captured.maxFlop,350000000000000000n);
 assert.equal(captured.signer.address,ADDR);assert.equal(captured.via,'offer');
 engine.signed({id:current.pending.id,signature:'0x'+'a'.repeat(128)});
 await sleep(20);
 assert.equal((await engine.status()).job.stage,'settled');assert.equal((await engine.status()).locked,false);
});
test('crashed/unresolved session stops subsequent spends',async()=>{
 const {engine,dir}=fixture({runDirectSession:async()=>{throw Error('miner unavailable')}});
 engine.connect(ADDR);
 await engine.send({minerId:'public-1',prompt:'Hello',flop:'0.35'});await sleep(25);
 assert.equal((await engine.status()).locked,true);
 await assert.rejects(engine.send({minerId:'public-1',prompt:'Again',flop:'0.35'}),/unresolved/);
 const restart=createEngine({sdk:{},api:chain,decodeAddress:s=>s,encodeAddress:s=>s,miners:validateMiners([miner]),journalFile:path.join(dir,'journal.json')});
 restart.connect(ADDR);await assert.rejects(restart.send({minerId:'public-1',prompt:'Again',flop:'0.35'}),/unresolved/);
});
test('localhost HTTP enforces host+origin+random token+JSON; denies seed routes',async(t)=>{
 const {engine}=fixture();const token=crypto.randomBytes(24).toString('hex');
 const server=createLocalServer(engine,token);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
 const port=server.address().port;
 const base='http://127.0.0.1:'+port;
 const req=(p,opts={})=>fetch(base+p,opts);
 assert.equal((await req('/api/state')).status,403);
 const wrongHost=await new Promise((resolve,reject)=>{http.get({hostname:'127.0.0.1',port,path:'/api/state',headers:{host:'attacker.example','x-safechat-token':token}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode))}).on('error',reject)});assert.equal(wrongHost,403);
 assert.equal((await req('/api/wallet/import-phrase',{method:'POST',headers:{origin:base,'x-safechat-token':token,'content-type':'application/json'},body:JSON.stringify({phrase:'secret'})})).status,404);
 assert.equal((await req('/api/connect',{method:'POST',headers:{origin:'https://evil.example','x-safechat-token':token,'content-type':'application/json'},body:JSON.stringify({address:ADDR})})).status,403);
 const ok=await req('/api/connect',{method:'POST',headers:{origin:base,'x-safechat-token':token,'content-type':'application/json'},body:JSON.stringify({address:ADDR})});assert.equal(ok.status,200);
 const html=await (await req('/')).text();assert.ok(html.includes(token));assert.ok(!html.includes('https://cdn.'));
 const walletModule=await req('/wallet-adapter.mjs');assert.equal(walletModule.status,200);
 assert.match(await walletModule.text(),/connectToInjectedSubWallet/);
});
test('frontend has no recovery phrase/keystore, external scripts or auto sign',()=>{
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(js,/import-phrase|keystore|mnemonic|localStorage\.setItem|eval\(|new Function\(/);
 assert.doesNotMatch(html,/<script[^>]+https?:\/\//);
 assert.match(js,/\$\('sign'\)\.onclick/);
 const adapter=fs.readFileSync(new URL('../public/wallet-adapter.mjs',import.meta.url),'utf8');
 assert.match(adapter,/injectedWeb3/);
 assert.match(js,/connectToInjectedSubWallet/);
});
test('two concurrent requests cannot bypass single-session guard before RPC responds',async()=>{
 let begin,release;const gate=new Promise(r=>release=r);const entered=new Promise(r=>begin=r);
 const slowChain={...chain,query:{...chain.query,system:{account:async()=>{begin();await gate;return {data:{free:{toBigInt:()=>10000000000000000000n}}}}}}};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-concurrent-'));
 const engine=createEngine({sdk:{runDirectSession:async()=>({channelId:CID,reply:'done',settleTx:CID})},api:slowChain,decodeAddress:s=>s,encodeAddress:s=>s,miners:validateMiners([miner]),journalFile:path.join(dir,'journal.json')});
 engine.connect(ADDR);const first=engine.send({minerId:'public-1',prompt:'First',flop:'0.35'});await entered;
 await assert.rejects(engine.send({minerId:'public-1',prompt:'Second',flop:'0.35'}),/already running/);
 release();await first;await sleep(25);assert.equal((await engine.status()).job.stage,'settled');
});


test('live miner index selects eligible Qwen3 offers and refuses untrusted origins/expensive offers',()=>{
 const realMiner='5GpF3ztimbYePQTQymbnjr6VKhkpYbphggmkLVPEm4dydDaK';
 const payload={data:[
  {miner:realMiner,model:'qwen/qwen3-8b',endpoint:'https://edge-24.f.tensormesh.app',minEscrowFlop:0.9},
  {miner:realMiner,model:'qwen/qwen3-8b',endpoint:'https://127.0.0.1',minEscrowFlop:0.9},
  {miner:realMiner,model:'qwen/qwen3-8b',endpoint:'https://evil.example',minEscrowFlop:0.9},
  {miner:realMiner,model:'qwen/qwen3-14b',endpoint:'https://edge-30.f.tensormesh.app',minEscrowFlop:3.5},
  {miner:realMiner,model:'foreign/model',endpoint:'https://edge-40.f.tensormesh.app',minEscrowFlop:0.9}
 ]};
 const entries=parseMinerDirectory(payload,{decodeAddress:x=>x,encodeAddress:x=>x});
 assert.equal(entries.length,2);
 assert.deepEqual(entries.map(m=>m.minFlop),['0.9','3.5']);
 assert.equal(entries[1].model,'qwen/qwen3-14b');
 assert.equal(entries[0].minFlop,'0.9');
 assert.equal(entries[0].endpoint,'https://edge-24.f.tensormesh.app');
 assert.equal(entries[0].miner,realMiner);
 assert.match(entries[0].id,/^miner-[a-f0-9]{12}$/);
});

test('paid session obtains fresh miner before opening and measures Voucher from assets pallet on chain',async()=>{
 const minerAddress='5GpF3ztimbYePQTQymbnjr6VKhkpYbphggmkLVPEm4dydDaK';
 const directoryData={data:[{miner:minerAddress,model:'qwen/qwen3-8b',endpoint:'https://edge-24.f.tensormesh.app',minEscrowFlop:0.9}]};
 let requests=0,vouchers=0n,settled=false;
 const discovery=createMinerDiscovery({decodeAddress:x=>x,encodeAddress:x=>x,fetchImpl:async(u)=>{requests++;assert.equal(u,POLICY.indexer+'/api/miners');return{ok:true,json:async()=>directoryData}}});
 const testChain={...chain,query:{...chain.query,
   retainedBootstrap:{configuration:async()=>({toJSON:()=>({deployment:{instruments:['0xasset']}})})},
   assets:{account:async()=>({isSome:true,unwrap:()=>({balance:{toBigInt:()=>vouchers}})})}
 }};
 const sdk={runDirectSession:async args=>{
   assert.equal(args.miner,minerAddress);assert.equal(args.endpoint,'https://edge-24.f.tensormesh.app');
   assert.equal(args.maxFlop,900000000000000000n);
   await args.onPrepared({channelId:CID});
   await args.onVerified({output:new TextEncoder().encode('{"content":"The paid answer"}')});
   vouchers=900000000000000000n;settled=true;
   return{channelId:CID,reply:'The paid answer',settleTx:CID,settlement:{minerPaid:900000000000000000n,cooperative:true}};
 }};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-paid-'));
 const engine=createEngine({sdk,api:testChain,decodeAddress:x=>x,encodeAddress:x=>x,miners:[],discoverMiners:discovery.load,journalFile:path.join(dir,'journal.json')});
 engine.connect(ADDR);
 const offer=(await engine.status()).miners[0];assert.ok(offer);assert.equal((await engine.status()).voucher,'0.000000');
 await engine.send({minerId:offer.id,prompt:'Tell me a fact',flop:'0.9'});
 await sleep(30);
 const state=await engine.status();
 assert.equal(settled,true);assert.equal(state.job.stage,'settled');assert.equal(state.job.receipt.channelId,CID);
 assert.equal(state.job.receipt.cooperative,true);assert.equal(state.voucher,'0.900000');assert.equal(state.job.voucherDelta,'0.900000');
 assert.equal(state.locked,false);assert.ok(requests>=1);
});

test('cannot spend after miner disappears or directory becomes unavailable',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-offline-'));
 const e=createEngine({sdk:{runDirectSession:()=>{throw Error('Should never open a channel')}},api:chain,decodeAddress:x=>x,encodeAddress:x=>x,miners:[],discoverMiners:async()=>{throw Error('Indexer unavailable')},journalFile:path.join(dir,'journal.json')});
 e.connect(ADDR);await assert.rejects(e.send({minerId:'miner-any',prompt:'Hello',flop:'0.9'}),/Indexer unavailable/);
 assert.equal(fs.existsSync(path.join(dir,'journal.json')),false);
});


test('multi-turn chat preserves prior paid responses in memory and clears on wallet disconnect',async()=>{
 const seen=[];const sdk={runDirectSession:async args=>{seen.push(args.chat.messages);return{channelId:CID,reply:'Answer '+seen.length,settleTx:CID}}};
 const {engine}=fixture(sdk);engine.connect(ADDR);
 await engine.send({minerId:'public-1',prompt:'First question',flop:'0.35'});await sleep(30);
 assert.equal((await engine.status()).history.length,2);
 await engine.send({minerId:'public-1',prompt:'Second question',flop:'0.35'});await sleep(30);
 assert.equal(seen.length,2);assert.equal(seen[1].at(-1).content,'Second question');
 assert.deepEqual(seen[1].slice(1,3).map(({role,content})=>({role,content})),[{role:'user',content:'First question'},{role:'assistant',content:'Answer 1'}]);
 assert.equal((await engine.status()).history.length,4);
 engine.clearHistory();assert.equal((await engine.status()).history.length,0);
 engine.disconnect();assert.equal((await engine.status()).wallet,null);
});


test('sidebar threads are real isolated RAM chats with per-thread context and delete',async()=>{
 const seen=[];const sdk={runDirectSession:async args=>{seen.push(args.chat.messages);return{channelId:CID,reply:'Response '+seen.length,settleTx:CID}}};
 const {engine}=fixture(sdk);engine.connect(ADDR);
 const first=(await engine.status()).activeChatId;
 assert.equal((await engine.status()).chats.length,1);
 await engine.send({minerId:'public-1',prompt:'First context',flop:'0.35'});await sleep(30);
 const firstChat=(await engine.status()).chats[0];
 assert.equal(firstChat.title,'First context');assert.equal(firstChat.count,1);
 const second=engine.newChat().id;
 assert.notEqual(first,second);assert.equal((await engine.status()).history.length,0);
 assert.equal((await engine.status()).chats.length,2);
 await engine.send({minerId:'public-1',prompt:'Second context',flop:'0.35'});await sleep(30);
 assert.equal((await engine.status()).history[0].content,'Second context');
 assert.equal(seen[1].length,2); // system + user: previous thread's prompts are not leaked
 engine.switchChat(first);assert.equal((await engine.status()).history[0].content,'First context');
 engine.switchChat(second);assert.equal((await engine.status()).history[0].content,'Second context');
 engine.deleteChat(second);assert.equal((await engine.status()).activeChatId,first);
 engine.clearHistory();assert.equal((await engine.status()).history.length,0);
 engine.disconnect();assert.equal((await engine.status()).chats.length,1);
 assert.equal((await engine.status()).history.length,0);
});
test('sidebar switching fails closed while a signing request is pending',async()=>{
 const sdk={runDirectSession:async args=>{await args.signer.signer.signPayload({address:ADDR,genesisHash:POLICY.genesis,method:'0x1234'});return{channelId:CID,reply:'OK',settleTx:CID}}};
 const {engine}=fixture(sdk);engine.connect(ADDR);
 await engine.send({minerId:'public-1',prompt:'Test pending signing',flop:'0.35'});await sleep(20);
 assert.equal((await engine.status()).pending?.kind,'payload');
 assert.throws(()=>engine.newChat(),/Finish the active session/);
 assert.throws(()=>engine.deleteChat((engine.status()).activeChatId),/Finish the active session/);
 const pending=(await engine.status()).pending;
 engine.signed({id:pending.id,error:'declined'});await sleep(20);
 assert.equal((await engine.status()).locked,true);
});
test('new UI exposes real sidebar/chat/wallet controls without fabricated voucher examples',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 for(const id of ['sidebar','chatList','newChat','conversation','prompt','miner','amount','send','accountPanel','walletToggle','loadWallet','connect','disconnect','voucherBalance','balance','signBox','sign','decline','session','voucherStatus','receipt'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/max-width:750px/);
 assert.match(js,/\/api\/chats\/new/);
 assert.match(js,/\/api\/chats\/select/);
 assert.match(js,/\/api\/chats\/delete/);
 assert.doesNotMatch(html,/2\.95 voucher|7\.03 FLOP|miners online 42/i);
});


test('SubWallet connector loads only public Substrate accounts and requires explicit extension approval',async()=>{
 const calls=[];
 const extension={accounts:{get:async()=>[
   {name:'FLOP Testnet',address:ADDR,type:'sr25519'},
   {name:'Ethereum only',address:'0x'+'2'.repeat(40),type:'ethereum'}
 ]},signer:{signPayload:async()=>({signature:'0x'+'a'.repeat(128)}),signRaw:async()=>({signature:'0x'+'a'.repeat(128)})}};
 const browser={injectedWeb3:{'subwallet-js':{enable:async(name)=>{calls.push(name);return extension}}}};
 const output=await connectToInjectedSubWallet(browser,{retries:0});
 assert.equal(calls[0],'FLOP SafeChat');assert.equal(output.accounts.length,1);
 assert.equal(output.accounts[0].address,ADDR);assert.equal(output.extension,extension);
 assert.equal(isSubstrateAccount({address:'0x123',type:'ethereum'}),false);
 assert.equal(isSubstrateAccount({address:'0x'+'a'.repeat(40)}),false);
});
test('SubWallet connector reports unavailable/denied access without any fallback private key form',async()=>{
 await assert.rejects(connectToInjectedSubWallet({injectedWeb3:{}},{retries:0}),/not detected/);
 await assert.rejects(connectToInjectedSubWallet({injectedWeb3:{'subwallet-js':{enable:async()=>{throw Error('Denied')}}}},{retries:0}),/access was declined or unavailable/);
 const src=fs.readFileSync(new URL('../public/wallet-adapter.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(src,/import-phrase|mnemonicToMiniSecret|keyring\.addFrom|readFileSync/);
});
test('top bar wallet button invokes extension connection and localized copy matches requirements',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(html,/<script type="module" src="\/app\.js"><\/script>/);
 assert.match(js,/if\(!state\.wallet\)\s*\{[\s\S]*?requestWalletAccess\(\);/);
 assert.match(html,/id="loadWallet">Connect SubWallet/);
 assert.match(html,/id="connect">Connect selected/);
 assert.match(html,/id="disconnect">Disconnect/);
 assert.match(html,/id="walletStatus"/);
 assert.match(html,/id="voucherBalance"/);
 assert.match(html,/data-prompt="Explain how FLOP Network works in three simple sentences\."/);
 assert.match(html,/data-prompt="How are Agent Vouchers earned/);
 assert.match(html,/Hôm nay bạn muốn tìm hiểu điều gì/);
 assert.doesNotMatch(html,/data-prompt="Giải thích/);
 assert.doesNotMatch(html,/id="loadWallet">↗ Lấy tài khoản/);
});


test('SubWallet popup timeout releases UI and retry reuses the same still-pending permission request',async()=>{
 let calls=0,grant;
 const pending=new Promise(resolve=>{grant=resolve});
 const ext={accounts:{get:async()=>[{address:ADDR,type:'sr25519'}]},signer:{signPayload:async()=>({}),signRaw:async()=>({})}};
 const browser={injectedWeb3:{'subwallet-js':{enable:()=>{calls++;return pending}}}};
 const options={retries:0,permissionTimeoutMs:8,accountsTimeoutMs:100};
 await assert.rejects(connectToInjectedSubWallet(browser,options),/still pending/);
 assert.equal(calls,1);
 const retry=connectToInjectedSubWallet(browser,{...options,permissionTimeoutMs:100});
 await new Promise(resolve=>setTimeout(resolve,2));
 assert.equal(calls,1,'retry must not trigger an additional unresolved permission popup');
 grant(ext);
 const result=await retry;
 assert.equal(result.accounts.length,1);
 assert.equal(result.accounts[0].address,ADDR);
});
test('SubWallet accounts fetch has a timeout rather than permanently locking Connect',async()=>{
 const extension={accounts:{get:()=>new Promise(()=>{})},signer:{signPayload(){},signRaw(){}}};
 const browser={injectedWeb3:{'subwallet-js':{enable:async()=>extension}}};
 await assert.rejects(connectToInjectedSubWallet(browser,{retries:0,permissionTimeoutMs:50,accountsTimeoutMs:8}),/Cannot read SubWallet accounts/);
});
test('stalled SubWallet permission shows recoverable retry UI',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const adapter=fs.readFileSync(new URL('../public/wallet-adapter.mjs',import.meta.url),'utf8');
 assert.match(html,/id="retryWallet" hidden/);
 assert.match(html,/id="walletHelp" hidden/);
 assert.match(js,/\$\('retryWallet'\)\.onclick=\(\)=>requestWalletAccess\(\)/);
 assert.match(js,/state\.busyWallet=false/);
 assert.match(adapter,/permissionTimeoutMs=15000/);
 assert.match(adapter,/pendingEnable=new WeakMap/);
});


test('directory preserves exactly selected miner when moving outside the default 15 candidates',()=>{
 const address='5GpF3ztimbYePQTQymbnjr6VKhkpYbphggmkLVPEm4dydDaK';
 const favorite={miner:address,model:'qwen/qwen3-8b',endpoint:'https://fav.f.tensormesh.app',minEscrowFlop:0.9};
 const better=Array.from({length:17},(_,i)=>({miner:address,model:'qwen/qwen3-8b',endpoint:'https://node-'+i+'.f.tensormesh.app',minEscrowFlop:0.4}));
 const options={decodeAddress:x=>x,encodeAddress:x=>x};
 const favoriteId=parseMinerDirectory({data:[favorite]},options)[0].id;
 const normal=parseMinerDirectory({data:[...better,favorite]},options);
 assert.equal(normal.length,15);
 assert.equal(normal.some(m=>m.id===favoriteId),false);
 const preserved=parseMinerDirectory({data:[...better,favorite]},options,{preferredId:favoriteId});
 assert.equal(preserved.length,15);
 assert.equal(preserved.some(m=>m.id===favoriteId),true);
 assert.equal(preserved.find(m=>m.id===favoriteId).endpoint,favorite.endpoint);
 assert.equal(preserved.find(m=>m.id===favoriteId).miner,favorite.miner);
});

test('send rechecks fresh directory but never substitutes different miner or pays after disappearance',async()=>{
 const address='5GpF3ztimbYePQTQymbnjr6VKhkpYbphggmkLVPEm4dydDaK';
 const favorite={miner:address,model:'qwen/qwen3-8b',endpoint:'https://fav.f.tensormesh.app',minEscrowFlop:0.9};
 const better=Array.from({length:16},(_,i)=>({miner:address,model:'qwen/qwen3-8b',endpoint:'https://new-'+i+'.f.tensormesh.app',minEscrowFlop:0.4}));
 let data={data:[favorite]},fetchCount=0,calls=[];
 const directory=createMinerDiscovery({decodeAddress:x=>x,encodeAddress:x=>x,fetchImpl:async()=>{fetchCount++;return{ok:true,json:async()=>data}}});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-preferred-'));
 const engine=createEngine({sdk:{runDirectSession:async args=>{calls.push(args);return{channelId:CID,reply:'ok',settleTx:CID}}},api:chain,decodeAddress:x=>x,encodeAddress:x=>x,miners:[],discoverMiners:directory.load,journalFile:path.join(dir,'journal.json')});
 engine.connect(ADDR);
 const original=(await engine.status()).miners[0];
 data={data:[...better,favorite]}; // selected miner still exists, but beyond top 15
 await engine.send({minerId:original.id,prompt:'Test unchanged miner',flop:'0.9'});
 await sleep(30);
 assert.equal((await engine.status()).job.stage,'settled');
 assert.equal(calls.length,1);
 assert.equal(calls[0].miner,favorite.miner);
 assert.equal(calls[0].endpoint,favorite.endpoint);
 assert.ok(fetchCount>=2,'send must force an updated directory fetch');
 data={data:better}; // original miner now truly disappears
 await assert.rejects(engine.send({minerId:original.id,prompt:'Must not pay',flop:'0.9'}),/Miner bạn vừa chọn không còn xuất hiện/);
 assert.equal(calls.length,1,'must not open a second channel for another miner');
 assert.equal(fs.existsSync(path.join(dir,'journal.json')),true,'previous successful journal file remains; next attempt cannot open channel');
});

test('authenticated recommendation endpoint is wired and send uses the selected miner',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const server=fs.readFileSync(new URL('../src/http.mjs',import.meta.url),'utf8');
 assert.match(html,/id="refreshMiners"/);
 assert.match(js,/\/api\/miners\/recommend/);
 assert.match(js,/minerId=state\.minerId/);
 assert.match(js,/api\('\/api\/send',\{minerId,prompt,flop\}\)/);
 assert.match(server,/case '\/api\/miners\/refresh'/);
});


test('paid Send always forces fresh offers even when an ordinary status refresh overlaps',async()=>{
 let release,firstStarted;
 const gate=new Promise(resolve=>{release=resolve});
 const started=new Promise(resolve=>{firstStarted=resolve});
 const seen=[],dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-directory-race-'));
 const engine=createEngine({
   sdk:{runDirectSession:async()=>({channelId:CID,reply:'ok',settleTx:CID})},
   api:chain,decodeAddress:x=>x,encodeAddress:x=>x,
   miners:[],
   discoverMiners:async(force,id)=>{
     seen.push({force,id});
     if(seen.length===1){firstStarted();await gate}
     return validateMiners([miner]);
   },
   journalFile:path.join(dir,'journal.json')
 });
 engine.connect(ADDR);
 const status=engine.status();
 await started;
 const sending=engine.send({minerId:miner.id,prompt:'Check latest miner offer',flop:'0.35'});
 release();
 await Promise.all([status,sending]);
 await sleep(25);
 assert.ok(seen.some(x=>x.force===true&&x.id===miner.id),'send must revalidate with fresh selected offer');
 assert.equal((await engine.status()).job.stage,'settled');
});


test('session timeline reports SubWallet signature and channel separately from settlement',async()=>{
 const sdk={runDirectSession:async args=>{
   const result=await args.signer.signer.signPayload({address:ADDR,genesisHash:POLICY.genesis,method:'0x1234'});
   assert.ok(result.signature);
   await args.onPrepared({channelId:CID});
   await args.onVerified({output:new TextEncoder().encode('{"content":"A verified miner response"}')});
   return {channelId:CID,reply:'A verified miner response',settleTx:CID};
 }};
 const {engine}=fixture(sdk);engine.connect(ADDR);
 await engine.send({minerId:'public-1',prompt:'Track each stage',flop:'0.35'});
 await sleep(20);
 const before=await engine.status();
 assert.equal(before.job.stage,'opening');
 assert.equal(before.pending.kind,'payload');
 assert.ok(before.job.events.some(e=>e.code==='signature-requested'));
 assert.equal(before.job.receipt,null);
 assert.equal(before.job.voucherDelta,null);
 engine.signed({id:before.pending.id,signature:'0x'+'a'.repeat(128)});
 await sleep(40);
 const after=await engine.status(),events=after.job.events.map(e=>e.code);
 assert.equal(after.job.stage,'settled');
 assert.deepEqual(events.filter(e=>['session-started','signature-requested','signature-returned','channel-prepared','inference-verified','sdk-settlement-returned'].includes(e)),
 ['session-started','signature-requested','signature-returned','channel-prepared','inference-verified','sdk-settlement-returned']);
 assert.equal(after.job.channelId,CID);
 assert.equal(after.job.miner,miner.miner);
 assert.equal(after.job.model,miner.model);
 assert.equal(after.job.escrowFlop,'0.35');
 assert.ok(after.job.stageUpdatedAt>=after.job.startedAt);
 assert.equal(after.job.voucherDelta,null);
});

test('connected wallet UI hides all connect/retry controls during an ongoing session',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 for(const id of ['walletDisconnectedControls','walletConnectedControls','walletConnectedBadge','walletConnectedNote','sessionTracker','trackerSteps','trackerTitle','trackerElapsed','trackerExplorer','trackerAlert','panelElapsed'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(js,/\$\('walletDisconnectedControls'\)\.hidden=connected/);
 assert.match(js,/\$\('walletConnectedControls'\)\.hidden=!connected/);
 assert.match(js,/\$\('walletConnectedBadge'\)\.hidden=!connected/);
 assert.match(js,/\$\('disconnect'\)\.disabled=running/);
 assert.match(js,/const unresolved=!!s\.locked&&!SESSION_ACTIVE\.includes\(job\?\.stage\)/);
 assert.match(js,/On-chain Agent Voucher increase:/);
 assert.match(js,/j\?\.voucherDelta/);
 assert.match(js,/settled&&Number\.isFinite\(voucherValue\)&&voucherValue>0/);
 assert.match(js,/j\?\.stage==='waiting-for-miner'/);
});


test('Voucher activity from a later wallet transfer never inflates an already settled chat receipt',async()=>{
 let voucherRaw=0n;
 const testApi={...chain,query:{...chain.query,
   retainedBootstrap:{configuration:async()=>({toJSON:()=>({deployment:{instruments:['voucher-id']}})})},
   assets:{account:async()=>({isSome:true,unwrap:()=>({balance:{toBigInt:()=>voucherRaw}})})}
 }};
 const {engine}=(()=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-frozen-voucher-'));
   const sdk={runDirectSession:async()=>{
     voucherRaw=900000000000000000n;
     return{channelId:CID,reply:'Hello',settleTx:CID};
   }};
   return{engine:createEngine({sdk,api:testApi,decodeAddress:x=>x,encodeAddress:x=>x,miners:validateMiners([miner]),journalFile:path.join(dir,'journal.json')})};
 })();
 engine.connect(ADDR);
 await engine.send({minerId:'public-1',prompt:'One paid answer',flop:'0.35'});
 await sleep(25);
 const before=await engine.status();
 assert.equal(before.job.stage,'settled');
 assert.equal(before.job.voucherDelta,'0.900000');
 assert.ok(before.job.events.some(e=>e.code==='voucher-observed'));
 voucherRaw=1900000000000000000n; // unrelated later payment to same wallet
 const after=await engine.status();
 assert.equal(after.voucher,'1.900000');
 assert.equal(after.job.voucherDelta,'0.900000','prior chat must not claim new voucher balance change');
});


test('unresolved session from a previous process starts locked, not as a new ready-to-pay chat',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'safechat-prior-journal-'));
 const filename=path.join(directory,'session-journal.json');
 const when=Date.now()-60000;
 const pending={wallet:ADDR,miner:miner.miner,amountFlop:'0.95',channelId:CID,stage:'unresolved',startedAt:when};
 fs.writeFileSync(filename,JSON.stringify(pending));
 const engine=createEngine({sdk:{runDirectSession:async()=>{throw Error('must never pay')}},api:chain,decodeAddress:x=>x,encodeAddress:x=>x,miners:validateMiners([miner]),journalFile:filename});
 engine.connect(ADDR);
 const state=await engine.status();
 assert.equal(state.wallet,ADDR);
 assert.equal(state.locked,true);
 assert.equal(state.job,null,'an old unresolved channel is not a recovered active session');
 assert.equal(state.journal.channelId,CID);
 assert.equal(state.journal.amountFlop,'0.95');
 assert.equal(state.journal.startedAt,when);
 await assert.rejects(engine.send({minerId:miner.id,prompt:'Do not pay again',flop:'0.95'}),/Previous session is unresolved/);
});

test('prior-session tracker renders above welcome and messages, with a link to the recorded channel',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.ok(html.indexOf('id="sessionTracker"')<html.indexOf('id="welcome"'),'tracker must appear before the welcome');
 assert.ok(html.indexOf('id="sessionTracker"')<html.indexOf('id="conversation"'),'tracker must appear before conversation');
 assert.match(html,/id="chatInterior"/);
 assert.match(html,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/,'six payment stages must fit on the desktop tracker row');
 assert.match(js,/history\.length>0\|\|!!job\|\|locked/);
 assert.match(js,/prior=s\.journal\|\|null/);
 assert.match(js,/j\?\.startedAt\?\?prior\?\.startedAt/);
 assert.match(js,/j\?\.escrowFlop\?\?prior\?\.amountFlop/);
 assert.match(js,/Trạng thái thực tế|trạng thái thực tế/);
 assert.match(js,/Không có channel ID đã lưu/);
 assert.match(js,/renderConversation\(s\.history\|\|\[\],s\.job,s\.activeChatId,!!s\.locked\)/);
 assert.doesNotMatch(js,/if\(nearBottom\|\|history\.length===0\)/);
});


test('community onboarding shows real Testnet risks and Send fails closed when status is unavailable',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(html,/id="communityGuide"/);
 assert.match(html,/id="sendReadiness"/);
 assert.match(html,/id="send" disabled/);
 assert.match(html,/Chưa kiểm toán độc lập/);
 assert.match(js,/if\(state\.busySending\|\|\$\('send'\)\.disabled\)return/);
 assert.match(js,/const ready=!s\.locked&&!running&&!s\.error&&!!s\.block&&!!s\.wallet/);
 assert.match(js,/\$\('send'\)\.disabled=!ready/);
 assert.match(js,/catch\(e\)\{\$\('send'\)\.disabled=true/);
});


test('chat mutations serialize UI actions and refresh stale chat IDs after polling',()=>{
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/if\(state\.busyChat\|\|state\.busySending\|\|state\.busySigning\)return/);
 assert.match(js,/e\.message==='Chat does not exist'/);
 assert.match(js,/const next=refreshTail\.then\(readState\)/);
 assert.match(js,/await chatAction\('\/api\/chats\/delete'/);
 assert.match(js,/await chatAction\('\/api\/chats\/new'/);
 assert.match(js,/if\(!state\.busyRefresh&&!state\.busyChat\)refresh\(\)/);
});


test('manual miner and escrow remain usable while optional recommendation is running',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(html,/id="miner"/);assert.match(html,/id="amount"/);
 assert.match(js,/minerId=state\.minerId,flop=\$\('amount'\)\.value\.trim/);
 assert.match(js,/api\('\/api\/miners\/recommend'/);
 assert.doesNotMatch(js,/&&!!state\.minerId&&!state\.scanningMiner/);
 assert.match(js,/return seconds\+'s'/);
});

test('verified answer appears before settlement with explicit non-final payment status',()=>{
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/verifiedPending:true/);
 assert.match(js,/Output verified · awaiting settlement/);
 assert.match(js,/job\.stage!=='settled'&&job\.prompt/);
});


test('model selector exposes four supported models and blocks Send without a current miner and sufficient escrow',()=>{
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/const CHAT_MODELS=\['qwen\/qwen3-14b','qwen\/qwen3-8b','qwen\/qwen3-4b','qwen\/qwen3-1\.7b'\]/);
 assert.match(js,/for\(const model of CHAT_MODELS\)/);
 assert.match(js,/if\(selected&&!m\)\{m=pickModelMiner\(selected,miners\);state\.minerId=m\?\.id\|\|''\}/);
 assert.match(js,/const picked=state\.miners\.find\(m=>m\.id===state\.minerId\)/);
 assert.match(js,/const amountReady=Number\.isFinite\(amount\)&&amount>=0\.01&&amount<=5&&!!picked&&amount>=Number\(picked\.minFlop\)/);
 assert.match(js,/state\.miners\.length>0&&!!state\.modelChoice&&!!state\.minerId&&amountReady/);
 assert.match(js,/\$\('send'\)\.disabled=!ready/);
 assert.match(js,/minerId=state\.minerId,flop=/);
});

test('regression: current 3.5 Test FLOP miners are selectable but over-budget and unready offers are excluded',()=>{
 const addr='5GpF3ztimbYePQTQymbnjr6VKhkpYbphggmkLVPEm4dydDaK';
 const payload={data:[
  {miner:addr,model:'qwen/qwen3-8b',endpoint:'https://edge-24.f.tensormesh.app',minEscrowFlop:'3.5',ready:true},
  {miner:addr,model:'qwen/qwen3-14b',endpoint:'https://edge-25.f.tensormesh.app',minEscrowFlop:'3.5',ready:true},
  {miner:addr,model:'qwen/qwen3-4b',endpoint:'https://edge-26.f.tensormesh.app',minEscrowFlop:'3.5',ready:true},
  {miner:addr,model:'qwen/qwen3-8b',endpoint:'https://edge-27.f.tensormesh.app',minEscrowFlop:'3.5',ready:false},
  {miner:addr,model:'qwen/qwen3-8b',endpoint:'https://edge-28.f.tensormesh.app',minEscrowFlop:'6',ready:true}
 ]};
 const list=parseMinerDirectory(payload,{decodeAddress:s=>s,encodeAddress:s=>s});
 assert.equal(list.length,3);
 assert.deepEqual(list.map(m=>m.model),['qwen/qwen3-8b','qwen/qwen3-14b','qwen/qwen3-4b']);
 assert.equal(POLICY.spendCap,'5');
});
test('regression: model selection independent of offer availability with explicit escrow confirmation',()=>{
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/modelChoice/);
 assert.match(js,/const key=CHAT_MODELS\.join\('\|'\)/);
 assert.doesNotMatch(js,/option\.disabled=!miners\.some/);
 assert.match(js,/amountReady/);
 assert.match(js,/Bạn cần tự quyết định mức ký quỹ|bạn cần tự quyết định mức ký quỹ/);
});

test('regression: choosing a model cannot silently overwrite manual escrow amount',()=>{
 const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const selectCode=js.slice(js.indexOf("$('miner').onchange=e=>{"),js.indexOf("async function scanMiner(){"));
 assert.ok(selectCode.length>0);
 assert.doesNotMatch(selectCode,/\$\('amount'\)\.value\s*=/);
 assert.match(selectCode,/Mức bạn nhập vẫn giữ nguyên/);
 assert.match(js,/amountReady/);
 assert.match(js,/Escrow chưa đủ/);
});
