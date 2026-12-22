// Only proxies three fixed-size byte ranges of a public, versioned model ZIP.
// No user data, arbitrary URL, camera frame or request body is accepted.
const URL='https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/eyegaze/releases/v0.70.0/eyegaze-onnx-float.zip';
const SIZE=9305319,CHUNK=3101773;
module.exports=async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).end()}
 const part=String(req.query.part??'');if(!/^[0-2]$/.test(part))return res.status(400).json({error:'part must be 0, 1, or 2'});
 const start=Number(part)*CHUNK,end=Math.min(SIZE-1,start+CHUNK-1);
 try{
  const r=await fetch(URL,{headers:{Range:`bytes=${start}-${end}`},signal:AbortSignal.timeout(25000)});
  if(r.status!==206||r.headers.get('content-range')!==`bytes ${start}-${end}/${SIZE}`)return res.status(502).json({error:'Unexpected model range response'});
  const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length!==end-start+1)return res.status(502).json({error:'Incomplete model range'});
  res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Length',String(bytes.length));res.setHeader('Cache-Control','public, max-age=86400, s-maxage=86400, immutable');res.setHeader('X-Content-Type-Options','nosniff');return res.status(200).send(bytes);
 }catch{return res.status(502).json({error:'Model download temporarily unavailable'})}
};
