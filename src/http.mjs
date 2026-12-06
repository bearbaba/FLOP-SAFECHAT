import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {POLICY} from './policy.mjs';
import {createGatewayClient} from './gateway-client.mjs';
const ROOT=path.dirname(fileURLToPath(import.meta.url));
const PUBLIC=path.resolve(ROOT,'../public');

export function createLocalServer(engine,token,{gateway=createGatewayClient(),gatewayOnly=false}={}){
 if(!/^[0-9a-f]{48}$/.test(token))throw Error('Token must be 24 random bytes hex');
 const failure=(res,code,msg)=>json(res,code,{error:msg});
 const server=http.createServer(async(req,res)=>{
  const bound=server.address();
  const port=bound&&typeof bound==='object'?bound.port:POLICY.port;
  const base='http://127.0.0.1:'+port;
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  try{
   if(!['127.0.0.1:'+port,'localhost:'+port].includes(String(req.headers.host)))return failure(res,403,'Wrong host');
   const url=new URL(req.url,'http://local');
   if((url.pathname==='/gateway'||(gatewayOnly&&url.pathname==='/'))&&req.method==='GET'){
    const content=fs.readFileSync(path.join(PUBLIC,'gateway.html'),'utf8').replace('__TOKEN__',token);
    res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(content);
   }
   if(url.pathname==='/gateway.js'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});return res.end(fs.readFileSync(path.join(PUBLIC,'gateway.js')));
   }
   if(gatewayOnly&&!url.pathname.startsWith('/api/gateway/'))return failure(res,404,'Gateway-only mode');
   if(url.pathname==='/'&&req.method==='GET'){
    const content=fs.readFileSync(path.join(PUBLIC,'index.html'),'utf8').replace('__TOKEN__',token);
    res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; img-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(content);
   }
   if(url.pathname==='/app.js'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8'});return res.end(fs.readFileSync(path.join(PUBLIC,'app.js')));
   }
   if(url.pathname==='/wallet-adapter.mjs'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});return res.end(fs.readFileSync(path.join(PUBLIC,'wallet-adapter.mjs')));
   }
   if(!url.pathname.startsWith('/api/'))return failure(res,404,'Not found');
   if(req.headers['x-safechat-token']!==token)return failure(res,403,'Reload the localhost page');
   if(req.method==='POST'){
    if(![base,'http://localhost:'+port].includes(req.headers.origin)||req.headers['content-type']!=='application/json')return failure(res,403,'Wrong origin or content type');
   }
   if(req.method==='GET'&&url.pathname==='/api/state')return json(res,200,await engine.status());
   if(req.method==='GET'&&url.pathname==='/api/sign-request'){
    const id=Number(url.searchParams.get('id'));
    if(!Number.isSafeInteger(id))return failure(res,400,'Invalid signature request');
    return json(res,200,engine.signRequest(id));
   }
   if(req.method!=='POST')return failure(res,405,'Method not allowed');
   const body=await readJson(req);
   let out;
   switch(url.pathname){
    case '/api/gateway/models':out=await gateway.models(body);break;
    case '/api/gateway/chat':out=await gateway.chat(body);break;
    case '/api/connect':out=engine.connect(body.address);break;
    case '/api/disconnect':out=engine.disconnect();break;
    case '/api/history/clear':out=engine.clearHistory();break;
    case '/api/chats/new':out=engine.newChat();break;
    case '/api/chats/select':out=engine.switchChat(body.id);break;
    case '/api/chats/delete':out=engine.deleteChat(body.id);break;
    case '/api/miners/refresh':out=await engine.refreshDirectory();break;
    case '/api/miners/recommend':out=await engine.recommendMiner();break;
    case '/api/recovery/check':out=await engine.checkRecovery();break;
    case '/api/recovery/submit':out=await engine.recoverChannel(body);break;
    case '/api/send':out=await engine.send(body);break;
    case '/api/signed':out=engine.signed(body);break;
    default:return failure(res,404,'Not found');
   }
   return json(res,200,out);
  }catch(e){return failure(res,400,String(e?.message??e).slice(0,250))}
 });
 return server;
}
function json(res,status,data){const body=JSON.stringify(data);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(body)}
async function readJson(req){
 const chunks=[];let n=0;
 for await(const b of req){n+=b.length;if(n>16000)throw Error('Request too large');chunks.push(b)}
 const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Expected JSON object');return body;
}
