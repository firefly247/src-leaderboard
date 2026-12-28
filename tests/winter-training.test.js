const test=require('node:test');
const assert=require('node:assert/strict');

test('winter training uses Korea week boundaries, authenticates ownership and ranks cumulative reports',async()=>{
  const {handleWinterTraining}=await import('../supabase/functions/club-api/winter-training.mjs');
  const me={user_id:'member-one',player_name:'가회원'};
  const writes=[];
  const rest=async(path,payload,method)=>{
    if(method==='POST'){writes.push(payload);return;}
    if(path.startsWith('club_dormant_members'))return [];
    if(path.includes('select=user_id&'))return [{user_id:me.user_id}];
    if(path.startsWith('club_winter_training_members'))return [
      {user_id:me.user_id,member_name:'가회원',goal:'주 3회 운동'},
      {user_id:'member-two',member_name:'나회원',goal:'로잉 기록 갱신'},
    ];
    return [
      {user_id:me.user_id,week_start:'2026-12-28',workouts:0},
      {user_id:me.user_id,week_start:'2027-01-04',workouts:3,strength:2,skill:0,endurance:1},
      {user_id:'member-two',week_start:'2026-12-28',workouts:3},
    ];
  };
  await assert.rejects(()=>handleWinterTraining('winterTrainingGet',{},null,rest),/회원 연결/);
  await assert.rejects(()=>handleWinterTraining('winterTrainingGet',{},me,async()=>[{}]),/활동 회원/);
  await assert.rejects(()=>handleWinterTraining('winterTrainingReport',{weekStart:'2026-12-28',workouts:3},me,rest,new Date('2026-12-27T14:59:59Z')),/주차/);
  const monday=new Date('2026-12-27T15:00:00Z');
  await assert.rejects(()=>handleWinterTraining('winterTrainingReport',{weekStart:'2026-12-28',workouts:1.5},me,rest,monday),/정수/);
  await handleWinterTraining('winterTrainingReport',{weekStart:'2026-12-28',workouts:0,user_id:'member-two'},me,rest,monday);
  assert.deepEqual(writes,[{user_id:me.user_id,week_start:'2026-12-28',workouts:0}]);
  for(const counts of [null,{strength:0,skill:1},{strength:-1,skill:0,endurance:1},{strength:0,skill:100,endurance:1}]){
    await assert.rejects(()=>handleWinterTraining('winterTrainingReport',{weekStart:'2026-12-28',counts},me,rest,monday),/0~99/);
  }
  const counts={strength:42,skill:30,endurance:29};
  const saved=await handleWinterTraining('winterTrainingReport',{weekStart:'2026-12-28',counts,workouts:0,user_id:'member-two'},me,rest,monday);
  assert.deepEqual(saved,{weekStart:'2026-12-28',workouts:101});
  assert.deepEqual(writes.at(-1),{user_id:me.user_id,week_start:'2026-12-28',workouts:101,...counts});
  const data=await handleWinterTraining('winterTrainingGet',{},me,rest,monday);
  assert.equal(data.today,'2026-12-28');
  assert.equal(data.weeks.length,9);
  assert.equal(data.weeks.at(-1).end,'2027-02-28');
  assert.deepEqual(data.leaderboard.map(row=>[row.rank,row.total,row.isMe]),[[1,3,true],[1,3,false]]);
  assert.equal(data.me.weekly['2026-12-28'],0);
  assert.deepEqual(data.me.counts,{'2027-01-04':{strength:2,skill:0,endurance:1}});
  assert.ok(data.leaderboard.every(row=>!Object.hasOwn(row,'user_id')));
});
