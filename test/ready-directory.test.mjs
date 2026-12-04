import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadyDirectory,makeReadOnlyProbe} from '../src/ready-directory.mjs';
const items=[{id:'a',minFlop:'4.5'},{id:'b',minFlop:'1.5'}];
test('only readiness-checked candidates reach the selectable list',async()=>{
 let probes=0;
 const d=createReadyDirectory({directory:{load:async()=>items},probe:async m=>{probes++;if(m.id==='a')throw Error('HTTP 401')}});
 const found=await d.load(true,null,'wallet');
 assert.deepEqual(found.map(m=>m.id),['b']);assert.equal(found[0].preflightReady,true);
 assert.equal(probes,2);
 await d.load(false,null,'wallet');assert.equal(probes,2);
 await assert.rejects(d.load(true,'a','wallet'),/0\/1 miner readiness checks passed/);
});
test('no wallet and failed exact candidate never trigger automatic substitution',async()=>{
 let calls=0;const d=createReadyDirectory({directory:{load:async()=>items},probe:async()=>{calls++}});
 await assert.rejects(d.load(false),/Connect SubWallet/);
 await assert.rejects(d.load(true,'missing','wallet'),/no longer available/);
 assert.equal(calls,0);
});
test('production read-only probe has no signing or journal permissions',async()=>{
 const p=makeReadOnlyProbe({api:{},run:async options=>{
  assert.equal(options.via,'offer');
  assert.equal(options.maxFlop,1500000000000000000n);
  await assert.rejects(options.signer.signer.signPayload({}),/cannot sign/);
  await assert.rejects(options.onPrepared({}),/cannot sign/);
 }});
 await p({id:'b',minFlop:'1.5'},'wallet');
});
