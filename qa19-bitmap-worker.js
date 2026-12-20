"use strict";
// Exact same native-size SVG as QA18. Transfer the decoded bitmap once;
// there is no intermediate canvas, PNG encoding, object URL or re-decode.
self.onmessage=async({data:{uri,size}})=>{
 let bitmap=null,stage="capability";
 try{
  if(typeof createImageBitmap!=="function")throw Error("BitmapUnavailable");
  stage="svg-parse";
  const svg=decodeURIComponent(uri.slice(uri.indexOf(",")+1)).replace(/^(<svg[^>]*?) width="\d+" height="\d+"/,'$1 width="'+size+'" height="'+size+'"');
  stage="svg-decode";
  bitmap=await createImageBitmap(new Blob([svg],{type:"image/svg+xml"}));
  stage="dimensions";
  if(bitmap.width!==size||bitmap.height!==size)throw Error("NativeSizeUnavailable");
  stage="transfer";
  self.postMessage({bitmap},[bitmap]);bitmap=null;
 }catch(error){self.postMessage({error:stage+":"+(error?.name||"Error")})}
 finally{bitmap?.close()}
};
