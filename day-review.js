const zone='America/Chicago';
const fmt=(date,settings)=>new Intl.DateTimeFormat('en-US',{timeZone:zone,...settings}).format(date);
function instant(value,tz=zone){
  const s=String(value||'');
  const match=s.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\[([^\]]+)\])?$/);
  if(!match)return Date.parse(s);
  const wall=Date.parse(match[1]+'Z');
  let utc=wall;
  try{
    const f=new Intl.DateTimeFormat('sv-SE',{timeZone:match[2]||tz||zone,dateStyle:'short',timeStyle:'medium',hourCycle:'h23'});
    for(let i=0;i<3;i++){
      const delta=wall-Date.parse(f.format(utc).replace(' ','T')+'Z');
      if(!delta)return utc;
      utc+=delta;
    }
  }catch{}
  return NaN;
}
function review(context,done=[],now=new Date()){
  const p=context.priorityContext;
  const hour=Number(fmt(now,{hour:'numeric',hourCycle:'h23'}));
  const period=hour<6?'Overnight':hour<12?'Morning briefing':hour<17?'Afternoon check-in':'Evening review';
  const upcoming=(p.calendar?.personal||[]).filter(e=>e.start).map(e=>{
    const time=instant(e.start,e.timezone);
    if(!Number.isFinite(time))return;
    const when=String(e.start).includes('T')?fmt(time,{weekday:'short',hour:'numeric',minute:'2-digit'})+' CT':e.start;
    return {time,when,title:e.title,recurring:!!e.recurring};
  }).filter(Boolean).sort((a,b)=>a.time-b.time);
  return {period,date:fmt(now,{weekday:'long',month:'long',day:'numeric'}),upcoming,done,
    calendarUnavailable:!!p.calendar?.unavailable};
}

function slot(now){
  const hour=Number(fmt(now,{hour:'numeric',hourCycle:'h23'}));
  if(hour<6)return null;
  return fmt(now,{year:'numeric',month:'2-digit',day:'2-digit'})+(hour<17?'-day':'-evening');
}
async function completed(pool){
  return (await pool.query(`SELECT payload->>'text' AS label FROM attention_items WHERE status='handled'
    AND updated_at >= (date_trunc('day',now() AT TIME ZONE 'America/Chicago') AT TIME ZONE 'America/Chicago')
    ORDER BY updated_at DESC LIMIT 10`)).rows;
}
function compose(context,done,now){
  const d=review(context,done,now),p=context.priorityContext;
  const items=p.candidates.filter(x=>!['market','job','jobs'].includes(x.domain)&&x.source!=='gmail'&&!/\bCMA\b/i.test(x.text)).slice(0,3);
  const lines=['### '+d.period+' · '+d.date];
  if(done.length)lines.push('Handled today: '+(done.length>2 ? done.length+' items. See Today for details.' : done.map(x=>x.label).join(' · ')));
  if(d.calendarUnavailable)lines.push('Yahoo Calendar unavailable.');
  else if(d.upcoming.length) lines.push('Next 48 hours',...d.upcoming.slice(0,5).map(e=>'- '+e.when+' · '+e.title+(e.recurring?' (recurring)':'')));
  else lines.push('No Yahoo appointments returned for the next 48 hours.');
  if(p.email?.unavailable)lines.push('Yahoo inbox unavailable. Previously tracked items may still appear.');
  else if(p.email)lines.push('Yahoo · '+p.email.yahoo.length+' open requests · '+p.email.waiting.length+' with a Sent match · '+p.email.older.length+' older items to verify.'+(typeof p.email.sentSample==='number'?'':' Sent unavailable.'));
  if(p.github?.error||p.github?.repos?.some(r=>r.error))lines.push('Some GitHub checks were unavailable. Ask for a live project report for details.');
  if(items.length)lines.push(d.period==='Evening review'?'Carry forward':'Next actions');
  return {content:lines.join('\n'),actions:items.map(item=>({...item,type:'attention.item'}))};
}
// Derived snapshots never replace or invalidate memory notes. Decisions stay in attention_items.
async function publish(pool,context,now=new Date()){
  const key=slot(now);
  if(!key)return;
  if((await pool.query('SELECT 1 FROM jarvis_review_slots WHERE slot=$1',[key])).rows.length)return;
  const {content,actions}=compose(context,await completed(pool),now);
  await pool.query(`WITH reserved AS (
    INSERT INTO jarvis_review_slots(slot) VALUES($1) ON CONFLICT DO NOTHING RETURNING slot
  ) INSERT INTO agent_messages(role,content,actions) SELECT 'assistant',$2,$3::jsonb FROM reserved`,[key,content,JSON.stringify(actions)]);
}
module.exports={instant,review,compose,slot,publish,completed};
