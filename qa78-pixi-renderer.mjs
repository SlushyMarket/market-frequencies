/* Market Frequencies QA78: one PixiJS WebGL scene, one shared native alpha texture,
 * one geometry for the ten bubbles. Existing DOM owns labels, input and breathing. */
import {Application,Geometry,Mesh,Shader,Texture,VERSION} from '/vendor/pixi-8.24.0.min.mjs';
const V=`#version 300 es
in vec2 aPosition;in vec2 aUV;in vec4 aState;in float aLight;
out vec2 uv;out vec4 state;out float light;
void main(){gl_Position=vec4(aPosition,0.,1.);uv=aUV;state=aState;light=aLight;}`;
const F=`#version 300 es
precision highp float;
in vec2 uv;in vec4 state;in float light;out vec4 outColor;
uniform sampler2D uMask;uniform vec4 uRotation;
float ramp(float x,float a,float b,float c,float d){return mix(c,d,clamp((x-a)/(b-a),0.,1.));}
float gas(vec2 cs){vec2 p=uv-.5;vec2 q=vec2(cs.x*p.x+cs.y*p.y,-cs.y*p.x+cs.x*p.y)+.5;return texture(uMask,q).a;}
void blend(inout vec4 v,float a){v=vec4(v.rgb+a*state.rgb*(1.-v.rgb),a+v.a*(1.-a));}
void main(){float r=length(uv-.5)*2.;if(r>=1.||light<0.){outColor=vec4(0);return;}
float k=r<.4?ramp(r,0.,.4,.6,1.):r<.78?1.:r<.94?ramp(r,.78,.94,1.,.65):ramp(r,.94,1.,.65,0.);
float a=state.a*k;vec4 v=vec4(state.rgb*a,a);blend(v,gas(uRotation.xy)*light);blend(v,gas(uRotation.zw)*light*.55);
float edge=r<.78?1.:r<.9?ramp(r,.78,.9,1.,14./15.):r<.97?ramp(r,.9,.97,14./15.,8./15.):ramp(r,.97,1.,8./15.,0.);
// Pixi's normal blend expects premultiplied output.
outColor=v*edge;}`;
const N=10, tau=Math.PI*2;
// CSS ease-in-out, precisely invert the x component of its cubic Bezier.
export function sonarEase(x){let lo=0,hi=1;for(let i=0;i<24;i++){const t=(lo+hi)/2,u=1-t,v=3*u*u*t*.42+3*u*t*t*.58+t*t*t;if(v<x)lo=t;else hi=t}const t=(lo+hi)/2;return t*t*(3-2*t)}
export function sonarScale(lo,hi,progress){const x=progress<=.5?progress*2:(1-progress)*2;return lo+(hi-lo)*sonarEase(x)}

export async function createPixiPlasma({orbit,bubbles,mask,allowSoftware=false,onFailure,onFrame}){
 if(!orbit||bubbles.length!==N||!mask?.naturalWidth||mask.naturalWidth!==mask.naturalHeight)throw Error('invalid scene');
 const app=new Application(),canvas=document.createElement('canvas');
 let closed=false,active=false,frame=0,last=null,phase=0,states=[],paused=false,reduced=false,revision=0,frames=0,slow=0,priorityUntil=0,pendingCommit=false;
 const orbs=bubbles.map(b=>b.querySelector('.orb')), size=()=>({width:Math.max(1,orbit.clientWidth),height:Math.max(1,orbit.clientHeight)});
 const initial=size();let width=initial.width,height=initial.height,dpr=devicePixelRatio||1;
 let cache=null,dirty=true,profileKey="",fastFrames=0,layoutReads=0,fallbackFrames=0,maxError=0;
 try{
  await app.init({canvas,width,height,resolution:dpr,autoDensity:true,backgroundAlpha:0,antialias:false,preference:'webgl',autoStart:false,sharedTicker:false,powerPreference:'high-performance',eventMode:'none'});
  const gl=app.renderer.gl,debug=gl?.getExtension('WEBGL_debug_renderer_info'),renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER);
  if(!gl||(!allowSoftware&&/swiftshader|llvmpipe|software rasterizer|basic render driver/i.test(renderer||'')))throw Error('software-or-no-gpu');
  const positions=new Float32Array(N*8),uvs=new Float32Array(N*8),colors=new Float32Array(N*16),lights=new Float32Array(N*4),indices=new Uint32Array(N*6);
  for(let i=0;i<N;i++){uvs.set([0,0,1,0,1,1,0,1],i*8);const n=i*4;indices.set([n,n+1,n+2,n,n+2,n+3],i*6)}
  const geometry=new Geometry({attributes:{aPosition:{buffer:positions,format:'float32x2'},aUV:{buffer:uvs,format:'float32x2'},aState:{buffer:colors,format:'float32x4'},aLight:{buffer:lights,format:'float32'}},indexBuffer:indices});
  const texture=Texture.from(mask);
  const shader=Shader.from({gl:{vertex:V,fragment:F},resources:{uMask:texture.source,plasmaUniforms:{uRotation:{value:new Float32Array(4),type:'vec4<f32>'}}}});
  const mesh=new Mesh({geometry,shader});mesh.eventMode='none';app.stage.eventMode='none';app.stage.addChild(mesh);
  canvas.className='qa78-pixi-canvas';canvas.setAttribute('aria-hidden','true');canvas.tabIndex=-1;canvas.style.cssText+=';position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:none';
  orbit.append(canvas);
  // Clear CSS stacking context on the buttons only while the single canvas is active.
  // Geometry follows each original moving orb, keeping the original CSS breathing.
  function layout(on){
   dirty=true;cache=null;if(on){for(const b of bubbles){const [x,y,s]=b.dataset.layoutKey.split(':').map(Number);b.style.setProperty('--qa78-left',(x-s/2)+'%');b.style.setProperty('--qa78-top',(y-s/2)+'%')}orbit.classList.add('qa78-pixi-active');canvas.style.display=''}
   else{orbit.classList.remove('qa78-pixi-active');canvas.style.display='none'}
  }
  const css=document.createElement('style');css.textContent='.qa78-pixi-active .bubble{left:var(--qa78-left)!important;top:var(--qa78-top)!important;transform:none!important;isolation:auto!important;z-index:auto!important}.qa78-pixi-active .bubble>.orb{z-index:1!important}.qa78-pixi-active .bubble>img,.qa78-pixi-active .bubble>b,.qa78-pixi-active .bubble>span{position:relative!important;z-index:3!important}.qa78-pixi-active .bubble .turnover-cloud{display:none!important}';document.head.append(css);
  function stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=null;pendingCommit=false}
  function destroy(){if(closed)return;closed=true;stop();layout(false);css.remove();canvas.removeEventListener('webglcontextlost',lost);try{app.destroy({removeView:true},{children:true,texture:false,textureSource:false})}catch{}canvas.remove()}
  function fail(reason){if(closed)return;destroy();onFailure?.(reason)}
  const lost=e=>{e.preventDefault();fail('context-lost')};canvas.addEventListener('webglcontextlost',lost);
  function queue(){if(!closed&&active&&(pendingCommit||(!paused&&!reduced))&&!frame)frame=requestAnimationFrame(t=>{frame=0;if(!pendingCommit&&t<priorityUntil){queue();return}const commit=pendingCommit;pendingCommit=false;draw(t,commit)})}
  // Cache native CSS geometry and follow its existing animation timeline, not a replacement animation.
  // Validate against native layout periodically and use exact layout whenever entry/unsupported motion occurs.
  function measure(){
   const box=orbit.getBoundingClientRect();layoutReads++;
   if(!box.width||!box.height)return null;
   const rects=orbs.map(o=>o.getBoundingClientRect());layoutReads+=N;
   return {box,rects};
  }
  function capture(m){
   const profiles=[];
   for(let i=0;i<N;i++){
    const o=orbs[i],b=bubbles[i],r=m.rects[i],anims=o.getAnimations();
    const a=anims.find(a=>a.animationName==='sonar-resonance');
    if(anims.some(a=>a!==anims.find(x=>x.animationName==='sonar-resonance')&&!(a.animationName==='qa42-sonar-entry'&&a.playState==='finished')))return null;
    if(!a&&!reduced&&!paused)return null;
    const [lo,hi]=String(b.dataset.sonarStyleKey).split(':').map(Number);
    if(!Number.isFinite(lo)||!Number.isFinite(hi))return null;
    const scale=a?new DOMMatrixReadOnly(getComputedStyle(o).transform).a:1;
    if(!Number.isFinite(scale)||scale<=0)return null;
    profiles.push({a,lo,hi,cx:(r.left+r.right)/2,cy:(r.top+r.bottom)/2,w:r.width/scale,h:r.height/scale});
   }
   return {box:m.box,profiles};
  }
  function predict(){
   if(!cache)return null;
   const rects=[];
   for(const p of cache.profiles){
    const progress=p.a?.effect.getComputedTiming().progress;
    if(p.a&&(progress==null||p.a.playState==='idle'))return null;
    const scale=p.a?sonarScale(p.lo,p.hi,progress):1,w=p.w*scale/2,h=p.h*scale/2;
    rects.push({left:p.cx-w,right:p.cx+w,top:p.cy-h,bottom:p.cy+h});
   }
   return {box:cache.box,rects};
  }
  function draw(t,commit){
   if(closed||!active)return;
   try{
    const start=performance.now(),newDpr=devicePixelRatio||1;
    if(dpr!==newDpr)dirty=true;
    if(dirty){
     const sz=size();if(sz.width!==width||sz.height!==height||dpr!==newDpr){width=sz.width;height=sz.height;dpr=newDpr;app.renderer.resize(width,height,dpr)}
     cache=null;dirty=false;
    }
    if(last!==null&&!paused&&!reduced)phase+=Math.max(0,t-last);last=t;
    let m=predict(),exact=null;
    if(!m||frames%30===0){
     exact=measure();if(!exact){stop();return}
     if(!cache)cache=capture(exact);
     else if(m){
      let err=0;
      for(let i=0;i<N;i++)for(const k of ['left','right','top','bottom'])err=Math.max(err,Math.abs(exact.rects[i][k]-m.rects[i][k])*dpr);
      maxError=Math.max(maxError,err);
      if(err>1){cache=null;m=null}
     }
     m=exact;
    }
    if(exact)fallbackFrames++;else fastFrames++;
    const {box,rects}=m;
    for(let i=0;i<N;i++){
     const r=rects[i],x=(r.left-box.left)/box.width*2-1,y=1-(r.top-box.top)/box.height*2,x2=(r.right-box.left)/box.width*2-1,y2=1-(r.bottom-box.top)/box.height*2;
     positions.set([x,y,x2,y,x2,y2,x,y2],i*8);
    }
    geometry.getBuffer('aPosition').update();
    const rot=shader.resources.plasmaUniforms.uniforms.uRotation,a=reduced?0:phase/12000*tau,b=reduced?0:110/180*Math.PI-phase/19000*tau;rot[0]=Math.cos(a);rot[1]=Math.sin(a);rot[2]=Math.cos(b);rot[3]=Math.sin(b);
    app.renderer.render({container:app.stage});frames++;
    if(gl.isContextLost())return fail('context-lost');
    const cost=performance.now()-start;if(commit)onFrame?.({revision,frames,cost,version:VERSION,width:canvas.width,height:canvas.height,drawCalls:1,frameScheduled:true,fastFrames,layoutReads,fallbackFrames,maxError});
    slow=cost>40?slow+1:Math.max(0,slow-1);if(slow>=4)return fail('render-budget');
    queue();
   }catch(e){fail('draw:'+e.message)}
  }
  function setState(next){
   if(closed)return;
   if(!next.active){active=false;stop();layout(false);return}
   const was=active;if(paused!==next.paused||reduced!==next.reduced)last=null;active=true;paused=next.paused;reduced=next.reduced;revision=next.revision;states=next.states;
   const key=JSON.stringify([bubbles.map(b=>[b.dataset.layoutKey,b.dataset.sonarStyleKey,b.classList.contains('qa42-sonar-enter')]),paused,reduced]);
   if(key!==profileKey){profileKey=key;dirty=true}
   if(!was)layout(true);
   for(let i=0;i<N;i++){const a=states[i],rgb=a?.rgb?.split(',').map(x=>Number(x)/255)||[0,0,0],fill=a?.fill??0,light=a?.enabled?Number(a.light):-1;for(let v=0;v<4;v++){colors.set([...rgb,Number(fill)],i*16+v*4);lights[i*4+v]=light}}
   geometry.getBuffer('aState').update();geometry.getBuffer('aLight').update();
   if(!was){if(frame)cancelAnimationFrame(frame);frame=0;pendingCommit=false;draw(performance.now(),true)}else{pendingCommit=true;queue()}
  }
  const resize=()=>{dirty=true;if(active&&!closed&&(paused||reduced)){pendingCommit=true;queue()}};
  const observer=new ResizeObserver(resize);observer.observe(orbit);
  return {setState,prioritize(until){priorityUntil=Math.max(priorityUntil,until)},destroy(){observer.disconnect();destroy()},diagnostics:()=>({version:VERSION,frames,width:canvas.width,height:canvas.height,drawCalls:1,contexts:1})};
 }catch(e){try{app.destroy({removeView:true},{children:true})}catch{}canvas.remove();throw e}
}
