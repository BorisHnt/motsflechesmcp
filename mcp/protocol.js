import { tools } from './contract.js'
import { json,body } from './auth.js'
export const serviceVersion='0.5.0'
const versions=['2025-11-25','2025-06-18','2025-03-26']
const envelope=(id,result)=>json({jsonrpc:'2.0',id,result})
const error=(id,code,message,status=200)=>json({jsonrpc:'2.0',id,error:{code,message}},status)
const toolResult=(value,isError=false)=>({content:[{type:'text',text:JSON.stringify(value)}],...(isError?{isError:true}:{})})
export async function protocol(request,bridge) {
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST','Cache-Control':'no-store'}})
  let m
  try{m=JSON.parse(await body(request,131072))}catch{return error(null,-32700,'Invalid JSON or body too large',400)}
  if(!m||Array.isArray(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string')return error(null,-32600,'Invalid request',400)
  const id=m.id
  if(id===undefined)return new Response(null,{status:202})
  if(typeof id!=='string'&&typeof id!=='number')return error(null,-32600,'Invalid request ID',400)
  if(m.method==='initialize')return envelope(id,{protocolVersion:versions.includes(m.params?.protocolVersion)?m.params.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'Mots Fleches',version:serviceVersion},instructions:'Control the owner-authorized crossword page. Call studio_status and get_grid before making changes.'})
  if(m.method==='ping')return envelope(id,{})
  if(m.method==='tools/list')return envelope(id,{tools})
  if(m.method==='tools/call') {
    const {name,arguments:args={}}=m.params||{}
    if(!tools.some(t=>t.name===name)||!args||typeof args!=='object'||Array.isArray(args))return error(id,-32602,'Unknown tool or invalid arguments')
    try {
      if(name==='set_words'||name==='add_words'){
        const limit=name==='add_words'?100:300,mots=args.mots;
        if(!Array.isArray(mots)||!mots.length||mots.length>limit||mots.some(w=>!w||typeof w.mot!=='string'||typeof w.definition!=='string'||!w.mot.trim()||!w.definition.trim()||w.mot.length>40||w.definition.length>150))throw Error('Liste invalide');
        if(name==='add_words'&&args.complementaires!==undefined&&typeof args.complementaires!=='boolean')throw Error('Option complementaires invalide');
      }
      if(name==='generate_grid'){
        if(!Number.isInteger(args.colonnes)||!Number.isInteger(args.lignes)||args.colonnes<3||args.colonnes>30||args.lignes<3||args.lignes>30)throw Error('Dimensions invalides');
        if(args.mots_complementaires!==undefined&&typeof args.mots_complementaires!=='boolean')throw Error('Option mots_complementaires invalide');
        if(args.duree_ms!==undefined&&(!Number.isInteger(args.duree_ms)||args.duree_ms<1000||args.duree_ms>8000))throw Error('Budget de recherche invalide');
      }
      const result=name==='studio_status'?await bridge.status():await bridge.callStudio(name,args)
      if(['capture_audio','render_audio'].includes(name)&&result?.audio){
        const {audio,...metadata}=result
        if(audio.mimeType!=='audio/wav'||typeof audio.data!=='string'||audio.data.length>1_300_000)throw Error('Invalid or oversized audio excerpt')
        const {data,...format}=audio
        return envelope(id,{content:[{type:'text',text:JSON.stringify({...metadata,audio:format})},{type:'audio',mimeType:audio.mimeType,data}]})
      }
      return envelope(id,toolResult(result))
    }catch(e){return envelope(id,toolResult({error:e.message||'Studio unavailable'},true))}
  }
  return error(id,-32601,'Method not found')
}
