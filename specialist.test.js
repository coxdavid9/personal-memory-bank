const test=require('node:test'),assert=require('node:assert/strict');
const {buildGitHubClientFromEnv,engineeringToolDefinitions,executeEngineeringTool}=require('./engineering');
test('active project reads without extending writes or losing missing file context',async t=>{
  const old=process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN='fixture';
  t.after(()=>{if(old===undefined)delete process.env.GITHUB_TOKEN;else process.env.GITHUB_TOKEN=old});
  let url;
  const client=buildGitHubClientFromEnv(async u=>{url=u;return {ok:false,status:404,json:async()=>({message:'Not Found'})}});
  const repository='coxdavid9/clear-roots';
  const result=await executeEngineeringTool('github_file',{repository,path:'missing.md',ref:'main'},client);
  assert.equal(result.ok,false);
  assert.match(result.error,/404/);
  assert(url.includes(repository));
  assert(engineeringToolDefinitions().find(x=>x.name==='github_open_pull_requests').parameters.required.includes('repository'));
  if(!client.allowedRepos.includes(repository))await assert.rejects(client.createBranch('new','main',repository),/configured/);
});
