import {connectToInjectedSubWallet} from './wallet-adapter.mjs';
(()=>{'use strict';
const $=id=>document.getElementById(id);
const token=document.querySelector('meta[name="safechat-token"]')?.content;
const state={modelChoice:'',wallet:null,ext:null,minerId:'',miners:[],activeChatId:null,signingId:null,busySigning:false,busySending:false,busyRefresh:false,lastChats:'',lastHistory:'',lastJob:'',mobilePanel:null,busyWallet:false,busyChat:false,recommended:null,scanningMiner:false,autoScanStarted:false,lastScanAt:0,locked:false,busyRecovery:false,manualMiner:false,missingMiner:false,timerStart:null,timerEnd:null,sessionRunning:false};
const short=(v,n=6)=>v&&v.length>n*2?v.slice(0,n)+'…'+v.slice(-n):v||'—';
const stamp=n=>n?new Date(n).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}):'';
function note(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error)}
function setText(id,value){const el=$(id);if(el&&el.textContent!==String(value))el.textContent=String(value)}
function make(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function validChannel(value){return /^0x[0-9a-f]{64}$/i.test(value||'')}
async function api(path,body){
 const opts={headers:{'x-safechat-token':token}};
 if(body!==undefined){opts.method='POST';opts.headers['content-type']='application/json';opts.body=JSON.stringify(body)}
 if(path==='/api/miners/recommend')opts.signal=AbortSignal.timeout(28000);
 const res=await fetch(path,opts);let data;
 try{data=await res.json()}catch{throw Error('Local app trả về phản hồi không hợp lệ')}
 if(!res.ok)throw Error(data.error||'Yêu cầu thất bại: HTTP '+res.status);
 return data;
}
function shade(update){
 const mobile=window.matchMedia('(max-width:1180px)').matches;
 const open=mobile&&(state.mobilePanel==='wallet'||window.matchMedia('(max-width:750px)').matches&&state.mobilePanel==='sidebar');
 $('shade').hidden=!open;$('shade').classList.toggle('active',open);
 if(!open&&update)state.mobilePanel=null;
}
function closePanels(){
 $('sidebar').classList.remove('open');$('accountPanel').classList.remove('open');state.mobilePanel=null;shade();
}
function showPanel(type){
 const was=state.mobilePanel===type;closePanels();
 if(was)return;
 if(type==='sidebar')$('sidebar').classList.add('open');
 if(type==='wallet')$('accountPanel').classList.add('open');
 state.mobilePanel=type;shade();
}
$('sidebarToggle').onclick=()=>showPanel('sidebar');
$('walletToggle').onclick=()=>{
 if(!state.wallet){
  if(window.matchMedia('(min-width:1181px)').matches)$('appShell').classList.remove('wallet-collapsed');
  else showPanel('wallet');
  requestWalletAccess();
  return;
 }
 if(window.matchMedia('(min-width:1181px)').matches){$('appShell').classList.toggle('wallet-collapsed');return}
 showPanel('wallet');
};
$('closeWallet').onclick=()=>{
 if(window.matchMedia('(min-width:1181px)').matches)$('appShell').classList.add('wallet-collapsed');
 else closePanels();
};
$('shade').onclick=closePanels;
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('signBox').hidden)closePanels()});
document.querySelectorAll('[data-prompt]').forEach(btn=>btn.addEventListener('click',()=>{
 $('prompt').value=btn.dataset.prompt||'';$('prompt').focus();
}));
const CHAT_MODELS=['qwen/qwen3-14b','qwen/qwen3-8b','qwen/qwen3-4b','qwen/qwen3-1.7b'];
function pickModelMiner(model,miners){
 const matches=miners.filter(m=>m.model===model);
 return matches.find(m=>m.id===state.recommended?.id&&m.miner===state.recommended?.miner)||
   matches.slice().sort((a,b)=>Number(a.minFlop)-Number(b.minFlop)||a.id.localeCompare(b.id))[0]||null;
}
function showMinerOptions(miners){
 const select=$('miner'),selected=state.modelChoice;
 let m=selected?miners.find(x=>x.id===state.minerId&&x.model===selected):null;
 if(selected&&!m){m=pickModelMiner(selected,miners);state.minerId=m?.id||''}
 if(!selected)state.minerId='';
 // Allow choosing a model even when the independent directory has no suitable miner.
 const key=CHAT_MODELS.join('|');
 if(select.dataset.optionsKey!==key){
  select.dataset.optionsKey=key;select.replaceChildren();
  const placeholder=make('option','','Chọn model');placeholder.value='';select.append(placeholder);
  for(const model of CHAT_MODELS){
   const option=make('option','',model.split('/').at(-1));option.value=model;select.append(option);
  }
 }
 select.value=selected;
 setText('modelBadge',selected?selected.split('/').at(-1)+(m?'':' · chưa có miner'):'Chọn model');
 select.title=m?m.miner+' · '+m.endpoint+' · tối thiểu '+m.minFlop+' Test FLOP':
   selected?'Đã chọn model nhưng chưa có miner khả dụng':'Chọn model để xem miner và mức ký quỹ';
}
$('miner').onchange=e=>{
 state.modelChoice=CHAT_MODELS.includes(e.target.value)?e.target.value:'';
 state.manualMiner=!!state.modelChoice;state.missingMiner=false;
 const m=state.modelChoice?pickModelMiner(state.modelChoice,state.miners):null;
 state.minerId=m?.id||'';
 showMinerOptions(state.miners);
 if(m){
  // Never overwrite an amount the user entered, including the original 0.95.
  // A miner's minimum is informational until the user changes the escrow.
  const current=Number($('amount').value);
  if(!Number.isFinite(current)||current<Number(m.minFlop))
   note('Model '+m.model.split('/').at(-1)+' yêu cầu tối thiểu '+m.minFlop+' Test FLOP. Mức bạn nhập vẫn giữ nguyên; nếu muốn gửi, hãy tự chỉnh escrow rồi kiểm tra giao dịch trong SubWallet.',true);
  else note('Model '+m.model.split('/').at(-1)+' · ký quỹ tối thiểu '+m.minFlop+' Test FLOP. Bạn tự chọn số FLOP.');
 }else note('Đã chọn '+(state.modelChoice.split('/').at(-1)||'model')+', nhưng chưa có miner phù hợp. Chưa thể thanh toán.',true);
 void refresh();
};
async function scanMiner(){
 if(state.scanningMiner||state.busySending||state.busySigning||state.locked)return;
 state.scanningMiner=true;state.lastScanAt=Date.now();
 try{
  const result=await api('/api/miners/recommend',{});
  state.recommended=result.recommended||null;
  setText('minerEvidence',state.recommended?'Settlement block '+state.recommended.block:'Không có bằng chứng settlement gần đây');
 }catch{state.recommended=null}
 finally{state.scanningMiner=false;showMinerOptions(state.miners)}
}
$('refreshMiners').onclick=async()=>{
 const button=$('refreshMiners');button.disabled=true;
 try{const r=await api('/api/miners/refresh',{});state.miners=r.miners||[];showMinerOptions(state.miners);note(state.missingMiner?'Miner cũ không còn khả dụng. Chọn lại model.':'Đã cập nhật miner.');}
 catch(e){note('Không cập nhật được miner: '+e.message,true)}
 finally{button.disabled=false;await refresh()}
};
async function chatAction(path,body,onSuccess){
 if(state.busyChat||state.busySending||state.busySigning)return;
 state.busyChat=true;
 $('newChat').disabled=true;
 try{
  await api(path,body);
  state.lastHistory='';state.lastChats='';state.lastJob='';
  if(onSuccess)onSuccess();
  note('Đã cập nhật hội thoại.');
 }catch(e){
  if(e.message==='Chat does not exist'){
   state.lastChats='';
   note('Hội thoại cũ không còn trong bộ nhớ. Đã yêu cầu tải lại danh sách.');
  }else note(e.message,true);
 }finally{
  await refresh();
  state.busyChat=false;
  $('newChat').disabled=false;
 }
}
function renderChats(chats,activeId){
 const key=JSON.stringify({chats,activeId});
 if(key===state.lastChats)return;state.lastChats=key;
 const list=$('chatList');list.replaceChildren();
 if(!chats.length){list.append(make('div','chat-detail','Chưa có hội thoại'));return}
 for(const chat of chats){
  const item=make('div','chat-nav'+(chat.id===activeId?' active':''));item.setAttribute('role','group');
  const icon=make('span','chat-icon','▢');
  const info=make('span','chat-meta');info.append(make('span','chat-name',chat.title||'Cuộc trò chuyện'));
  info.append(make('span','chat-detail',chat.count?chat.count+' tin nhắn · '+stamp(chat.updatedAt):'New conversation'));
  item.tabIndex=0;item.setAttribute('role','button');
  item.setAttribute('aria-label','Mở '+(chat.title||'hội thoại'));
  item.onkeydown=e=>{if(e.target===item&&(e.key==='Enter'||e.key===' ')){e.preventDefault();item.click()}};
  item.append(icon,info);
  item.onclick=async()=>{
   if(chat.id===state.activeChatId){closePanels();return}
   await chatAction('/api/chats/select',{id:chat.id},closePanels)
  };
  const del=make('button','chat-delete','×');del.type='button';del.title='Xóa cuộc trò chuyện';del.setAttribute('aria-label','Xóa '+chat.title);
  del.onclick=async e=>{e.stopPropagation();if(state.busyChat)return;if(!confirm('Xóa hội thoại này khỏi bộ nhớ RAM? Giao dịch on-chain vẫn tồn tại.'))return;
   await chatAction('/api/chats/delete',{id:chat.id})
  };
  item.append(del);list.append(item);
 }
}
$('newChat').onclick=async()=>{
 await chatAction('/api/chats/new',{},()=>{$('prompt').value='';closePanels();$('prompt').focus()})
};
async function enableSubWallet(){
 const {extension,accounts}=await connectToInjectedSubWallet(window);
 state.ext=extension;
 const select=$('accounts'),previous=select.value;
 select.replaceChildren();
 for(const a of accounts){
  const opt=make('option','',(a.name||'Account')+' · '+short(a.address,8));
  opt.value=a.address;select.append(opt);
 }
 if(accounts.some(x=>x.address===previous))select.value=previous;
 return accounts;
}
async function connectSelectedAccount(){
 const address=$('accounts').value;
 if(!state.ext || !address)throw Error('Select a Substrate account in SubWallet first.');
 const linked=await api('/api/connect',{address});
 state.wallet=linked.wallet;state.lastHistory='';state.lastChats='';
 setText('walletStatus','Connected to SubWallet · '+short(linked.wallet,10)+'. You approve every transaction in the extension.');
 note('Đã kết nối SubWallet. Mỗi giao dịch vẫn phải được bạn kiểm tra và phê duyệt.');
 await refresh();
 return linked;
}
async function requestWalletAccess({autoConnectSingle=true}={}){
 if(state.wallet){note('Ví đã kết nối. Không cần kết nối lại trong lúc phiên đang chạy.');return}
 if(state.busyWallet)return;
 state.busyWallet=true;
 $('loadWallet').disabled=true;$('connect').disabled=true;$('retryWallet').disabled=true;
 $('retryWallet').hidden=true;$('walletHelp').hidden=false;
 setText('walletStatus','Waiting for SubWallet permission… Open your SubWallet extension and approve access. If it does not respond within 15 seconds, Retry connection will appear.');
 try{
  const accounts=await enableSubWallet();
  $('walletHelp').hidden=true;$('retryWallet').hidden=true;
  if(accounts.length===1&&autoConnectSingle){
   await connectSelectedAccount();
  }else{
   const message=accounts.length===1?'Account available. Click Connect selected.':'SubWallet shared '+accounts.length+' accounts. Choose your Testnet account and click Connect selected.';
   setText('walletStatus',message);
   note('SubWallet đã cấp quyền. Chọn tài khoản Testnet trong mục Wallet để kết nối.');
  }
 }catch(e){
  const message=String(e?.message||e);
  setText('walletStatus',message);
  $('retryWallet').hidden=false;$('walletHelp').hidden=false;
  note('SubWallet chưa phản hồi hoặc chưa cấp quyền. Mở tiện ích SubWallet, xử lý yêu cầu cấp quyền, rồi bấm Retry connection.',true);
 }finally{
  state.busyWallet=false;
  $('loadWallet').disabled=false;$('connect').disabled=false;$('retryWallet').disabled=false;
 }
}
$('loadWallet').onclick=()=>requestWalletAccess();
$('retryWallet').onclick=()=>requestWalletAccess();
$('connect').onclick=async()=>{
 if(state.busyWallet)return;
 try{
  if(!state.ext){await requestWalletAccess({autoConnectSingle:false});return}
  await connectSelectedAccount();
 }catch(e){setText('walletStatus',e.message);note('SubWallet: '+e.message,true)}
};
$('disconnect').onclick=async()=>{
 try{
  await api('/api/disconnect',{});
  state.wallet=null;state.ext=null;state.lastChats='';state.lastHistory='';
  $('accounts').replaceChildren(make('option','','No account connected'));
  setText('walletStatus','Disconnected. Connect a SubWallet account when ready.');
  $('retryWallet').hidden=true;$('walletHelp').hidden=true;
  await refresh();note('Đã ngắt ví; lịch sử chat chỉ lưu trong RAM đã được xóa.');
 }catch(e){note('Không thể ngắt ví khi phiên còn hoạt động: '+e.message,true)}
};
function renderConversation(history,job,activeId,locked=false){
 const key=JSON.stringify({activeId,history,stage:job?.stage,channelId:job?.channelId,reply:job?.reply,prompt:job?.prompt,locked});
 if(key===state.lastHistory)return;state.lastHistory=key;
 const container=$('conversation'),scroll=$('chatScroll');
 const nearBottom=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<240;
 container.replaceChildren();$('welcome').hidden=history.length>0||!!job||locked;
 const visible=[...history];
 if(job&&job.stage!=='settled'&&job.prompt){
  visible.push({role:'user',content:job.prompt});
  if(job.reply)visible.push({role:'assistant',content:job.reply,verifiedPending:true});
 }
 for(const entry of visible){
  const user=entry.role==='user';
  const wrap=make('article','message '+(user?'user':'assistant'));
  const avatar=make('div','avatar'+(user?' user-avatar':''),user?'♙':'↗');
  const block=make('div','message-block');
  if(!user){const header=make('div','message-label','AI Miner');header.append(make('span','miner-tag','FLOP Testnet'));block.append(header)}
  block.append(make('div','bubble',entry.content||''));
  if(entry.verifiedPending)block.append(make('div','receipt-small',job.stage==='unresolved'?'Output verified · settlement unresolved':'Output verified · awaiting settlement'));
  const r=entry.receipt;
  if(!user&&r){
   const badges=make('div','receipt-row');
   if(validChannel(r.channelId)){
    const anchor=make('a','receipt-pill','✓ Settlement receipt ↗');anchor.href='https://testnet.flopscan.io/channels/'+r.channelId;anchor.target='_blank';anchor.rel='noopener noreferrer';badges.append(anchor);
   }
   if(r.escrowFlop)badges.append(make('span','receipt-small','Escrow '+r.escrowFlop+' FLOP'));
   if(r.cooperative===true)badges.append(make('span','receipt-small','Cooperative settlement'));
   block.append(badges);
  }
  if(user){wrap.append(block,avatar)}else{wrap.append(avatar,block)}container.append(wrap);
 }
 const running=['starting','opening','waiting-for-miner','settling'].includes(job?.stage);
 $('liveMessage').hidden=!running;
 if(running)setText('liveText',({
  starting:'Đang chuẩn bị phiên inference…',
  opening:'Đang mở payment channel trên FLOP Testnet…',
  'waiting-for-miner':'Đang chờ miner và xác minh kết quả…',
  settling:'Đang settlement, không gửi lại prompt…'
 })[job.stage]||'Đang xử lý phiên…');
 // Do not scroll an empty history to the bottom: an unresolved prior-session
 // tracker is at the TOP of the chat, not below the welcome screen.
 if(nearBottom&&history.length>0)scroll.scrollTop=scroll.scrollHeight;
}
async function send(){
 if(state.busySending||$('send').disabled)return;
 if(state.busyChat)return;
 const prompt=$('prompt').value.trim(),minerId=state.minerId,flop=$('amount').value.trim();
 try{
  if(!state.wallet)throw Error('Hãy kết nối một ví SubWallet Testnet riêng trước khi gửi.');
  if(!prompt)throw Error('Hãy nhập nội dung câu hỏi.');
  if(prompt.length>1000)throw Error('Tối đa 1.000 ký tự mỗi prompt.');
  const miner=state.miners.find(m=>m.id===minerId);
  if(!miner)throw Error('Không có miner phù hợp hiện tại. Kiểm tra trạng thái danh bạ.');
  if(!/^(0|[1-9]\d{0,2})(?:\.\d{1,6})?$/.test(flop)||Number(flop)<.01||Number(flop)>5)throw Error('Escrow phải nằm trong 0,01–5 Test FLOP.');
  if(Number(flop)<Number(miner.minFlop))throw Error('Escrow nhỏ hơn mức tối thiểu miner công bố: '+miner.minFlop+' FLOP.');
  const text=['Bạn sẽ mở một phiên inference THẬT trên Testnet.','Miner: '+miner.miner,'Model: '+miner.model,'Endpoint: '+miner.endpoint,'Escrow tối đa: '+flop+' Test FLOP','Miner có thể đọc prompt. Mỗi lần gửi tốn phí riêng.','Tiếp tục và duyệt chữ ký trong SubWallet?'].join('\n');
  if(!confirm(text))return;
  state.busySending=true;$('send').disabled=true;
  const result=await api('/api/send',{minerId,prompt,flop});
  if(result.ok){$('prompt').value='';note('Đã mở phiên. Kiểm tra yêu cầu ký trong ứng dụng và trên SubWallet. Không gửi lại khi chưa settlement.');await refresh()}
 }catch(e){
  const message=String(e?.message||e);
  note(message.includes('Miner bạn vừa chọn không còn xuất hiện')?'Miner vừa chọn không còn trong danh bạ. Chưa mở kênh thanh toán; danh sách đã làm mới. Hãy chọn và xác nhận lại.':message,true);
 }
 finally{state.busySending=false;await refresh()}
}
$('send').onclick=send;
$('amount').addEventListener('input',()=>void refresh());
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}});
$('sign').onclick=async()=>{
 if(state.busySigning||state.signingId===null)return;
 state.busySigning=true;$('sign').disabled=true;
 try{
  const {id,kind,payload}=await api('/api/sign-request?id='+state.signingId);
  if(!state.ext)await enableSubWallet();
  if(payload.address!==state.wallet)throw Error('Ví cần ký không trùng với tài khoản đang kết nối. Không ký.');
  if(kind==='payload'&&String(payload.genesisHash).toLowerCase()!=='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800')throw Error('Genesis FLOP Testnet không khớp.');
  if(!['payload','raw'].includes(kind))throw Error('Loại chữ ký không hợp lệ.');
  const signer=state.ext.signer;
  const result=kind==='payload'?await signer.signPayload(payload):await signer.signRaw(payload);
  await api('/api/signed',{id,signature:result.signature,signedTransaction:result.signedTransaction});
  note('Chữ ký đã được chuyển về phiên local. Chờ settlement và kiểm tra Voucher on-chain.');
 }catch(e){note('Chưa ký được: '+e.message,true)}
 finally{state.busySigning=false;$('sign').disabled=false;await refresh()}
};
$('decline').onclick=async()=>{
 if(state.signingId===null)return;
 try{await api('/api/signed',{id:state.signingId,error:'declined'});note('Đã từ chối chữ ký. Kiểm tra channel/escrow trước khi thử lại.');await refresh()}catch(e){note(e.message,true)}
};
const SESSION_ACTIVE=['starting','opening','waiting-for-miner','settling'];
const TRACKER_STEPS=[
 {code:'session-started',label:'Chuẩn bị'},
 {code:'signature-returned',label:'Ký SubWallet'},
 {code:'channel-prepared',label:'Channel ID'},
 {code:'inference-verified',label:'Miner / receipt'},
 {code:'sdk-settlement-returned',label:'Settlement'},
 {code:'voucher-confirmed',label:'Voucher'}
];
function moneyDuration(ms){
 const seconds=Math.max(0,Math.floor(ms/1000));
 return seconds+'s';
}
function renderWalletConnection(s){
 const connected=!!s.wallet;
 $('walletDisconnectedControls').hidden=connected;
 $('walletConnectedControls').hidden=!connected;
 $('walletConnectedBadge').hidden=!connected;
 const running=SESSION_ACTIVE.includes(s.job?.stage)||!!s.pending||!!s.recovering;
 $('disconnect').disabled=running;
 if(connected){
  $('retryWallet').hidden=true;$('walletHelp').hidden=true;
  $('walletConnectedNote').textContent=running
   ?'Connected locally · A transaction is active. Wait for the session or check its channel before switching accounts.'
   :'Connected locally · '+short(s.wallet,8)+'. SubWallet approval is required for every new transaction.';
 }
}
$('recoverChannel').onclick=async()=>{
 if(state.busyRecovery)return;
 state.busyRecovery=true;
 const button=$('recoverChannel');button.disabled=true;button.textContent='Đang kiểm tra…';
 try{
  const check=await api('/api/recovery/check',{});
  if(check.kind==='timeout'){
   if(!confirm('Channel đã hết hạn và chưa settlement. Gửi giao dịch timeout để yêu cầu hoàn escrow? Phí mạng ước tính không vượt 0.03 Test FLOP. Kiểm tra và ký trong SubWallet; không mở phiên mới.'))return;
  }else if(check.kind==='closed'&&check.owner){
   if(!confirm('Channel đã đóng finalized. Mở khóa chat? Trạng thái đóng không chứng minh tiền đã hoàn hoặc Voucher đã tăng.'))return;
  }else{
   note(check.kind==='waiting'?'Channel chưa hết hạn · block '+check.block+' / '+check.deadline:check.kind==='wrong-wallet'||check.kind==='closed'&&!check.owner?'Kết nối ví gốc của phiên trước.':check.reason||'Chưa đủ điều kiện recovery. Không gửi thêm giao dịch.',true);return;
  }
  button.textContent='Đang xử lý…';
  const result=await api('/api/recovery/submit',{channelId:check.channelId,kind:check.kind});
  state.autoScanStarted=false;state.recommended=null;state.minerId='';state.manualMiner=false;state.missingMiner=false;$('miner').dataset.optionsKey='';
  note(result.kind==='refunded'?'Đã xác minh hoàn escrow và đóng channel. Có thể chat mới.':'Channel đã đóng finalized. Đã mở khóa chat; kiểm tra kết quả thanh toán trên Explorer.');
 }catch(e){note('Chưa xử lý được phiên: '+e.message,true)}
 finally{state.busyRecovery=false;button.disabled=false;button.textContent='Xử lý phiên cũ';await refresh()}
};
function renderSessionTracker(s){
 const j=s.job,locked=!!s.locked,prior=s.journal||null,hasSession=!!j||locked;
 const panel=$('sessionTracker'),wasVisible=!panel.hidden,startedAt=j?.startedAt??prior?.startedAt;
 panel.hidden=!hasSession;
 const recoveryButton=$('recoverChannel');
 recoveryButton.hidden=!locked||SESSION_ACTIVE.includes(j?.stage)||!validChannel(prior?.channelId);
 recoveryButton.disabled=state.busyRecovery||!!s.recovering||!!s.pending;
 $('chatInterior').classList.toggle('session-visible',hasSession);
 state.timerStart=startedAt||null;state.timerEnd=(['settled','unresolved','failed'].includes(j?.stage))?(j?.finishedAt||j?.stageUpdatedAt||Date.now()):null;
 $('panelElapsed').textContent=startedAt?moneyDuration((state.timerEnd||Date.now())-startedAt):'—';
 if(!hasSession)return;
 if(!wasVisible){
  // An active/unresolved payment must be visible immediately, even after a restart.
  $('chatScroll').scrollTop=0;
 }
 const running=SESSION_ACTIVE.includes(j?.stage)||!!s.recovering;
 const settled=j?.stage==='settled';
 const refused=j?.stage==='failed';
 const failed=refused||j?.stage==='unresolved'||(!j&&locked);
 panel.dataset.state=failed?'warning':settled?'success':'active';
 const events=new Set((j?.events||[]).map(x=>x.code));
 const channel=j?.receipt?.channelId||j?.channelId||s.journal?.channelId||null;
 const channelReady=validChannel(channel);
 const voucherValue=Number(j?.voucherDelta||0);
 const hasVoucher=settled&&Number.isFinite(voucherValue)&&voucherValue>0;
 const signingDone=events.has('signature-returned');
 const prepared=channelReady||events.has('channel-prepared');
 const verified=events.has('inference-verified');
 const completed=settled||events.has('sdk-settlement-returned');
 const done=[!!j,signingDone,prepared,verified,completed,hasVoucher];
 const selectedStage=s.pending?1:
   j?.stage==='starting'?0:
   j?.stage==='opening'?signingDone?2:1:
   j?.stage==='waiting-for-miner'?3:
   j?.stage==='settling'?4:
   j?.stage==='settled'?hasVoucher?-1:5:-1;
 const all=$('trackerSteps');
 const key=JSON.stringify({done,selectedStage,failed});
 if(all.dataset.key!==key){
  all.dataset.key=key;all.replaceChildren();
  TRACKER_STEPS.forEach((item,i)=>{
   const el=make('li','session-step'+(done[i]?' done':selectedStage===i&&!failed?' current':failed&&i===selectedStage?' alert':''));
   const mark=make('span','session-step-mark',done[i]?'✓':String(i+1));
   const label=make('span','session-step-label',item.label);
   el.append(mark,label);all.append(el);
  });
 }
 const elapsed=startedAt?Math.max(0,(state.timerEnd||Date.now())-startedAt):0;
 $('trackerElapsed').textContent=startedAt?moneyDuration(elapsed):'—';
 const miner=j?.miner??prior?.miner;
 $('trackerMiner').textContent=miner?short(miner,7)+(j?.model?' · '+j.model.split('/').at(-1):''):'—';
 const escrow=j?.escrowFlop??prior?.amountFlop;
 $('trackerEscrow').textContent=escrow?escrow+' Test FLOP':'—';
 let title='Đang chuẩn bị phiên',subtitle='Chưa có xác nhận thanh toán trên blockchain',alert='';
 if(s.recovering){title=s.pending?'Ký hoàn escrow trong SubWallet':'Đang xác minh recovery';subtitle='Chỉ xử lý channel cũ; không mở giao dịch inference mới.'}
 else if(s.pending){title='Chờ bạn ký trong SubWallet';subtitle='Xem từng yêu cầu chữ ký và xác nhận trong extension.'}
 else if(j?.stage==='opening'){title='Đang mở phiên thanh toán';subtitle='SDK đang chuẩn bị yêu cầu; chưa xác nhận channel on-chain.'}
 else if(j?.stage==='waiting-for-miner'){title='Đang chờ miner trả kết quả';subtitle='Đã có channel ID, nhưng chưa có receipt được xác minh hoặc settlement.'}
 else if(j?.stage==='settling'){title='Đang xử lý settlement';subtitle='SDK đã nhận kết quả có kiểm chứng; chưa xác nhận thanh toán xong.'}
 else if(settled){title=hasVoucher?'Đã quan sát Voucher tăng on-chain':'SDK đã trả kết quả settlement';subtitle=hasVoucher?'Voucher tăng +'+j.voucherDelta+'; kiểm tra trên Explorer.':'Voucher chưa được blockchain xác nhận tăng; kiểm tra Explorer.'}
 else if(refused){title='Miner chưa vượt qua kiểm tra';subtitle='Không mở channel, không yêu cầu thanh toán.'}
 else if(failed){
  title='Phiên trước chưa xác định kết quả';
  subtitle=channelReady
   ?'Có channel ID trong nhật ký local. Hãy đối chiếu trạng thái thực tế trên FLOPScan.'
   :'Không có channel ID đã lưu. Không đủ bằng chứng để khẳng định phiên đã thanh toán hay thất bại.';
 }
 if(s.pending)alert='Đang chờ chữ ký. Không đóng cửa sổ, không gửi lại prompt; chỉ ký nếu đúng ví và mạng FLOP Testnet.';
 else if(refused)alert=j.error||'Kiểm tra miner thất bại; không thanh toán.';
 else if(failed)alert='Phiên cũ chưa xác minh quyết toán. Gửi mới đã khóa để tránh trả phí trùng.';
 else if(running&&elapsed>20*60*1000)alert='Đã chờ trên 20 phút. Điều này không chứng minh phiên thất bại; hãy kiểm tra Explorer. Đừng gửi lại hoặc tự xóa khóa phiên.';
 else if(running)alert='Phiên đang chạy. Không gửi lại prompt hoặc đóng terminal cho đến khi có kết quả xác minh.';
 $('trackerTitle').textContent=title;$('trackerSubtitle').textContent=subtitle;
 $('trackerAlert').hidden=!alert;if(alert)$('trackerAlert').textContent=alert;
 const link=$('trackerExplorer');link.hidden=!channelReady;
 if(channelReady)link.href='https://testnet.flopscan.io/channels/'+channel;
}
function renderState(s){
 state.wallet=s.wallet;state.miners=s.miners||[];state.activeChatId=s.activeChatId;state.locked=!!s.locked;
 const bal=s.balance===null?'—':s.balance, voucher=s.voucher===null?'—':s.voucher;
 setText('balance',bal+' FLOP');setText('voucherBalance',voucher);
 setText('wallet',s.wallet||'Not connected');setText('headerWallet',s.wallet?short(s.wallet,5):'Connect Wallet');
 renderWalletConnection(s);
 setText('block',s.block||'—');setText('sidebarBlock',s.block||'—');
 setText('sidebarMinerCount',s.minerDirectory?.error?'Unavailable':state.miners.length);
 $('netDot').classList.toggle('muted',!!s.error);
 const mInfo=s.minerDirectory;
 setText('minerInfo',mInfo?.error?'Miner directory error: '+mInfo.error:
  state.miners.length+' readiness-checked miners from '+(mInfo?.source||'independent directory')+'. Community feeds are not official; each offer still requires verification.');
 showMinerOptions(state.miners);
 renderChats(s.chats||[],s.activeChatId);
 renderSessionTracker(s);
 renderConversation(s.history||[],s.job,s.activeChatId,!!s.locked);
 const job=s.job;
 const stages={starting:'Preparing session',opening:'Opening payment channel','waiting-for-miner':'Waiting for miner',settling:'Settling session',settled:'Settlement reported',unresolved:'Session unresolved',failed:'Preflight refused · no payment'};
 setText('session',s.pending?'Awaiting SubWallet signature':job?(stages[job.stage]||job.stage)+(job.error?' · '+job.error:''):s.locked?'Unresolved session from previous run':'No active session');
 let voucherMsg='Voucher changes are checked on FLOP Testnet after settlement. No Mainnet reward is guaranteed.';
 if(job?.stage==='settled'){
  voucherMsg=job.voucherDelta&&job.voucherDelta!=='0.000000'?
   'On-chain Agent Voucher increase: +'+job.voucherDelta+'. Verify with the explorer.':
   'Settlement reported, but no Voucher increase is confirmed on-chain yet. Check the explorer.';
 }else if(job?.stage==='unresolved')voucherMsg='Settlement and Voucher are not confirmed. Check the channel before trying again.';
 setText('voucherStatus',voucherMsg);
 const id=job?.receipt?.channelId||job?.channelId||s.journal?.channelId;
 const link=$('receipt');
 link.hidden=!validChannel(id);
 if(!link.hidden)link.href='https://testnet.flopscan.io/channels/'+id;
 const unresolved=!!s.locked&&!SESSION_ACTIVE.includes(job?.stage);
 $('blocker').hidden=!unresolved;
 if(unresolved)setText('blocker','Payment locked · See channel card.');
 state.signingId=s.pending?.id??null;
 $('signBox').hidden=!s.pending;
 if(s.pending)setText('signInfo',(s.recovering?'Recovery: computeChannel.timeout (không mở channel mới)\n':'')+'Loại: '+s.pending.kind+'\nTài khoản: '+s.pending.address+'\nNội dung rút gọn: '+s.pending.preview+'\nHãy kiểm tra chi tiết và mạng trong SubWallet trước khi ký.');
 const running=SESSION_ACTIVE.includes(job?.stage)||!!s.pending||state.busySending||!!s.recovering||state.busyRecovery;
 const picked=state.miners.find(m=>m.id===state.minerId);
 const amount=Number($('amount').value);
 const amountReady=Number.isFinite(amount)&&amount>=0.01&&amount<=5&&!!picked&&amount>=Number(picked.minFlop);
 const reason=s.locked?'Phiên cũ đang khóa thanh toán.'
   :running?'Phiên đang xử lý · Không mở thêm giao dịch.'
   :s.error||!s.block?'RPC chưa sẵn sàng · Chưa thể gửi.'
   :!s.wallet?'Kết nối SubWallet Testnet để tiếp tục.'
   :s.minerDirectory?.error||!state.miners.length?'Chưa có miner vượt qua kiểm tra readiness trong ngân sách 5 Test FLOP. Có thể làm mới danh sách.'
   :!state.modelChoice?'Chọn model để xem miner và ký quỹ tối thiểu.'
   :!picked?'Model đã chọn nhưng chưa có miner phù hợp lúc này.'
   :!amountReady?'Escrow chưa đủ. Miner yêu cầu tối thiểu '+picked.minFlop+' FLOP; bạn cần tự quyết định mức ký quỹ.'
   :'Sẵn sàng · Mỗi tin nhắn cần xác nhận riêng trong SubWallet.';
 const ready=!s.locked&&!running&&!s.error&&!!s.block&&!!s.wallet&&!s.minerDirectory?.error&&
   state.miners.length>0&&!!state.modelChoice&&!!state.minerId&&amountReady;
 $('send').disabled=!ready;
 $('prompt').disabled=!!s.locked||running;
 $('miner').disabled=running||!!s.locked;
 $('amount').disabled=running||!!s.locked;
 $('sendReadiness').hidden=!!s.locked;
 $('sendReadiness').dataset.ready=String(ready);
 setText('sendReadiness',reason);
 if(!running&&!s.locked&&!s.error&&state.miners.length&&!state.scanningMiner&&!state.autoScanStarted){state.autoScanStarted=true;void scanMiner()}
}
let refreshTail=Promise.resolve();
function refresh(){
 const next=refreshTail.then(readState);
 refreshTail=next.catch(()=>{});
 return next;
}
async function readState(){
 state.busyRefresh=true;
 try{const s=await api('/api/state');renderState(s)}catch(e){$('send').disabled=true;$('sendReadiness').dataset.ready='false';setText('sendReadiness','Không đọc được trạng thái local · Chưa thể gửi.');note('Không đọc được trạng thái local: '+e.message,true)}
 finally{state.busyRefresh=false}
}
window.addEventListener('resize',()=>{if(!window.matchMedia('(max-width:1180px)').matches)closePanels()});
refresh();setInterval(()=>{if(!state.busyRefresh&&!state.busyChat)refresh()},2500);
setInterval(()=>{if(state.timerStart&&!state.timerEnd){const label=moneyDuration(Date.now()-state.timerStart);setText('trackerElapsed',label);setText('panelElapsed',label)}},1000);
})();
