import crypto from 'node:crypto';
import {createLocalServer} from '../src/http.mjs';
const server=createLocalServer(null,crypto.randomBytes(24).toString('hex'),{gatewayOnly:true});
server.listen(8790,'127.0.0.1',()=>console.log('Official gateway / free broker chat: http://127.0.0.1:8790/ — no RPC, no wallet signing, no key persistence.'));
