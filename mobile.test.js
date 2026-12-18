const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
test('mobile task dialog queues, escapes and closes with a pinned close button on phones and desktop',{skip:!process.env.GITHUB_ACTIONS},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-ui-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const page=fs.readFileSync('public/index.html','utf8').replace(/<script[\s\S]*?<\/script>/g,'');
 const js=fs.readFileSync('public/jobs-ui.js','utf8');
 const fixture=`<script>
 const rows=[];
 async function api(path,opts){
  if(opts){rows.push({id:1,created:new Date(),title:JSON.parse(opts.body).prompt,status:'completed',result:'hidden answer'});return {id:1}}
  return {jobs:rows,morning:false,telegram:false};
 }
 ${js}
 (async()=>{
 const el=id=>document.getElementById(id);
 el('jobsOpen').click();
 await new Promise(r=>setTimeout(r,40));
 const home=document.querySelector('#pcPanel label');
 
 const readable=el('pcApp').offsetHeight>0 && el('pcSend').offsetHeight>0 && getComputedStyle(home).color==='rgb(101, 235, 255)' && getComputedStyle(el('jobHealth')).color==='rgb(206, 224, 242)' && getComputedStyle(home.closest('dialog')).backgroundColor==='rgb(12, 25, 41)';
 el('jobText').value='<b>example</b>';
 el('jobSubmit').click();
 await new Promise(r=>setTimeout(r,40));
 const dialog=document.querySelector('#jobForm').closest('dialog');
 const ok=readable && dialog.open && dialog.scrollWidth<=dialog.clientWidth+1 && document.querySelector('#jobList strong')?.textContent==='<b>example</b>' && !document.querySelector('#jobList b') && !el('jobList').textContent.includes('#1') && !el('jobList').textContent.includes('hidden answer');
 const close=el('jobsClose');
 for(let i=0;i<35;i++)el('jobList').append(el('jobList').firstElementChild.cloneNode(true));
 dialog.scrollTop=0;
 const before=close.getBoundingClientRect().top;
 dialog.scrollTop=dialog.scrollHeight;
 const rect=close.getBoundingClientRect();
 const pinned=dialog.scrollTop>100 && Math.abs(before-rect.top)<2 && rect.bottom<dialog.getBoundingClientRect().bottom;
 close.click();
 document.body.setAttribute('data-outcome',ok&&pinned&&!dialog.open?'passed':[ok,pinned,before,rect.top].join('-'));
 })();
 </script>`;
 fs.writeFileSync(path.join(dir,'test.html'),page.replace('</body>',()=>fixture+'</body>'));
 for(const width of [320,390,430,1280]){
  const frame=path.join(dir,'frame.html');
  fs.writeFileSync(frame,`<html><head><title>pending</title></head><body><iframe width="${width}" height="790" src="test.html" onload="setTimeout(()=>document.title=this.contentDocument.body.dataset.outcome,500)"></iframe>`);
  const r=spawnSync('google-chrome',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--allow-file-access-from-files','--virtual-time-budget=1600','--dump-dom','file://'+frame],{encoding:'utf8',timeout:20000});
  assert.ok(r.stdout?.includes('<title>passed</title>'),String(width)+' '+r.stdout+' '+r.stderr?.slice(-180));
 }
});
