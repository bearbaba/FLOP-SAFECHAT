// Read-only candidate discovery. A verified offer is NOT an authorized endpoint.
import {httpsEndpoint} from './policy.mjs';
const RAW=10n**18n;
export const MESH='https://flopmesh.com';
const allowedModels=new Set(['qwen/qwen3-14b','qwen/qwen3-8b','qwen/qwen3-4b','qwen/qwen3-1.7b']);
export function selectMeshCandidates(rows,models,{finalizedBlock,budgetRaw=5n*RAW,includeIndependentForInspection=false}){
 const identities=new Map();
 for(const m of models){
  const x=m?.['x-flop'];
  if(!allowedModels.has(m?.id)||!/^0x[0-9a-f]{64}$/i.test(x?.model_hash??'')||!Number.isInteger(x?.precision))continue;
  identities.set(x.model_hash.toLowerCase()+'|'+x.precision,m.id);
 }
 const out=[];
 for(const row of rows.slice(0,100)){
  try{
   const o=row.offer;
   if(!o||!/^0x[0-9a-f]{128}$/i.test(row.minerSignature??'')||!/^5[1-9A-HJ-NP-Za-km-z]{45,50}$/.test(o.miner??row.miner??''))continue;
   if(row.ready===false||row.acceptingNow===false)continue;
   const modelHash=String(o.modelHash??o.model??'').toLowerCase();
   const model=identities.get(modelHash+'|'+o.precision);
   if(!model)continue;
   const endpoint=httpsEndpoint(row.endpoint);
   if(!includeIndependentForInspection&&!/^m[0-9]+\.flopmesh\.com$/.test(new URL(endpoint).hostname))continue;
   if(!/^\d+$/.test(String(o.minEscrow))||!/^\d+$/.test(String(o.expiry)))continue;
   const minimum=BigInt(o.minEscrow),expiry=BigInt(o.expiry);
   if(minimum<RAW/100n||minimum>budgetRaw||expiry<=BigInt(finalizedBlock)+30n)continue;
   out.push({miner:o.miner??row.miner,model,modelHash,precision:o.precision,endpoint,minimumRaw:minimum.toString(),expiry:expiry.toString(),signature:row.minerSignature.toLowerCase()});
  }catch{}
 }
 const unique=new Map();
 out.sort((a,b)=>BigInt(a.minimumRaw)<BigInt(b.minimumRaw)?-1:BigInt(a.minimumRaw)>BigInt(b.minimumRaw)?1:BigInt(a.expiry)>BigInt(b.expiry)?-1:1);
 for(const c of out){const key=c.miner+'|'+c.modelHash+'|'+c.endpoint;if(!unique.has(key))unique.set(key,c)}
 return [...unique.values()];
}
export function signatureHex(value){
 if(typeof value==='string')return value.toLowerCase();
 if(value instanceof Uint8Array)return '0x'+Buffer.from(value).toString('hex');
 if(value?.toHex)return value.toHex().toLowerCase();
 return null;
}
