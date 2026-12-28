const firstWeek = '2026-12-28';
const weeks = Array.from({length:9}, (_, index) => {
  const monday = new Date(firstWeek+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()+index*7);
  const start = monday.toISOString().slice(0,10);
  monday.setUTCDate(monday.getUTCDate()+6);
  return {number:index+1,start,end:monday.toISOString().slice(0,10)};
});
const dateFormat = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const categories = ['strength','skill','endurance'];
const validCount = count => Number.isInteger(count) && count >= 0 && count <= 99;
export const WINTER_ACTIONS = new Set(['winterTrainingGet','winterTrainingGoal','winterTrainingReport']);

async function allRows(rest,table,query) {
  const rows=[];
  for(let offset=0;;offset+=500){
    const page=await rest(table+'?'+query+'&limit=500&offset='+offset,undefined,'GET');
    rows.push(...page);
    if(page.length<500)return rows;
  }
}

export async function handleWinterTraining(action,payload,member,rest,now=new Date()) {
  if(!member?.player_name)throw new Error('회원 연결을 완료한 뒤 동계훈련에 참여할 수 있습니다.');
  const nameFilter=new URLSearchParams({select:'member_name',member_name:'eq.'+member.player_name});
  const dormant=await rest('club_dormant_members?'+nameFilter,undefined,'GET');
  if(dormant.length)throw new Error('활동 회원만 동계훈련에 참여할 수 있습니다.');
  const today=dateFormat.format(now);
  const members='club_winter_training_members', reports='club_winter_training_reports';
  const merge={Prefer:'resolution=merge-duplicates'};
  if(action==='winterTrainingGoal'){
    const goal=typeof payload.goal==='string'?payload.goal.trim():'';
    if(!goal||goal.length>300||goal.includes('\0'))throw new Error('개인 목표를 1~300자로 입력해 주세요.');
    await rest(members,{user_id:member.user_id,member_name:member.player_name,goal},'POST',merge);
    return {goal};
  }
  if(action==='winterTrainingReport'){
    const {weekStart,counts}=payload;
    if(!weeks.some(week=>week.start===weekStart)||weekStart>today)throw new Error('기록할 수 있는 훈련 주차를 선택해 주세요.');
    const entry={user_id:member.user_id,week_start:weekStart};
    if(counts===undefined){
      if(!validCount(payload.workouts))throw new Error('운동 횟수는 0~99 사이의 정수로 입력해 주세요.');
      entry.workouts=payload.workouts;
    }else{
      if(!counts||!categories.every(key=>validCount(counts[key])))throw new Error('근력·스킬·지구력 횟수는 각각 0~99 사이의 정수로 입력해 주세요.');
      entry.workouts=0;
      for(const key of categories){
        entry[key]=counts[key];
        entry.workouts+=counts[key];
      }
    }
    const own=await rest(members+'?select=user_id&user_id=eq.'+encodeURIComponent(member.user_id),undefined,'GET');
    if(!own.length)throw new Error('개인 목표를 먼저 저장해 주세요.');
    await rest(reports,entry,'POST',merge);
    return {weekStart,workouts:entry.workouts};
  }

  const [participants,records]=await Promise.all([
    allRows(rest,members,'select=user_id,member_name,goal&order=user_id'),
    allRows(rest,reports,'select=user_id,week_start,workouts,strength,skill,endurance&order=user_id,week_start'),
  ]);
  const weeklyByUser=new Map();
  const myCounts={};
  for(const record of records){
    if(!weeklyByUser.has(record.user_id))weeklyByUser.set(record.user_id,{});
    weeklyByUser.get(record.user_id)[record.week_start]=record.workouts;
    if(record.user_id===member.user_id&&Number.isInteger(record.strength)){
      const {strength,skill,endurance}=record;
      myCounts[record.week_start]={strength,skill,endurance};
    }
  }
  const leaderboard=participants.map(row=>{
    const weekly=weeklyByUser.get(row.user_id)||{};
    return {name:row.member_name,goal:row.goal,weekly,total:Object.values(weekly).reduce((total,count)=>total+count,0),isMe:row.user_id===member.user_id};
  }).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'ko'));
  let rank=0,previous=-1;
  leaderboard.forEach((row,index)=>{
    if(row.total!==previous){rank=index+1;previous=row.total;}
    row.rank=row.total>0?rank:null;
  });
  const me=leaderboard.find(row=>row.isMe);
  return {weeks,today,leaderboard,me:{name:member.player_name,goal:me?.goal||'',weekly:me?.weekly||{},counts:myCounts}};
}
