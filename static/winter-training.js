(() => {
  'use strict';
  const root=document.getElementById('winterTraining');
  const field=name=>root.querySelector('#winter'+name);
  const goal=field('Goal'),counts=field('Counts');
  const counters=[...counts.querySelectorAll('[data-category]')];
  const inputs=[goal,counts,field('Refresh'),...root.querySelectorAll('form button[type="submit"]')];
  const dateLabel=iso=>iso.slice(5).replace('-','.');
  const previewWeeks=Array.from({length:9},(_,index)=>({number:index+1}));
  const ringCategories=[['strength','근력'],['skill','스킬'],['endurance','지구력']];
  const guideDateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
  let member=null,active=false,state=null,generation=0;
  let selectedWeek=null;
  let lastGuideDate='';
  let draft={};

  function openCurrentGuide(){
    const today=guideDateFormat.format(new Date());
    if(today===lastGuideDate)return;
    lastGuideDate=today;
    for(const guide of root.querySelectorAll('details[name="winter-week-guides"]')){
      guide.open=guide.dataset.start<=today&&today<=guide.dataset.end;
    }
  }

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

  function showWeeks(){
    const cells=(state?.weeks??previewWeeks).map((schedule,index)=>{
      const points=state?.me.weekly[schedule.start];
      const savedCounts=state?.me.counts?.[schedule.start];
      const upcoming=Boolean(state&&schedule.start>state.today);
      const canSelect=Boolean(state&&!upcoming);
      const cell=document.createElement(canSelect?'button':'div');
      cell.className='winter-week';
      const title=document.createElement('span');
      title.textContent=schedule.number+'주차';
      const rings=document.createElement('span');
      rings.className='winter-rings';
      rings.setAttribute('aria-hidden','true');
      for(const [category] of ringCategories){
        const ring=document.createElement('span');
        ring.className='winter-ring';
        ring.dataset.category=category;
        ring.classList.toggle('winter-ring-done',savedCounts?.[category]>0);
        rings.append(ring);
      }
      const score=document.createElement('span');
      score.className='winter-week-score';
      score.textContent=points!==undefined?points+'점':upcoming?'예정':'–';
      cell.append(title,rings,score);
      if(state){
        const dates=document.createElement('span');
        dates.className='winter-week-dates';
        dates.textContent=dateLabel(schedule.start)+'~'+dateLabel(schedule.end);
        cell.append(dates);
        if(canSelect){
          cell.type='button';
          cell.setAttribute('aria-pressed',String(selectedWeek?.start===schedule.start));
          const summary=points===undefined?'미기록':score.textContent;
          const details=savedCounts
            ? ringCategories.map(([key,label])=>label+' '+savedCounts[key]+'회').join(', ')
            : points===undefined?'':'항목별 기록 없음';
          cell.setAttribute('aria-label',[title.textContent,dates.textContent,summary,details].filter(Boolean).join(' · '));
          cell.addEventListener('click',()=>{
            if(root.hasAttribute('aria-busy')||selectedWeek?.start===schedule.start)return;
            selectedWeek=schedule;
            field('SaveStatus').textContent='';
            showWeek();
            field('Weeks').children[index].focus();
          });
        }
      }
      return cell;
    });
    field('Weeks').replaceChildren(...cells);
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
  }
  function clear(){
    generation++;
    state=null;
    goal.value='';
    selectedWeek=null;
    showCounts();
    field('Rows').replaceChildren();
    field('MemberName').textContent='';
    field('Summary').textContent='누적 점수 순';
    field('WeekColumn').textContent='주차';
    field('Empty').hidden=true;
    for(const name of ['MyTotal','MyRank','MyWeeks'])field(name).textContent='—';
    root.removeAttribute('aria-busy');
    inputs.forEach(input=>input.disabled=false);
    message();
    privateView();
    showWeeks();
  }
  function showWeek(){
    const selectedLabel=selectedWeek?selectedWeek.number+'주차':'주차';
    field('WeekColumn').textContent=selectedLabel;
    field('ReportLegend').textContent=selectedLabel+' 운동 횟수';
    const savedCounts=state.me.counts?.[selectedWeek?.start];
    const oldTotal=state.me.weekly[selectedWeek?.start];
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
      const weekly=entry.weekly[selectedWeek?.start];
      cell('td',weekly===undefined?'—':weekly+'점');
      cell('td',entry.total+'점').className='winter-total';
      return row;
    });
    field('Rows').replaceChildren(...rows);
    showWeeks();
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
    const previousWeek=selectedWeek?.start;
    const available=data.weeks.filter(item=>item.start<=data.today);
    selectedWeek=available.find(item=>item.start===previousWeek)??available.at(-1)??null;
    field('ReportForm').hidden=!data.me.goal||!selectedWeek;
    field('GoalHint').hidden=Boolean(data.me.goal);
    field('OrientationHint').hidden=available.length>0;
    showWeek();
    if(reportDraft&&previousWeek===selectedWeek?.start)showCounts(reportDraft);
    privateView();
  }
  async function run(action,payload,success){
    if(!active||!member?.playerName||root.hasAttribute('aria-busy'))return;
    const request=++generation;
    const preserveGoal=state&&action!=='winterTrainingGoal'&&goal.value!==state.me.goal;
    const saving=action!=='winterTrainingGet';
    const savedCounts=state?.me.counts?.[selectedWeek?.start];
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
    if(!selectedWeek)return;
    run('winterTrainingReport',{weekStart:selectedWeek.start,counts:draft},'주간 운동 횟수를 저장했습니다.');
  });
  counts.addEventListener('click',event=>{
    const button=event.target.closest('button[data-step]');
    if(!button||counts.disabled)return;
    const key=button.closest('[data-category]').dataset.category;
    const value=draft[key]+Number(button.dataset.step);
    if(value>=0&&value<=99)showCounts({...draft,[key]:value});
  });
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
    if(active){
      openCurrentGuide();
      run('winterTrainingGet');
    }
  }};
  showWeeks();
})();
