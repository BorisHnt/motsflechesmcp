// Single-owner OAuth 2.1 / PKCE. No passwords, tokens or project data are logged.
// MCP_SERVER must be an independently generated, high-entropy secret (>=32 chars).
const enc=new TextEncoder(), dec=new TextDecoder()
export const scope='grille:control'
export const ready=env=>typeof env.MCP_SERVER==='string'&&env.MCP_SERVER.length>=32
export const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
export const hash=async s=>b64(await crypto.subtle.digest('SHA-256',enc.encode(s)))
const key=env=>crypto.subtle.importKey('raw',enc.encode(env.MCP_SERVER),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
export async function equal(a,b) {
  if(typeof a!=='string'||typeof b!=='string')return false
  const x=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(a))),y=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(b)))
  let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0
}
export async function issue(env,type,claims={},ttl=0) {
  if(!ready(env))throw Error('Owner key not configured')
  const body=b64(enc.encode(JSON.stringify({...claims,type,jti:crypto.randomUUID(),iss:env.PUBLIC_ORIGIN,...(ttl?{exp:Math.floor(Date.now()/1000)+ttl}:{})})))
  return body+'.'+b64(await crypto.subtle.sign('HMAC',await key(env),enc.encode(body)))
}
export async function verify(env,token,type) {
  if(!ready(env)||typeof token!=='string'||token.length>12000)return null
  try {
    const [body,sig,extra]=token.split('.');if(!sig||extra!==undefined)return null
    if(!await crypto.subtle.verify('HMAC',await key(env),un64(sig),enc.encode(body)))return null
    const c=JSON.parse(dec.decode(un64(body)))
    if(c.type!==type||c.iss!==env.PUBLIC_ORIGIN||(c.exp!==undefined&&c.exp<=Date.now()/1000))return null
    return c
  } catch{return null}
}
export const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}})
export async function body(request,max=65536) {
  if(Number(request.headers.get('Content-Length'))>max)throw Error('Request too large')
  if(!request.body)return ''
  const reader=request.body.getReader(), chunks=[];let size=0
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Request too large')}chunks.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return dec.decode(bytes)
}
const redirectOk=s=>{try{const u=new URL(s);return u.origin==='https://chatgpt.com'&&!u.search&&!u.hash&&(u.pathname==='/connector_platform_oauth_redirect'||/^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(u.pathname))}catch{return false}}
const resource=env=>env.PUBLIC_ORIGIN+'/mcp'
const oauthError=(error,description,status=400)=>json({error,error_description:description},status)
const htmlHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'X-Content-Type-Options':'nosniff'}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function loginPage(ticket,error='') {
  return new Response(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mots fléchés — Autorisation MCP</title><style>body{background:#111517;color:#d6e5df;font:16px system-ui;max-width:480px;margin:12vh auto;padding:24px}h1{color:#80d2b6}input,button{box-sizing:border-box;width:100%;padding:12px;margin:12px 0;background:#202927;color:#fff;border:1px solid #536e64;border-radius:4px}button{background:#80d2b6;color:#111;font-weight:bold}p{line-height:1.55}.error{color:#ffb1a1}</style><h1>Mots fléchés / MCP</h1><p>Autoriser ChatGPT à lire et modifier la grille ouverte dans ton navigateur.</p><form method="post" action="/oauth/authorize"><input type="hidden" name="ticket" value="${esc(ticket)}"><label for="key">Clé propriétaire</label><input id="key" name="owner_key" type="password" required autocomplete="current-password"><p class="error">${esc(error)}</p><button>Autoriser l'accès permanent</button></form></html>`,{status:error?401:200,headers:htmlHeaders})
}
const authorizationMetadata=env=>({issuer:env.PUBLIC_ORIGIN,authorization_endpoint:env.PUBLIC_ORIGIN+'/oauth/authorize',token_endpoint:env.PUBLIC_ORIGIN+'/oauth/token',registration_endpoint:env.PUBLIC_ORIGIN+'/oauth/register',authorization_response_iss_parameter_supported:true,response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none','client_secret_basic','client_secret_post'],scopes_supported:[scope]})
export function unauthorized(env){return json({error:'unauthorized'},401,{'WWW-Authenticate':`Bearer resource_metadata="${env.PUBLIC_ORIGIN}/.well-known/oauth-protected-resource/mcp", scope="${scope}"`})}
async function tokenClient(request,env,p) {
  let id=p.get('client_id'), secret=p.get('client_secret'), method=secret?'client_secret_post':'none'
  const h=request.headers.get('Authorization')
  if(h?.startsWith('Basic ')){try{[id,secret]=atob(h.slice(6)).split(':').map(decodeURIComponent);method='client_secret_basic'}catch{return null}}
  const c=await verify(env,id,'client')
  if(!c||method!==c.method||(method!=='none'&&!await equal(c.secretHash,await hash(secret||''))))return null
  return {id,c}
}
export async function oauth(request,env,bridge) {
  const u=new URL(request.url),path=u.pathname
  if(path==='/.well-known/oauth-protected-resource'||path==='/.well-known/oauth-protected-resource/mcp')return json({resource:resource(env),authorization_servers:[env.PUBLIC_ORIGIN],scopes_supported:[scope],bearer_methods_supported:['header']})
  if(path==='/.well-known/oauth-authorization-server')return json(authorizationMetadata(env))
  if(!path.startsWith('/oauth/'))return null
  if(!ready(env))return json({error:'setup_required',message:'Configure MCP_SERVER in the Worker secrets first.'},503)
  try {
    if(path==='/oauth/register'&&request.method==='POST') {
      const d=JSON.parse(await body(request,12000)),uris=d.redirect_uris,method=d.token_endpoint_auth_method||'none'
      if(!Array.isArray(uris)||!uris.length||uris.length>5||!uris.every(redirectOk)||!['none','client_secret_basic','client_secret_post'].includes(method))return oauthError('invalid_client_metadata','Only exact ChatGPT HTTPS callback URLs are accepted.')
      const secret=method==='none'?null:b64(crypto.getRandomValues(new Uint8Array(32)))
      const id=await issue(env,'client',{uris,method,secretHash:secret?await hash(secret):null})
      return json({client_id:id,client_id_issued_at:Math.floor(Date.now()/1000),...(secret?{client_secret:secret,client_secret_expires_at:0}:{}),redirect_uris:uris,token_endpoint_auth_method:method,grant_types:['authorization_code','refresh_token'],response_types:['code'],scope},201)
    }
    if(path==='/oauth/authorize'&&request.method==='GET') {
      const p=u.searchParams,id=p.get('client_id'),c=await verify(env,id,'client'),uri=p.get('redirect_uri')
      if(!c||!c.uris.includes(uri)||!redirectOk(uri)||p.get('response_type')!=='code'||p.get('code_challenge_method')!=='S256'||!/^[A-Za-z0-9_-]{43}$/.test(p.get('code_challenge')||'')||!p.get('state')||p.get('state').length>2048||p.get('resource')!==resource(env)||(p.get('scope')&&p.get('scope')!==scope))return oauthError('invalid_request','Invalid OAuth authorization parameters')
      const ticket=await issue(env,'ticket',{client:id,uri,state:p.get('state'),challenge:p.get('code_challenge'),aud:resource(env),scope},600)
      return loginPage(ticket)
    }
    if(path==='/oauth/authorize'&&request.method==='POST') {
      const p=new URLSearchParams(await body(request,20000)),ticket=p.get('ticket'),t=await verify(env,ticket,'ticket')
      if(!t||!redirectOk(t.uri))return oauthError('invalid_request','Authorization request expired; reconnect from ChatGPT.')
      if(!await equal(p.get('owner_key'),env.MCP_SERVER))return loginPage(ticket,'Clé incorrecte.')
      const code=await issue(env,'code',{client:t.client,uri:t.uri,challenge:t.challenge,aud:t.aud,scope},120)
      const redirect=new URL(t.uri);redirect.searchParams.set('code',code);redirect.searchParams.set('state',t.state);redirect.searchParams.set('iss',env.PUBLIC_ORIGIN)
      return new Response(null,{status:303,headers:{Location:redirect.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
    }
    if(path==='/oauth/token'&&request.method==='POST') {
      const p=new URLSearchParams(await body(request,20000)),client=await tokenClient(request,env,p)
      if(!client)return oauthError('invalid_client','Unknown client or invalid client authentication',401)
      if(p.get('resource')&&p.get('resource')!==resource(env))return oauthError('invalid_target','Wrong resource')
      let c
      if(p.get('grant_type')==='authorization_code') {
        c=await verify(env,p.get('code'),'code');const v=p.get('code_verifier')
        if(!c||c.client!==client.id||c.uri!==p.get('redirect_uri')||c.aud!==resource(env)||!v||!/^[A-Za-z0-9._~-]{43,128}$/.test(v)||!await equal(c.challenge,await hash(v))||!await bridge.consumeCode(c.jti,c.exp))return oauthError('invalid_grant','Invalid, expired or reused code')
      } else if(p.get('grant_type')==='refresh_token') {
        c=await verify(env,p.get('refresh_token'),'refresh')
        if(!c||c.client!==client.id||c.aud!==resource(env))return oauthError('invalid_grant','Invalid refresh token')
      } else return oauthError('unsupported_grant_type','Use authorization_code or refresh_token')
      const claims={client:client.id,aud:resource(env),scope}
      const access=await issue(env,'access',claims,3600)
      // No automatic expiration for the owner refresh token. Rotating MCP_SERVER invalidates it.
      const refresh=p.get('grant_type')==='refresh_token'?p.get('refresh_token'):await issue(env,'refresh',claims)
      return json({access_token:access,token_type:'Bearer',expires_in:3600,refresh_token:refresh,scope})
    }
    return json({error:'not_found'},404)
  } catch {return oauthError('invalid_request','Malformed request')}
}
