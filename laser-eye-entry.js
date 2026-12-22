(()=>{const b=document.getElementById('laserEyeOpen');let pending;
b.addEventListener('click',async()=>{if(pending)return;try{pending=import('/face-joystick-chart.mjs?v=4');const m=await pending;await m.open()}catch(e){document.getElementById('chartToolStatus').textContent='Laser Eye could not load. Try again.'}finally{pending=null}});
})();
