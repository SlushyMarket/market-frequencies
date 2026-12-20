"use strict";
const dramaticStyles=["tempest","cosmic","wings","shards","photon"];
let devicePixelRatio=1;
    function dramaticGeometry(style,E,bearing,c,deep,hot,warm){
 const tau=2*Math.PI,q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" "),p=(r,t)=>q(r*Math.cos(t),r*Math.sin(t)),poly=pts=>"M "+pts.join(" L ")+" Z",bloom=[],body=[],detail=[];
 const path=(d,col,w,a=1)=>'<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" opacity="'+a+'" stroke-linecap="round" stroke-linejoin="round"/>';
 const fill=(d,col,a=1)=>'<path d="'+d+'" fill="'+col+'" opacity="'+a+'"/>';
 const glow=(d,w,a=1,col=c)=>{bloom.push(path(d,col,w*4.2,a*.72));body.push(path(d,col,w*1.8,a*.95));detail.push(path(d,hot,w*.55,a));};
 const ribbon=(curve,width,col,opacity=1)=>{const top=[],bottom=[],crest=[];for(let j=0;j<=40;j++){const t=j/40,w=width*Math.pow(Math.max(0,Math.sin(Math.PI*t)),.8);top.push(curve(t,w));bottom.push(curve(t,-w));crest.push(curve(t,w*.42));}const d=poly(top.concat(bottom.reverse()));bloom.push(fill(d,col,opacity*.8));body.push(fill(d,col,opacity*.65));glow("M "+crest.join(" L "),.46+.65*E,opacity,col);};
 if(style==="tempest"||style==="cosmic"){
   const n=style==="tempest"?2+Math.floor(3*E):2+Math.floor(2*E);
   for(let k=0;k<n;k++){
     const t0=k*tau/n-.8,span=style==="tempest"?1.8+1.1*E:3.3+1.25*E,reach=8+30*E;
     const curve=(u,w)=>{const t=t0+span*u,r=48+reach*Math.pow(u,.87),off=7*E*u;return q(off+(r+w)*Math.cos(t),(r+w)*Math.sin(t));};
     ribbon(curve,(style==="tempest"?2.8:4.2)+6*E,k%2?deep:c,.94);
     for(let j=0;j<2+Math.floor(3*E);j++){const pts=[];for(let m=0;m<=24;m++){const u=m/24,t=t0+span*u+(j+1)*.055*Math.sin(Math.PI*u),r=48+reach*Math.pow(u,.87)+j*2.1*Math.sin(Math.PI*u);pts.push(q(7*E*u+r*Math.cos(t),r*Math.sin(t)));}glow("M "+pts.join(" L "),.20+.28*E,.52,style==="tempest"&&j%2===0?warm:c);}
     if(style==="tempest"&&E>.27)for(let j=0;j<3;j++){const t=t0+span*(.4+j*.13),r=48+reach*(.4+j*.13);glow("M "+p(r,t)+" Q "+p(r+8*E,t+.16)+" "+p(Math.min(94,r+15*E),t+.34),.36+.35*E,.85,j===1?warm:c);}
   }
 }else if(style==="wings"){
   const n=3+Math.floor(5*E);
   for(const side of [-1,1])for(let k=n-1;k>=0;k--){const f=(k+1)/n,ang=side*(.23+1.12*f),u0=48*Math.cos(ang),v0=48*Math.sin(ang),du=(9+34*E)*(.55+.45*f),dv=(6+23*E)*f;
     ribbon((t,w)=>q(u0+du*t+4*E*Math.sin(Math.PI*t)+w*.45,v0+side*(dv*t+10*E*Math.sin(Math.PI*t)+w)),(1.9+5.8*E)*(.70+.30*f),k%3===0?deep:c,.96-.24*f);}
 }else if(style==="shards"){
   const n=6+Math.floor(8*E);
   for(let k=0;k<n;k++){const t=k*tau/n,outer=(1+Math.cos(t))/2,len=(4+37*E)*(.36+.64*outer)*(.62+.38*Math.abs(Math.cos(k*2.39))),w=.08+.09*E,sweep=.10*Math.sin(t),l=p(47,t-w),r=p(47,t+w),sl=p(49+len*.57,t-w*1.2+sweep),sr=p(49+len*.57,t+w*1.2+sweep),tip=p(49+len,t+sweep),ridge=p(49+len*.28,t),d=poly([l,sl,tip,sr,r]);bloom.push(fill(d,c,.85));body.push(fill(d,c,.72),fill(poly([l,sl,tip,ridge]),hot,.58),fill(poly([r,sr,tip,ridge]),deep,.72));detail.push(path(d,hot,.75,.96),path("M "+l+" L "+ridge+" L "+tip+" M "+ridge+" L "+r,hot,.52,.95));}
 }else if(style==="photon"){
   const n=2+Math.floor(4*E);
   for(let k=0;k<n;k++){const f=(k+1)/n,t0=-1.65+k*.34,span=3.7+.7*E,rx=52+(6+30*E)*f,ry=40+(5+14*E)*f,off=(4+10*E)*f,tilt=.47; ribbon((u,w)=>{const t=t0+span*u,x=(rx+w)*Math.cos(t),y=(ry+w*.65)*Math.sin(t);return q(off+x*Math.cos(tilt)-y*Math.sin(tilt),x*Math.sin(tilt)+y*Math.cos(tilt));},(1.5+4.4*E)*(1-.42*f),k%3===0?deep:c,.95-.25*f);}
 }
 return {bloom,body,detail};
}
    function symmetricCoronaSvg(style,e,negative,rayCount=0,bearing=0){
 const tau=Math.PI*2,c=negative?"#ff1788":"#00dfff",hot=negative?"#fff1fa":"#eaffff",deep=negative?"#9610e0":"#164dff",warm=negative?"#ff4827":"#53a8ff";
 const p=(r,t)=>[100+r*Math.cos(t),100+r*Math.sin(t)].map(x=>x.toFixed(2)).join(" ");
 const path=(d,stroke,w,op=1)=>'<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+w+'" opacity="'+op+'" stroke-linecap="round" stroke-linejoin="round"/>';
 const fill=(d,color,op=1)=>'<path d="'+d+'" fill="'+color+'" opacity="'+op+'"/>';
 const poly=pts=>"M "+pts.join(" L ")+" Z";
 const bloom=[],body=[],detail=[];
 const glow=(d,w,op=1,hue=c)=>{bloom.push(path(d,hue,w*4.8,op*.7));body.push(path(d,hue,w*1.85,op*.93));detail.push(path(d,hot,w*.62,op));};
 const E=Math.max(0,Math.min(1,e));
 const defs='<defs><filter id="b" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="wide" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="5"/></filter><radialGradient id="flame" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="90"><stop offset=".52" stop-color="'+hot+'" stop-opacity=".92"/><stop offset=".60" stop-color="'+c+'"/><stop offset=".72" stop-color="'+warm+'" stop-opacity=".92"/><stop offset=".86" stop-color="'+deep+'" stop-opacity=".55"/><stop offset="1" stop-color="'+deep+'" stop-opacity="0"/></radialGradient><radialGradient id="beam" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="90"><stop offset=".53" stop-color="'+hot+'"/><stop offset=".61" stop-color="'+c+'"/><stop offset=".79" stop-color="'+c+'" stop-opacity=".7"/><stop offset="1" stop-color="'+deep+'" stop-opacity="0"/></radialGradient><radialGradient id="mist"><stop offset=".52" stop-color="'+c+'" stop-opacity="0"/><stop offset=".60" stop-color="'+c+'" stop-opacity=".35"/><stop offset=".78" stop-color="'+deep+'" stop-opacity=".12"/><stop offset="1" stop-color="'+deep+'" stop-opacity="0"/></radialGradient></defs>';
 if(dramaticStyles.includes(style)){
   const art=dramaticGeometry(style,E,bearing,c,deep,hot,warm);bloom.push(...art.bloom);body.push(...art.body);detail.push(...art.detail);
 }else if(style==="solar"){
   // Twelve evenly spaced sectors, each with an organic tapered flame, not a magnetic loop.
   const n=12;
   for(let k=0;k<n;k++){
     const t=k*tau/n,reach=(5+30*E)*(.75+.25*Math.abs(Math.cos(k*2.61799))),w=.105+.07*E,tip=50+reach;
     const d="M "+p(48,t-w)+" C "+p(55+reach*.30,t-w*1.8)+" "+p(tip-4,t-.15)+" "+p(tip,t+.025)+" C "+p(tip-8,t+.06)+" "+p(55+reach*.36,t+w*1.6)+" "+p(48,t+w)+" Z";
     bloom.push(fill(d,c,.9));body.push(fill(d,"url(#flame)",.94));
     const crest="M "+p(48,t-.03)+" Q "+p(51+reach*.55,t-.12)+" "+p(tip-3,t+.025);
     glow(crest,.48+.7*E,.82);
     if(E>.38){const d2="M "+p(49+reach*.30,t-.04)+" Q "+p(49+reach*.65,t+.10)+" "+p(49+reach*.80,t+.19);glow(d2,.34+.4*E,.70,warm);}
   }
 }else if(style==="pulsar"||style==="crystal"||style==="magnetic"){
   // Sideways geometry uses the same token-local coordinate transform as the approved ripples.
   const q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" ");
   if(style==="pulsar"){
     const n=Math.max(6,Math.min(22,Math.round(rayCount)));
     for(let k=0;k<n;k++){
       const t=k*tau/n,outer=(1+Math.cos(t))/2,rank=k%3===0?1:k%3===1?.82:.68;
       const reach=(5+33*E)*rank*(.30+.70*outer);
       const root=q(49*Math.cos(t),49*Math.sin(t));
       const tip=q((49+reach)*Math.cos(t)+5*E*outer,(49+reach)*Math.sin(t)*(1+.12*outer));
       const w=.020+.016*E;
       const d=poly([q(48*Math.cos(t-w),48*Math.sin(t-w)),q((49+reach*.28)*Math.cos(t-w*.55),(49+reach*.28)*Math.sin(t-w*.55)),tip,q((49+reach*.28)*Math.cos(t+w*.55),(49+reach*.28)*Math.sin(t+w*.55)),q(48*Math.cos(t+w),48*Math.sin(t+w))]);
       bloom.push(fill(d,c,.75));body.push(fill(d,"url(#beam)",.98));
       detail.push(path("M "+root+" L "+tip,hot,.36+.55*E,.88));
     }
   }else if(style==="magnetic"){
     // Two elongated, open sideways fans, with staggered offsets rather than closed rings.
     const n=3+Math.floor(5*E);
     for(const side of [-1,1])for(let k=0;k<n;k++){
       const f=(k+1)/n,theta=.32+1.12*f,foot=49*Math.cos(theta),spread=49*Math.sin(theta);
       const reach=49+(12+30*E)*f,wide=spread+(9+14*E)*f;
       const d="M "+q(foot,side*spread)+" C "+q(foot+16,side*wide)+" "+q(reach,side*wide*.90)+" "+q(reach,side*wide*.37)+" C "+q(reach+3,side*wide*.12)+" "+q(60+5*f,side*(3+7*f))+" "+q(49,side*(2+4*f));
       const hue=k%3===0?deep:c,alpha=.94-.44*f;
       bloom.push(path(d,hue,4.1,alpha*.7));body.push(path(d,hue,1.3+.6*E,alpha));detail.push(path(d,hot,.48+.25*E,alpha));
     }
   }else{
     // Faceted shards fan to either side of the outward axis, with no SOL-facing crown.
     const n=5+Math.floor(5*E);
     for(let k=0;k<n;k++){
       const t=-1.26+2.52*(k+.5)/n,rank=.64+.36*Math.abs(Math.cos(k*2.11)),len=(9+36*E)*rank;
       const w=.065+.08*E,sweep=.16*Math.sin(t),r=49+len;
       const loc=(rad,ang)=>q(rad*Math.cos(ang)+Math.max(0,rad-49)*.10,rad*Math.sin(ang));
       const l=loc(47,t-w),rr=loc(47,t+w),sl=loc(49+len*.62,t-w*1.4+sweep*.4),sr=loc(49+len*.62,t+w*1.4+sweep*.4),tip=loc(r,t+sweep),ridge=loc(49+len*.35,t+sweep*.3);
       const d=poly([l,sl,tip,sr,rr]);
       bloom.push(fill(d,c,.76));body.push(fill(d,"url(#flame)",.9));
       body.push(fill(poly([l,sl,tip,ridge]),hot,.42),fill(poly([rr,sr,tip,ridge]),deep,.62));
       detail.push(path(d,hot,.72,.96),path("M "+l+" L "+ridge+" L "+tip+" M "+ridge+" L "+rr,hot,.50,.88));
     }
   }
 }else if(style==="waves"){
   // Open sideways wave bands, expanding toward the outside of the orbit.
   // Each band has its own tapered tips and follows the glass, not a global field.
   const q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" ");
   const count=2+Math.floor(5*E);
   for(let k=0;k<count;k++){
     const f=(k+1)/count,offset=(5+16*E)*f,rx=49+(4+13*E)*f,ry=50+(5+22*E)*f;
     const span=1.55+.44*E,top=[],bottom=[],coreTop=[],coreBottom=[];
     for(let j=0;j<=64;j++){
       const u=j/64,t=(u-.5)*2*span+.12*f;
       const envelope=Math.pow(Math.sin(Math.PI*u),.8);
       const width=(.9+2.6*E)*(1-.30*f)*envelope;
       const wave=(1+3.6*E)*f*Math.sin(t*2.15+.7*f);
       const pos=(d)=>q(offset+(rx+wave+d)*Math.cos(t),(ry+wave+d)*Math.sin(t));
       top.push(pos(width));bottom.push(pos(-width));
       coreTop.push(pos(width*.18));coreBottom.push(pos(-width*.18));
     }
     const d=poly(top.concat(bottom.reverse())),core=poly(coreTop.concat(coreBottom.reverse()));
     const hue=k%3===2?deep:c,alpha=.95-.42*f;
     bloom.push(fill(d,hue,alpha*.85));body.push(fill(d,hue,alpha*.78));
     detail.push(fill(core,hot,alpha*.97));
   }
 }else if(style==="ripples"||style==="vortex"){
   // Sideways means a progressive outward offset and tangential stretch
   // around each glass sphere, not a connection between assets.
   const q=(u,v)=>[100+u*Math.cos(bearing)-v*Math.sin(bearing),100+u*Math.sin(bearing)+v*Math.cos(bearing)].map(x=>x.toFixed(2)).join(" ");
   if(style==="ripples"){
     const n=1+Math.floor(5*E);
     for(let k=0;k<n;k++){
       const f=(k+1)/n,offset=(4+15*E)*f,rx=51+(5+13*E)*f,ry=52+(7+21*E)*f;
       const pts=[];
       // Shift the center outward, spread the outer curves sideways.
       for(let j=0;j<=96;j++){const t=j*tau/96;pts.push(q(offset+rx*Math.cos(t),ry*Math.sin(t)));}
       const d=poly(pts),hue=k%2?deep:c,alpha=.96-.45*f,w=.65+.9*E;
       bloom.push(path(d,hue,w*4.8,alpha*.75));body.push(path(d,hue,w*1.65,alpha));detail.push(path(d,hot,w*.5,alpha*.94));
     }
   }else{
     // Three broad tapered swirls, offset toward the outside of the orbit.
     const n=3+Math.floor(2*E);
     for(let k=0;k<n;k++){
       const base=k*tau/n,top=[],bottom=[],crest=[];
       for(let j=0;j<=48;j++){
         const u=j/48,t=base+u*(2.2+.65*E),r=49+(8+21*E)*u,offset=(4+9*E)*u;
         const width=(2+8*E)*Math.sin(Math.PI*u);
         const loc=(rr)=>q(offset+rr*Math.cos(t),(1+.12*u)*rr*Math.sin(t));
         top.push(loc(r+width));bottom.push(loc(r));crest.push(loc(r+width*.76));
       }
       const d=poly(top.concat(bottom.reverse())),hue=k%2?deep:c;
       bloom.push(fill(d,hue,.92));body.push(fill(d,"url(#flame)",.96));
       glow("M "+crest.join(" L "),.70+1.15*E,.95,hue);
     }
   }
 }

 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="'+(Math.min(800,Math.max(400,Math.ceil((devicePixelRatio||1)*200))))+'" height="'+(Math.min(800,Math.max(400,Math.ceil((devicePixelRatio||1)*200))))+'">'+defs+'<circle cx="100" cy="100" r="89" fill="url(#mist)" opacity="'+(.22+.28*E)+'"/><g filter="url(#wide)" opacity=".65">'+bloom.join("")+'</g><g filter="url(#b)">'+bloom.join("")+'</g>'+body.join("")+detail.join("")+'</svg>';
}

self.onmessage=({data:m})=>{devicePixelRatio=m.dpr;const uri="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(symmetricCoronaSvg(m.style,m.step/24,m.negative,0,m.bearing));self.postMessage({key:m.key,uri})};
