import { DurableObject } from 'cloudflare:workers'
import { ready,verify,issue,equal,hash,oauth,unauthorized,json,scope,body } from './auth.js'
import { protocol, serviceVersion } from './protocol.js'

const originOk=origin=>typeof origin==='string'&&(origin==='https://borishnt.github.io'||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
const browserSessionTtl=24*60*60
const cors=origin=>({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'})
export class StudioBridge extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env)
    this.pending=new Map()
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS redeemed (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)')
  }
  async consumeCode(id,expires) {
    return this.ctx.storage.transactionSync(()=>{
      this.ctx.storage.sql.exec('DELETE FROM redeemed WHERE expires < ?',Math.floor(Date.now()/1000))
      if(this.ctx.storage.sql.exec('SELECT id FROM redeemed WHERE id=?',id).toArray().length)return false
      this.ctx.storage.sql.exec('INSERT INTO redeemed (id,expires) VALUES (?,?)',id,expires);return true
    })
  }
  async fetch(request) {
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'WebSocket required'},426)
    if(!ready(this.env))return json({error:'setup_required'},503)
    const origin=request.headers.get('Origin')
    if(!originOk(origin))return json({error:'Invalid origin'},403)
    const protocols=(request.headers.get('Sec-WebSocket-Protocol')||'').split(',').map(p=>p.trim())
    const token=await verify(this.env,protocols[1],'browser')
    if(protocols[0]!=='motsfleches.v1'||!token||!Number.isFinite(token.exp)||token.origin!==origin)return json({error:'Unauthorized'},401)
    // The signed session ID belongs to this browser tab, not to an individual transport.
    const id=token.jti,keyId=await hash(this.env.MCP_SERVER)
    const sockets=this.ctx.getWebSockets().filter(ws=>ws.readyState===1)
    const previous=sockets.filter(ws=>ws.deserializeAttachment()?.id===id)
    if(sockets.length-previous.length>=12)return json({error:'Too many open studio sockets'},429)
    for(const ws of previous){this.drop(ws);ws.close(4001,'Studio session resumed elsewhere')}
    const pair=new WebSocketPair(),client=pair[0],server=pair[1]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({id,authenticated:true,keyId,origin,expires:token.exp})
    server.send(JSON.stringify({type:'ready',studio_id:id}))
    return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':'motsfleches.v1'}})
  }
  async webSocketMessage(ws,message) {
    if(typeof message!=='string'||message.length>2_000_000){ws.close(1009,'Message too large');return}
    let m
    try{m=JSON.parse(message)}catch{ws.close(1003,'Invalid JSON');return}
    const p=this.pending.get(m?.id)
    if(m?.type==='result'&&p?.ws===ws) {
      this.pending.delete(m.id);clearTimeout(p.timer)
      if(m.ok)p.resolve(m.value)
      else p.reject(Error(typeof m.error==='string'?m.error.slice(0,500):'Studio command failed'))
    }
  }
  webSocketClose(ws) {this.drop(ws)}
  webSocketError(ws) {this.drop(ws)}
  drop(ws) {
    for(const [id,p] of this.pending)if(p.ws===ws){this.pending.delete(id);clearTimeout(p.timer);p.reject(Error('Studio disconnected; check project before retrying'))}
  }
  async sockets() {
    if(!ready(this.env))return []
    const keyId=await hash(this.env.MCP_SERVER),list=[]
    for(const ws of this.ctx.getWebSockets()){
      const a=ws.deserializeAttachment()
      if(a?.authenticated&&a.keyId===keyId&&(!a.expires||a.expires>Date.now()/1000)&&ws.readyState===1)list.push({ws,id:a.id})
      else if(a?.authenticated&&(a.keyId!==keyId||(a.expires&&a.expires<=Date.now()/1000))&&ws.readyState===1){this.drop(ws);ws.close(1008,'Session expired or key changed')}
    }
    return list
  }
  async status() {const s=await this.sockets();return {online:s.length>0,studios:s.map(x=>({studio_id:x.id})),note:s.length===0?'Open the crossword site and connect MCP. No puzzle is stored remotely.':s.length>1?'Several studio tabs connected; specify studio_id.':'Ready'}}
  async callStudio(name,args) {
    const s=await this.sockets(),requested=args.studio_id
    const selected=requested?s.find(x=>x.id===requested):s.length===1?s[0]:null
    if(!selected)throw Error(s.length>1?'Several studio tabs connected; specify studio_id from studio_status':'Site offline; open the crossword site and connect MCP')
    if([...this.pending.values()].some(p=>p.ws===selected.ws))throw Error('Studio busy; wait for its current command')
    const id=crypto.randomUUID(),{studio_id,...parameters}=args
    const timeout=name==='generate_grid'?18000:8000
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Studio did not acknowledge; inspect the project before retrying'))},timeout)
      this.pending.set(id,{ws:selected.ws,resolve,reject,timer})
      try{selected.ws.send(JSON.stringify({type:'command',id,name,args:parameters,deadline:Date.now()+timeout-1000}))}
      catch(e){clearTimeout(timer);this.pending.delete(id);reject(Error('Studio disconnected'))}
    })
  }
}
export default {
  async fetch(request,env) {
    const u=new URL(request.url)
    if(u.pathname==='/health')return json({service:'Mots fléchés MCP',version:serviceVersion,configured:ready(env)})
    if(u.origin!==env.PUBLIC_ORIGIN)return json({error:'Invalid host'},421)
    const bridge=env.STUDIO.getByName('owner')
    if(u.pathname==='/pair') {
      const origin=request.headers.get('Origin')
      if(!originOk(origin))return json({error:'Invalid origin'},403)
      const headers=cors(origin)
      if(request.method==='OPTIONS')return new Response(null,{status:204,headers})
      if(request.method!=='POST')return json({error:'POST required'},405,headers)
      if(!ready(env))return json({error:'Configure MCP_SERVER first'},503,headers)
      try {
        const {key}=JSON.parse(await body(request,1024))
        if(!await equal(key,env.MCP_SERVER))return json({error:'Invalid owner key'},401,headers)
        return json({token:await issue(env,'browser',{origin},browserSessionTtl),expires_in:browserSessionTtl},200,headers)
      }catch{return json({error:'Invalid request'},400,headers)}
    }
    if(u.pathname==='/bridge')return bridge.fetch(request)
    const response=await oauth(request,env,bridge)
    if(response)return response
    if(u.pathname!=='/mcp')return json({error:'Not found'},404)
    const token=request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1],claims=await verify(env,token,'access')
    if(claims?.aud!==env.PUBLIC_ORIGIN+'/mcp'||claims.scope!==scope)return unauthorized(env)
    const origin=request.headers.get('Origin')
    if(origin&&origin!=='https://chatgpt.com')return json({error:'Invalid origin'},403)
    return protocol(request,bridge)
  }
}
