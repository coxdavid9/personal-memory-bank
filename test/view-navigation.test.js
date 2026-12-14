const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8');
const html=read('index.html');
test('navigation stays outside the scrollable region',()=>{
 assert.match(html,/<\/header>\s*<nav class="view-tabs"[\s\S]*?<\/nav>\s*<main id="contentScroller">/);
});
test('Today opens at the top, Chat jumps to newest even after scrolling up',()=>{
 const elements={contentScroller:{scrollTop:350,get scrollHeight(){return elements.todayView.hidden?9000:1500}},
  todayView:{hidden:true},chatView:{style:{}},todayTab:{setAttribute(){}},chatTab:{setAttribute(){}}};
 const ctx={loadAttention(){},document:{getElementById:id=>elements[id]},attentionLoaded:true,lastTodayCheck:Date.now()};
 vm.runInNewContext(html.slice(html.indexOf('function showJarvisView'),html.indexOf('function findAttention')),ctx);
 ctx.showJarvisView('today');
 assert.equal(elements.contentScroller.scrollTop,0);
 elements.contentScroller.scrollTop=200;
 ctx.showJarvisView('chat');
 assert.equal(elements.contentScroller.scrollTop,9000);
 elements.contentScroller.scrollTop=200;
 ctx.showJarvisView('chat');
 assert.equal(elements.contentScroller.scrollTop,9000);
});
test('both send paths enter chat after input validation and before rendering',()=>{
 for(const code of [html.slice(html.indexOf('async function send()')),read('excel-ui.js').split('function sendWithFiles()')[1]]){
   assert.match(code,/if\(!text&&!image.*?return;.*?showJarvisView\('chat'\);sendInFlight=true;.*?renderMessages\(true\)/);
 }
});
