/* QA73: one native-resolution WebGL2 atlas, one shared alpha texture.
 * Only the cloud is replaced; orb breathing, corona, text and input remain DOM/CSS.
 * All copies stay in the worker. Failure returns to the original CSS pipeline. */
let gl,atlas,size,mask,targets=[],program,uniforms,states=[],active=false,paused=false,reduced=false,revision=0,acked=-1,phase=0,last=null,scheduled=null,frames=0,slow=0,slowGap=0,failed=false;
const tau=Math.PI*2;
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
function fail(reason){if(failed)return;failed=true;active=false;stop();self.postMessage({type:'fallback',reason})}
function compile(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function stop(){if(scheduled!==null){if(typeof self.cancelAnimationFrame==='function')self.cancelAnimationFrame(scheduled);else clearTimeout(scheduled)}scheduled=null;last=null}
function queue(){if(scheduled!==null||!active||failed)return;const run=t=>{scheduled=null;try{render(t)}catch(e){fail('draw:'+e.message)}};scheduled=typeof self.requestAnimationFrame==='function'?self.requestAnimationFrame(run):setTimeout(()=>run(performance.now()),16)}
function render(t){
 if(!active||failed)return;const start=performance.now();if(last!==null&&!paused&&!reduced){const gap=Math.max(0,t-last);phase+=gap;slowGap=gap>100?slowGap+1:Math.max(0,slowGap-1)}last=t;
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(program);
 gl.uniform1f(uniforms.a1,reduced?0:phase/12000*tau);gl.uniform1f(uniforms.a2,reduced?0:110/180*Math.PI-phase/19000*tau);
 for(let i=0;i<10;i++){const a=states[i];if(!a?.enabled)continue;gl.viewport((i%5)*size,(1-Math.floor(i/5))*size,size,size);gl.uniform3fv(uniforms.rgb,a.rgb.split(',').map(x=>+x/255));gl.uniform1f(uniforms.fill,+a.fill);gl.uniform1f(uniforms.light,+a.light);gl.drawArrays(gl.TRIANGLES,0,3)}
 if(gl.isContextLost())return fail('context-lost');
 for(let i=0;i<10;i++){const g=targets[i];g.globalCompositeOperation='copy';g.drawImage(atlas,(i%5)*size,Math.floor(i/5)*size,size,size,0,0,size,size)}
 const cost=performance.now()-start;frames++;slow=cost>32?slow+1:Math.max(0,slow-1);
 if(acked!==revision){acked=revision;self.postMessage({type:'frame',revision,cost,frames,backend:'webgl2-atlas'})}
 if(slow>=4||slowGap>=3)return fail('render-budget');
 if(!paused&&!reduced)queue();
}
self.onmessage=async ({data:m})=>{try{
 if(m.type==='init'){
  size=m.size;if(![512,768,1024].includes(size)||m.src!=='/assets/volume-mask/cloud-'+size+'.png'||m.canvases?.length!==10)throw Error('native size');
  atlas=new OffscreenCanvas(size*5,size*2);gl=atlas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!gl||gl.getParameter(gl.MAX_TEXTURE_SIZE)<size*5||gl.getParameter(gl.MAX_VIEWPORT_DIMS)[0]<size*5)throw Error('GPU unavailable');
  const debug=gl.getExtension('WEBGL_debug_renderer_info');const renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);if(!m.allowSoftware&&/swiftshader|llvmpipe|software rasterizer|basic render driver/i.test(renderer))throw Error('software-renderer');
  atlas.addEventListener('webglcontextlost',()=>fail('context-lost'));
  targets=m.canvases.map(c=>{const g=c.getContext('2d',{alpha:true});if(!g)throw Error('surface');return g});
  program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vs));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
  uniforms=Object.fromEntries(['tex','rgb','fill','light','a1','a2'].map(k=>[k,gl.getUniformLocation(program,k)]));
  const r=await fetch(m.src,{cache:'force-cache'});if(!r.ok)throw Error('mask');mask=await createImageBitmap(await r.blob(),{premultiplyAlpha:'none'});if(mask.width!==size||mask.height!==size)throw Error('size');
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask);mask.close();gl.uniform1i(uniforms.tex,0);self.postMessage({type:'ready'});
 }else if(m.type==='state'){
  if(!Array.isArray(m.states)||m.states.length!==10||m.revision<revision)return;
  states=m.states;revision=m.revision;active=!!m.active;if(paused||reduced||m.paused||m.reduced)last=null;paused=!!m.paused;reduced=!!m.reduced;
  if(active)queue();else stop();
 }
}catch(e){fail('init:'+e.message)}};
