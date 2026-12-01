// SubWallet browser bridge. No private-key or recovery-phrase handling.
// Permission prompts may remain pending forever if the extension popup is hidden.
// Do not retry provider.enable() concurrently: reuse the same unresolved request.
const pendingEnable=new WeakMap();
function requestPermission(provider){
  let attempt=pendingEnable.get(provider);
  if(!attempt){
    attempt=Promise.resolve().then(()=>provider.enable('FLOP SafeChat'));
    pendingEnable.set(provider,attempt);
    attempt.finally(()=>{if(pendingEnable.get(provider)===attempt)pendingEnable.delete(provider)}).catch(()=>{});
  }
  return attempt;
}
export function withDeadline(promise,timeoutMs,label){
  if(!Number.isInteger(timeoutMs)||timeoutMs<1)throw Error('Invalid timeout');
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' did not respond within '+Math.ceil(timeoutMs/1000)+' seconds')),timeoutMs)})
  ]).finally(()=>clearTimeout(timer));
}
export function isSubstrateAccount(account){
  return Boolean(account && typeof account.address==='string' && /^[1-9A-HJ-NP-Za-km-z]{45,60}$/.test(account.address) &&
    (!account.type || ['sr25519','ed25519','ecdsa'].includes(account.type)));
}
export async function connectToInjectedSubWallet(browser,{retries=15,delayMs=100,permissionTimeoutMs=15000,accountsTimeoutMs=9000}={}){
  let provider;
  for(let i=0;i<=retries;i++){
    provider=browser?.injectedWeb3?.['subwallet-js'];
    if(provider && typeof provider.enable==='function')break;
    if(i<retries)await new Promise(resolve=>setTimeout(resolve,delayMs));
  }
  if(!provider || typeof provider.enable!=='function'){
    throw Error('SubWallet extension was not detected. Enable the extension for this localhost page, unlock it, then refresh. Alternatively open http://localhost:8789/.');
  }
  let extension;
  try{
    extension=await withDeadline(requestPermission(provider),permissionTimeoutMs,'SubWallet permission popup');
  }catch(e){
    const message=String(e?.message||e).slice(0,220);
    if(message.includes('did not respond')){
      throw Error('SubWallet permission is still pending. Open the SubWallet extension popup and approve/deny the request for this localhost page, then click Retry connection. '+message);
    }
    throw Error('SubWallet access was declined or unavailable. Check Settings → Manage website access, unlock your wallet and retry. '+message);
  }
  if(typeof extension?.accounts?.get!=='function'||typeof extension?.signer?.signPayload!=='function'||typeof extension?.signer?.signRaw!=='function'){
    throw Error('SubWallet did not provide accounts and signing APIs. Update or unlock the extension and retry.');
  }
  let rawAccounts;
  try{
    rawAccounts=await withDeadline(extension.accounts.get(),accountsTimeoutMs,'SubWallet accounts');
  }catch(e){
    throw Error('Cannot read SubWallet accounts. Unlock SubWallet and check your site permissions, then Retry connection. '+String(e?.message||e).slice(0,220));
  }
  const accounts=(Array.isArray(rawAccounts)?rawAccounts:[]).filter(isSubstrateAccount);
  if(!accounts.length)throw Error('No Substrate accounts were shared. Share a Testnet-compatible SS58 account in SubWallet. EVM-only wallets cannot connect.');
  return {extension,accounts};
}
