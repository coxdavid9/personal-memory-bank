const test=require('node:test'),assert=require('node:assert/strict');
const {candidate,reconcile}=require('./followups');
const msg={subject:'Estimate',uid:1,messageId:'a',date:'2026-12-09',senderAddress:'person@example.org',excerpt:'Could you please send the revised estimate?'};
const old={id:candidate(msg).id,payload:candidate(msg),status:'active',persisted:true};
test('read status and notification clearing never retire a request',()=>{
  for(const read of [true,false])assert.equal(reconcile([], [{...msg,read}],[]).open.length,1);
  assert.equal(reconcile([old],[],null).open.length,1);
  assert.equal(reconcile([old],[],[]).open.length,1);
});
test('answered is separate from done and survives Sent window rollover',()=>{
  const s=reconcile([old],[],[{date:'2026-12-10',inReplyTo:'a'}]);
  assert.equal(s.open.length,0);
  assert.equal(s.waiting.length,1);
  assert.equal(reconcile([{...old,payload:s.changed[0]}],[],[]).waiting.length,1);
  assert.equal(reconcile([old],[],[{subject:'Re: Estimate',date:'2026-12-10',recipients:['elsewhere@example.org']}]).open.length,1);
});
test('handled stays suppressed, snooze expires, fresh reply can reopen',()=>{
  const later={...msg,uid:2,messageId:'b',inReplyTo:'a',date:'2026-12-11'};
  const done={...old,status:'handled'};
  const s=reconcile([done],[msg,later],[]);
  assert(s.hidden.has(1));
  assert.deepEqual(s.open.map(m=>m.uid),[2]);
  const snoozed={...old,status:'snoozed',snoozed_until:'2026-12-12'};
  assert.equal(reconcile([snoozed],[msg],[],Date.parse('2026-12-10')).open.length,0);
  assert.equal(reconcile([snoozed],[msg],[],Date.parse('2026-12-13')).open.length,1);
});
test('receipt, marketing and security codes stay out; account requests survive automated senders',()=>{
  for(const subject of ['Payment received','Your verification code','Flash sale'])assert(!candidate({...msg,subject}));
  assert(candidate({...msg,subject:'We request information about your dispute',senderAddress:'no-reply@example.org'}));
  assert(!JSON.stringify(candidate(msg)).includes('revised estimate'));
});
