const {annotateConversationState,decodeText}=require('./email');
const excluded=/\b(?:CMA|job search|job application|job hunting|recruiter|interview|portfolio|market sentinel|gmail|stocks?)\b/i;
function part(node,type){
  if(!node||node.disposition==='attachment')return;
  if(node.type?.toLowerCase()===type)return node;
  for(const child of node.childNodes||[]){
    const p=part(child,type);
    if(p)return p;
  }
}
async function inbox(yahoo){
  return yahoo.withInbox(async client=>{
    const ids=await client.search({all:true},{uid:true});
    if(!Array.isArray(ids))throw Error('No IMAP response');
    if(!ids.length)return [];
    const rows=await client.fetchAll(ids.slice(-60),{envelope:true,bodyStructure:true,flags:true},{uid:true});
    const parts=new Map();
    for(const row of rows){
      const node=part(row.bodyStructure,'text/plain')||part(row.bodyStructure,'text/html');
      if(!node) continue;
      const key=node.part||'1';
      if(!parts.has(key))parts.set(key,[]);
      parts.get(key).push(row.uid);
    }
    const bodies=new Map();
    for(const [key,uids] of parts){
      try{
        const batch=await client.fetchAll(uids,{bodyParts:[{key,start:0,maxLength:8192}]},{uid:true});
        for(const m of batch)bodies.set(m.uid,m.bodyParts?.get(key));
      }catch{ /* Subject stays available, excerpt is explicitly missing. */ }
    }
    const messages=[];
    for(const row of rows.sort((a,b)=>b.uid-a.uid)){
      const meta=yahoo.normalizeMessage(row);
      const node=part(row.bodyStructure,'text/plain')||part(row.bodyStructure,'text/html');
      let excerpt=null;
      if(node){
        try{
          excerpt=decodeText(bodies.get(row.uid),node.encoding).replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,1300)||null;
        }catch{}
      }
      messages.push({...meta,read:row.flags?.has('\\Seen'),excerpt});
    }
    return messages;
  });
}
async function personal(context,run,yahoo,calendar,db=null){
  const enabled=k=>context.capabilities.some(c=>c.key===k&&c.enabled);
  async function source(name,available,fn){
    if(!available)return {unavailable:'disabled or disconnected'};
    try{
      const rows=await run(name,{},fn);
      if(Array.isArray(rows))return rows;
    }catch{}
    return {unavailable:'read failed'};
  }
  const mail=enabled('email')&&yahoo.isConfigured();
  const [messages,sent,events]=await Promise.all([
    source('email_read',mail,()=>inbox(yahoo)),
    source('email_search',mail,()=>yahoo.listSent(50)),
    source('get_calendar_events',enabled('calendar')&&calendar,()=>calendar.listUpcomingEvents({days:7}))
  ]);
  const verified=Array.isArray(sent);
  const email=Array.isArray(messages)?annotateConversationState(messages,verified?sent:[],{sentVerified:verified})
    .map(({conversationState,repliedAt,subject,date,sender,read,excerpt,uid})=>({uid,subject,date,sender,read,excerpt,repliedAt})):messages;
  const tracker=mail&&db ? await require('./followups').sync(db,Array.isArray(messages)?messages:[],verified?sent:null) : null;
  const visible=tracker&&Array.isArray(email)?email.filter(m=>!tracker.hidden.has(m.uid)):email;
  return {events,email:visible,inboxSample:Array.isArray(email)?email.length:null,
    followups:tracker?{open:tracker.open,waiting:tracker.waiting,older:tracker.older}:null,sentSample:verified?sent.length:sent,
    memories:enabled('memory')?context.priorityContext.memories.map(m=>({...m,text:m.text.split(/(?<=[.!?])\s+/).filter(t=>!excluded.test(t)).join(' ')})).filter(m=>m.text.trim()):{unavailable:'disabled'}};
}
const instructions = ' Keep the ENTIRE briefing under 350 words, one short line per project, no repeated evidence. Cite saved priorities explicitly. Omit paused topics entirely. A CI failure email is historical only, NEVER rank it unless current live checks on the same SHA confirm failure. Pending is not failure. Do not resurrect old handoffs or release gates from documentation without current corroboration. Do not treat all saved priorities as deadlines. Sent mail was already matched by message ID or participant and subject; repliedAt is evidence of this comparison. Do not say no Sent data when a sample count exists. Emphasize imminent calendar deadlines and actionable correspondence first. Daily executive briefing in America/Chicago. Lead with up to three actions ranked by urgency, consequence and evidence. Cite date and source per action. Include concrete decisions, risks and opportunities. No filler. Give seven-day Yahoo appointments including recurring occurrences, times and titles. Review inboxSample messages (up to 60 including read). Never treat a read flag as handled. Omit marketing and promotions. Do not promote messages over 30 days old from the older list without a current deadline or renewed request. Do not report account registrations, receipts or signed documents as tasks. Waiting items have a sent match, do not ask David to reply again. Some reviewed messages can be suppressed by handled/snoozed decisions; check requests in excerpts, latest thread and replies in last 50 sent. RepliedAt suggests answered, not resolution. No match alone does not imply action. Distinguish waiting, FYI, completed, reply needed and uncertain. Mention sample counts and missing bodies/sources. Use saved commitments, flag stale data. Exclude job searches, CMA, work Gmail and investments. Never reveal codes or secrets.';
module.exports={personal,instructions,inbox};
