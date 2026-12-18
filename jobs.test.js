const test=require('node:test'),assert=require('node:assert/strict');
const {createJobs,routeAI}=require('./jobs');
test('fallback preserves required tools and does not retry permission failures',async()=>{
 const seen=[],body=JSON.stringify({tool_choice:'required'});
 const r=await routeAI('',{body},{message:'hi',plain:true,primary:'main'},async(u,o)=>{
  seen.push(JSON.parse(o.body));return {status:seen.length===1?429:403};
 },{JARVIS_FAST_MODEL:'quick'});
 assert.equal(r.status,403);
 assert.deepEqual(seen,[{model:'quick',tool_choice:'required'},{model:'main',tool_choice:'required'}]);
});
test('only named desktop requests are accepted',async()=>{
 const jobs=createJobs({});
 for(const p of ['cmd','notes & calc','../','open',''])await assert.rejects(jobs.add('desktop',p),/Invalid task/);
});
test('Postgres queue claims, records, notifies once, and expires interrupted work',{skip:!process.env.TEST_WORKFLOW_DATABASE_URL},async t=>{
 const pool=new (require('pg').Pool)({connectionString:process.env.TEST_WORKFLOW_DATABASE_URL,max:1});
 t.after(()=>pool.end());
 const sent=[];
 const jobs=createJobs({pool:{query:(q,a)=>pool.query(q.replaceAll('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE IF NOT EXISTS'),a)},run:async p=>'result '+p,notify:{enabled:()=>true,send:async m=>sent.push(m)}});
 await jobs.init();
 await pool.query('UPDATE jarvis_preferences SET morning=false');
 const id=await jobs.add('agent','secret');
 await Promise.all([jobs.tick(),jobs.tick()]);await jobs.tick();
 const {rows:[row]}=await pool.query('SELECT * FROM jarvis_jobs WHERE id=$1',[id]);
 assert.equal(row.status,'completed');assert.equal(row.result,'result secret');assert.equal(sent.length,1);assert.ok(!sent[0].includes('secret'));
 await jobs.add('desktop','calculator');
 assert.equal((await jobs.claim('desktop')).prompt,'calculator');
 assert.equal(await jobs.claim('desktop'),undefined);
 await pool.query("UPDATE jarvis_jobs SET started=now()-interval '40 minutes' WHERE kind='desktop'");
 await jobs.tick();
 assert.equal((await pool.query("SELECT status FROM jarvis_jobs WHERE kind='desktop'")).rows[0].status,'failed');
});
test('OpenUltron gate rejects unavailable and ambiguous scores',()=>{
 const r=require('node:child_process').spawnSync('python3',['-B','-c',`
from desktop.voice_gate import permitted
class Voice:
    THRESHOLD=.7
    def score(self, sample): return sample
for value in (None, .69, float('nan')):
    assert not permitted(value,Voice())
assert permitted(.8,Voice())
`]);
 assert.equal(r.status,0,String(r.stderr));
});

test('PowerShell companion parses and accepts only fixed application launches',{skip:!process.env.GITHUB_ACTIONS},()=>{
 const r=require('node:child_process').spawnSync('pwsh',['-NoProfile','-NonInteractive','-Command',`
 $ErrorActionPreference='Stop'
 $errors=$null;$tokens=$null
 $ast=[System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path desktop/Jarvis.ps1).Path,[ref]$tokens,[ref]$errors)
 if($errors.Count){throw ($errors|Out-String)}
 $fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Open-JarvisApp'},$true)
 . ([scriptblock]::Create($fn.Extent.Text))
 function Start-Process($target){$script:launched=$target}
 $env:SystemRoot='C:\\Windows'
 Open-JarvisApp calculator
 if($launched -notlike '*calc.exe'){throw 'calculator failed'}
 $rejected=$false
 try{Open-JarvisApp 'unknown'}catch{$rejected=$true}
 if(!$rejected){throw 'unexpected desktop command accepted'}
 `],{encoding:'utf8'});
 assert.equal(r.status,0,String(r.stderr));
});

test('deliver answers in Telegram without echoing prompts or private web results',()=>{
 const {delivery}=require('./jobs');
 const job={kind:'agent',id:20,via_telegram:true,status:'completed',prompt:'private prompt',result:'**Two requests** need a reply.'};
 assert.equal(delivery(job),'Jarvis request\nTwo requests need a reply.');
 assert.equal(delivery({...job,prompt:'Review my emails'}),'Yahoo inbox review\nTwo requests need a reply.');
 for(const status of ['completed','failed','approval requested'])assert.doesNotMatch(delivery({...job,status}),/#20/);
 assert.match(delivery({...job,via_telegram:false}),/Jarvis Chat/);
 assert.match(delivery({...job,result:'Verification code 123456'}),/Private result/);
 assert.match(delivery({kind:'desktop',prompt:'notes',status:'completed'}),/Notepad opened/);
});
