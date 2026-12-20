/* QA38: one native-resolution DOM canvas per cloud, one direct frame transaction.
   Original radial fill, two rotating alpha textures, screen blend and radial edge mask. */
export function createDirectRenderer(send){
let dead=false;
let size=0,mask=null,edge=null,targets=[],cache=new Map(),active=false,paused=false,reduced=false,revision=0,pending=false,scheduled=null,phase=0,last=null,slow=0,frames=0;
const tau=Math.PI*2;
function makeCanvas(n){const c=document.createElement("canvas");c.width=c.height=n;return c}
function tint(rgb){
  if(cache.has(rgb)){const v=cache.get(rgb);cache.delete(rgb);cache.set(rgb,v);return v}
  const c=makeCanvas(size),g=c.getContext('2d');if(!g)throw Error('tint context');
  g.drawImage(mask,0,0);g.globalCompositeOperation='source-in';g.fillStyle='rgb('+rgb+')';g.fillRect(0,0,size,size);
  const cap=Math.min(30,Math.floor(40*1048576/(size*size*4))-targets.length-2);
  if(cap<10)throw Error('texture budget');
  while(cache.size>=cap){const key=cache.keys().next().value;cache.delete(key)}
  cache.set(rgb,c);return c;
}
function radial(g,rgb,fill){
  const h=size/2,a=g.createRadialGradient(h,h,0,h,h,h);
  for(const [pos,k] of [[0,.6],[.4,1],[.78,1],[.94,.65],[1,0]])a.addColorStop(pos,'rgba('+rgb+','+(fill*k)+')');
  return a;
}
function rotated(g,img,angle,opacity){
  const h=size/2;g.save();g.translate(h,h);g.rotate(angle);g.globalAlpha=opacity;g.drawImage(img,-h,-h);g.restore();
}
function render(t){
  scheduled=null;if(dead||!active||!mask)return;
  const start=performance.now();if(last!==null&&!paused&&!reduced)phase+=Math.max(0,t-last);last=t;
  for(const o of targets){
    const g=o.ctx,a=o.state;g.globalCompositeOperation='source-over';g.globalAlpha=1;g.clearRect(0,0,size,size);
    if(!a||!a.enabled)continue;
    const rgb=a.rgb,fill=Number(a.fill),light=Number(a.light);
    if(o.key!==a.key){o.gradient=radial(g,rgb,fill);o.key=a.key}
    g.fillStyle=o.gradient;g.fillRect(0,0,size,size);
    g.globalCompositeOperation='screen';
    const img=tint(rgb);rotated(g,img,reduced?0:phase/12000*tau,light);rotated(g,img,reduced?0:110/180*Math.PI-phase/19000*tau,light*.55);
    g.globalCompositeOperation='destination-in';g.globalAlpha=1;g.drawImage(edge,0,0);g.globalCompositeOperation='source-over';
  }
  const cost=performance.now()-start;frames++;slow=cost>16?slow+1:Math.max(0,slow-1);
  if(pending){pending=false;send({type:'frame',revision,cost,frames})}
  if(slow>=6){active=false;send({type:'fallback',reason:'render-budget'});return}
  if(!dead&&!paused&&!reduced)queue();
}
function queue(){if(dead||scheduled!==null||!active||!mask)return;const run=t=>{try{render(t)}catch{active=false;send({type:'fallback',reason:'draw'})}};scheduled=requestAnimationFrame(run)}
function stop(){if(scheduled!==null){cancelAnimationFrame(scheduled)}scheduled=null;last=null}
async function postMessage(m){if(dead)return;try{
  if(m.type==='init'){
    size=m.size;if(size!==512||m.src!='/assets/volume-mask/cloud-512.png'||!Array.isArray(m.canvases)||m.canvases.length!==10)throw Error('unsupported resolution');
    targets=m.canvases.map(c=>{const ctx=c.getContext('2d');if(!ctx)throw Error('canvas context');return {ctx,state:null,key:null}});
    const r=await fetch(m.src,{cache:'force-cache'});if(!r.ok)throw Error('mask');const bitmap=await createImageBitmap(await r.blob());if(dead){bitmap.close?.();return}mask=bitmap;if(mask.width!==size||mask.height!==size)throw Error('size');
    edge=makeCanvas(size);const g=edge.getContext('2d'),h=size/2,a=g.createRadialGradient(h,h,0,h,h,h);
    for(const [p,v] of [[0,1],[.78,1],[.9,14/15],[.97,8/15],[1,0]])a.addColorStop(p,'rgba(0,0,0,'+v+')');
    g.fillStyle=a;g.fillRect(0,0,size,size);send({type:'ready'});
  }else if(m.type==='state'){
    if(!Array.isArray(m.states)||m.states.length!==targets.length||!Number.isInteger(m.revision)||m.revision<revision)return;
    for(let i=0;i<targets.length;i++){const a=m.states[i];if(a?.enabled&&(!/^\d{1,3},\d{1,3},\d{1,3}$/.test(a.rgb)||a.rgb.split(',').some(x=>+x>255)||![a.fill,a.light].every(x=>Number.isFinite(+x)&&+x>=0&&+x<=1)))throw Error('invalid state');targets[i].state=a}
    revision=m.revision;active=!!m.active;const oldPaused=paused||reduced;paused=!!m.paused;reduced=!!m.reduced;if(oldPaused||paused||reduced)last=null;
    pending=true;if(active){
      // Cancel queued animation tick but preserve its phase; present state before returning
      // to the browser. No worker message, extra RAF or worker acknowledgement wait.
      if(scheduled!==null){cancelAnimationFrame(scheduled);scheduled=null}
      render(performance.now());
    }else stop();
  }
}catch{active=false;stop();send({type:'fallback',reason:'init-or-state'})}}
return {postMessage,terminate(){dead=true;active=false;stop();mask?.close?.();mask=null;edge=null;targets=[];cache.clear()}};
}
