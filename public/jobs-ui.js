(()=>{
 const dialog=document.createElement('dialog');
 dialog.style.cssText='border:none;border-radius:20px;color:#0f172a;width:min(92vw,560px);padding:18px;max-height:86dvh;overflow:auto';
 dialog.innerHTML=`<style>
 dialog::backdrop{background:#0f172a88} #jobForm{display:grid;gap:10px}
 #jobForm textarea,#jobForm select{border:1px solid #cbd5e1;padding:12px;border-radius:10px;font:16px system-ui;width:100%;box-sizing:border-box}
 #jobList article{padding:14px 0;border-top:1px solid #dbe3ee;overflow-wrap:anywhere}
 #jobList summary{cursor:pointer;white-space:pre-wrap}
 #jobList p{white-space:pre-wrap;line-height:1.5}
 </style><button id="jobsClose" class="btn secondary" style="float:right">Close</button><h2>Tasks</h2>
 <form id="jobForm"><textarea id="jobText" maxlength="5000" rows="3" placeholder="What should Jarvis work on?" aria-label="Background task"></textarea>
 <button class="btn" id="jobSubmit">Run in background</button>
 <label><input type="checkbox" id="morning"> Morning briefing · 7 am Central when awake</label>
 <details><summary>Home computer</summary><p>Requests expire after 30 minutes.</p>
 <select id="pcApp" aria-label="Home computer app"><option value="calculator">Calculator</option><option value="notes">Notepad</option><option value="clearcfo">ClearCFO</option><option value="jarvis">Jarvis</option></select>
 <button type="button" id="pcSend" class="btn secondary">Open on home PC</button></details></form>
 <p id="jobHealth"></p><p id="jobInfo" role="status"></p><section id="jobList"></section>`;
 document.body.append(dialog);
 const el=id=>document.getElementById(id);
 const post=(suffix,body)=>api('/api/jobs'+suffix,{method:'POST',body:JSON.stringify(body)});
 let version='';
 async function refresh(){
  if(!dialog.open)return;
  try{
   const data=await api('/api/jobs');
   el('morning').checked=data.morning;
   el('jobHealth').textContent=data.telegram?'Telegram alerts enabled':'Telegram alerts inactive · results stay here';
   const next=JSON.stringify(data.jobs);if(next===version)return;
   const list=el('jobList'),open=new Set([...list.querySelectorAll('details[open]')].map(d=>d.id));
   list.replaceChildren();
   for(const j of data.jobs){
    const card=document.createElement('article'),heading=document.createElement('strong'),body=document.createElement('details'),label=document.createElement('summary');
    heading.textContent='#'+j.id+' · '+j.status+' · '+new Date(j.created).toLocaleString();
    label.textContent=j.prompt;body.id='result'+j.id;body.open=open.has(body.id);body.append(label);
    const result=document.createElement('p');result.textContent=j.result||'No result yet';body.append(result);card.append(heading,body);
    if(j.status==='queued'){
     const cancel=document.createElement('button');cancel.className='btn secondary';cancel.textContent='Cancel';
     cancel.onclick=()=>act(cancel,async()=>{const r=await post('/cancel',{id:j.id});return r.cancelled?'Cancelled':'Already started';});card.append(cancel);
    }
    list.append(card);
   }
   if(!data.jobs.length)list.textContent='Your tasks will appear here.';
   version=next;
  }catch(e){el('jobInfo').textContent=e.message;}
 }
 async function act(button,fn){
  button.disabled=true;
  try{el('jobInfo').textContent=await fn();}catch(e){el('jobInfo').textContent=e.message;}finally{button.disabled=false;await refresh();}
 }
 el('jobsOpen').onclick=()=>{dialog.showModal();refresh();};
 el('jobsClose').onclick=()=>dialog.close();
 el('jobForm').onsubmit=e=>{e.preventDefault();act(el('jobSubmit'),async()=>{
  const prompt=el('jobText').value.trim();if(!prompt)return 'Enter a request first.';
  const r=await post('',{kind:'agent',prompt});el('jobText').value='';return 'Queued #'+r.id;
 });};
 el('pcSend').onclick=()=>act(el('pcSend'),async()=>'Queued #'+(await post('',{kind:'desktop',prompt:el('pcApp').value})).id);
 el('morning').onchange=e=>act(e.target,async()=>{await post('/morning',{enabled:e.target.checked});return 'Briefing preference saved';});
 setInterval(refresh,6000);
 const input=el('message'), Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(Speech&&input){
  const mic=document.createElement('button');mic.className='btn secondary';mic.type='button';mic.textContent='Mic';mic.title='Dictate, then review before sending';
  mic.onclick=()=>{const r=new Speech();r.lang='en-US';r.onresult=e=>{input.value=(input.value+' '+e.results[0][0].transcript).trim();input.dispatchEvent(new Event('input'));};r.onend=()=>mic.disabled=false;r.start();mic.disabled=true;};
  input.before(mic);
 }
})();