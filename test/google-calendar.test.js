const test=require('node:test');const assert=require('node:assert/strict');const {GoogleCalendarClient}=require('../google-calendar');
test('Google Calendar client uses bearer token and returns primary calendar events read-only',async()=>{let seen;const fetchFn=async(url,opts)=>{seen={url,opts};return{ok:true,json:async()=>({items:[{id:'1',summary:'Work meeting',start:{dateTime:'2026-10-01T14:00:00-05:00'},end:{dateTime:'2026-10-01T14:30:00-05:00'}}]})}};const client=new GoogleCalendarClient({getAccessToken:async()=>'token',fetchFn});const events=await client.listUpcomingEvents({days:2});assert.equal(events[0].title,'Work meeting');assert.equal(events[0].source,'work Google Calendar');assert.match(seen.url,/calendar\/v3\/calendars\/primary\/events/);assert.equal(seen.opts.headers.Authorization,'Bearer token');});

const {executeAgentTool}=require('../agent-tools');
test('Yahoo calendar remains available when Google OAuth is disconnected',async()=>{
 const result=await executeAgentTool('get_calendar_events',{days:7},{skipPolicy:true,googleCalendarConnected:false,caldav:{isConfigured:()=>true,listUpcomingEvents:async opts=>{assert.equal(opts.days,7);return [{title:'Personal event'}];}},googleCalendar:{isConfigured:()=>true,listUpcomingEvents:async()=>{assert.fail('Disconnected Google must not be called');}}});
 assert.equal(result.ok,true);assert.equal(result.personalCalendar[0].title,'Personal event');assert.equal(result.workStatus,'not_connected');
});
test('Calendar provider failure is disclosed without discarding successful events',async()=>{
 const result=await executeAgentTool('get_calendar_events',{days:7},{skipPolicy:true,caldav:{isConfigured:()=>true,listUpcomingEvents:async()=>[{title:'Personal event'}]},googleCalendar:{isConfigured:()=>true,listUpcomingEvents:async()=>{throw Error('Not Found');}}});
 assert.equal(result.ok,true);assert.equal(result.personalStatus,'ok');assert.equal(result.workStatus,'failed');assert.equal(result.personalCalendar.length,1);
});
test('Failed personal calendar is not reported as successful empty calendar',async()=>{
 const result=await executeAgentTool('get_calendar_events',{days:7},{skipPolicy:true,caldav:{isConfigured:()=>true,listUpcomingEvents:async()=>{throw Error('Unavailable');}}});
 assert.equal(result.ok,false);assert.equal(result.personalStatus,'failed');
});

test('calendar read reports safe HTTP failure without exposing provider response',async()=>{
 const result=await executeAgentTool('get_calendar_events',{days:7},{skipPolicy:true,caldav:{isConfigured:()=>true,listUpcomingEvents:async()=>{throw Object.assign(new Error('private response'),{status:403});}}});
 assert.equal(result.ok,false);assert.equal(result.personalError,'Calendar provider returned HTTP 403.');
});
