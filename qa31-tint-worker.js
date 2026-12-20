/* Exact RGB fill of existing native alpha mask; one job per message, no provider APIs. */
let mask=null,maskKey="";
self.onmessage=async e=>{
  const {id,src,size,rgb}=e.data||{};
  let surface=null;
  try{
    if(!Number.isInteger(id)||![512,768,1024,1536].includes(size)||src!=="/assets/volume-mask/cloud-"+size+".png"||!/^\d{1,3},\d{1,3},\d{1,3}$/.test(rgb)||rgb.split(",").some(x=>+x>255))throw Error("invalid texture request");
    if(!mask||maskKey!==src){
      const response=await fetch(src,{cache:"force-cache"});
      if(!response.ok)throw Error("mask unavailable");
      const next=await createImageBitmap(await response.blob());
      if(next.width!==size||next.height!==size){next.close();throw Error("mask dimensions")}
      mask?.close();mask=next;maskKey=src;
    }
    surface=new OffscreenCanvas(size,size);
    const ctx=surface.getContext("2d");
    if(!ctx)throw Error("canvas unavailable");
    ctx.drawImage(mask,0,0);
    ctx.globalCompositeOperation="source-in";
    ctx.fillStyle="rgb("+rgb+")";ctx.fillRect(0,0,size,size);
    const blob=await surface.convertToBlob({type:"image/png"});
    if(!blob||!blob.size)throw Error("empty texture");
    self.postMessage({id,rgb,size,blob});
  }catch{self.postMessage({id,rgb,size,error:true})}
  finally{if(surface){surface.width=0;surface.height=0}}
};
