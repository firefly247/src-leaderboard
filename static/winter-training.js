(() => {
  'use strict';
  const root=document.getElementById('winterTraining');
  const field=name=>root.querySelector('#winter'+name);
  const goal=field('Goal'),week=field('Week'),counts=field('Counts');
  const counters=[...counts.querySelectorAll('[data-category]')];
  const inputs=[goal,week,counts,field('Refresh'),...root.querySelectorAll('form button[type="submit"]')];
  const dateLabel=iso=>iso.slice(5).replace('-','.');
  const months=['2026-12','2027-01','2027-02'];
  const weekdayNames=['일','월','화','수','목','금','토'];
  let member=null,active=false,state=null,generation=0;
  let monthIndex=0;
  let draft={};

  function showCounts(values={}){
    draft={};
    let points=0;
    for(const counter of counters){
      const key=counter.dataset.category;
      const value=values[key]??0;
      draft[key]=value;
      points+=value;
      counter.querySelector('output').value=String(value);
      counter.querySelector('[data-step="-1"]').disabled=value===0;
      counter.querySelector('[data-step="1"]').disabled=value===99;
    }
    field('DraftPoints').textContent=points+'점';
  }

  function showMonth(){
    const month=months[monthIndex];
    const date=new Date(month+'-01T00:00:00Z');
    const firstDay=(date.getUTCDay()+6)%7;
    field('Month').textContent=date.getUTCFullYear()+'년 '+(date.getUTCMonth()+1)+'월';
    field('PrevMonth').disabled=monthIndex===0;
    field('NextMonth').disabled=monthIndex===months.length-1;
    date.setUTCDate(1-firstDay);
    const days=[];
    do{
      const iso=date.toISOString().slice(0,10);
      const inMonth=iso.startsWith(month);
      const schedule=state?.weeks.find(item=>item.start<=iso&&iso<=item.end);
      const orientation=inMonth&&iso>='2026-12-22'&&iso<='2026-12-27';
      const canSelect=inMonth&&schedule&&schedule.start<=state.today;
      const day=document.createElement(canSelect?'button':'div');
      const isSelected=inMonth&&schedule?.start===week.value;
      day.className='winter-day';
      day.classList.toggle('winter-outside',!inMonth);
      day.classList.toggle('winter-selected',isSelected);
      day.classList.toggle('winter-orientation',orientation);
      const number=document.createElement('span');
      number.className='winter-day-number';
      number.textContent=date.getUTCDate();
      day.append(number);
      let description=dateLabel(iso)+' '+weekdayNames[date.getUTCDay()]+'요일';
      if(orientation)description+=' · 오리엔테이션';
      if(inMonth&&schedule){
        description+=' · '+schedule.number+'주차';
        if(iso===schedule.end){
          const workouts=state.me.weekly[schedule.start];
          const ring=document.createElement('span');
          ring.className='winter-ring';
          if(workouts!==undefined){
            ring.classList.add('winter-ring-saved');
            description+=' · '+workouts+'점';
          }else{
            description+=' · 미기록';
          }
          ring.textContent=workouts??'–';
          ring.setAttribute('aria-hidden','true');
          day.append(ring);
        }
      }
      day.title=description;
      if(canSelect){
        day.type='button';
        day.setAttribute('aria-label',description);
        day.setAttribute('aria-pressed',String(isSelected));
        const dayIndex=days.length;
        day.addEventListener('click',()=>{
          if(root.hasAttribute('aria-busy')||week.value===schedule.start)return;
          week.value=schedule.start;
          showWeek({followMonth:false});
          field('Days').children[dayIndex]?.focus();
        });
      }else if(day.childElementCount>1){
        day.lastElementChild.removeAttribute('aria-hidden');
        day.lastElementChild.setAttribute('role','img');
        day.lastElementChild.setAttribute('aria-label',description);
      }
      days.push(day);
      date.setUTCDate(date.getUTCDate()+1);
    }while(date.toISOString().startsWith(month)||date.getUTCDay()!==1);
    field('Days').replaceChildren(...days);
  }

  function message(text='',error=false,saving=false){
    field('Status').textContent='';
    field('SaveStatus').textContent='';
    const target=field(saving?'SaveStatus':'Status');
    target.textContent=text;
    target.classList.toggle('winter-error',error);
  }
  function privateView(){
    field('Guest').hidden=Boolean(member);
    field('Pending').hidden=!member||Boolean(member.playerName);
    field('Refresh').hidden=!member?.playerName;
    field('Personal').hidden=!state;
    field('CalendarHelp').hidden=!state;
  }
  function clear(){
    generation++;
    state=null;
    goal.value='';week.replaceChildren();showCounts();
    field('Rows').replaceChildren();
    field('MemberName').textContent='';
    field('Summary').textContent='누적 점수 순';
    field('WeekColumn').textContent='주차';
    field('Empty').hidden=true;
    for(const name of ['MyTotal','MyRank','MyWeeks'])field(name).textContent='—';
    monthIndex=0;
    root.removeAttribute('aria-busy');
    inputs.forEach(input=>input.disabled=false);
    message();
    privateView();
    showMonth();
  }
  function showWeek({followMonth=true}={}){
    const selected=state.weeks.find(item=>item.start===week.value);
    if(followMonth&&selected){
      monthIndex=months.indexOf(selected.end.slice(0,7));
    }
    field('WeekColumn').textContent=selected?selected.number+'주차':'주차';
    const savedCounts=state.me.counts?.[week.value];
    const oldTotal=state.me.weekly[week.value];
    const legacy=field('Legacy');
    legacy.hidden=Boolean(savedCounts)||oldTotal===undefined;
    legacy.textContent=legacy.hidden?'':'기존 합계 '+oldTotal+'점이 저장되어 있습니다. 항목별 횟수를 입력하고 저장하면 이 주차의 합계가 바뀝니다.';
    showCounts(savedCounts);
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
      const submitted=Object.keys(entry.weekly).length;
      const progressCell=cell('td','');
      const progress=document.createElement('progress');
      progress.max=state.weeks.length;
      progress.value=submitted;
      progress.setAttribute('aria-label','기록한 주차 '+submitted+' / '+progress.max);
      const fraction=document.createElement('small');
      fraction.textContent=submitted+'/'+progress.max;
      progressCell.append(progress,fraction);
      const weekly=entry.weekly[week.value];
      cell('td',weekly===undefined?'—':weekly+'점');
      cell('td',entry.total+'점').className='winter-total';
      return row;
    });
    field('Rows').replaceChildren(...rows);
    showMonth();
  }
  function render(data,{preserveGoal=false,reportDraft=null}={}){
    state=data;
    if(!preserveGoal)goal.value=data.me.goal;
    field('MemberName').textContent=data.me.name+'님';
    field('Summary').textContent='목표 등록 '+data.leaderboard.length+'명 · 누적 점수 순';
    field('Empty').hidden=data.leaderboard.length>0;
    const own=data.leaderboard.find(entry=>entry.isMe);
    field('MyTotal').textContent=(own?.total??0)+'점';
    field('MyRank').textContent=own?.rank?own.rank+'위':'—';
    field('MyWeeks').textContent=Object.keys(data.me.weekly).length+' / '+data.weeks.length+'주';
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
    if(!selected){
      const currentMonth=data.today.slice(0,7);
      monthIndex=currentMonth<months[0]?0:currentMonth>months.at(-1)?months.length-1:months.indexOf(currentMonth);
    }
    showWeek({followMonth:false});
    if(reportDraft&&selected===week.value)showCounts(reportDraft);
    privateView();
  }
  async function run(action,payload,success){
    if(!active||!member?.playerName||root.hasAttribute('aria-busy'))return;
    const request=++generation;
    const preserveGoal=state&&action!=='winterTrainingGoal'&&goal.value!==state.me.goal;
    const saving=action!=='winterTrainingGet';
    const savedCounts=state?.me.counts?.[week.value];
    const reportDraft=action!=='winterTrainingReport'&&Object.keys(draft).some(key=>draft[key]!== (savedCounts?.[key]??0))?draft:null;
    root.setAttribute('aria-busy','true');
    inputs.forEach(input=>input.disabled=true);
    message(saving?'저장하는 중…':'기록을 불러오는 중…',false,saving);
    let saved=false;
    try{
      if(saving){
        await window.ClubApi.call(action,payload);
        saved=true;
      }
      if(request!==generation)return;
      const data=await window.ClubApi.call('winterTrainingGet');
      if(request!==generation)return;
      render(data,{preserveGoal,reportDraft});
      message(success,false,saving);
    }catch(error){
      if(request===generation)message(saved?'저장했습니다. 최신 기록은 새로고침으로 확인해 주세요.':error.message,true,saving);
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
    run('winterTrainingReport',{weekStart:week.value,counts:draft},'주간 운동 횟수를 저장했습니다.');
  });
  counts.addEventListener('click',event=>{
    const button=event.target.closest('button[data-step]');
    if(!button||counts.disabled)return;
    const key=button.closest('[data-category]').dataset.category;
    const value=draft[key]+Number(button.dataset.step);
    if(value>=0&&value<=99)showCounts({...draft,[key]:value});
  });
  week.addEventListener('change',()=>showWeek());
  field('PrevMonth').addEventListener('click',()=>{monthIndex--;showMonth();});
  field('NextMonth').addEventListener('click',()=>{monthIndex++;showMonth();});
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
  showMonth();
})();
