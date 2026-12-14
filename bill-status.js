const {identifyCandidate,prepareAttention,decideAttention,isVisible}=require('./attention-state');
function key(s){
 return String(s).toLowerCase().replace(/\b(?:pay|paid|the|my|and|bill|bills|for)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().split(' ').sort().join(' ');
}
function statement(text){
 if(/[?]|\b(?:not|never|if|haven't|last month|next month|yesterday)\b/i.test(text))return null;
 const m=text.trim().match(/^(?:(?:i|we)(?:'ve| have)?\s+)?(?:already |just )?paid\s+(.+?)(?:\s+so (?:they|it).*)?[.!]*$/i)||text.trim().match(/^(.+?)\s+(?:is |are |was |were )?paid[.!]*$/i);
 return m?key(m[1]):null;
}
function card(e){
 return identifyCandidate({domain:'calendar',identity:'calendar:'+e.title+':'+e.start,revision:e.start,text:e.title+' · '+e.start.slice(0,10),why:'Payment reported in chat.'});
}
async function outstanding(db,events){
 if(!db||!Array.isArray(events)||!events.length)return events;
 const ids=events.map(e=>card(e).id);
 const {rows}=await db.query('SELECT id,status,snoozed_until FROM attention_items WHERE id=ANY($1::text[])',[ids]);
 const hidden=new Set(rows.filter(r=>!isVisible(r)).map(r=>r.id));
 return events.filter((e,i)=>!hidden.has(ids[i]));
}
async function record(request,db,calendar,run){
 if(!db||!calendar)return 'Calendar or storage unavailable. No reminder changed.';
 const events=await run('get_calendar_events',{days:7},()=>calendar.listUpcomingEvents({days:7,lookbackHours:24}));
 if(!Array.isArray(events))return 'I could not verify the calendar. No reminder changed.';
 const bills=events.filter(e=>/^pay\b/i.test(e.title)&&e.start);
 const matches=bills.filter(e=>key(e.title)===request);
 if(matches.length!==1)return 'I could not match one bill. Nothing was marked paid. Upcoming payment reminders include '+(bills.map(e=>e.title+' on '+e.start.slice(0,10)).join(', ')||'none in the next seven days')+'.';
 const item=card(matches[0]);
 const result=await run('attention_decision',{id:item.id,status:'handled'},async()=>{
   const visible=await prepareAttention(db,[item]);
   if(!visible.length){
     const {rows}=await db.query('SELECT status FROM attention_items WHERE id=$1',[item.id]);
     if(rows[0]?.status==='handled')return {status:'handled'};
   }
   return decideAttention(db,item.id,'handled');
 });
 return result?.status==='handled'?'Marked paid in Jarvis — '+item.text+'. Future reminders and Yahoo Calendar are unchanged.':'I could not save this payment status.';
}
module.exports={statement,record,outstanding,card};
