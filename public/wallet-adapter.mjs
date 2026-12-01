// Wallet bridge: only public account metadata and explicit extension signing.
// Never imports, exports or handles seed phrases / private keys.
export function isSubstrateAccount(account){
  return Boolean(account && typeof account.address==='string' && /^[1-9A-HJ-NP-Za-km-z]{45,60}$/.test(account.address) &&
    (!account.type || ['sr25519','ed25519','ecdsa'].includes(account.type)));
}
export async function connectToInjectedSubWallet(browser,{retries=12,delayMs=100}={}){
  let provider;
  for(let i=0;i<=retries;i++){
    provider=browser?.injectedWeb3?.['subwallet-js'];
    if(provider && typeof provider.enable==='function')break;
    if(i<retries)await new Promise(resolve=>setTimeout(resolve,delayMs));
  }
  if(!provider || typeof provider.enable!=='function'){
    throw new Error('SubWallet extension was not detected. Open this localhost page in Chrome with SubWallet enabled, unlock the extension, then refresh. You can also try http://localhost:8789/.');
  }
  let extension;
  try{extension=await provider.enable('FLOP SafeChat')}
  catch(e){throw new Error('SubWallet permission was denied or the extension did not respond. Open SubWallet and approve access for http://127.0.0.1:8789. '+String(e?.message||'').slice(0,100))}
  if(typeof extension?.accounts?.get!=='function'||typeof extension?.signer?.signPayload!=='function'||typeof extension?.signer?.signRaw!=='function'){
    throw new Error('SubWallet did not expose its accounts or signer API. Update/unlock the extension and try again.');
  }
  let rawAccounts;
  try{rawAccounts=await extension.accounts.get()}
  catch(e){throw new Error('Could not load SubWallet accounts: '+String(e?.message||e).slice(0,160))}
  const accounts=(Array.isArray(rawAccounts)?rawAccounts:[]).filter(isSubstrateAccount);
  if(!accounts.length)throw new Error('No Substrate accounts were shared. Approve your SS58 Testnet account in SubWallet (not an EVM-only account), then reconnect.');
  return {extension,accounts};
}
