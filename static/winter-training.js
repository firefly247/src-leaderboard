(() => {
  'use strict';
  const root=document.getElementById('winterTraining');
  const field=name=>root.querySelector('#winter'+name);
  const goal=field('Goal'),week=field('Week'),count=field('Count'),status=field('Status');
  const inputs=[goal,week,count,field('Refresh'),...root.querySelectorAll('form button')];
  const dateLabel=iso=>iso.slice(5).replace('-','.');
  let member=null,active=false,state=null,generation=0;

  function message(text='',error=false){
    status.textContent=text;
    status.classList.toggle('winter-error',error);
  }
  function privateView(){
    field('Guest').hidden=Boolean(member);
    field('Pending').hidden=!member||Boolean(member.playerName);
    field('Refresh').hidden=!member?.playerName;
    field('Personal').hidden=!state;
    field('Results').hidden=!state;
  }
  function clear(){
    generation++;
    state=null;
    goal.value='';week.replaceChildren();count.value='';
    field('Rows').replaceChildren();
    field('MemberName').textContent='';
    field('Summary').textContent='누적 운동 횟수 순';
    field('WeekColumn').textContent='선택 주차';
    root.removeAttribute('aria-busy');
    inputs.forEach(input=>input.disabled=false);
    message();
    privateView();
  }
  function showWeek(){
    const selected=state.weeks.find(item=>item.start===week.value);
    field('WeekColumn').textContent=selected?selected.number+'주차':'선택 주차';
    count.value=state.me.weekly[week.value]??'';
    const rows=state.leaderboard.map(entry=>{
      const row=document.createElement('tr');
      if(entry.isMe)row.className='winter-me';
      const cell=(tag,text)=>{
        const node=document.createElement(tag);
        node.textContent=text;
        row.append(node);
        return node;
      };
      cell('td',entry.rank??'—').className='winter-rank';
      const name=cell('th',entry.name);
      name.scope='row';
      const target=document.createElement('small');
      target.textContent=entry.goal;
      name.append(target);
      const weekly=entry.weekly[week.value];
      cell('td',weekly===undefined?'—':weekly+'회');
      cell('td',entry.total+'회').className='winter-total';
      return row;
    });
    field('Rows').replaceChildren(...rows);
  }
  function render(data,{preserveGoal=false,reportDraft=null}={}){
    state=data;
    if(!preserveGoal)goal.value=data.me.goal;
    field('MemberName').textContent=data.me.name+'님';
    field('Summary').textContent='목표 등록 '+data.leaderboard.length+'명 · 누적 운동 횟수 순';
    field('Empty').hidden=data.leaderboard.length>0;
    const selected=week.value;
    const available=data.weeks.filter(item=>item.start<=data.today);
    week.replaceChildren(...available.map(item=>{
      const option=document.createElement('option');
      option.value=item.start;
      option.textContent=item.number+'주차 · '+dateLabel(item.start)+'~'+dateLabel(item.end);
      return option;
    }));
    week.value=available.some(item=>item.start===selected)?selected:available.at(-1)?.start||'';
    field('ReportForm').hidden=!data.me.goal||!available.length;
    field('GoalHint').hidden=Boolean(data.me.goal);
    field('OrientationHint').hidden=available.length>0;
    showWeek();
    if(reportDraft!==null&&selected===week.value)count.value=reportDraft;
    privateView();
  }
  async function run(action,payload,success){
    if(!active||!member?.playerName||root.hasAttribute('aria-busy'))return;
    const request=++generation;
    const preserveGoal=state&&action!=='winterTrainingGoal'&&goal.value!==state.me.goal;
    const reportDraft=state&&week.value&&action!=='winterTrainingReport'&&(state.me.weekly[week.value]??'').toString()!==count.value?count.value:null;
    root.setAttribute('aria-busy','true');
    inputs.forEach(input=>input.disabled=true);
    message(success?'저장하는 중…':'기록을 불러오는 중…');
    let saved=false;
    try{
      if(action!=='winterTrainingGet'){
        await window.ClubApi.call(action,payload);
        saved=true;
      }
      if(request!==generation)return;
      const data=await window.ClubApi.call('winterTrainingGet');
      if(request!==generation)return;
      render(data,{preserveGoal,reportDraft});
      message(success);
    }catch(error){
      if(request===generation)message(saved?'저장했습니다. 최신 기록은 새로고침으로 확인해 주세요.':error.message,true);
    }finally{
      if(request===generation){
        root.removeAttribute('aria-busy');
        inputs.forEach(input=>input.disabled=false);
      }
    }
  }
  field('GoalForm').addEventListener('submit',event=>{
    event.preventDefault();
    run('winterTrainingGoal',{goal:goal.value},'개인 목표를 저장했습니다.');
  });
  field('ReportForm').addEventListener('submit',event=>{
    event.preventDefault();
    run('winterTrainingReport',{weekStart:week.value,workouts:count.valueAsNumber},'주간 운동 횟수를 저장했습니다.');
  });
  week.addEventListener('change',showWeek);
  field('Refresh').addEventListener('click',()=>run('winterTrainingGet'));
  document.addEventListener('club-auth-changed',event=>{
    const next=event.detail.member;
    if(next?.userId===member?.userId&&next?.playerName===member?.playerName)return;
    member=next;
    clear();
    if(active)run('winterTrainingGet');
  });
  window.ClubWinterTraining={route(tab){
    const next=tab==='winter-training';
    if(next===active)return;
    active=next;
    clear();
    if(active)run('winterTrainingGet');
  }};
})();
