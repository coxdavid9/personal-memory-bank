(()=>{
 const dialog=document.createElement('dialog');
 dialog.style.cssText='box-sizing:border-box;background:#0c1929;color-scheme:dark;border:1px solid #34627a;border-radius:20px;color:#eef8ff;width:min(92vw,560px);padding:0 18px 18px;max-height:86dvh;overflow:auto;overscroll-behavior:contain;scroll-padding-top:84px';
 dialog.innerHTML=`<style>
 dialog::backdrop{background:#0f172a88} #jobForm{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;clear:both}
 #jobForm label,#jobHealth,#jobInfo,#jobList,#pcPanel p{color:#cee0f2;line-height:1.5}
 #jobForm label{display:flex;gap:9px;align-items:center}
 #morning{accent-color:#43ddef;width:20px;height:20px;flex:none}
 #pcPanel{border:1px solid #38627b;border-radius:12px;padding:0 12px;background:#11253b}
 #jobForm #pcPanel label{color:#65ebff;font-weight:700;cursor:pointer;line-height:46px}
 #jobForm #pcSend{color:#071621;background:#65ebff;width:100%;margin:10px 0;white-space:normal}
 #jobForm textarea,#jobForm select{color:#f3fbff;background:#07101c}
 #jobText::placeholder{color:#bacddd;opacity:1}
 #jobForm textarea,#jobForm select{border:1px solid #6995ab;padding:12px;border-radius:10px;font:16px system-ui;width:100%;box-sizing:border-box}
 #jobList article{padding:14px 0;border-top:1px solid #38627b;overflow-wrap:anywhere}
 #jobList summary{cursor:pointer;white-space:pre-wrap}
 #jobList p{white-space:pre-wrap;line-height:1.5}
 #jobsHeader{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;background:#0c1929;margin:0 -18px 16px;padding:12px 18px;border-bottom:1px solid #34627a}
 #jobsHeader h2{margin:0;color:#eef8ff}
 #jobsHeader #jobsClose{margin:0;flex:none;min-height:44px}
 </style><div id="jobsHeader"><h2>Tasks</h2><button id="jobsClose" type="button" class="btn secondary">Close</button></div>
 <form id="jobForm"><textarea id="jobText" maxlength="5000" rows="3" placeholder="What should Jarvis work on?" aria-label="Background task"></textarea>
 <button class="btn" id="jobSubmit">Run in background</button>
 <label><input type="checkbox" id="morning"> Morning briefing · 7 am Central when awake</label>
 <section id="pcPanel"><label for="pcApp">Home computer</label>
 <select id="pcApp" aria-label="Home computer app"><option value="calculator">Calculator</option><option value="notes">Notepad</option><option value="clearcfo">ClearCFO</option><option value="jarvis">Jarvis</option></select>
 <button type="button" id="pcSend" class="btn secondary">Open on home PC</button></section></form>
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
   el('jobHealth').textContent=data.telegram?'Telegram alerts enabled':'Telegram alerts inactive · answers appear in Chat';
   const next=JSON.stringify(data.jobs);if(next===version)return;
   const list=el('jobList');
   list.replaceChildren();
   for(const j of data.jobs){
    const card=document.createElement('article'),heading=document.createElement('strong'),label=document.createElement('p');
    heading.textContent=j.title||'Jarvis request';
    label.textContent=j.status+' · '+new Date(j.created).toLocaleString();card.append(heading,label);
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
  const r=await post('',{kind:'agent',prompt});el('jobText').value='';if(typeof showJarvisView==='function'){
    dialog.close();showJarvisView('chat');
    const note=document.createElement('p');note.setAttribute('role','status');note.textContent=r.title+' in progress'+' · Your answer will appear in Chat.';
    el('chatView').prepend(note);setTimeout(()=>note.remove(),5000);
  }
  return r.title+' queued';
 });};
 el('pcSend').onclick=()=>act(el('pcSend'),async()=>(await post('',{kind:'desktop',prompt:el('pcApp').value})).title+' queued');
 el('morning').onchange=e=>act(e.target,async()=>{await post('/morning',{enabled:e.target.checked});return 'Briefing preference saved';});
 setInterval(refresh,6000);
 const input=el('message'), Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(Speech&&input){
  const mic=document.createElement('button');mic.className='btn secondary';mic.type='button';mic.textContent='Mic';mic.title='Dictate, then review before sending';
  mic.onclick=()=>{const r=new Speech();r.lang='en-US';r.onresult=e=>{input.value=(input.value+' '+e.results[0][0].transcript).trim();input.dispatchEvent(new Event('input'));};r.onend=()=>mic.disabled=false;r.start();mic.disabled=true;};
  input.before(mic);
 }
})();