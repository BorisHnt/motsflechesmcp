import {generate} from './generator.js?v=4.6';
self.onmessage=e=>{
 try{
  const [words,width,height,options]=e.data;
  
  const g=generate(words,width,height,{
   ...options,
   onProgress:progress=>self.postMessage({type:'progress',progress}),
   onBest:grid=>self.postMessage({type:'best',grid})
  });
  self.postMessage({type:'done',grid:g});
 }catch(err){self.postMessage({type:'error',error:String(err.message||err)})}
};
