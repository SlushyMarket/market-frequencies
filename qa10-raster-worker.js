"use strict";
self.onmessage=async({data:{uri,size}})=>{
 let bitmap=null,canvas=null;
 try{
  if(typeof createImageBitmap!=="function"||typeof OffscreenCanvas!=="function")throw Error("Unsupported");
  const svg=decodeURIComponent(uri.slice(uri.indexOf(",")+1)).replace(/^(<svg[^>]*?) width="\d+" height="\d+"/,'$1 width="'+size+'" height="'+size+'"');
  const source=new Blob([svg],{type:"image/svg+xml"});
  bitmap=await createImageBitmap(source);
  if(bitmap.width!==size||bitmap.height!==size)throw Error("Native size unavailable");
  canvas=new OffscreenCanvas(size,size);
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas unavailable");
  ctx.drawImage(bitmap,0,0,size,size);
  const blob=await canvas.convertToBlob({type:"image/png"});
  self.postMessage({blob});
 }catch{self.postMessage({blob:null})}
 finally{bitmap?.close();if(canvas)canvas.width=canvas.height=0}
};
