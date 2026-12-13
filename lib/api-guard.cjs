// Bounded per-instance cache, concurrent request coalescing and cold-load budget.
function createGuard({ttl=900000,maxKeys=32,maxLoads=40,windowMs=60000}={}){
 const cache=new Map(),pending=new Map();let start=Date.now(),loads=0;
 return {
 async get(key,load){
  const now=Date.now(),hit=cache.get(key);
  if(hit&&now-hit.at<ttl)return hit.body;
  if(pending.has(key))return pending.get(key);
  if(now-start>=windowMs){start=now;loads=0}
  if(loads>=maxLoads){const e=new Error('Temporarily busy');e.localLimit=true;throw e}
  loads++;
  const work=Promise.resolve().then(load).then(body=>{
   if(cache.size>=maxKeys&&!cache.has(key))cache.delete(cache.keys().next().value);
   cache.set(key,{at:Date.now(),body});return body;
  }).finally(()=>pending.delete(key));
  pending.set(key,work);return work;
 },
 reset(){cache.clear();pending.clear();start=Date.now();loads=0}
 };
}
module.exports={createGuard};
