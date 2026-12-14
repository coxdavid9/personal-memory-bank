'use strict';
// Self-contained cryptography so an encrypted export remains readable without Jarvis.
async function recoveryCrypto(password,source,encrypt){
  const codec=new TextEncoder();
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  const encode=bytes=>{
    let s='';
    for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s);
  };
  const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const salt=encrypt?random(16):decode(source.salt);
  const iv=encrypt?random(12):decode(source.iv);
  const material=await crypto.subtle.importKey('raw',codec.encode(password),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  if(!encrypt)return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,decode(source.data)));
  const data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,codec.encode(source)));
  return {salt:encode(salt),iv:encode(iv),data:encode(data)};
}
function portableFile(record){
  const payload=JSON.stringify(record).replace(/</g,'\\u003c');
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'">
  <title>Jarvis recovery</title><style>body{max-width:680px;margin:10vh auto;padding:2em;font:18px system-ui;color:#10223b}button,input{font:inherit;padding:.6em}</style>
  <h1>Jarvis recovery</h1><p>Enter your backup passphrase to save a readable JSON copy. Keep that copy private. This page works offline.</p>
  <input aria-label="Backup passphrase" type="password" id="pass"><button id="unlock">Decrypt and save</button><p id="status"></p>
  <script>${recoveryCrypto.toString()}
  document.getElementById('unlock').onclick=async()=>{
    const input=document.getElementById('pass'),status=document.getElementById('status');
    try{
      const data=await recoveryCrypto(input.value,${payload},false);
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
      a.download='Jarvis-private-records.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      status.textContent='Decrypted. Check your downloads.';
    }catch{status.textContent='Unable to decrypt. Check the passphrase and file.'}
    finally{input.value='';}
  };</script>`;
}
async function verifyRecovery(download){
  const box=document.getElementById('recoveryPass'),repeat=document.getElementById('recoveryConfirm');
  const status=document.getElementById('recoveryResult');
  if(download&&(box.value.length<16||box.value!==repeat.value)){
    status.textContent='Use a matching passphrase of at least 16 characters.';return;
  }
  const password=download?box.value:crypto.randomUUID();
  box.value=repeat.value='';
  status.textContent='Checking encryption and recovery…';
  try{
    const res=await fetch('/api/recovery',{cache:'no-store',headers:{'X-Jarvis-Recovery':'local'}});
    if(!res.ok)throw Error();
    const records=await res.json();
    const data=JSON.stringify(records,null,2);
    const sealed=await recoveryCrypto(password,data,true);
    if(await recoveryCrypto(password,sealed,false)!==data)throw Error();
    if(download){
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([portableFile(sealed)],{type:'text/html'}));
      a.download='Jarvis-recovery-'+new Date().toISOString().slice(0,10)+'.html';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    status.textContent='Verified '+records.memories.length+' memories, '+records.projects.length+' projects and '+records.followups.length+' follow-ups. '+(download?'Check your downloads. Open the file offline with your passphrase.':'Test only. No file saved.');
  }catch{status.textContent='Recovery check failed. No file saved.';}
}
if(typeof module!=='undefined')module.exports={recoveryCrypto,portableFile};
