const projects = ['clearcfo','clear-roots','buyer-digest','personal-memory-bank','ai-operations'];
const briefing = text => /\b(?:(?:morning|daily|executive|today.s)\s+)+(?:brief(?:ing)?|digest|summary)\b|^brief me\b/i.test(text.trim());
const report = text => briefing(text) || /\b(?:github|projects?)\b/i.test(text) && /\b(?:status|updates?|commits?|activity|merged|report|changes|blockers?|checks|pull requests?|issues?|latest)\b/i.test(text);

async function snapshot(name, token, request = fetch) {
  const repository = 'coxdavid9/' + name;
  if (!token) return {repository, unavailable:'GitHub not configured'};
  async function get(path, select) {
    try {
      const res = await request('https://api.github.com/repos/'+repository+path, {
        headers:{Authorization:'Bearer '+token}, signal:AbortSignal.timeout(7000)
      });
      if (!res.ok) return {unavailable:res.status};
      return select(await res.json());
    } catch { return {unavailable:'timeout or invalid response'}; }
  }
  const ticket = x => ({number:x.number,title:x.title,merged:x.merged_at,draft:x.draft,
    labels:x.labels?.map(l=>l.name),due:x.milestone?.due_on});
  const checks = sha => get('/commits/'+encodeURIComponent(sha)+'/check-runs',d=>
    d.check_runs.map(c=>[c.name,c.conclusion||c.status]));
  const doc = name==='ai-operations'?'STATUS.md':name==='personal-memory-bank'?'README.md':'PROJECT_STATUS.md';
  const [commits,open,merged,issues,notes] = await Promise.all([
    get('/commits?per_page=3',xs=>xs.map(x=>({sha:x.sha,date:x.commit.author.date,title:x.commit.message.split('\n')[0]}))),
    get('/pulls?state=open&per_page=10',xs=>Promise.all(xs.map(async x=>({...ticket(x),head:x.head.sha,checks:await checks(x.head.sha)})))),
    get('/pulls?state=closed&sort=updated&direction=desc&per_page=30',xs=>xs.filter(x=>x.merged_at).slice(0,3).map(ticket)),
    get('/issues?state=open&per_page=50',xs=>xs.filter(x=>!x.pull_request).slice(0,12).map(ticket)),
    get('/contents/'+doc,x=>{
      const s=Buffer.from(x.content,'base64').toString();
      return {doc,excerpt:s.slice(0,700)+' … '+s.slice(-900)};
    })
  ]);
  return {repository,commits,open,merged,issues,notes,checks:commits[0]?await checks(commits[0].sha):{unavailable:'no head'}};
}

async function collect(run, token=process.env.GITHUB_TOKEN) {
  return Promise.all(projects.map(async name=>{
    const repository='coxdavid9/'+name;
    try {
      const result=await run('github_repo_status',{repository},()=>snapshot(name,token));
      return result?.repository===repository?result:{repository,unavailable:'access policy'};
    } catch {return {repository,unavailable:'request failed'};}
  }));
}
module.exports={projects,briefing,report,collect,snapshot};

// Keep commit identity, check scope and source failures out of free-form generation.
function digest(rows){
  const clean=value=>String(value).replace(/[\r\n\x00-\x1f<>]/g,' ').slice(0,105);
  function list(value,label,format){
    if(!Array.isArray(value))return label+' unavailable ('+clean(value?.unavailable||'unknown')+')';
    if(!value.length)return 'no '+label+' returned';
    return label+' '+value.map(format).join(', ');
  }
  const ci=checks=>list(checks,'checks',([name,state])=>clean(name)+' '+clean(state));
  return '### GitHub · recent activity\n'+rows.map(row=>{
    const name=row.repository.split('/')[1];
    if(row.unavailable)return '- '+name+' — unavailable ('+clean(row.unavailable)+')';
    const tip=row.commits[0];
    const head=tip?tip.sha.slice(0,7)+' '+clean(tip.title):list(row.commits,'commits',()=> '');
    const merges=list(row.merged,'merges',x=>'#'+x.number);
    const pulls=list(row.open,'open PRs',x=>'#'+x.number+(x.draft?' draft':'')+' ('+ci(x.checks)+')');
    const issues=list(row.issues,'issues',x=>'#'+x.number+' '+clean(x.title)+(x.due?' due '+x.due.slice(0,10):''));
    const docs=row.notes?.unavailable?' · docs unavailable ('+clean(row.notes.unavailable)+')':'';
    return '- **'+name+'** — '+[head,ci(row.checks),merges,pulls,issues].join(' · ')+docs;
  }).join('\n');
}
module.exports.digest=digest;
