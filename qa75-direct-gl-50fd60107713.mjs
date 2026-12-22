/* QA74: native display canvases, no atlas, no canvas-to-canvas copies, no worker round trip.
 * A single state transaction writes exact color/opacity uniforms directly to each existing
 * bubble's native-resolution surface; the surrounding CSS breathing is unmodified. */
const vs=`#version 300 es
out vec2 uv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const fs=`#version 300 es
precision highp float;
in vec2 uv;out vec4 outColor;
uniform sampler2D tex;uniform vec3 rgb;uniform float fill,light,a1,a2;
float ramp(float x,float a,float b,float c,float d){return mix(c,d,clamp((x-a)/(b-a),0.,1.));}
float gas(float a){vec2 p=uv-.5;float c=cos(a),s=sin(a);vec2 q=vec2(c*p.x+s*p.y,-s*p.x+c*p.y)+.5;if(length(q-.5)>.5||any(lessThan(q,vec2(0)))||any(greaterThan(q,vec2(1))))return 0.;return texture(tex,q).a;}
void blend(inout vec4 v,float a){vec3 base=v.a>0.?v.rgb/v.a:vec3(0);vec3 screen=base+rgb-base*rgb;v=vec4((1.-a)*v.rgb+(1.-v.a)*a*rgb+v.a*a*screen,a+v.a*(1.-a));}
void main(){float r=length(uv-.5)*2.;if(r>=1.){outColor=vec4(0);return;}
float k=r<.4?ramp(r,0.,.4,.6,1.):r<.78?1.:r<.94?ramp(r,.78,.94,1.,.65):ramp(r,.94,1.,.65,0.);
float a=fill*k;vec4 v=vec4(rgb*a,a);blend(v,gas(a1)*light);blend(v,gas(a2)*light*.55);
float edge=r<.78?1.:r<.9?ramp(r,.78,.9,1.,14./15.):r<.97?ramp(r,.9,.97,14./15.,8./15.):ramp(r,.97,1.,8./15.,0.);
outColor=vec4(v.a>0.?v.rgb/v.a:vec3(0),v.a*edge);}`;

export function createDirectGL(send){
 const tau=Math.PI*2;let targets=[],states=[],dead=false,active=false,paused=false,reduced=false,revision=0,frames=0,scheduled=null,phase=0,last=null,slow=0,slowGap=0,failed=false,inputUntil=0,skipped=0;
 function stop(){if(scheduled!==null)cancelAnimationFrame(scheduled);scheduled=null;last=null}
 function terminate(){if(dead)return;dead=true;active=false;stop();for(const t of targets){if(t.lost)t.canvas.removeEventListener('webglcontextlost',t.lost);try{t.gl.getExtension('WEBGL_lose_context')?.loseContext()}catch{}}targets=[]}
 function fail(reason){if(dead||failed)return;failed=true;active=false;stop();send({type:'fallback',reason})}
 function compile(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('shader');return s}
 function queue(){if(dead||failed||!active||scheduled!==null||paused||reduced)return;scheduled=requestAnimationFrame(t=>{scheduled=null;if(performance.now()<inputUntil){skipped++;queue();return}render(t,false)})}
 function render(t,commit){
  if(dead||failed||!active)return;
  try{
   const start=performance.now();if(last!==null&&!paused&&!reduced){const gap=Math.max(0,t-last);phase+=gap;if(!commit&&gap<200&&performance.now()>inputUntil+80)slowGap=gap>70?slowGap+1:Math.max(0,slowGap-1)}last=t;
   const a1=reduced?0:phase/12000*tau,a2=reduced?0:110/180*Math.PI-phase/19000*tau;
   for(let i=0;i<targets.length;i++){
    const o=targets[i],a=states[i],g=o.gl,u=o.u;
    if(g.isContextLost())return fail('context-lost');
    if(!a?.enabled){if(o.key!==null){g.clear(g.COLOR_BUFFER_BIT);o.key=null}continue}
    if(o.key!==a.key){g.uniform3fv(u.rgb,a.color);g.uniform1f(u.fill,a.fill);g.uniform1f(u.light,a.light);o.key=a.key}
    g.uniform1f(u.a1,a1);g.uniform1f(u.a2,a2);g.drawArrays(g.TRIANGLES,0,3);
   }
   const cost=performance.now()-start;frames++;slow=cost>12?slow+1:Math.max(0,slow-1);
   if(commit)send({type:'frame',revision,cost,frames,backend:'webgl2-direct',copies:0,skipped});
   if(slow>=4||slowGap>=4)return fail('render-budget');
   queue();
  }catch(e){fail('draw:'+e.message)}
 }
 async function postMessage(m){
  if(dead||failed)return;
  try{
   if(m.type==='input'){inputUntil=Math.max(inputUntil,Number(m.until)||0);return}
   if(m.type==='init'){
    if(![512,768,1024].includes(m.size)||m.canvases?.length!==10||m.src!=='/assets/volume-mask/cloud-'+m.size+'.png')throw Error('native size');
    // Decode once; upload once per context. Actual output size is the same as QA73.
    const r=await fetch(m.src,{cache:'force-cache'});if(!r.ok)throw Error('mask');
    const mask=await createImageBitmap(await r.blob(),{premultiplyAlpha:'none'});
    try{
     if(dead)return;if(mask.width!==m.size||mask.height!==m.size)throw Error('mask-size');
     // Yield between contexts; never compile all ten shaders in one foreground task.
     for(const canvas of m.canvases){
      if(dead||failed)return;
      await new Promise(resolve=>setTimeout(resolve,0));if(dead||failed)return;
      const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});
      if(!gl)throw Error('GPU-unavailable');
      const o={canvas,gl,u:null,key:null,lost:()=>fail('context-lost')};targets.push(o);canvas.addEventListener('webglcontextlost',o.lost);
      const debug=gl.getExtension('WEBGL_debug_renderer_info'),renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
      if(!m.allowSoftware&&/swiftshader|llvmpipe|software rasterizer|basic render driver/i.test(renderer))throw Error('software-renderer');
      const program=gl.createProgram();const v=compile(gl,gl.VERTEX_SHADER,vs),f=compile(gl,gl.FRAGMENT_SHADER,fs);
      gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('program');gl.deleteShader(v);gl.deleteShader(f);gl.useProgram(program);
      o.u=Object.fromEntries(['tex','rgb','fill','light','a1','a2'].map(k=>[k,gl.getUniformLocation(program,k)]));
      const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask);gl.uniform1i(o.u.tex,0);
      gl.viewport(0,0,m.size,m.size);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
     }
     if(targets.some(t=>t.gl.isContextLost()))throw Error('context-budget');if(!dead&&!failed)send({type:'ready'});
    }finally{mask.close()}
   }else if(m.type==='state'){
    if(!active&&m.active)last=null;
    if(!Array.isArray(m.states)||m.states.length!==10||m.revision<revision)return;
    states=m.states.map(a=>{if(!a?.enabled)return null;const color=a.rgb.split(',').map(x=>+x/255);if(color.length!==3||color.some(x=>!Number.isFinite(x)||x<0||x>1)||![a.fill,a.light].every(x=>Number.isFinite(+x)&&+x>=0&&+x<=1))throw Error('state');return {...a,color,fill:+a.fill,light:+a.light}});
    revision=m.revision;active=!!m.active;if(paused||reduced||m.paused||m.reduced)last=null;paused=!!m.paused;reduced=!!m.reduced;
    if(!active){stop();return}
    // Same synchronous transaction as DOM labels. No worker queue or extra animation frame.
    if(scheduled!==null){cancelAnimationFrame(scheduled);scheduled=null}
    render(performance.now(),true);
   }
  }catch(e){fail('init:'+e.message)}
 }
 return {postMessage,terminate};
}
