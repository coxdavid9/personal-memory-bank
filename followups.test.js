const test=require('node:test'),assert=require('node:assert/strict');
const {candidate,reconcile}=require('./followups');
const msg={subject:'Estimate',uid:1,messageId:'a',date:new Date(Date.now()-86400000).toISOString(),senderAddress:'person@example.org',excerpt:'Could you please send the revised estimate?'};
const old={id:candidate(msg).id,payload:candidate(msg),status:'active',persisted:true};
test('read status and notification clearing never retire a request',()=>{
  for(const read of [true,false])assert.equal(reconcile([], [{...msg,read}],[]).open.length,1);
  assert.equal(reconcile([old],[],null).open.length,1);
  assert.equal(reconcile([old],[],[]).open.length,1);
});
test('answered is separate from done and survives Sent window rollover',()=>{
  const s=reconcile([old],[],[{date:new Date().toISOString(),inReplyTo:'a'}]);
  assert.equal(s.open.length,0);
  assert.equal(s.waiting.length,1);
  assert.equal(reconcile([{...old,payload:s.changed[0]}],[],[]).waiting.length,1);
  assert.equal(reconcile([old],[],[{subject:'Re: Estimate',date:new Date().toISOString(),recipients:['elsewhere@example.org']}]).open.length,1);
});
test('handled stays suppressed, snooze expires, fresh reply can reopen',()=>{
  const later={...msg,uid:2,messageId:'b',inReplyTo:'a',date:new Date().toISOString()};
  const done={...old,status:'handled'};
  const s=reconcile([done],[msg,later],[]);
  assert(s.hidden.has(1));
  assert.deepEqual(s.open.map(m=>m.uid),[2]);
  const snoozed={...old,status:'snoozed',snoozed_until:new Date(Date.now()+3600000)};
  assert.equal(reconcile([snoozed],[msg],[],Date.now()).open.length,0);
  assert.equal(reconcile([snoozed],[msg],[],Date.now()+7200000).open.length,1);
});
test('receipt, marketing and security codes stay out; account requests survive automated senders',()=>{
  for(const subject of ['Payment received','Your verification code','Flash sale'])assert(!candidate({...msg,subject}));
  assert(candidate({...msg,subject:'We request information about your dispute',senderAddress:'no-reply@example.org'}));
  assert(!JSON.stringify(candidate(msg)).includes('revised estimate'));
});
test('later named signature clears just the corresponding request',()=>{
 const m={...msg,senderAddress:'sender@dotloop.com',subject:'Please review Listing Contract'};
 const signed={...m,uid:2,messageId:'b',subject:'You signed Listing Contract',date:new Date().toISOString(),excerpt:''};
 assert.equal(reconcile([],[m,signed],[]).open.length,0);
 assert.equal(reconcile([],[m,{...signed,subject:'You signed Other'}],[]).open.length,1);
});
test('old unresolved requests stay available without crowding today',()=>{
 const result=reconcile([],[{...msg,date:'2020-01-01'}],[]);
 assert.equal(result.older.length,1);
 assert.equal(result.open.length,0);
});
test('direct reply to an informational letter appears in answered',()=>{
 const r=reconcile([],[{...msg,excerpt:'Requested document attached.'}],[{date:new Date().toISOString(),inReplyTo:'a'}]);
 assert.equal(r.waiting.length,1);
});
test('historical build emails cannot become current obligations in routine triage',()=>{
 const {triageEvidence}=require('./followups');
 const data={inboxSample:2,email:[{subject:'[owner/project] Run failed: CI',sender:'GitHub'},msg]};
 assert.deepEqual(triageEvidence(data,'Which emails need replies?').email,[msg]);
 assert.equal(triageEvidence(data,'Review GitHub emails').email.length,2);
 assert.equal(data.email.length,2);
});
