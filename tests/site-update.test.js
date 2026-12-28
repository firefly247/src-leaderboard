const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('returning to an older page offers the new build without navigating away',async()=>{
  const version='a'.repeat(40);
  const latest='b'.repeat(40);
  let deployed=version;
  let now=120_000;
  let requests=0;
  const events={};
  const notice={hidden:true};
  const link={};
  const document={
    hidden:false,
    querySelector:()=>({content:version}),
    getElementById:id=>id==='siteUpdate'?notice:link,
    addEventListener:(type,listener)=>{events[type]=listener;},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../static/site-update.js'),'utf8'),{
    URL,document,Date:{now:()=>now},
    location:{href:'https://example.com/src-leaderboard/?other=keep#winter-training'},
    window:{addEventListener:(type,listener)=>{events[type]=listener;}},
    fetch:async url=>{
      requests++;
      assert.equal(url.pathname,'/src-leaderboard/site-version.json');
      return {ok:true,json:async()=>({version:deployed})};
    },
  });
  await events.pageshow();
  assert.equal(notice.hidden,true);
  deployed=latest;
  await events.focus();
  assert.equal(requests,1);
  now+=60_000;
  document.hidden=true;
  await events.visibilitychange();
  assert.equal(requests,1);
  document.hidden=false;
  await events.visibilitychange();
  assert.equal(requests,2);
  assert.equal(notice.hidden,false);
  assert.equal(link.href,'https://example.com/src-leaderboard/?other=keep&v='+latest+'#winter-training');
});
