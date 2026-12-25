import {generate} from './generator.js';
self.onmessage=e=>{
 try{
  const [words,width,height,options]=e.data;
  let lastBest=-Infinity,sentFull=false;
  const g=generate(words,width,height,{
   ...options,
   onProgress:progress=>self.postMessage({type:'progress',progress}),
   onBest:grid=>{
    const now=Date.now();
    if(now-lastBest>=160||(!sentFull&&grid.stats.empty===0)){
     lastBest=now;if(grid.stats.empty===0)sentFull=true;
     self.postMessage({type:'best',grid});
    }
   }
  });
  self.postMessage({type:'done',grid:g});
 }catch(err){self.postMessage({type:'error',error:String(err.message||err)})}
};
