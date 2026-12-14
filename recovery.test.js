const test=require('node:test'),assert=require('node:assert/strict');
const {recoveryCrypto,portableFile}=require('./public/recovery');
test('portable backup keeps data private and fails closed with wrong passphrase',async()=>{
 const data='private 🏡 records '.repeat(1000),password='synthetic check only';
 const record=await recoveryCrypto(password,data,true);
 assert.equal(await recoveryCrypto(password,record,false),data);
 await assert.rejects(recoveryCrypto('wrong',record,false));
 const html=portableFile(record);
 assert(!html.includes(password)&&!html.includes('private 🏡'));
 const script=html.split('<script>')[1].split('</script>')[0];
 new Function(script);
 assert(!script.includes('fetch('));
});
