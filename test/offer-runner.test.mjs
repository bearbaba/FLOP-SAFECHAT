import test from 'node:test';
import assert from 'node:assert/strict';
import {createOfferRunner,allowedPaidEndpoint} from '../src/offer-runner.mjs';
const endpoint='https://no201.flopnode202.shop';
const hash=n=>new Uint8Array(32).fill(n);
const miner='miner',agent='agent';
function fixture({ready=true,badAd=false,change=false,failJournal=false,adStatus=200,mailboxStatus=200,mailboxBad=false}={}){
 const log=[];
 const identity={requestedSlug:'qwen/qwen3-1.7b',registryModel:'model',registryVersion:'1',modelHash:hash(3),measuredRoot:hash(4),decodePolicyHash:hash(5),precision:2,backendModelName:'qwen'};
 const offer={miner,modelHash:identity.modelHash,precision:2,minEscrow:1n,maxDuration:100n,nonce:7n,enclaveKey:hash(6),forward:false};
 const signed={offer,minerSignature:new Uint8Array(64).fill(9)};
 const decodeAddress=s=>hash(s===miner?1:2);
 const rt={resolveIdentity:async()=>identity,offers:async()=>[signed],maxDuration:20n,genesisHash:hash(7),agentAddress:agent,chain:{openChannelWithOffer:async()=>{log.push('submit');return {channelId:hash(8)}}}};
 const run=createOfferRunner({createRuntime:async()=>rt,verifyAd:async()=>({account:hash(badAd?2:1),endpoint,enclaveKey:hash(6),genesisHash:hash(7),issuedAtMs:1000}),fetchInfo:async()=>{log.push('proof');return{isReady:ready,minerAddress:miner,enclaveKey:hash(6),modelIdentity:identity}},channelId:()=>hash(8),decodeAddress,clock:()=>1000,fetchImpl:async(url)=>{const mailbox=String(url).startsWith('https://mailbox.testnet.flop.network/');log.push(mailbox?'mailbox':'ad');const status=mailbox?mailboxStatus:adStatus;return{ok:status===200,status,json:async()=>mailbox?{data:mailboxBad?[]:[{}]}:{}}},runDirectSession:async(options,runtime)=>{
  assert.equal(options.onPrepared,undefined);assert.equal(options.via,'offer');
  const [pinned]=await runtime.offers(await runtime.resolveIdentity());
  return runtime.chain.openChannelWithOffer({offer:pinned.offer,minerSignature:change?hash(0):pinned.minerSignature,escrow:options.maxFlop});
 }});
 const invoke=()=>run({endpoint,miner,model:identity.requestedSlug,via:'offer',maxFlop:2n,maxDurationSeconds:20,onPrepared:async()=>{log.push('journal');if(failJournal)throw Error('disk error')}});
 return{log,invoke};
}
test('signed-offer SDK adapter pins proof and persists ID before opening',async()=>{
 const f=fixture();await f.invoke();assert.deepEqual(f.log,['ad','proof','journal','submit']);
});
test('bad advertisement and not-ready miner cannot open a channel',async()=>{
 for(const cfg of [{badAd:true},{ready:false}]){
  const f=fixture(cfg);await assert.rejects(f.invoke(),{code:'SAFECHAT_PREFLIGHT_REFUSED'});assert.ok(!f.log.includes('submit'));assert.ok(!f.log.includes('journal'));
 }
});
test('changed signature or failed journal never submits a channel',async()=>{
 for(const cfg of [{change:true},{failJournal:true}]){
  const f=fixture(cfg);await assert.rejects(f.invoke(),{code:'SAFECHAT_PREFLIGHT_REFUSED'});assert.ok(!f.log.includes('submit'));
 }
});
test('arbitrary independent endpoint remains forbidden for paid runner',()=>{
 assert.throws(()=>allowedPaidEndpoint('https://example.com'));
 assert.throws(()=>allowedPaidEndpoint('https://no201.flopnode202.shop.evil.example'));
 assert.equal(allowedPaidEndpoint(endpoint),endpoint);
});

test('observed independent origins are candidates but lookalike and arbitrary hosts stay blocked',()=>{
 for(const host of ['miner.anguschen.org','miner2.anguschen.org','miner.shachopra.xyz','miner12.flopturnriver.dev'])assert.equal(allowedPaidEndpoint('https://'+host),'https://'+host);
 for(const url of ['https://miner.anguschen.org.evil.example','https://miner99.flopturnriver.dev','https://127.0.0.1','https://miner.shachopra.xyz:8443'])assert.throws(()=>allowedPaidEndpoint(url));
});

test('401 falls back only to a cryptographically checked public mailbox advertisement',async()=>{
 const f=fixture({adStatus:401});await f.invoke();assert.deepEqual(f.log,['ad','mailbox','proof','journal','submit']);
 for(const cfg of [{adStatus:401,mailboxStatus:404},{adStatus:401,mailboxBad:true},{adStatus:401,badAd:true}]){
  const x=fixture(cfg);await assert.rejects(x.invoke(),{code:'SAFECHAT_PREFLIGHT_REFUSED'});assert.ok(!x.log.includes('submit'));assert.ok(!x.log.includes('journal'));
 }
});
