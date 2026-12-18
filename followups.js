const {identifyCandidate,isVisible}=require('./attention-state');
const {normalizeSubject,annotateConversationState}=require('./email');

function classify(m){
  const subject=m.subject||'';
  const body=(m.excerpt||'').split(/On .{0,130} wrote:|-----Original Message-----/i)[0];
  const text=subject+' '+body;
  if(/one.time (code|password)|verification code|sign.in code|password reset code|job alert|jobs for you|run failed|workflow run|github actions/i.test(subject))return;
  if(/payment (failed|declined|overdue)|account (locked|suspended)|fraud alert|unauthori[sz]ed (charge|transaction)|past due/i.test(subject))return 'Urgent review';
  if(/oauth application|security alert|new sign.in|new login|third.party access/i.test(subject))return 'Verify if unfamiliar';
  if(/payment received|payment confirmation|successfully (signed|processed)|all parties have signed|fully executed|completed:|order confirmation|delivery confirmation|no action (is )?(needed|required)|your receipt|order delivered/i.test(subject))return;
  if(/\b(action required|signature required|request for information|we request information|documents required|please sign|review and sign|additional information (needed|required)|respond by)\b/i.test(subject))return 'Action requested';
  if(/^welcome to (?:amazon )?prime(?: shipping)?[!. ]*$/i.test(subject.trim()))return;
  if(/newsletter|% off|flash sale|last chance|coupon|weekly digest|special offer|exclusive offer|ends (today|soon)|limited.time|unsubscribe/i.test(subject)||/marketing|promo|newsletter/i.test(m.senderAddress||''))return;
  if(/payment due|statement is ready|bill is ready|upcoming payment/i.test(subject)&&!/autopay|auto pay|automatic payment|scheduled payment|\$0\.00/i.test(text))return 'Check due date';
  if(/\b(please|can you|could you|would you|will you|we need you to)\s+(?:please\s+)?(?:reply|respond|confirm|provide|review|send|return|sign|complete|submit|let me know|advise|share|upload|call|check|approve|forward)\b|\b(?:are you available|does .{1,45} work for you|need your (?:approval|signature|feedback))\b/i.test(text)){
    if(/unsubscribe|view in browser/i.test(body)&&!/please (?:reply|respond|sign)|request for/i.test(subject))return;
    return 'Review request';
  }
}

function candidate(m,answered=false){
  const reason=classify(m)||(answered?'Sent match':null);
  if(!reason)return;
  const identity='email:yahoo:'+(m.messageId||m.uid);
  const revision=m.messageId||String(m.uid)+':'+m.date;
  return identifyCandidate({domain:'email',source:'yahoo',tracked:true,identity,revision,
    uid:m.uid,messageId:m.messageId,senderAddress:m.senderAddress,subject:m.subject,date:m.date,
    text:'Review '+m.subject,score:reason==='Urgent review'?95:reason==='Action requested'?81:69,
    reason,why:reason+'. Check whether the request is still open.',
    evidence:[m.senderAddress,m.date?.slice(0,10)].filter(Boolean).join(' · ')});
}

function reconcile(previous,messages,sent,now=Date.now()){
  const byId=new Map(previous.map(row=>[row.id,row]));
  const superseded=new Set();
  for(const m of annotateConversationState(messages,sent||[])){
    const item=candidate(m,!!m.repliedAt);
    if(item&&!byId.has(item.id))byId.set(item.id,{id:item.id,payload:item,status:'active'});
  }
  const open=[],older=[],waiting=[],hidden=new Set(),changed=[];
  for(const row of byId.values()){
    let item=row.payload;
    if(!isVisible(row,new Date(now))){hidden.add(item.uid);continue;}
    const follow=messages.find(m=>Date.parse(m.date)>Date.parse(item.date)&&m.senderAddress&&m.senderAddress===item.senderAddress&&
      ((item.messageId&&m.inReplyTo===item.messageId)||(/^re:/i.test(m.subject)&&normalizeSubject(m.subject)===normalizeSubject(item.subject))));
    if(follow && (candidate(follow)||/resolved|completed|no action (is )?(needed|required)|all set|received your|thanks for (sending|confirming)/i.test(follow.subject+' '+(follow.excerpt||'').slice(0,180))))superseded.add(item.id);
    if(/^thank you for registering$/i.test(item.subject))superseded.add(item.id);
    if(/@dotloop\.com$/i.test(item.senderAddress||'')&&/^please review /i.test(item.subject)){
      const title=item.subject.replace(/^please review /i,'').toLowerCase();
      const confirmations=messages.filter(x=>/@dotloop\.com$/i.test(x.senderAddress||'')&&
        Date.parse(x.date)>Date.parse(item.date)&&Date.parse(x.date)-Date.parse(item.date)<48*3600000&&
        /\byou (?:have )?(?:successfully )?signed\b/i.test(x.subject+' '+(x.excerpt||'').slice(0,300)));
      const count=Number(title.match(/^(\d+) documents? for /)?.[1]);
      if(confirmations.some(x=>(x.subject+' '+x.excerpt).toLowerCase().includes(title)))superseded.add(item.id);
      else if(count&&new Set(confirmations.map(x=>x.subject)).size>=count){
        older.push({...item,why:'Later signing notices found. Verify document names before closing this request.'});
        continue;
      }
    }
    const match=annotateConversationState([item],sent||[],{sentVerified:!!sent})[0];
    if(match.repliedAt&&!item.repliedAt)item={...item,repliedAt:match.repliedAt};
    if(superseded.has(item.id))item={...item,superseded:true};
    if(item!==row.payload||!row.persisted)changed.push(item);
    if(item.superseded){hidden.add(item.uid);continue;}
    if(item.repliedAt){
      waiting.push({...item,score:35,text:'Answered · '+item.subject,why:'Sent match on '+item.repliedAt.slice(0,10)+'. Check for remaining steps before following up.'});
    }else if(now-Date.parse(item.date)>30*86400000){
      older.push({...item,why:'Over 30 days old. Verify status before acting.'});
    }else open.push({...item,why:item.why+(!sent?' Sent mail unavailable.':'')});
  }
  return {open:open.sort((a,b)=>b.score-a.score||Date.parse(b.date)-Date.parse(a.date)),older,waiting,hidden,changed};
}

async function sync(db,messages,sent){
  const {rows}=await db.query("SELECT id,status,snoozed_until,payload,true AS persisted FROM attention_items WHERE payload->>'tracked'='true' AND payload->>'source'='yahoo'");
  const existing=new Set(rows.map(r=>r.id));
  const ids=messages.map(candidate).filter(Boolean).map(c=>c.id).filter(id=>!existing.has(id));
  if(ids.length){
    const {rows:states}=await db.query('SELECT id,status,snoozed_until FROM attention_items WHERE id=ANY($1::text[])',[ids]);
    for(const m of messages){
      const item=candidate(m),state=item&&states.find(s=>s.id===item.id);
      if(state)rows.push({...state,payload:item});
    }
  }
  const result=reconcile(rows,messages,sent);
  if(result.changed.length)await db.query(`INSERT INTO attention_items(id,payload)
    SELECT value->>'id',value FROM jsonb_array_elements($1::jsonb)
    ON CONFLICT(id) DO UPDATE SET payload=attention_items.payload || EXCLUDED.payload`,[JSON.stringify(result.changed)]);
  return result;
}
module.exports={classify,candidate,reconcile,sync};

// Build alerts describe a point in time. Their current state belongs to the GitHub report.
function triageEvidence(mail,request){
  if(!Array.isArray(mail.email)||/github|workflow|\bci\b|build (?:alert|failure)/i.test(request))return mail;
  const email=mail.email.filter(m=>!(/github/i.test(m.sender+' '+m.subject)&&/run (?:failed|cancelled|canceled)|workflow run|failed jobs?|\bci\b.*fail|actions\/runs/i.test(m.subject+' '+(m.excerpt||'').slice(0,350))));
  return {...mail,email,buildAlertsOmitted:mail.email.length-email.length};
}
module.exports.triageEvidence=triageEvidence;
