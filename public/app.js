(()=>{'use strict';
const $=id=>document.getElementById(id);
const token=document.querySelector('meta[name="safechat-token"]')?.content;
const state={wallet:null,ext:null,minerId:'',miners:[],activeChatId:null,signingId:null,busySigning:false,busySending:false,busyRefresh:false,lastChats:'',lastHistory:'',lastJob:'',mobilePanel:null};
const short=(v,n=6)=>v&&v.length>n*2?v.slice(0,n)+'…'+v.slice(-n):v||'—';
const stamp=n=>n?new Date(n).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}):'';
function note(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error)}
function setText(id,value){const el=$(id);if(el&&el.textContent!==String(value))el.textContent=String(value)}
function make(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function validChannel(value){return /^0x[0-9a-f]{64}$/i.test(value||'')}
async function api(path,body){
 const opts={headers:{'x-safechat-token':token}};
 if(body!==undefined){opts.method='POST';opts.headers['content-type']='application/json';opts.body=JSON.stringify(body)}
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
function showMinerOptions(miners){
 const select=$('miner');
 const optionsKey=miners.map(x=>x.id+':'+x.minFlop).join('|');
 if(select.dataset.optionsKey===optionsKey)return;
 select.dataset.optionsKey=optionsKey;
 const desired=state.minerId||select.value;
 select.replaceChildren();
 if(!miners.length){const opt=make('option','', 'Chưa tìm được miner phù hợp');opt.value='';select.append(opt);state.minerId='';setText('modelBadge','Chưa có miner');return}
 for(const m of miners){
  const opt=make('option','',m.model.replace('qwen/','')+' · '+m.minFlop+' FLOP');opt.value=m.id;opt.title=m.miner+' · '+m.endpoint;select.append(opt);
 }
 select.value=miners.some(x=>x.id===desired)?desired:miners[0].id;
 state.minerId=select.value;
 setText('modelBadge',miners.find(x=>x.id===state.minerId)?.model.replace('qwen/','')||'Chọn miner');
}
$('miner').addEventListener('change',e=>{
 state.minerId=e.target.value;
 const m=state.miners.find(x=>x.id===state.minerId);
 setText('modelBadge',m?.model.replace('qwen/','')||'Chọn miner');
 if(m)note('Miner: '+short(m.miner)+' · '+m.model+' · escrow tối thiểu '+m.minFlop+' Test FLOP. Mỗi tin nhắn là một giao dịch riêng.');
});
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
   try{await api('/api/chats/select',{id:chat.id});state.activeChatId=chat.id;state.lastHistory='';state.lastJob='';closePanels();await refresh()}catch(e){note(e.message,true)}
  };
  const del=make('button','chat-delete','×');del.type='button';del.title='Xóa cuộc trò chuyện';del.setAttribute('aria-label','Xóa '+chat.title);
  del.onclick=async e=>{e.stopPropagation();if(!confirm('Xóa hội thoại này khỏi bộ nhớ RAM? Giao dịch on-chain vẫn tồn tại.'))return;
   try{await api('/api/chats/delete',{id:chat.id});state.lastHistory='';state.lastChats='';await refresh()}catch(err){note(err.message,true)}
  };
  item.append(del);list.append(item);
 }
}
$('newChat').onclick=async()=>{
 try{await api('/api/chats/new',{});$('prompt').value='';state.lastHistory='';state.lastChats='';closePanels();await refresh();$('prompt').focus()}catch(e){note(e.message,true)}
};
async function enableSubWallet(){
 const injected=window.injectedWeb3?.['subwallet-js'];
 if(!injected)throw Error('Chưa phát hiện SubWallet. Cài extension vào Chrome rồi mở lại trang local.');
 const ext=await injected.enable('FLOP SafeChat');
 const accounts=(await ext.accounts.get()).filter(a=>!a.type||['sr25519','ed25519'].includes(a.type));
 if(!accounts.length)throw Error('SubWallet chưa cung cấp tài khoản cho ứng dụng.');
 state.ext=ext;
 const select=$('accounts'),previous=select.value;
 select.replaceChildren();
 for(const a of accounts){const opt=make('option','',(a.name||'Account')+' · '+short(a.address,8));opt.value=a.address;select.append(opt)}
 if(accounts.some(x=>x.address===previous))select.value=previous;
 return accounts;
}
$('loadWallet').onclick=async()=>{try{await enableSubWallet();note('Đã tìm thấy tài khoản. Hãy chọn ví chỉ dành cho Testnet rồi nhấn Kết nối.')}catch(e){note(e.message,true)}};
$('connect').onclick=async()=>{
 try{
  const address=$('accounts').value;if(!address)throw Error('Hãy nhấn Lấy tài khoản SubWallet trước.');
  const result=await api('/api/connect',{address});state.wallet=result.wallet;state.lastHistory='';state.lastChats='';
  note('Đã kết nối địa chỉ công khai. Không có seed hoặc private key nào được chuyển cho ứng dụng.');
  await refresh();closePanels();
 }catch(e){note(e.message,true)}
};
$('disconnect').onclick=async()=>{try{await api('/api/disconnect',{});state.wallet=null;state.ext=null;state.lastChats='';state.lastHistory='';$('accounts').replaceChildren(make('option','','Chưa tải ví'));await refresh();note('Đã ngắt kết nối. Lịch sử trò chuyện trong RAM đã được xóa.')}catch(e){note(e.message,true)}};
function renderConversation(history,job,activeId){
 const key=JSON.stringify({activeId,history,stage:job?.stage,channelId:job?.channelId});
 if(key===state.lastHistory)return;state.lastHistory=key;
 const container=$('conversation'),scroll=$('chatScroll');
 const nearBottom=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<240;
 container.replaceChildren();$('welcome').hidden=history.length>0||!!job;
 for(const entry of history){
  const user=entry.role==='user';
  const wrap=make('article','message '+(user?'user':'assistant'));
  const avatar=make('div','avatar'+(user?' user-avatar':''),user?'♙':'↗');
  const block=make('div','message-block');
  if(!user){const header=make('div','message-label','AI Miner');header.append(make('span','miner-tag','FLOP Testnet'));block.append(header)}
  block.append(make('div','bubble',entry.content||''));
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
 if(nearBottom||history.length===0)scroll.scrollTop=scroll.scrollHeight;
}
async function send(){
 if(state.busySending)return;
 const prompt=$('prompt').value.trim(),minerId=$('miner').value,flop=$('amount').value;
 try{
  if(!state.wallet)throw Error('Hãy kết nối một ví SubWallet Testnet riêng trước khi gửi.');
  if(!prompt)throw Error('Hãy nhập nội dung câu hỏi.');
  if(prompt.length>1000)throw Error('Tối đa 1.000 ký tự mỗi prompt.');
  const miner=state.miners.find(m=>m.id===minerId);
  if(!miner)throw Error('Không có miner phù hợp hiện tại. Kiểm tra trạng thái danh bạ.');
  if(!/^(0|[1-9]\d{0,2})(?:\.\d{1,6})?$/.test(flop)||Number(flop)<.01||Number(flop)>.95)throw Error('Escrow phải nằm trong 0,01–0,95 Test FLOP.');
  if(Number(flop)<Number(miner.minFlop))throw Error('Escrow nhỏ hơn mức tối thiểu miner công bố: '+miner.minFlop+' FLOP.');
  const text=['Bạn sẽ mở một phiên inference THẬT trên Testnet.','Miner: '+miner.miner,'Model: '+miner.model,'Endpoint: '+miner.endpoint,'Escrow tối đa: '+flop+' Test FLOP','Miner có thể đọc prompt. Mỗi lần gửi tốn phí riêng.','Tiếp tục và duyệt chữ ký trong SubWallet?'].join('\n');
  if(!confirm(text))return;
  state.busySending=true;$('send').disabled=true;
  const result=await api('/api/send',{minerId,prompt,flop});
  if(result.ok){$('prompt').value='';note('Đã mở phiên. Kiểm tra yêu cầu ký trong ứng dụng và trên SubWallet. Không gửi lại khi chưa settlement.');await refresh()}
 }catch(e){note(e.message,true)}
 finally{state.busySending=false;$('send').disabled=false}
}
$('send').onclick=send;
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
function renderState(s){
 state.wallet=s.wallet;state.miners=s.miners||[];state.activeChatId=s.activeChatId;
 const bal=s.balance===null?'—':s.balance, voucher=s.voucher===null?'—':s.voucher;
 setText('balance',bal+' FLOP');setText('voucherBalance',voucher+' Voucher');
 setText('wallet',s.wallet||'Chưa kết nối');setText('headerWallet',s.wallet?short(s.wallet,5):'Connect wallet');
 setText('block',s.block||'—');setText('sidebarBlock',s.block||'—');
 setText('sidebarMinerCount',s.minerDirectory?.error?'Unavailable':state.miners.length);
 $('netDot').classList.toggle('muted',!!s.error);
 const mInfo=s.minerDirectory;
 setText('minerInfo',mInfo?.error?'Danh bạ miner lỗi: '+mInfo.error:
  state.miners.length+' miner ứng viên từ '+(mInfo?.source||'nguồn cộng đồng')+'. Không chính thức. Kiểm tra URL, model và chữ ký trước khi thanh toán.');
 showMinerOptions(state.miners);
 renderChats(s.chats||[],s.activeChatId);
 renderConversation(s.history||[],s.job,s.activeChatId);
 const job=s.job;
 const stages={starting:'Đang chuẩn bị phiên',opening:'Đang mở channel','waiting-for-miner':'Chờ miner trả lời',settling:'Đang settlement',settled:'Đã nhận kết quả settlement',unresolved:'Chưa xác định kết quả'};
 setText('session',job?(stages[job.stage]||job.stage)+(job.error?' · '+job.error:''):'Chưa có phiên nào');
 let voucherMsg='Voucher được xác nhận từ blockchain sau settlement. Testnet không cam kết phần thưởng Mainnet.';
 if(job?.stage==='settled'){
  voucherMsg=job.voucherDelta&&job.voucherDelta!=='0.000000'?
   'Đã thấy Voucher tăng +'+job.voucherDelta+' on-chain. Hãy đối chiếu với explorer.':
   'Session đã báo settled, nhưng chưa quan sát được Voucher tăng on-chain. Kiểm tra explorer.';
 }else if(job?.stage==='unresolved')voucherMsg='Chưa thể xác nhận settlement hoặc Voucher. Không gửi lại prompt khi chưa kiểm tra channel.';
 setText('voucherStatus',voucherMsg);
 const id=job?.receipt?.channelId||job?.channelId||s.journal?.channelId;
 const link=$('receipt');
 link.hidden=!validChannel(id);
 if(!link.hidden)link.href='https://testnet.flopscan.io/channels/'+id;
 $('blocker').hidden=!s.locked;
 if(s.locked)setText('blocker','Có phiên đang/chưa xác minh settlement. SafeChat khóa gửi thêm để tránh trả phí trùng; kiểm tra channel và chạy npm run recovery nếu cần.');
 state.signingId=s.pending?.id??null;
 $('signBox').hidden=!s.pending;
 if(s.pending)setText('signInfo','Loại: '+s.pending.kind+'\nTài khoản: '+s.pending.address+'\nNội dung rút gọn: '+s.pending.preview+'\nHãy kiểm tra chi tiết và mạng trong SubWallet trước khi ký.');
 $('send').disabled=!!s.locked||state.busySending||['starting','opening','waiting-for-miner','settling'].includes(job?.stage);
}
async function refresh(){
 if(state.busyRefresh)return;
 state.busyRefresh=true;
 try{const s=await api('/api/state');renderState(s)}catch(e){note('Không đọc được trạng thái local: '+e.message,true)}
 finally{state.busyRefresh=false}
}
window.addEventListener('resize',()=>{if(!window.matchMedia('(max-width:1180px)').matches)closePanels()});
refresh();setInterval(refresh,2500);
})();
