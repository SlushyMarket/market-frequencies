/* Optional chart sonification and event navigation. No network or stored secrets. */
(function(root){
'use strict';
function indexAt(g,fraction){if(!g||!Number.isFinite(fraction)||fraction<0||fraction>=1)return null;const i=Math.floor((g.origin??g.start)+(g.count??(g.axisEnd-g.start))*fraction);return i>=g.start&&i<g.end?i:null;}
function events(bars,aftershock){return bars.flatMap((b,i)=>{const kinds=[];if(b.release)kinds.push('breakout');if(b.compressed&&!bars[i-1]?.compressed)kinds.push('compression');if(aftershock?.raw[i]>.5&&!(aftershock.raw[i-1]>.5))kinds.push('volume shock');return kinds.length?[{index:i,kinds}]:[];});}
function nextEvent(list,index,direction){return direction<0?[...list].reverse().find(e=>e.index<index):list.find(e=>e.index>index);}
function cues(b,a){if(!b)return [];const out=[];if(b.release){const up=b.close>=b.open;out.push({f:up?440:440,t:0,d:.10,w:'sine',g:.065},{f:up?660:294,t:.10,d:.13,w:'sine',g:.055});}else if(b.compressed){out.push({f:180,t:0,d:.045,w:'triangle',g:.085});}else if(b.frozen){out.push({f:330,t:0,d:.055,w:'sine',g:.045},{f:b.close>=b.frozen.price?495:220,t:.075,d:.07,w:'sine',g:.035});}else{out.push({f:b.close>=b.open?380:250,t:0,d:.065,w:'sine',g:.035});}if(Number.isFinite(a)&&a>.5)out.push({f:75,t:0,d:.13,w:'sine',g:Math.min(.065,.025+a*.012)});return out;}
const api={indexAt,events,nextEvent,cues};if(typeof module==='object'&&module.exports)module.exports=api;else root.ChartScrub=api;
})(typeof window==='undefined'?globalThis:window);
