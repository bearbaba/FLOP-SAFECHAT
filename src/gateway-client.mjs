// Fixed official origins only. No wallet signing, no key persistence, no auto-retry.
const ORIGINS=Object.freeze({free:'https://broker.testnet.flop.network/v1',gateway:'https://gateway.testnet.flop.network/v1'});
export function createGatewayClient({fetchImpl=fetch}={}){
 let busy=false;
 function modeAndKey(body){
  if(!body||!Object.hasOwn(ORIGINS,body.mode))throw Error('Invalid chat mode');
  if(typeof body.key!=='string'||!/^[A-Za-z0-9_.~-]{12,512}$/.test(body.key))throw Error('Enter your own official API key locally');
  return {base:ORIGINS[body.mode],key:body.key};
 }
 async function request(base,key,route,body){
  let response;
  try{response=await fetchImpl(base+route,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(90000),headers:{authorization:'Bearer '+key,accept:'application/json',...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})}
  catch{throw Error('Official service unreachable or timed out; outcome unknown, do not automatically retry')}
  if(!response.ok)throw Error('Official service HTTP '+response.status+(response.status===429?' — respect provider limits':response.status===401||response.status===403?' — check key scope or expiry':''));
  let result;try{result=await response.json()}catch{throw Error('Invalid official response')}
  return result;
 }
 async function models(body){
  const {base,key}=modeAndKey(body);
  const result=await request(base,key,'/models');
  if(!Array.isArray(result?.data))throw Error('Invalid model catalog');
  return {models:[...new Set(result.data.map(m=>m?.id).filter(x=>typeof x==='string'&&/^[A-Za-z0-9_.\/-]{1,160}$/.test(x)))].slice(0,100)};
 }
 async function chat(body){
  const {base,key}=modeAndKey(body);
  if(busy)throw Error('Another gateway request is active');
  if(typeof body.model!=='string'||!/^[A-Za-z0-9_.\/-]{1,160}$/.test(body.model))throw Error('Select a model');
  if(!Array.isArray(body.messages)||!body.messages.length||body.messages.length>12||body.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||!m.content.trim()||m.content.length>3000)||body.messages.at(-1).role!=='user')throw Error('Invalid conversation');
  if(body.messages.reduce((n,m)=>n+m.content.length,0)>10000)throw Error('Conversation too long; start a new chat');
  if(![64,128,256,512].includes(body.maxTokens))throw Error('Choose token limit');
  if(body.confirm!==true)throw Error('Explicit send confirmation required');
  busy=true;
  try{
   const result=await request(base,key,'/chat/completions',{model:body.model,max_tokens:body.maxTokens,messages:body.messages.map(({role,content})=>({role,content})),stream:false});
   const answer=result?.choices?.[0]?.message?.content;
   if(typeof answer!=='string'||!answer.trim())throw Error('No text response; check official provider before retrying');
   return {answer:answer.slice(0,24000),model:typeof result.model==='string'?result.model.slice(0,160):body.model,usage:{promptTokens:Number.isSafeInteger(result?.usage?.prompt_tokens)?result.usage.prompt_tokens:null,completionTokens:Number.isSafeInteger(result?.usage?.completion_tokens)?result.usage.completion_tokens:null},source:body.mode==='free'?'Official free broker':'Official gateway',walletSettlementVerified:false,voucherVerified:false};
  }finally{busy=false}
 }
 return {models,chat};
}
