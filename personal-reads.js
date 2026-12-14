function intent(text){
  if(/\b(?:gmail|work calendar|attach|draft|compose|forward|reschedule|schedule a|add to|create)\b/i.test(text))return;
  if(/\b(?:yahoo|personal) calendar\b/i.test(text)&&/read.only|list|show|upcoming|occurrences/i.test(text)&&!/email|inbox/i.test(text)){
    const days=Number(text.match(/(\d+)\s*days?/i)?.[1]);
    if(days>=1&&days<=60)return {days};
  }
  if(/\b(?:e?mails?|inbox|mailbox)\b/i.test(text)&&/reply|replies|respond|action|answered|outstanding|follow.up|forgot|need my attention|waiting on/i.test(text)&&!/calendar|send a|write a|message id|\buid\b/i.test(text))return {mail:true};
}
async function schedule(client,days,run){
  if(!client)return 'Yahoo Calendar is disconnected.';
  const start=new Date(),end=new Date(start.getTime()+days*86400000);
  try{
    const rows=await run('get_calendar_events',{days},()=>client.listEvents({start,end}));
    if(!Array.isArray(rows))throw Error();
    const format=value=>{
      if(!value)return 'unspecified';
      if(/^\d{4}-\d\d-\d\d$/.test(value))return value;
      if(value.endsWith('Z'))return new Date(value).toLocaleString('en-US',{timeZone:'America/Chicago'})+' CT';
      return value.replace('T',' ').replace('[America/Chicago]',' CT');
    };
    return 'Yahoo Calendar · next '+days+' days\n'+(rows.map(e=>'- '+format(e.start)+' – '+format(e.end)+' · '+e.title+(e.recurring?' (recurring)':'')).join('\n')||'No events returned.');
  }catch{return 'Yahoo Calendar unavailable. Events could not be verified.';}
}
module.exports={intent,schedule};
