"use strict";


const GITHUB_COMMIT_URL = "https://api.github.com/repos/firefly247/src-leaderboard/commits/main";
const state = { events: [], records: [], dormantMembers: new Set(), competitions: [], competitionEvents: [], competitionDivisions: [], competitionRecords: [], competitionDates: [], competitionLineups: new Map(), rankings: {}, members: [], competitionMembers: [], competitionSummaryType: "water", recentErgoThreeYearsOnly: true, excludeIndoorMedals: true, clubMedals: {gold:0,silver:0,bronze:0}, athleteSelectedName: "", athleteCompareName: "", athleteView: "card", pendingDeleteIds: new Set(), adminUserId: "", operatorUserId: "", memberUserId: "", refreshing: false, refreshedAt: 0 };
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const eventNameCompare = (a,b) => { const an=String(a.event_name||a),bn=String(b.event_name||b),am=an.match(/^\s*(\d+(?:\.\d+)?)/),bm=bn.match(/^\s*(\d+(?:\.\d+)?)/);return am&&bm&&Number(am[1])!==Number(bm[1])?Number(am[1])-Number(bm[1]):an.localeCompare(bn,"ko"); };

function csv(text) { const a=[],r=[];let f="",q=false;for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'&&text[i+1]==='"'){f+='"';i++;}else if(c==='"')q=false;else f+=c;}else if(c==='"')q=true;else if(c===","){r.push(f);f="";}else if(c==="\n"){r.push(f.replace(/\r$/, ""));if(r.some(Boolean))a.push(r.splice(0));f="";}else f+=c;}r.push(f.replace(/\r$/, ""));if(r.some(Boolean))a.push(r);return a; }
function csvObjects(text) { const rows=csv(text);return rows.length?rows.slice(1).map(r=>Object.fromEntries(rows[0].map((h,i)=>[h.trim(),r[i]||""]))):[]; }
function ms(value) { const t=String(value||"").trim().replace(/\s/g,"").replace(",",".");if(!t)return 0;if(/^\d+(\.\d+)?$/.test(t))return Math.round(Number(t)*1000);const m=t.match(/^(?:(\d+):)?(\d{1,2})(?:\.(\d{1,3}))?$/);return !m||m[1]&&Number(m[2])>=60?0:(Number(m[1]||0)*60+Number(m[2]))*1000+Number((m[3]||"0").padEnd(3,"0").slice(0,3)); }
function time(value) { const s=Math.floor(value/1000),m=Math.floor(s/60),sec=s%60,t=Math.floor(value%1000/100);return `${m}:${String(sec).padStart(2,"0")}.${t}`; }
function record(row) { const timeMs=Number(row.time_ms)||ms(row.time_display);return {...row,memberName:(row.member_name||"").trim(),eventId:row.event_id,eventName:row.event_name,timeMs,timeDisplay:timeMs?time(timeMs):row.time_display}; }
function competitionRecord(row) { const competitionType=["water","indoor","beach"].includes(row.competition_type)?row.competition_type:"water",isCox=["1","true","yes"].includes(String(row.is_cox||"").toLowerCase());return {...row,memberName:(row.member_name||"").trim(),competitionId:row.competition_id,competitionName:row.competition_name,competitionEventId:row.competition_event_id,competitionEventName:row.competition_event_name,competitionDivisionId:row.competition_division_id,competitionDivisionName:row.competition_division_name,competitionType,isCox,lineupGroupId:row.lineup_group_id||"",year:Number(row.year),gold:Number(row.gold)||0,silver:Number(row.silver)||0,bronze:Number(row.bronze)||0}; }
function competitionTypeLabel(type) { return type==="indoor"?"실내":type==="beach"?"비치":"수상"; }
function formatRequestTime(value) { const date=new Date(value);if(Number.isNaN(date.getTime()))return String(value||"").replace("T"," ").replace(/\.\d+(?:Z)?$/,"Z").replace(/Z$/,"").slice(0,19);const kst=new Date(date.getTime()+9*60*60*1000),pad=n=>String(n).padStart(2,"0");return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth()+1)}-${pad(kst.getUTCDate())} ${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}:${pad(kst.getUTCSeconds())}`; }
function catalogCompetitionType(id) { const value=String(id||"");return value.includes("-indoor-")?"indoor":value.includes("-beach-")?"beach":"water"; }
function competitionDivisionType(division) { const id=division.competition_division_id,record=state.competitionRecords.find(r=>r.competitionDivisionId===id);return record?.competitionType||catalogCompetitionType(id); }
function medalCount(r) { return r.gold+r.silver+r.bronze; }
function medalText(r) { const parts=[];if(r.gold)parts.push(`금 ${r.gold}`);if(r.silver)parts.push(`은 ${r.silver}`);if(r.bronze)parts.push(`동 ${r.bronze}`);return parts.join(" · ")||"참가"; }
function medalIcons(rows) { if(!rows.length)return '<span class="matrix-empty">-</span>';const icons=[["🥇","gold","금"],["🥈","silver","은"],["🥉","bronze","동"]].filter(([,color])=>rows.some(r=>r[color]>0)).map(([icon,,label])=>`<span class="result-icon" title="${label}메달">${icon}</span>`).join("");return icons||'<span class="result-icon participation" title="참가">👥</span>'; }
function medalResult(r) { return r.gold?"gold":r.silver?"silver":r.bronze?"bronze":"participation"; }
function divisionHeading(division) { const name=String(division.competition_division_name||"").trim(),match=name.match(/^(남자|여자|혼성)\s*(.*)$/);return match?{group:match[1],label:match[2]||"일반부"}:{group:"기타",label:name}; }
function competitionLineupKey(r) { return r.lineupGroupId||[r.year,r.competitionId,r.competitionEventId,r.competitionDivisionId,medalResult(r),r.note||""].join("\0"); }
function participantLineups(rows) { const groups=new Map();rows.forEach((r,index)=>{const key=competitionLineupKey(r);if(!groups.has(key))groups.set(key,{key,rows:[],order:index});groups.get(key).rows.push(r);});return [...groups.values()].sort((a,b)=>a.order-b.order); }
function participantNameLines(names,size=4) { if(!names.length)return "-";const lines=[];for(let i=0;i<names.length;i+=size)lines.push(`<span class="crew-line">${names.slice(i,i+size).map(esc).join(", ")}</span>`);return lines.join(""); }
function applyDormantMemberVisibility() {
  closeCompetitionMemberMenu();
  document.querySelectorAll(".member-name-autocomplete").forEach(input=>{if(input.id!=="birthYearSearch"&&isDormantMember(input.value)){input.value="";updateCompetitionMemberStatus(input);input.dispatchEvent(new Event("input",{bubbles:true}));}});
  const dialog=$("#memberDialog");if(dialog?.open)dialog.close();
  document.dispatchEvent(new Event("member-visibility-changed"));
}
function isDormantMember(name) { return state.dormantMembers.has(String(name||"")); }
function includedErgoRecords() { const currentYear=new Date().getFullYear();return state.records.filter(r=>{if(isDormantMember(r.memberName))return false;const year=Number(String(r.competition_date||"").slice(0,4));return !state.recentErgoThreeYearsOnly||year>=currentYear-2&&year<=currentYear;}); }

function build() {
  const histories=new Map(),best=new Map();
  includedErgoRecords().forEach(r=>{if(!histories.has(r.memberName))histories.set(r.memberName,[]);histories.get(r.memberName).push(r);const key=r.memberName+"\0"+r.eventId;if(!best.get(key)||r.timeMs<best.get(key).timeMs)best.set(key,r);});
  state.rankings={};state.events.forEach(e=>{const rows=[...best.values()].filter(r=>r.eventId===e.event_id).sort((a,b)=>a.timeMs-b.timeMs||a.memberName.localeCompare(b.memberName,"ko"));let previous,rank;rows.forEach((r,i)=>{r.rank=r.timeMs===previous?rank:i+1;previous=r.timeMs;rank=r.rank;});state.rankings[e.event_id]=rows;});
  const allNames=new Set([...histories.keys(),...state.competitionRecords.map(r=>r.memberName)]);
  state.members=[...allNames].filter(name=>!isDormantMember(name)).sort((a,b)=>a.localeCompare(b,"ko")).map(memberName=>({memberName,recordCount:(histories.get(memberName)||[]).length,pb:Object.fromEntries(state.events.map(e=>[e.event_id,best.get(memberName+"\0"+e.event_id)||null]))}));
  const competitionMap=new Map(),attendanceKeys=new Set(),coxKeys=new Set(),clubMedalKeys=new Set();
  state.competitionRecords.forEach(r=>{if(!competitionMap.has(r.memberName))competitionMap.set(r.memberName,{memberName:r.memberName,attendance:0,coxCount:0,gold:0,silver:0,bronze:0,medalKeys:new Set()});const m=competitionMap.get(r.memberName),competitionNameKey=String(r.competitionName||"").trim().replace(/\s+/g," ").toLocaleLowerCase("ko"),attendanceKey=r.memberName+"\0"+r.year+"\0"+competitionNameKey+"\0"+r.competitionType,boatKey=r.year+"\0"+r.competitionId+"\0"+r.competitionType+"\0"+r.competitionEventId+"\0"+r.competitionDivisionId+"\0"+(r.note||"");if(!attendanceKeys.has(attendanceKey)){attendanceKeys.add(attendanceKey);m.attendance++;}const coxKey=r.memberName+"\0"+boatKey;if(r.isCox&&!coxKeys.has(coxKey)){coxKeys.add(coxKey);m.coxCount++;}if(r.competitionType==="indoor"&&state.excludeIndoorMedals)return;["gold","silver","bronze"].forEach(color=>{if(r[color]<=0)return;const memberKey=r.memberName+"\0"+boatKey+"\0"+color;if(!m.medalKeys.has(memberKey)){m.medalKeys.add(memberKey);m[color]++;}clubMedalKeys.add(boatKey+"\0"+color);});});
  state.competitionMembers=[...competitionMap.values()].filter(member=>!isDormantMember(member.memberName)).map(({medalKeys,...member})=>member);
  state.clubMedals={gold:0,silver:0,bronze:0};clubMedalKeys.forEach(key=>{const color=key.split("\0").pop();state.clubMedals[color]++;});
}

let proofPhotoSequence=0;
function resetProofPhoto(){
  const dialog=$('#photoDialog');if(dialog.open)return;
  proofPhotoSequence++;
  const image=$('#proofPhotoImage');image.hidden=true;image.onload=image.onerror=null;image.removeAttribute('src');
  $('#proofPhotoStatus').hidden=true;dialog.removeAttribute('aria-busy');
}
function openProofPhoto(url){
  const dialog=$('#photoDialog'),status=$('#proofPhotoStatus'),image=document.createElement('img'),sequence=++proofPhotoSequence;
  image.id='proofPhotoImage';image.alt='기록 증빙사진';image.hidden=true;image.decoding='async';
  // A fresh element prevents the previous image bitmap from remaining visible while loading.
  $('#proofPhotoImage').replaceWith(image);
  status.hidden=false;status.textContent='사진을 불러오는 중입니다.';dialog.setAttribute('aria-busy','true');
  const current=()=>sequence===proofPhotoSequence&&dialog.open&&$('#proofPhotoImage')===image;
  image.onload=async()=>{try{await image.decode?.();}catch{}if(!current())return;image.hidden=false;status.hidden=true;dialog.removeAttribute('aria-busy');};
  image.onerror=()=>{if(!current())return;status.hidden=false;status.textContent='사진을 불러오지 못했습니다. 잠시 후 다시 눌러 주세요.';dialog.removeAttribute('aria-busy');};
  image.src=url;if(!dialog.open)dialog.showModal();
}
function recordTime(r) { return r.proof_photo_url?`<button class="photo-link" type="button" data-photo-url="${esc(r.proof_photo_url)}">${esc(r.timeDisplay)}</button>`:esc(r.timeDisplay); }
function deleteControl(r) { return state.pendingDeleteIds.has(r.record_id)?'<button class="pending-delete-button" type="button" disabled>pending</button>':`<button class="delete-request-button" data-record-id="${esc(r.record_id)}">삭제요청</button>`; }
function eventSection(e) { const rows=state.rankings[e.event_id]||[],podium=[2,1,3].map(n=>{const r=rows[n-1],name=r?r.memberName:"기록 없음",competition=r?r.competition:"기록을 기다리고 있습니다.";return `<article class="podium-card podium-${n}"><div class="medal">${n}</div><h3 title="${esc(name)}">${esc(name)}</h3><div class="record-time">${r?recordTime(r):"-"}</div><p>${esc(competition)}</p><small>${esc(r?r.competition_date:"")}</small></article>`;}).join("");const body=rows.map(r=>`<tr><td><span class="rank-badge">${r.rank}</span></td><td class="member-name">${esc(r.memberName)}</td><td class="time-cell">${recordTime(r)}</td></tr>`).join("")||'<tr><td colspan="3" class="empty-cell">등록된 기록이 없습니다.</td></tr>';return `<section class="event-section"><h2 class="event-title">${esc(e.event_name)}</h2><section class="podium-section"><div class="section-heading event-heading"><p class="eyebrow">TOP 3</p></div><div class="podium-grid">${podium}</div></section><section class="panel"><div class="section-heading table-heading"><p class="eyebrow">RANKING</p></div><div class="table-wrap ranking-scroll"><table id="ranking-${esc(e.event_id)}" class="ranking-table"><thead><tr><th>순위</th><th>이름</th><th>PB</th></tr></thead><tbody>${body}</tbody></table></div></section></section>`; }
function renderErgo() {
  const records=includedErgoRecords(),members=new Set(records.map(r=>r.memberName)).size,events=new Set(records.map(r=>r.eventId)).size;$("#ergoRecordTotal").innerHTML=`<div><span>총 기록</span><strong>${records.length}</strong></div><div><span>회원</span><strong>${members}</strong></div><div><span>종목</span><strong>${events}</strong></div>`;
  $("#topChampions").innerHTML=state.events.map(e=>{const r=(state.rankings[e.event_id]||[])[0];return `<article class="top-champion-card"><span>${esc(e.event_name)} TOP 1</span><strong>${esc(r?r.memberName:"-")}</strong><small>${esc(r?r.timeDisplay:"-")}</small></article>`;}).join("");
  $("#eventSections").innerHTML=state.events.map(eventSection).join("");
  $("#memberTable thead").innerHTML=`<tr><th>#</th><th>이름</th>${state.events.map(e=>`<th>${esc(e.event_name)}</th>`).join("")}<th>등록 기록</th></tr>`;
  $("#memberTable tbody").innerHTML=state.members.map((m,i)=>`<tr><td>${i+1}</td><td class="member-name"><button class="member-name-button" type="button" data-member-index="${i}">${esc(m.memberName)}</button></td>${state.events.map(e=>`<td>${esc(m.pb[e.event_id]?m.pb[e.event_id].timeDisplay:"-")}</td>`).join("")}<td>${m.recordCount}</td></tr>`).join("")||`<tr><td colspan="${state.events.length+3}" class="empty-cell">등록된 회원이 없습니다.</td></tr>`;
}
function topFiveRows(rows,type) { return rows.slice(0,5).map((m,i)=>`<article class="top-five-row"><span class="top-five-rank">${i+1}</span><strong>${esc(m.memberName)}</strong>${type==="attendance"?`<span><b>${m.attendance}</b>회 출전</span>`:`<span class="medal-score"><i class="gold">${m.gold}</i><i class="silver">${m.silver}</i><i class="bronze">${m.bronze}</i><small>총 ${m.gold+m.silver+m.bronze}</small></span>`}</article>`).join("")||'<p class="empty-cell">등록된 대회 기록이 없습니다.</p>'; }
function renderCompetition() {
  const total=state.clubMedals;
  $("#clubMedalTotal").innerHTML=`<div class="total-medals"><span>총 메달</span><strong>${total.gold+total.silver+total.bronze}</strong></div><div class="medal-total gold"><span>금</span><strong>${total.gold}</strong></div><div class="medal-total silver"><span>은</span><strong>${total.silver}</strong></div><div class="medal-total bronze"><span>동</span><strong>${total.bronze}</strong></div>`;
  const attendance=[...state.competitionMembers].sort((a,b)=>b.attendance-a.attendance||b.gold-a.gold||b.silver-a.silver||b.bronze-a.bronze||a.memberName.localeCompare(b.memberName,"ko"));
  const medals=[...state.competitionMembers].filter(m=>m.gold+m.silver+m.bronze>0).sort((a,b)=>b.gold-a.gold||b.silver-a.silver||b.bronze-a.bronze||b.attendance-a.attendance||a.memberName.localeCompare(b.memberName,"ko"));
  $("#attendanceTop5").innerHTML=topFiveRows(attendance,"attendance");$("#medalTop5").innerHTML=topFiveRows(medals,"medals");
  const years=[...new Set(state.competitionRecords.map(r=>r.year))].sort((a,b)=>b-a),current=$("#competitionYearFilter").value;$("#competitionYearFilter").innerHTML='<option value="">전체 연도</option>'+years.map(y=>`<option value="${y}" ${String(y)===current?"selected":""}>${y}년</option>`).join("");renderCompetitionTables();
}
function divisionLabelHtml(label) { const text=String(label),parts=text.match(/^(\d+(?:세)?)(.+)$/);return parts?`<span class="division-heading-line">${esc(parts[1])}</span><span class="division-heading-line">${esc(parts[2])}</span>`:esc(text); }
function competitionDateFor(year,id) { return state.competitionDates.find(row=>Number(row.year)===Number(year)&&row.competition_id===id)?.competition_date||""; }
function competitionNameHtml(name) { const text=String(name),index=text.indexOf("(");return index>0?`<span class="competition-name-line">${esc(text.slice(0,index).trim())}</span><span class="competition-name-line">${esc(text.slice(index))}</span>`:esc(text); }
function compareCompetitions(a,b) { return b.year-a.year||competitionDateFor(b.year,b.id).localeCompare(competitionDateFor(a.year,a.id))||a.name.localeCompare(b.name,"ko")||a.id.localeCompare(b.id,"ko"); }
function yearCompetitionSummary(rows) { const counts={gold:0,silver:0,bronze:0},medals=new Set();rows.forEach(r=>{const boatKey=[r.year,r.competitionId,r.competitionType,r.competitionEventId,r.competitionDivisionId,r.note||""].join("\0");Object.keys(counts).forEach(color=>{const key=boatKey+"\0"+color;if(r[color]>0&&!medals.has(key)){medals.add(key);counts[color]++;}});});return `참가 ${new Set(rows.map(r=>r.competitionId)).size}<br>금${counts.gold}<br>은${counts.silver}<br>동${counts.bronze}`; }
function renderCompetitionTables() {
  const year=Number($("#competitionYearFilter").value)||0,query=$("#competitionParticipantSearch").value.trim().toLocaleLowerCase("ko"),baseRows=state.competitionRecords.filter(r=>(!year||r.year===year)&&r.competitionType===state.competitionSummaryType),matchingLineups=query?new Set(baseRows.filter(r=>!isDormantMember(r.memberName)&&memberNameMatches(r.memberName,query)).map(competitionLineupKey)):null,rows=query?baseRows.filter(r=>matchingLineups.has(competitionLineupKey(r))):baseRows,summary=new Map();
  const indoor=state.competitionSummaryType==="indoor",rawDivisions=state.competitionDivisions.filter(d=>competitionDivisionType(d)===state.competitionSummaryType),groupedDivisions=new Map();rawDivisions.forEach(division=>{const heading=divisionHeading(division);if(!groupedDivisions.has(heading.group))groupedDivisions.set(heading.group,[]);groupedDivisions.get(heading.group).push({...division,shortName:heading.label});});const groupOrder=["남자","여자","혼성","기타"],divisionGroups=[...groupedDivisions].map(([name,groupDivisions])=>({name,divisions:groupDivisions.sort((a,b)=>a.shortName.includes("일반부")-b.shortName.includes("일반부"))})).sort((a,b)=>groupOrder.indexOf(a.name)-groupOrder.indexOf(b.name)),divisions=divisionGroups.flatMap(group=>group.divisions),table=$(".medal-matrix");state.competitionLineups=new Map();table.style.setProperty("--division-count",divisions.length);table.classList.toggle("is-indoor",indoor);
  $("#competitionSummaryColumns").innerHTML=`<col class="matrix-year-col"><col class="matrix-month-col"><col class="matrix-competition-col">${indoor?"":'<col class="matrix-event-col">'}${divisions.map(()=>'<col class="matrix-division-col">').join("")}`;$("#competitionSummaryHead").innerHTML=`<tr><th rowspan="2">연도</th><th rowspan="2">월</th><th rowspan="2">대회</th>${indoor?"":'<th rowspan="2">종목</th>'}${divisionGroups.map(group=>`<th class="matrix-division-group" colspan="${group.divisions.length}">${esc(group.name)}</th>`).join("")}</tr><tr>${divisionGroups.flatMap(group=>group.divisions).map(d=>`<th aria-label="${esc(d.shortName)}">${divisionLabelHtml(d.shortName)}</th>`).join("")}</tr>`;
  rows.forEach(r=>{const key=r.year+"\0"+r.competitionId+"\0"+r.competitionType+(indoor?"":"\0"+r.competitionEventId);if(!summary.has(key))summary.set(key,{year:r.year,id:r.competitionId,name:r.competitionName,type:r.competitionType,eventName:r.competitionEventName,divisions:new Map()});const divisionRows=summary.get(key).divisions;if(!divisionRows.has(r.competitionDivisionId))divisionRows.set(r.competitionDivisionId,[]);divisionRows.get(r.competitionDivisionId).push(r);});
  const summaryRows=[...summary.values()].sort((a,b)=>compareCompetitions(a,b)||a.eventName.localeCompare(b.eventName,"ko"));
  const yearRowCounts=summaryRows.reduce((counts,row)=>(counts.set(row.year,(counts.get(row.year)||0)+1),counts),new Map());
  const competitionRowCounts=summaryRows.reduce((counts,row)=>{const key=row.year+"\0"+row.id;counts.set(key,(counts.get(key)||0)+1);return counts;},new Map());let renderedYear,renderedCompetition;
  $("#competitionSummaryBody").innerHTML=summaryRows.map(s=>{
    const competitionKey=s.year+"\0"+s.id,yearCell=s.year!==renderedYear?`<td class="matrix-year" rowspan="${yearRowCounts.get(s.year)}">${s.year}<small class="matrix-year-summary">${yearCompetitionSummary(rows.filter(r=>r.year===s.year))}</small></td>`:"";
    let monthCell="",competitionCell="";
    if(competitionKey!==renderedCompetition){
      const participantKey=`competition-${state.competitionLineups.size+1}`,competitionRows=baseRows.filter(r=>r.year===s.year&&r.competitionId===s.id),date=competitionDateFor(s.year,s.id),rowspan=competitionRowCounts.get(competitionKey);
      state.competitionLineups.set(participantKey,competitionRows);
      monthCell=`<td class="matrix-month" rowspan="${rowspan}">${date?Number(date.slice(5,7)):""}</td>`;
      competitionCell=`<td class="member-name matrix-competition" rowspan="${rowspan}"><button class="competition-name-button" type="button" data-competition-participants="${participantKey}" title="참가자 명단 보기">${competitionNameHtml(s.name)}</button></td>`;
    }
    renderedYear=s.year;renderedCompetition=competitionKey;
    return `<tr>${yearCell}${monthCell}${competitionCell}${indoor?"":`<td class="matrix-event"><strong>${esc(s.eventName)}</strong></td>`}${divisions.map(d=>`<td class="matrix-result">${medalIcons(s.divisions.get(d.competition_division_id)||[])}</td>`).join("")}</tr>`;
  }).join("")||`<tr><td colspan="${divisions.length+(indoor?3:4)}" class="empty-cell">${query?"검색한 참가자의":"해당 연도의"} ${competitionTypeLabel(state.competitionSummaryType)}대회 기록이 없습니다.</td></tr>`;
  const displayNumber=value=>value?value:"";$("#competitionHistoryBody").innerHTML=state.competitionMembers.slice().sort((a,b)=>a.memberName.localeCompare(b.memberName,"ko")).map((m,i)=>`<tr><td>${i+1}</td><td class="member-name"><button class="member-name-button" type="button" data-competition-member="${esc(m.memberName)}">${esc(m.memberName)}</button></td><td>${displayNumber(m.attendance)}</td><td class="medal-number gold">${displayNumber(m.gold)}</td><td class="medal-number silver">${displayNumber(m.silver)}</td><td class="medal-number bronze">${displayNumber(m.bronze)}</td><td><strong>${displayNumber(m.gold+m.silver+m.bronze)}</strong></td></tr>`).join("")||'<tr><td colspan="7" class="empty-cell">등록된 회원 대회 기록이 없습니다.</td></tr>';
}
function athleteCompetitionSummary(memberName) {
  const types={water:{label:"수상대회",attendance:0,gold:0,silver:0,bronze:0},indoor:{label:"실내대회",attendance:0,gold:0,silver:0,bronze:0},beach:{label:"비치대회",attendance:0,gold:0,silver:0,bronze:0}},attendanceKeys=new Set(),medalKeys=new Set();
  state.competitionRecords.filter(row=>row.memberName===memberName).forEach(row=>{const summary=types[row.competitionType]||types.water,competitionKey=[row.memberName,row.year,row.competitionId||row.competitionName,row.competitionType].join("\0"),boatKey=[row.memberName,row.year,row.competitionId||row.competitionName,row.competitionType,row.competitionEventId,row.competitionDivisionId,row.note||""].join("\0");if(!attendanceKeys.has(competitionKey)){attendanceKeys.add(competitionKey);summary.attendance++;}["gold","silver","bronze"].forEach(color=>{if(!row[color])return;const key=boatKey+"\0"+color;if(!medalKeys.has(key)){medalKeys.add(key);summary[color]++;}});});
  const total=Object.values(types).reduce((sum,type)=>({attendance:sum.attendance+type.attendance,gold:sum.gold+type.gold,silver:sum.silver+type.silver,bronze:sum.bronze+type.bronze}),{attendance:0,gold:0,silver:0,bronze:0});return {types,total};
}
function athleteRole(memberName) { const rows=state.competitionRecords.filter(row=>row.memberName===memberName),hasCox=rows.some(row=>row.isCox),hasCrew=rows.some(row=>!row.isCox);return hasCox&&hasCrew?"COX · CREW":hasCox?"COX":hasCrew?"CREW":"회원"; }
function athleteHasPbImprovement(memberName) { return state.events.some(event=>{const rows=state.records.filter(row=>row.memberName===memberName&&row.eventId===event.event_id&&row.timeMs).sort((a,b)=>String(a.competition_date).localeCompare(String(b.competition_date))),seen=[];return rows.some(row=>{const improved=seen.length&&row.timeMs<Math.min(...seen);seen.push(row.timeMs);return improved;});}); }
function athleteHasGrowth(memberName) { return state.events.some(event=>{const rows=state.records.filter(row=>row.memberName===memberName&&row.eventId===event.event_id&&row.timeMs).sort((a,b)=>String(a.competition_date).localeCompare(String(b.competition_date)));return rows.length>1&&(rows[0].timeMs-Math.min(...rows.map(row=>row.timeMs)))/rows[0].timeMs>=.05;}); }
function athleteBadgeData(member) { const records=state.records.filter(row=>row.memberName===member.memberName),summary=athleteCompetitionSummary(member.memberName),types=Object.values(summary.types),training=[{name:"오각형 완성",image:"static/badges/pentagon-complete.png",earned:state.events.length>0&&state.events.every(event=>member.pb[event.event_id]),rule:"모든 에르고 종목 PB 보유"},{name:"PB 갱신",image:"static/badges/pb-update.png",earned:athleteHasPbImprovement(member.memberName),rule:"기존 개인기록 경신"},{name:"윈터 챌린지",image:"static/badges/winter-challenge.png",earned:records.some(row=>[12,1,2].includes(Number(String(row.competition_date||"").slice(5,7)))),rule:"12~2월 기록 참여"},{name:"성장왕",image:"static/badges/growth-champion.png",earned:athleteHasGrowth(member.memberName),rule:"동일 종목 기록 5% 이상 향상"}],competition=[{name:"첫 출전",image:"static/badges/first-start.png",earned:summary.total.attendance>0,rule:"대회 최초 출전"},{name:"첫 메달",image:"static/badges/first-medal.png",earned:summary.total.gold+summary.total.silver+summary.total.bronze>0,rule:"첫 대회 메달 획득"},{name:"금빛 질주",image:"static/badges/golden-sprint.png",earned:summary.total.gold>0,rule:"금메달 획득"},{name:"멀티 레이서",image:"static/badges/multi-racer.png",earned:types.every(type=>type.attendance>0),rule:"수상·실내·비치 모두 출전"},{name:"그랜드 슬램",image:"static/badges/grand-slam.png",earned:types.every(type=>type.gold+type.silver+type.bronze>0),rule:"세 대회 유형에서 모두 메달"}];return {training,competition}; }
function athleteRadar(member) { const events=state.events.slice().sort(eventNameCompare).slice(0,5);if(events.length<3)return '<p class="athlete-empty-note">오각형을 만들려면 3개 이상의 종목이 필요합니다.</p>';const cx=130,cy=125,radius=78,labelRadius=105,point=(index,r)=>{const angle=-Math.PI/2+Math.PI*2*index/events.length;return [cx+Math.cos(angle)*r,cy+Math.sin(angle)*r]},polygon=values=>values.map((value,index)=>point(index,radius*value/100).map(number=>number.toFixed(1)).join(",")).join(" "),outer=polygon(events.map(()=>100)),scores=events.map(event=>{const rows=state.rankings[event.event_id]||[],row=rows.find(item=>item.memberName===member.memberName);return !row?0:rows.length<=1?100:Math.max(20,100-(row.rank-1)/(rows.length-1)*80);});return `<svg class="athlete-radar-svg" viewBox="0 0 260 250" role="img" aria-label="${esc(member.memberName)} 종목별 상대 기록">${[.25,.5,.75,1].map(scale=>`<polygon class="radar-ring" points="${polygon(events.map(()=>scale*100))}"></polygon>`).join("")}${events.map((event,index)=>{const [x,y]=point(index,radius);return `<line class="radar-axis" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"></line>`;}).join("")}<polygon class="radar-value" points="${polygon(scores)}"></polygon>${scores.map((score,index)=>{const [x,y]=point(index,radius*score/100);return `<circle class="radar-point" cx="${x}" cy="${y}" r="4"></circle>`;}).join("")}${events.map((event,index)=>{const [x,y]=point(index,labelRadius);return `<text class="radar-label" x="${x}" y="${y}" text-anchor="middle">${esc(event.event_name)}</text>`;}).join("")}</svg>`; }
function badgeCards(items) { return items.map(item=>`<article class="athlete-badge ${item.earned?"is-earned":"is-locked"}"><span class="athlete-badge-icon"><img src="${esc(item.image)}" alt="" loading="lazy"></span><button class="athlete-badge-name" type="button" aria-expanded="false" aria-label="${esc(item.name)} 달성 기준: ${esc(item.rule)}">${esc(item.name)}</button><small class="athlete-badge-rule" role="tooltip">${esc(item.rule)}</small>${item.earned?"":'<i aria-label="미획득">🔒</i>'}</article>`).join(""); }
function renderAthleteList() { const query=$("#athleteSearch").value.trim().toLocaleLowerCase("ko"),members=state.members.filter(member=>memberNameMatches(member.memberName,query));$("#athleteCount").textContent=`${members.length}명`;$("#athleteList").innerHTML=members.map(member=>{const medals=athleteCompetitionSummary(member.memberName).total;return `<button class="athlete-list-item ${member.memberName===state.athleteSelectedName?"is-active":""}" type="button" data-athlete-name="${esc(member.memberName)}"><strong>${esc(member.memberName)}</strong><span>PB ${Object.values(member.pb).filter(Boolean).length} · 출전 ${medals.attendance} · 메달 ${medals.gold+medals.silver+medals.bronze}</span></button>`;}).join("")||'<p class="athlete-empty-note">검색된 회원가 없습니다.</p>'; }
function athleteBadgeSection(member) {
  const badges=athleteBadgeData(member),competitionProgress=badges.competition.filter(item=>item.earned).length;
  return `<section class="athlete-badges"><div class="athlete-badge-heading"><div><p class="eyebrow">ACHIEVEMENTS</p><h3>배지 컬렉션</h3></div><strong>대회 배지 ${competitionProgress} / ${badges.competition.length} 달성</strong></div><p class="athlete-badge-guide">배지 이름을 누르거나 마우스를 올리면 달성 기준을 확인할 수 있습니다.</p><h4>훈련 배지</h4><div class="athlete-badge-grid training">${badgeCards(badges.training)}</div><h4>대회 배지</h4><div class="athlete-badge-grid competition">${badgeCards(badges.competition)}</div></section>`;
}
let athleteProfiles = new Map();
function renderAthleteProfile() {
  const target=$("#athleteCard"),member=state.members.find(m=>m.memberName===state.athleteSelectedName);
  if(!member){target.innerHTML='<div class="panel empty-cell">회원를 선택해 주세요.</div>';return;}
  const profile=athleteProfiles.get(member.memberName);
  if(!profile)return;
  const summary=athleteCompetitionSummary(member.memberName).total;
  const compRows=state.competitionRecords.filter(r=>r.memberName===member.memberName),tags=[...profile.tags];
  const coxStarts=new Set(compRows.filter(r=>r.isCox).map(r=>[r.year,r.competitionId,r.competitionEventId,r.competitionDivisionId,r.note||""].join("|"))).size;
  if(coxStarts>=3)tags.push({name:"콕스 경험자",reason:`COX 역할로 ${coxStarts}개 종목 구성에 출전했습니다. 기술 능력에 대한 평가는 아닙니다.`});
  if(compRows.some(r=>r.isCox)&&compRows.some(r=>!r.isCox))tags.push({name:"멀티 플레이어",reason:"대회에서 CREW와 COX 역할을 모두 경험했습니다."});
  const tagHtml=tags.length?tags.map(t=>`<details class="athlete-profile-tag"><summary>${esc(t.name)}</summary><p>${esc(t.reason)}</p></details>`).join(""):'<p class="athlete-analysis-note">기록이 더 쌓이면 회원 특성 태그가 표시됩니다.</p>';
  const medals=`<div class="athlete-header-medals" aria-label="전체 대회 메달"><span aria-label="금메달 ${summary.gold}개">🥇 ${summary.gold}</span><span aria-label="은메달 ${summary.silver}개">🥈 ${summary.silver}</span><span aria-label="동메달 ${summary.bronze}개">🥉 ${summary.bronze}</span></div>`;
  const balance=`<section class="athlete-balance-panel"><h3>종목 밸런스</h3><div class="athlete-radar-stage">${athleteRadar(member)}<span class="athlete-radar-type">${esc(profile.type)}</span></div><div class="athlete-balance-notes"><p><strong>▲ 강점</strong><span>${esc(profile.strengths[0]||"에르고 기록이 쌓이면 강점을 보여드립니다.")}</span></p><p><strong>▼ 개선</strong><span>${esc(profile.goals[0]||"다음 개인 최고 기록에 도전해 보세요.")}</span></p></div></section>`;
  const best=`<section class="athlete-best-panel"><h3>BEST RECORD</h3><div class="athlete-best-list">${profile.stats.map(s=>`<div><span>${esc(s.name)}</span><strong>${esc(s.pb?.timeDisplay||"—")}</strong><time>${esc(s.pb?.competition_date||"—")}</time></div>`).join("")}</div></section>`;
  const rivals=`<section class="athlete-rivals"><h3>나와 기록이 비슷한 회원</h3><p class="athlete-analysis-note">공통 2종목 이상인 회원의 PB 비율 차이를 비교합니다. 성별·연령·체중 보정은 적용되지 않습니다.</p><div class="athlete-rival-grid">${profile.rivals.length?profile.rivals.map(r=>`<button type="button" data-rival-name="${esc(r.name)}"><strong>${esc(r.name)}</strong><span>${esc(r.reason)}</span><small>기록 비교하기 →</small></button>`).join(""):'<p class="athlete-analysis-note">공통 기록이 2종목 이상인 비교 회원이 아직 없습니다.</p>'}</div></section>`;
  const insights=`<section class="athlete-insight-grid"><div><h3>기록에서 찾은 강점</h3>${profile.strengths.length?profile.strengths.map(s=>`<p>${esc(s)}</p>`).join(""):'<p>에르고 기록이 쌓이면 강점을 보여드립니다.</p>'}</div><div><h3>다음 목표</h3>${profile.goals.length?profile.goals.map(s=>`<p>${esc(s)}</p>`).join(""):'<p>종목별 PB가 모두 준비됐습니다. 다음 개인 최고 기록에 도전해 보세요.</p>'}</div></section>`;
  const history=`<section class="athlete-record-disclosures" aria-label="회원 기록 상세"><details class="athlete-record-disclosure" data-athlete-records="ergo"><summary>에르고 기록</summary><div class="athlete-record-content" tabindex="0" role="region" aria-label="${esc(member.memberName)} 에르고 기록">${memberErgoRecordsHtml(member)}</div></details><details class="athlete-record-disclosure" data-athlete-records="competition"><summary>대회 기록</summary><div class="athlete-record-content" tabindex="0" role="region" aria-label="${esc(member.memberName)} 대회 기록">${memberCompetitionRecordsHtml(member.memberName)}</div></details></section>`;
  target.innerHTML=`<article class="panel athlete-card-panel athlete-layout-card"><header class="athlete-card-header"><div><p class="eyebrow">ATHLETE CARD</p><div class="athlete-name-line"><h2>${esc(member.memberName)}</h2>${medals}</div></div></header><div class="athlete-profile-tags">${tagHtml}</div><div class="athlete-layout-main">${balance}${best}</div>${rivals}${insights}${history}${athleteBadgeSection(member)}</article>`;
}
function renderAthleteComparison() { const primary=state.members.find(member=>member.memberName===state.athleteSelectedName),secondary=state.members.find(member=>member.memberName===state.athleteCompareName);$("#athletePrimarySelect").value=primary?.memberName||"";$("#athleteSecondarySelect").value=secondary?.memberName||"";if(!primary||!secondary){$("#athleteComparison").innerHTML='<p class="athlete-empty-note">비교할 두 회원를 선택해 주세요.</p>';return;}const events=state.events.slice().sort(eventNameCompare);$("#athleteComparison").innerHTML=`<div class="athlete-compare-names"><strong>${esc(primary.memberName)}</strong><span>VS</span><strong>${esc(secondary.memberName)}</strong></div><div class="athlete-compare-table">${events.map(event=>{const left=primary.pb[event.event_id],right=secondary.pb[event.event_id],both=left&&right,leftWins=both&&left.timeMs<right.timeMs,rightWins=both&&right.timeMs<left.timeMs,leftWidth=both?Math.min(100,right.timeMs/left.timeMs*88):0,rightWidth=both?Math.min(100,left.timeMs/right.timeMs*88):0;return `<div class="athlete-compare-row"><strong class="athlete-compare-event">${esc(event.event_name)}</strong><div class="athlete-compare-result left ${leftWins?"is-winner":""}"><span>${esc(left?.timeDisplay||"없음")}</span>${both?`<i style="width:${leftWidth}%"></i>`:""}</div><div class="athlete-compare-result right ${rightWins?"is-winner":""}"><span>${esc(right?.timeDisplay||"없음")}</span>${both?`<i style="width:${rightWidth}%"></i>`:""}</div></div>`;}).join("")}</div>`; }
function showAthleteView(view) { state.athleteView=view;document.querySelectorAll("[data-athlete-view]").forEach(button=>{const active=button.dataset.athleteView===view;button.classList.toggle("is-active",active);button.setAttribute("aria-selected",String(active));});document.querySelectorAll("[data-athlete-view-panel]").forEach(panel=>panel.classList.toggle("is-active",panel.dataset.athleteViewPanel===view)); }
function renderAthletes() { athleteProfiles=analyzeAthletes(state.members,state.events,state.rankings,state.records);if(!state.members.length){state.athleteSelectedName="";state.athleteCompareName="";}else{if(!state.members.some(member=>member.memberName===state.athleteSelectedName))state.athleteSelectedName=state.members[0].memberName;if(!state.members.some(member=>member.memberName===state.athleteCompareName)||state.athleteCompareName===state.athleteSelectedName)state.athleteCompareName=state.members.find(member=>member.memberName!==state.athleteSelectedName)?.memberName||state.athleteSelectedName;}renderAthleteList();renderAthleteProfile();renderAthleteComparison();showAthleteView(state.athleteView); }

function renderCompetitionCatalogOptions() { refreshCompetitionTeams(true); }
function renderForms() {
  // Routine leaderboard refreshes must not rebuild controls while a user is entering a request.
  const catalogSignature=JSON.stringify([state.members.map(member=>member.memberName),state.events,state.competitions,state.competitionEvents,state.competitionDivisions,[...new Set(state.records.map(row=>row.competition||""))].sort(),new Date().getFullYear()]);
  if(renderForms.catalogSignature===catalogSignature)return;
  const populated=$("#bulkRaceSelect").options.length>0;
  const draft=[...document.querySelectorAll('[data-request-panel] input,[data-request-panel] select')].filter(field=>!field.closest('#competitionTeams')&&field.type!=="file"&&(field.tagName==="SELECT"?field.options.length>0&&(populated||field.value!==""):populated||field.value!=="")).map(field=>({field,value:field.value,readOnly:field.readOnly}));

  const eventOptions='<option value="" selected disabled>종목 선택</option><option value="__new__">종목명 직접 입력</option>'+state.events.map(e=>`<option value="${esc(e.event_id)}">${esc(e.event_name)}</option>`).join("");$("#bulkRequestEvent").innerHTML=eventOptions;
  const places=[...new Set([DEFAULT_ERGO_PLACE,...state.records.map(r=>(r.competition||"").trim()).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,"ko")),placeOptions='<option value="" disabled>대회/장소 선택</option><option value="__new__">대회/장소명 직접 입력</option>'+places.map(place=>`<option value="${esc(place)}" ${place===DEFAULT_ERGO_PLACE?"selected":""}>${esc(place)}</option>`).join("");$("#bulkCompetitionSelect").innerHTML=placeOptions;setSwapSelectValue("#bulkCompetitionSelect","#bulkCompetitionInput",DEFAULT_ERGO_PLACE);
  const raceOptions='<option value="" selected disabled>대회 선택</option><option value="__new__">새 대회 등록</option>'+state.competitions.slice().sort((a,b)=>a.competition_name.localeCompare(b.competition_name,"ko")).map(c=>`<option value="${esc(c.competition_id)}">${esc(c.competition_name)}</option>`).join("");$("#bulkRaceSelect").innerHTML=raceOptions;
  renderCompetitionCatalogOptions();
  const currentYear=new Date().getFullYear(),yearOptions=Array.from({length:currentYear-1996},(_,i)=>currentYear+3-i).map(y=>`<option value="${y}" ${y===currentYear?"selected":""}>${y}년</option>`).join("");$("#bulkCompetitionYearSelect").innerHTML=yearOptions;
  draft.forEach(({field,value,readOnly})=>{if(field.tagName==="SELECT"&&![...field.options].some(option=>option.value===value))return;field.value=value;if(field.tagName!=="SELECT")field.readOnly=readOnly;});
  syncDropdownTriggers();
  renderForms.catalogSignature=catalogSignature;
}
function render() { renderErgo();renderCompetition();renderAthletes();renderForms();if(typeof window!=="undefined")window.ClubHome?.render(state.competitionRecords,state.competitionDates); }
function memberErgoRecordsHtml(m) { if(!m)return '<p class="empty-cell">등록된 에르고 기록이 없습니다.</p>';return `<div class="member-pb-grid">${state.events.map(e=>{const r=m.pb[e.event_id];return `<div class="member-pb-card"><span>${esc(e.event_name)} PB</span><strong>${esc(r?r.timeDisplay:"-")}</strong><small>${esc(r?r.competition_date:"")}</small></div>`;}).join("")}</div><div class="member-history-list">${state.events.map(e=>{const rows=includedErgoRecords().filter(r=>r.memberName===m.memberName&&r.eventId===e.event_id).sort((a,b)=>(b.competition_date||"").localeCompare(a.competition_date||"")||a.timeMs-b.timeMs);return `<section class="member-event-history"><div class="member-event-heading"><h3>${esc(e.event_name)}</h3><span>${rows.length}개 기록</span></div><div class="table-wrap"><table class="member-history-table"><thead><tr><th>날짜</th><th>기록</th><th>대회/장소</th><th>삭제요청</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.competition_date||"-")}</td><td class="time-cell">${recordTime(r)}</td><td>${esc(r.competition||"-")}</td><td>${deleteControl(r)}</td></tr>`).join("")||'<tr><td colspan="4" class="empty-cell">기록이 없습니다.</td></tr>'}</tbody></table></div></section>`;}).join("")}</div>`; }
function openMember(i) { const m=state.members[i];if(!m)return;$("#dialogMemberName").textContent=m.memberName+" 회원 기록";$("#dialogContent").innerHTML=memberErgoRecordsHtml(m);$("#memberDialog").showModal(); }
function memberCompetitionRecordsHtml(memberName) { const member=state.competitionMembers.find(m=>m.memberName===memberName),rows=state.competitionRecords.filter(r=>r.memberName===memberName).sort((a,b)=>b.year-a.year||a.competitionName.localeCompare(b.competitionName,"ko"));if(!member)return '<p class="empty-cell">등록된 대회 기록이 없습니다.</p>';return `<div class="member-pb-grid competition-medal-cards"><div class="member-pb-card"><span>출전</span><strong>${member.attendance}</strong><small>대회</small></div><div class="member-pb-card"><span>🥇 금메달</span><strong>${member.gold}</strong><small>개</small></div><div class="member-pb-card"><span>🥈 은메달</span><strong>${member.silver}</strong><small>개</small></div><div class="member-pb-card"><span>🥉 동메달</span><strong>${member.bronze}</strong><small>개</small></div></div><div class="member-history-list"><div class="table-wrap"><table class="competition-detail-table"><thead><tr><th>연도</th><th>대회</th><th>종목</th><th>나이대</th><th>결과</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.year}</td><td>${esc(r.competitionName)}<small class="record-tags">${competitionTypeLabel(r.competitionType)}${r.note?" · "+esc(r.note):""}${r.isCox?" · COX":""}</small></td><td>${esc(r.competitionEventName)}</td><td>${esc(r.competitionDivisionName)}</td><td>${medalIcons([r])}</td></tr>`).join("")}</tbody></table></div></div>`; }
function openCompetitionMember(memberName) { if(!state.competitionMembers.some(m=>m.memberName===memberName))return;$("#dialogMemberName").textContent=memberName+" 대회 기록";$("#dialogContent").innerHTML=memberCompetitionRecordsHtml(memberName);$("#memberDialog").showModal(); }
function openCompetitionParticipants(participantKey) { const rows=state.competitionLineups.get(participantKey)||[];if(!rows.length)return;const lineups=participantLineups(rows),competition=rows[0];$("#dialogMemberName").textContent=`${competition.year} ${competition.competitionName} 참가자 명단`;$("#dialogContent").innerHTML=`<div class="table-wrap lineup-table-wrap"><table class="competition-lineup-table"><thead><tr><th>종목</th><th>나이대</th><th>팀명</th><th>결과</th><th>COX</th><th>CREW</th></tr></thead><tbody>${lineups.map(lineup=>{const sample=lineup.rows[0],cox=lineup.rows.filter(r=>r.isCox&&!isDormantMember(r.memberName)).map(r=>r.memberName),crew=lineup.rows.filter(r=>!r.isCox&&!isDormantMember(r.memberName)).map(r=>r.memberName);return `<tr><td>${esc(sample.competitionEventName)}</td><td>${esc(sample.competitionDivisionName)}</td><td>${esc(sample.note||"-")}</td><td class="lineup-medal">${medalIcons([sample])}</td><td>${cox.map(esc).join(", ")||"-"}</td><td>${participantNameLines(crew)}</td></tr>`;}).join("")}</tbody></table></div>`;$("#memberDialog").showModal(); }

function competitionMemberSearchKey(value) {
  const initials=[..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"],vowels=[..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"],finals=["ㄱ","ㄲ","ㄱㅅ","ㄴ","ㄴㅈ","ㄴㅎ","ㄷ","ㄹ","ㄹㄱ","ㄹㅁ","ㄹㅂ","ㄹㅅ","ㄹㅌ","ㄹㅍ","ㄹㅎ","ㅁ","ㅂ","ㅂㅅ","ㅅ","ㅆ","ㅇ","ㅈ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
  return [...String(value).trim().toLocaleLowerCase("ko").normalize("NFD")].map(char=>{const code=char.codePointAt(0);return initials[code-0x1100]||vowels[code-0x1161]||finals[code-0x11a8]||char;}).join("");
}
function memberNameMatches(name,query) {
  const normalized=competitionMemberSearchKey(query),initialsOnly=/^[ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ]+$/.test(normalized);
  const nameInitials=name=>[...name].map(char=>{const code=char.codePointAt(0)-0xac00;return code>=0&&code<11172?"ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"[Math.floor(code/588)]:char;}).join("");
  return initialsOnly?nameInitials(name).includes(normalized):competitionMemberSearchKey(name).includes(normalized);
}
async function api(action,payload={},admin=false) {
  const result=await window.ClubApi.call(action,payload);
  if(action.startsWith('process')||['memberLinkApprove','memberLinkReject','requestAdd','requestCompetitionAdd'].includes(action))document.dispatchEvent(new Event('club-admin-requests-changed'));
  return result;
}
async function compress(file) {
  if(!file)return null;
  if(file.size>10*1024*1024)throw new Error("증빙사진은 원본 파일 기준 10MB 이하여야 합니다.");
  const image=await createImageBitmap(file),limit=150*1024;
  let scale=Math.min(1,1600/Math.max(image.width,image.height)),blob=null;
  try {
    // Try quality adjustments before sacrificing the size of the lettering.
    for(let pass=0;pass<12;pass++) {
      const c=document.createElement("canvas");c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));c.getContext("2d").drawImage(image,0,0,c.width,c.height);
      for(const quality of [.82,.74,.66,.58,.50,.42]) {
        blob=await new Promise(r=>c.toBlob(r,"image/jpeg",quality));
        if(!blob)throw new Error("사진을 처리하지 못했습니다.");
        if(blob.size<=limit)break;
      }
      if(blob.size<=limit)break;
      scale*=.8;
    }
    if(!blob||blob.size>limit)throw new Error("사진을 150KB 이하로 압축하지 못했습니다.");
    const base64=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(",")[1]);r.onerror=no;r.readAsDataURL(blob);});
    return {name:file.name.replace(/\.[^.]+$/,"")+".jpg",mimeType:"image/jpeg",base64};
  } finally { if(image.close)image.close(); }
}
async function fetchWithTimeout(url) { const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),12000);try{return await fetch(url,{cache:"no-store",signal:controller.signal});}finally{window.clearTimeout(timeout);} }
async function latestRevision() { try{const r=await fetchWithTimeout(`${GITHUB_COMMIT_URL}?_=${Date.now()}`),d=await r.json();return /^[a-f0-9]{40}$/i.test(d.sha||"")?d.sha:"main";}catch{return "main";} }
async function fetchCsv(name,revision) { const local=["localhost","127.0.0.1"].includes(location.hostname),url=local?`data/${name}?_=${Date.now()}`:`https://raw.githubusercontent.com/firefly247/src-leaderboard/${revision}/data/${name}?_=${Date.now()}`,r=await fetchWithTimeout(url);if(!r.ok)throw new Error(`${name} 파일을 불러오지 못했습니다.`);return r.text(); }
async function loadRecordFiles() {
  const names=["events.csv","records.csv","competitions.csv","competition_events.csv","competition_divisions.csv","competition_records.csv","competition_dates.csv","dormant_members.csv"];
  const local=["localhost","127.0.0.1"].includes(location.hostname);
  if(local&&!window.ClubApi?.ready)return Promise.all(names.map(n=>fetchCsv(n,"main")));
  return window.ClubApi.publicFiles();
}
async function refresh(manual=false) { if(state.refreshing)return;const b=$("#refreshButton"),s=$("#statusMessage");state.refreshing=true;b.disabled=true;b.setAttribute("aria-busy","true");if(manual){s.hidden=false;s.classList.remove("status-error");s.textContent="최신 기록을 확인하는 중입니다.";}try{const files=await loadRecordFiles();state.events=csvObjects(files[0]).filter(e=>e.event_id&&e.event_name).sort(eventNameCompare);state.records=csvObjects(files[1]).map(record).filter(r=>r.memberName&&r.eventId&&r.timeMs>0);state.competitions=csvObjects(files[2]).filter(c=>c.competition_id&&c.competition_name);state.competitionEvents=csvObjects(files[3]).filter(e=>e.competition_event_id&&e.competition_event_name);state.competitionDivisions=csvObjects(files[4]).filter(d=>d.competition_division_id&&d.competition_division_name);state.competitionRecords=csvObjects(files[5]).map(competitionRecord).filter(r=>r.memberName&&r.competitionId&&r.competitionEventId&&r.competitionDivisionId&&r.year);state.competitionDates=csvObjects(files[6]);state.dormantMembers=new Set(csvObjects(files[7]).map(row=>row.member_name));build();render();applyDormantMemberVisibility();if(manual)s.hidden=true;api("pendingDeleteRecords").then(d=>state.pendingDeleteIds=new Set(d.recordIds||[])).catch(()=>{});}catch(e){s.hidden=false;s.classList.add("status-error");s.textContent=e.message;console.error(e);}finally{state.refreshing=false;state.refreshedAt=Date.now();b.disabled=false;b.removeAttribute("aria-busy");} }
function result(selector,message,bad=false) { const e=$(selector);e.textContent=message;e.classList.toggle("is-error",bad); }

function playerJoinYearSummaryHtml(players) {
  players=players.filter(player=>!player.isCoach);
  const dormant=new Set(players.filter(player=>player.isDormant).map(player=>player.memberName));
  const groups=new Map();players.forEach(player=>{const year=String(player.joinYear||"");if(!groups.has(year))groups.set(year,[]);groups.get(year).push(player.memberName);});
  const years=[...groups.keys()].sort((a,b)=>a===""?1:b===""?-1:Number(a)-Number(b)),height=Math.max(0,...[...groups.values()].map(names=>names.length));
  groups.forEach(names=>names.sort((a,b)=>a.localeCompare(b,"ko")));
  return `<p class="player-summary-total">총 ${players.length}명</p><div class="table-wrap"><table class="player-join-table"><thead><tr>${years.map(year=>`<th>${year?esc(year)+"년":"미입력"}<small>${groups.get(year).length}명</small></th>`).join("")}</tr></thead><tbody>${Array.from({length:height},(_,index)=>`<tr>${years.map(year=>`<td${dormant.has(groups.get(year)[index])?' class="is-dormant"':''}>${esc(groups.get(year)[index]||"")}</td>`).join("")}</tr>`).join("")||'<tr><td class="empty-cell">등록된 회원가 없습니다.</td></tr>'}</tbody></table></div>`;
}
function memberJoinRequestsHtml(accounts,players=[]){
  const pending=accounts.filter(account=>account.requested_player_name&&!account.player_name),byName=new Map(players.map(player=>[player.memberName,player]));
  return `<h3>신규 가입 요청 <small>${pending.length}명</small></h3>${pending.length?`<div class="table-wrap"><table class="admin-table member-join-request-table"><thead><tr><th>이름</th><th>출생연도</th><th>가입연도</th><th>카카오<br>닉네임</th><th>처리</th></tr></thead><tbody>${pending.map(account=>{const name=account.requested_player_name,player=byName.get(name);return `<tr data-join-request-row="${esc(account.user_id)}"><td>${esc(name)}</td><td>${esc(account.requested_birth_year??(player?.birthYear||'—'))}</td><td>${esc(account.requested_join_year??(player?.joinYear||'—'))}</td><td>${esc(account.display_name||'회원')}</td><td><div class="member-join-request-actions"><button class="primary-button" type="button" data-approve-user="${esc(account.user_id)}" data-player-name="${esc(name)}" aria-label="${esc(name)} 가입 승인">승인</button><button class="secondary-button" type="button" data-reject-user="${esc(account.user_id)}" data-player-name="${esc(name)}" aria-label="${esc(name)} 가입 거절">거절</button></div></td></tr>`;}).join('')}</tbody></table></div>`:'<p class="form-description">대기 중인 가입 요청이 없습니다.</p>'}`;
}
function memberAccountCellsHtml(account,adminCount=0,actorId=''){
  if(!account)return '<td>—</td><td>미가입</td><td>—</td>';
  const name=account.player_name||account.requested_player_name||account.display_name||'회원';

  const nickname=esc(account.display_name||'회원');
  return `<td data-member-account="${esc(account.user_id)}" data-sort-value="${nickname}">${nickname}${account.user_id===actorId?' <small>(나)</small>':''}</td><td>${account.player_name?'승인 완료':account.requested_player_name?'승인 대기':'이름 입력 전'}</td><td><label class="member-admin-checkbox"><input type="checkbox" data-account-user="${esc(account.user_id)}" data-account-role="${esc(account.role)}" aria-label="${esc(name)} 관리자 권한" ${account.role==='admin'?'checked':''} ${account.role==='admin'&&adminCount===1?'disabled title="마지막 관리자는 해제할 수 없습니다."':''}></label></td>`;
}
const memberInfoCollator=new Intl.Collator('ko',{numeric:true});
function memberInfoSortValue(row,column,name){
  if(column===0)return name;
  const cell=row.cells[column],input=cell.querySelector('input');
  if(input)return input.type==='checkbox'?String(Number(input.checked)):input.value;
  const text=(cell.dataset.sortValue??cell.textContent).trim();
  return text==='—'?'':text;
}
function sortMemberInfoRows(table,header=table?.tHead.querySelector('th[aria-sort]')){
  if(!header)return;
  const body=table.tBodies[0],direction=header.getAttribute('aria-sort')==='descending'?-1:1;
  const rows=[...body.querySelectorAll('[data-birth-year-name],[data-account-only-name]')].map(row=>{
    const name=row.dataset.birthYearName||row.dataset.accountOnlyName;
    return {row,name,value:memberInfoSortValue(row,header.cellIndex,name)};
  });
  rows.sort((a,b)=>{
    if(Boolean(a.value)!==Boolean(b.value))return a.value?-1:1;
    return direction*memberInfoCollator.compare(a.value,b.value)||memberInfoCollator.compare(a.name,b.name);
  });
  rows.forEach(({row},index)=>{
    if(body.rows[index]!==row)body.insertBefore(row,body.rows[index]);
  });
}
function toggleMemberInfoSort(button){
  const header=button.closest('th'),table=header.closest('table');
  const direction=header.getAttribute('aria-sort')==='ascending'?'descending':'ascending';
  table.tHead.querySelector('th[aria-sort]')?.removeAttribute('aria-sort');
  header.setAttribute('aria-sort',direction);
  sortMemberInfoRows(table,header);
}
async function refreshMemberAccountCells(container,isCurrent){
  const [{accounts=[]},{players=[]}]=await Promise.all([api('memberAccountList',{},true),api('adminList',{view:'player-birth-years'},true)]);
  if(!isCurrent())return;
  const byId=new Map(accounts.map(account=>[account.user_id,account])),adminCount=accounts.filter(account=>account.role==='admin').length;
  const byName=new Map(accounts.slice().sort((a,b)=>Number(Boolean(a.player_name))-Number(Boolean(b.player_name))).map(account=>[account.player_name||account.requested_player_name,account]));
  const updateCells=(row,account)=>{for(let i=0;i<3;i++)row.lastElementChild.remove();row.insertAdjacentHTML('beforeend',memberAccountCellsHtml(account,adminCount,state.adminUserId));};
  const rows=[...container.querySelectorAll('[data-birth-year-name]')];
  const playersByName=new Map(players.map(player=>[player.memberName,player]));let yearsChanged=false;
  rows.forEach(row=>{
    updateCells(row,byName.get(row.dataset.birthYearName));
    const player=playersByName.get(row.dataset.birthYearName);if(!player)return;
    let changed=false;
    [['.birth-year-input','savedBirthYear','birthYear'],['.join-year-input','savedJoinYear','joinYear']].forEach(([selector,saved,key])=>{
      const input=row.querySelector?.(selector),value=String(player[key]||'');if(!input||value===(row.dataset[saved]||''))return;
      if(input.value===(row.dataset[saved]||''))input.value=value;
      row.dataset[saved]=value;changed=true;
    });
    if(changed){yearsChanged=true;updatePlayerYearDirtyState(row);}
  });
  const body=container.querySelector('#birthYearBatchForm tbody');
  if(body){
    const existing=new Set(rows.map(row=>row.dataset.birthYearName)),added=players.filter(player=>!existing.has(player.memberName));
    added.forEach(player=>{const temporary=document.createElement('div');renderBirthYearAdmin(temporary,[player],true,true,accounts);body.querySelector('.empty-cell')?.closest('tr').remove();body.append(temporary.querySelector('[data-birth-year-name]'));});
    body.querySelectorAll('[data-account-only-name]').forEach(row=>{
      const cell=row.querySelector('[data-member-account]'),account=cell&&byId.get(cell.dataset.memberAccount);
      if(!account?.player_name||players.some(player=>player.memberName===account.player_name)){row.remove();return;}
      updateCells(row,account);
    });
    if(added.length||yearsChanged){updateMemberJoinSummary();const search=container.querySelector('#birthYearSearch');if(search)filterMemberInfo(search.value);}
    sortMemberInfoRows(body.parentElement);
  }
  const requests=container.querySelector('#memberJoinRequests');if(requests)requests.innerHTML=memberJoinRequestsHtml(accounts,players);
}

function memberAccountAssignments(players,accounts){
  const names=new Set(players.map(p=>p.memberName)),primary=new Map();
  accounts.slice().sort((a,b)=>Number(Boolean(b.player_name))-Number(Boolean(a.player_name))).forEach(account=>{
    const name=account.player_name||account.requested_player_name;if(names.has(name)&&!primary.has(name))primary.set(name,account);
  });
  const used=new Set([...primary.values()].map(a=>a.user_id));
  return {primary,extra:accounts.filter(a=>!used.has(a.user_id)),adminCount:accounts.filter(a=>a.role==='admin').length};
}
function renderBirthYearAdmin(container,players,supportsPartialUpdates=false,supportsDormancyUpdates=false,accounts=[]) {
  const currentYear=Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Seoul",year:"numeric"}).format(new Date()));
  const headers=['회원 이름','출생연도','가입연도','휴면회원','코치','동호회<br>임원진','카카오<br>닉네임','가입 상태','관리자'];
  const headerCells=headers.map(label=>`<th scope="col"><button type="button" class="member-sort-button">${label}<span aria-hidden="true"></span></button></th>`).join('');
  const linked=memberAccountAssignments(players,accounts),accountCells=account=>memberAccountCellsHtml(account,linked.adminCount,state.adminUserId);
  const extraRows=linked.extra.filter(account=>Boolean(account.player_name)).map(account=>{const name=account.player_name||account.requested_player_name||'이름 미입력';return `<tr data-account-only-name="${esc(name)}"><td>${esc(name)}</td><td>${esc(account.requested_birth_year??"—")}</td><td>${esc(account.requested_join_year??"—")}</td><td>—</td><td>—</td><td>—</td>${accountCells(account)}</tr>`;}).join('');
  container.innerHTML=`<p class="eyebrow">ADMIN · 회원 정보</p><h2>회원 정보</h2><p class="form-description">동호회 임원진은 체크하거나 해제하면 바로 저장됩니다.</p><p class="form-description">휴면회원은 사이트에서 숨겨지며, 참가한 대회 기록은 유지됩니다.</p><section id="memberJoinRequests" class="member-join-requests">${memberJoinRequestsHtml(accounts,players)}</section><details class="player-join-summary"><summary>가입연도별 회원 현황</summary><p class="form-description">저장된 가입연도 기준입니다.</p><div id="playerJoinYearSummary">${playerJoinYearSummaryHtml(players)}</div></details><div class="member-edit-heading"><h3>회원 정보 수정</h3><button id="memberAddToggle" class="secondary-button" type="button" aria-expanded="false" aria-controls="memberAddForm">회원 추가</button></div><form id="memberAddForm" class="member-add-form" hidden><label>이름<input name="memberName" type="text" maxlength="30" autocomplete="off" required></label><label>출생연도<input name="birthYear" type="number" min="1900" max="${currentYear}" step="1" placeholder="선택"></label><label>가입연도<input name="joinYear" type="number" min="1900" max="${currentYear}" step="1" placeholder="선택"></label><button type="submit" class="primary-button">추가</button><p class="form-result" role="status"></p></form><form id="birthYearBatchForm" data-partial-year-updates="${supportsPartialUpdates}" data-dormancy-updates="${supportsDormancyUpdates}" novalidate><div class="birth-year-search"><input id="birthYearSearch" class="search-input" type="search" placeholder="회원 이름 검색" aria-label="생년 입력 회원 이름 검색"></div><div class="table-wrap"><table class="admin-table birth-year-table member-info-table"><thead><tr>${headerCells}</tr></thead><tbody>${players.map(player=>`<tr data-birth-year-name="${esc(player.memberName)}" data-saved-birth-year="${esc(player.birthYear)}" data-saved-join-year="${esc(player.joinYear)}" data-saved-dormant="${Boolean(player.isDormant)}" data-saved-coach="${Boolean(player.isCoach)}" data-saved-officer="${Boolean(player.isOfficer)}"><td>${esc(player.memberName)}<small class="player-dirty-badge" hidden>수정됨</small></td><td><div class="birth-year-control"><input class="birth-year-input" name="birthYear" type="number" min="1900" max="${currentYear}" step="1" value="${esc(player.birthYear)}" aria-label="${esc(player.memberName)} 생년"><div class="birth-year-stepper"><button type="button" data-birth-year-step="1" aria-label="${esc(player.memberName)} 생년 1년 증가">▲</button><button type="button" data-birth-year-step="-1" aria-label="${esc(player.memberName)} 생년 1년 감소">▼</button></div></div></td><td><div class="birth-year-control"><input class="join-year-input" name="joinYear" type="number" min="1900" max="${currentYear}" step="1" value="${esc(player.joinYear)}" aria-label="${esc(player.memberName)} 가입연도"><div class="birth-year-stepper"><button type="button" data-join-year-step="1" aria-label="${esc(player.memberName)} 가입연도 1년 증가">▲</button><button type="button" data-join-year-step="-1" aria-label="${esc(player.memberName)} 가입연도 1년 감소">▼</button></div></div></td><td><input class="player-dormant-input" type="checkbox" aria-label="${esc(player.memberName)} 휴면" ${player.isDormant?"checked":""}></td><td><input class="player-coach-input" type="checkbox" aria-label="${esc(player.memberName)} 코치" ${player.isCoach?"checked":""}></td><td><input class="player-officer-input" type="checkbox" aria-label="${esc(player.memberName)} 동호회 임원진" ${player.isOfficer?"checked":""}></td>${accountCells(linked.primary.get(player.memberName))}</tr>`).join("")+extraRows||'<tr><td colspan="9" class="empty-cell">등록된 회원이 없습니다. 기록 승인 후 회원가 표시됩니다.</td></tr>'}</tbody></table></div><div class="player-year-save-footer"><span id="playerYearChangedCount" role="status">수정된 회원 0명</span><button id="birthYearBatchSave" class="primary-button" type="submit" disabled>저장</button></div></form>`;
}
async function addClubMember(form){
  if(!form.reportValidity())return;
  const payload=Object.fromEntries(new FormData(form)),button=form.querySelector('button[type="submit"]'),message=form.querySelector('[role="status"]'),actor=state.adminUserId;
  if(button.disabled)return;button.disabled=true;message.textContent='추가 중…';message.classList.remove('is-error');
  try{
    const {player}=await api('memberCreate',payload,true);if(state.adminUserId!==actor||!form.isConnected)return;
    const temporary=document.createElement('div');renderBirthYearAdmin(temporary,[player],true,true);
    const row=temporary.querySelector('[data-birth-year-name]'),body=$('#birthYearBatchForm tbody');
    body.querySelector('.empty-cell')?.closest('tr').remove();body.prepend(row);
    sortMemberInfoRows(body.parentElement);
    $('#playerJoinYearSummary').innerHTML=playerJoinYearSummaryHtml([...body.querySelectorAll('[data-birth-year-name]')].map(row=>({memberName:row.dataset.birthYearName,joinYear:row.dataset.savedJoinYear,isDormant:row.dataset.savedDormant==="true",isCoach:row.dataset.savedCoach==="true"})));
    filterMemberInfo($('#birthYearSearch').value);form.reset();message.textContent=player.memberName+' 회원을 추가했습니다.';
  }catch(error){if(form.isConnected){message.textContent=error.message;message.classList.add('is-error');}}
  finally{button.disabled=false;}
}
function updateMemberJoinSummary(){
  const summary=$('#playerJoinYearSummary');if(!summary)return;
  summary.innerHTML=playerJoinYearSummaryHtml([...document.querySelectorAll('[data-birth-year-name]')].map(row=>({memberName:row.dataset.birthYearName,joinYear:row.dataset.savedJoinYear,isDormant:row.dataset.savedDormant==="true",isCoach:row.querySelector('.player-coach-input')?.checked??row.dataset.savedCoach==='true'})));
}
function saveMemberCoach(input){
  return saveMemberFlag(input,'memberCoachSet','isCoach','savedCoach','코치',updateMemberJoinSummary);
}
function saveMemberOfficer(input){
  return saveMemberFlag(input,'memberOfficerSet','isOfficer','savedOfficer','동호회 임원진');
}
async function saveMemberFlag(input,action,field,baseline,label,updateSummary){
  const row=input.closest('[data-birth-year-name]'),previous=row.dataset[baseline]==='true',value=input.checked,actor=state.adminUserId;
  if(input.disabled||!actor)return;
  input.disabled=true;input.dataset.memberFlagSaving='true';updateSummary?.();
  try{
    const saved=await api(action,{memberName:row.dataset.birthYearName,[field]:value},true);
    if(saved.memberName!==row.dataset.birthYearName||saved[field]!==value)throw new Error(`${label} 설정을 확인하지 못했습니다. 다시 시도해 주세요.`);
    row.dataset[baseline]=String(value);if(state.adminUserId===actor)updateSummary?.();
  }catch(error){input.checked=previous;if(state.adminUserId===actor){updateSummary?.();alert(error.message);}}
  finally{input.dataset.memberFlagSaving='false';input.disabled=input.form?.dataset.batchSaving==='true';}
}
function stepBirthYear(input,direction) {
  if(input.value==="")input.value="1985";
  else if(direction>0)input.stepUp();
  else input.stepDown();
  input.dispatchEvent(new Event("input",{bubbles:true}));
}
function stepJoinYear(input,direction) {
  if(input.value==="")input.value="2026";
  else if(direction>0)input.stepUp();
  else input.stepDown();
  input.dispatchEvent(new Event("input",{bubbles:true}));
}
function updatePlayerYearDirtyState(row) {
  let dirty=false;
  [[".birth-year-input","savedBirthYear"],[".join-year-input","savedJoinYear"]].forEach(([selector,key])=>{
    const input=row.querySelector(selector),changed=input.value!==(row.dataset[key]||"");
    input.closest("td").classList.toggle("is-dirty",changed);
    if(changed)input.setAttribute("aria-description","수정됨 · 저장 전");else input.removeAttribute("aria-description");
    dirty=dirty||changed;
  });
  const dormant=row.querySelector(".player-dormant-input");if(dormant&&row.dataset.savedDormant!==undefined){const changed=dormant.checked!==(row.dataset.savedDormant==="true");dormant.closest("td").classList.toggle("is-dirty",changed);dirty=dirty||changed;}
  row.dataset.dirty=String(dirty);row.querySelector(".player-dirty-badge").hidden=!dirty;
}
function verifySavedPlayerYears(players,response) {
  if(!Array.isArray(response.players))throw new Error("저장 결과를 확인하지 못했습니다. 입력한 값은 유지했습니다. 최신 Apps Script 배포가 필요합니다.");
  const saved=new Map(response.players.map(player=>[player.memberName,player]));
  players.forEach(player=>{const actual=saved.get(player.memberName);if(!actual||["birthYear","joinYear","isDormant"].some(key=>Object.prototype.hasOwnProperty.call(player,key)&&actual[key]!==player[key]))throw new Error(`${player.memberName}: 입력한 연도가 저장되지 않았습니다. 입력한 값은 유지했습니다. 최신 Apps Script 배포 상태를 확인해 주세요.`);});
  return saved;
}
function playerYearChanges(row) {
  const player={memberName:row.dataset.birthYearName};
  [[".birth-year-input","savedBirthYear","birthYear"],[".join-year-input","savedJoinYear","joinYear"]].forEach(([selector,saved,key])=>{const value=row.querySelector(selector).value;if(value!==(row.dataset[saved]||""))player[key]=value;});
  const dormant=row.querySelector(".player-dormant-input");if(row.dataset.savedDormant!==undefined&&dormant.checked!==(row.dataset.savedDormant==="true"))player.isDormant=dormant.checked;
  return player;
}
function updatePlayerYearSaveState() {
  const rows=[...document.querySelectorAll('[data-birth-year-name]')],changed=rows.filter(row=>Object.keys(playerYearChanges(row)).length>1),count=$("#playerYearChangedCount");
  if(count)count.textContent=`수정된 회원 ${changed.length}명${changed.some(row=>row.hidden)?" (검색 밖 수정 포함)":""}`;
  const button=$("#birthYearBatchSave");if(button)button.disabled=!changed.length;
}
function filterMemberInfo(query){document.querySelectorAll('[data-birth-year-name],[data-account-only-name]').forEach(row=>row.hidden=!memberNameMatches(row.dataset.birthYearName||row.dataset.accountOnlyName,query));}
function captureMemberInfoDraft(){
  const form=$('#birthYearBatchForm');if(!form)return null;
  return {players:[...form.querySelectorAll('[data-birth-year-name]')].map(playerYearChanges).filter(p=>Object.keys(p).length>1),query:$('#birthYearSearch')?.value||''};
}
function restoreMemberInfoDraft(draft){
  if(!draft)return;
  const rows=new Map([...document.querySelectorAll('[data-birth-year-name]')].map(row=>[row.dataset.birthYearName,row]));
  draft.players.forEach(player=>{const row=rows.get(player.memberName);if(!row)return;for(const [key,selector] of [['birthYear','.birth-year-input'],['joinYear','.join-year-input'],['isDormant','.player-dormant-input']])if(Object.hasOwn(player,key)){if(key==='isDormant')row.querySelector(selector).checked=player[key];else row.querySelector(selector).value=player[key];}updatePlayerYearDirtyState(row);});
  $('#birthYearSearch').value=draft.query;filterMemberInfo(draft.query);updatePlayerYearSaveState();
}
async function saveChangedPlayerYears(form) {
  const rows=[...form.querySelectorAll('[data-birth-year-name]')].filter(row=>Object.keys(playerYearChanges(row)).length>1);
  if(!rows.length)return;
  if(form.dataset.partialYearUpdates!=="true"){alert("회원 정보 저장 API를 최신 버전으로 배포한 뒤 다시 조회해 주세요. 입력한 값은 유지했습니다.");return;}
  for(const row of rows){if(!row.querySelector('.birth-year-input').reportValidity()||!row.querySelector('.join-year-input').reportValidity())return;}
  const players=rows.map(playerYearChanges);if(players.some(player=>player.isDormant!==undefined)&&form.dataset.dormancyUpdates!=="true"){alert("휴면회원 저장 API를 최신 버전으로 배포한 뒤 다시 조회해 주세요.");return;}
  const button=form.querySelector('#birthYearBatchSave'),controls=[...form.querySelectorAll('input,button')],token=state.adminUserId;
  const disabled=controls.map(control=>control.disabled);form.dataset.batchSaving='true';controls.forEach(control=>control.disabled=true);button.textContent="저장 중...";
  try{
    const data=await api('savePlayerBirthYears',{players},true);
    if(state.adminUserId!==token)return;
    const confirmed=verifySavedPlayerYears(players,data);
    rows.forEach(row=>{const saved=confirmed.get(row.dataset.birthYearName);row.dataset.savedBirthYear=saved.birthYear;row.dataset.savedJoinYear=saved.joinYear;if(saved.isDormant!==undefined){row.dataset.savedDormant=String(saved.isDormant);row.querySelector(".player-dormant-input").checked=saved.isDormant;saved.isDormant?state.dormantMembers.add(saved.memberName):state.dormantMembers.delete(saved.memberName);}row.querySelector('.birth-year-input').value=saved.birthYear;row.querySelector('.join-year-input').value=saved.joinYear;if(form.isConnected)updatePlayerYearDirtyState(row);});
    if(form.isConnected&&$("#playerJoinYearSummary"))$("#playerJoinYearSummary").innerHTML=playerJoinYearSummaryHtml([...form.querySelectorAll("[data-birth-year-name]")].map(row=>({memberName:row.dataset.birthYearName,joinYear:row.dataset.savedJoinYear,isDormant:row.dataset.savedDormant==="true",isCoach:row.dataset.savedCoach==="true"})));
    if(players.some(player=>player.isDormant!==undefined)){build();render();applyDormantMemberVisibility();}
    alert(`${players.length}명의 회원 정보를 저장하고 확인했습니다.`);
  }catch(error){if(state.adminUserId===token)alert(error.message);}
  finally{delete form.dataset.batchSaving;controls.forEach((control,index)=>control.disabled=control.dataset?.memberFlagSaving!==undefined?control.dataset.memberFlagSaving==='true':disabled[index]);button.textContent="저장";if(form.isConnected)updatePlayerYearSaveState();}
}
function renderCompetitionDateAdmin(container,dates) {
  container.innerHTML=`<p class="eyebrow">ADMIN</p><h2>대회 개최일</h2><p class="form-description">출전 기록에 있는 연도·대회별 개최일을 입력합니다. 같은 대회의 수상·실내·비치 기록에 공통 적용됩니다. 최신 연도부터 개최일 내림차순으로 정렬하며, 날짜가 없는 대회는 같은 연도의 마지막에 표시됩니다. 날짜를 비우고 저장하면 지정이 해제됩니다.</p><form id="competitionDateForm"><div class="table-wrap"><table class="admin-table competition-date-table"><colgroup><col class="date-year-col"><col class="date-name-col"><col class="date-value-col"></colgroup><thead><tr><th>연도</th><th>대회</th><th>개최일</th></tr></thead><tbody>${dates.map(row=>`<tr data-competition-date-row data-competition-id="${esc(row.competition_id)}" data-year="${esc(row.year)}"><td>${esc(row.year)}</td><td>${competitionNameHtml(row.competition_name)}</td><td><input type="date" class="competition-date-input" aria-label="${esc(row.year)} ${esc(row.competition_name)} 개최일" min="${esc(row.year)}-01-01" max="${esc(row.year)}-12-31" value="${esc(row.competition_date)}" data-original-date="${esc(row.competition_date)}"></td></tr>`).join("")||'<tr><td colspan="3" class="empty-cell">등록된 대회 기록이 없습니다.</td></tr>'}</tbody></table></div><button class="primary-button" type="submit" ${dates.length?"":"disabled"}>변경한 개최일 저장</button><p class="form-result" id="competitionDateResult" role="status"></p></form>`;
}
async function saveCompetitionDates(form) {
  const rows=[...form.querySelectorAll('[data-competition-date-row]')],changed=rows.filter(row=>{const input=row.querySelector('.competition-date-input');return input.value!==input.dataset.originalDate;}),message=form.querySelector('#competitionDateResult');
  message.classList.remove('is-error');
  if(!changed.length){message.textContent="변경한 개최일이 없습니다.";return;}
  if(changed.length>100){message.textContent="한 번에 최대 100건까지 저장할 수 있습니다.";message.classList.add('is-error');return;}
  const dates=changed.map(row=>({competitionId:row.dataset.competitionId,year:Number(row.dataset.year),date:row.querySelector('.competition-date-input').value})),controls=[...form.querySelectorAll('input,button')],disabled=controls.map(control=>control.disabled),token=state.adminUserId;
  controls.forEach(control=>control.disabled=true);message.textContent="개최일을 저장하는 중입니다.";
  try{
    const data=await api('saveCompetitionDates',{dates},true);
    if(state.adminUserId!==token||!form.isConnected)return;
    state.competitionDates=data.competitionDates;renderCompetitionTables();
    changed.forEach(row=>{const input=row.querySelector('.competition-date-input');input.dataset.originalDate=input.value;});
    message.textContent=`${data.savedCount}건의 개최일을 저장했습니다.`;
  }catch(error){message.textContent=error.message;message.classList.add('is-error');}
  finally{controls.forEach((control,index)=>control.disabled=disabled[index]);}
}
function renderApprovedRecordsAdmin(view,data) {
  const competition=view==="competition-records",container=$("#adminContent");container._approvedData=data;
  if(!Array.isArray(data.records)){container.innerHTML=`<h2>${competition?"대회":"에르고"} 기록 현황</h2><p class="form-result is-error">관리자 기록 수정 API 배포가 필요합니다. Google Apps Script를 최신 버전으로 배포한 뒤 다시 조회해 주세요.</p>`;return;}
  const years=[...new Set((data.records||[]).map(row=>competition?row.year:row.competition_date.slice(0,4)))].sort((a,b)=>Number(b)-Number(a));
  container.innerHTML=`<p class="eyebrow">ADMIN · 기록 관리</p><h2>${competition?"대회":"에르고"} 기록 현황</h2><p class="form-description">승인된 기록을 조회하고 수정합니다. 저장하면 리더보드에 반영됩니다.</p><div class="approved-record-filters"><input id="approvedRecordSearch" class="search-input" type="search" placeholder="이름·대회·종목 검색" aria-label="기록 검색"><select id="approvedRecordYear" class="search-input" aria-label="기록 연도"><option value="">전체 연도</option>${years.map(year=>`<option value="${esc(year)}">${esc(year)}년</option>`).join("")}</select><button id="approvedRecordRefresh" class="secondary-button" type="button">새로고침</button></div><p id="approvedRecordCount" class="form-description"></p><div class="table-wrap"><table class="admin-table approved-record-table"><thead><tr><th>이름</th><th>${competition?"연도":"날짜"}</th><th>${competition?"대회":"대회/장소"}</th><th>종목</th>${competition?"<th>나이대</th><th>역할</th><th>결과</th><th>팀명</th>":"<th>기록</th><th>메모</th>"}<th>관리</th></tr></thead><tbody id="approvedRecordRows"></tbody></table></div>`;
  const renderRows=()=>{
    const query=$("#approvedRecordSearch").value.trim().toLocaleLowerCase("ko"),year=$("#approvedRecordYear").value;
    const rows=(data.records||[]).filter(row=>!isDormantMember(row.member_name)&&(!year||String(competition?row.year:row.competition_date.slice(0,4))===year)&&(!query||(memberNameMatches(row.member_name,query)||[row.competition_name,row.competition,row.event_name,row.competition_event_name,row.competition_division_name,row.note].join(" ").toLocaleLowerCase("ko").includes(query)))).sort((a,b)=>String(competition?b.year:b.competition_date).localeCompare(String(competition?a.year:a.competition_date))||a.member_name.localeCompare(b.member_name,"ko"));
    $("#approvedRecordCount").textContent=`${rows.length}건 / 전체 ${(data.records||[]).length}건`;
    $("#approvedRecordRows").innerHTML=rows.map(row=>`<tr><td>${esc(row.member_name)}</td><td>${esc(competition?row.year:row.competition_date)}</td><td>${esc(competition?row.competition_name:row.competition)}</td><td>${esc(competition?row.competition_event_name:row.event_name)}</td>${competition?`<td>${esc(row.competition_division_name)}</td><td>${row.is_cox==="1"?"COX":"CREW"}</td><td>${medalText({gold:Number(row.gold),silver:Number(row.silver),bronze:Number(row.bronze)})}</td><td>${esc(row.note||"-")}</td>`:`<td>${esc(row.time_display)}</td><td>${esc(row.note||"-")}</td>`}<td><button class="secondary-button" type="button" data-approved-record-id="${esc(row.record_id)}">수정</button></td></tr>`).join("")||`<tr><td colspan="${competition?9:7}" class="empty-cell">표시할 기록이 없습니다.</td></tr>`;
  };
  $("#approvedRecordSearch").oninput=renderRows;$("#approvedRecordYear").onchange=renderRows;$("#approvedRecordRefresh").onclick=()=>loadAdmin(view);
  $("#approvedRecordRows").onclick=event=>{const button=event.target.closest("[data-approved-record-id]");if(button)openApprovedRecordEditor(view,data,button.dataset.approvedRecordId);};renderRows();
}
function openApprovedRecordEditor(view,data,id) {
  const row=data.records.find(record=>record.record_id===id);if(!row)return;
  const competition=view==="competition-records",team=competition?data.records.filter(record=>competitionLineupKey(competitionRecord(record))===competitionLineupKey(competitionRecord(row))):[row];
  $("#approvedRecordDialog")?.remove();const dialog=document.createElement("dialog");dialog.id="approvedRecordDialog";dialog.className="approved-record-dialog";
  const input=(label,name,value,type="text",extra="")=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const select=(label,name,value,items,idKey,nameKey)=>`<label>${label}<select name="${name}" required>${items.some(item=>item[idKey]===value)?"":'<option value="" selected disabled>선택해 주세요</option>'}${items.map(item=>`<option value="${esc(item[idKey])}" ${item[idKey]===value?"selected":""}>${esc(item[nameKey])}</option>`).join("")}</select></label>`;
  dialog.innerHTML=`<form id="approvedRecordEditForm" class="form-panel"><p class="eyebrow">ADMIN · EDIT RECORD</p><h2>${competition?"대회":"에르고"} 기록 수정</h2><div class="form-grid">${input("이름","member_name",row.member_name,"text",'maxlength="50" required')}${competition?input("연도","year",row.year,"number",'min="1900" max="2100" required'):input("날짜","competition_date",row.competition_date,"date","required")}${competition?select("대회","competition_id",row.competition_id,data.competitions,"competition_id","competition_name")+select("종목","competition_event_id",row.competition_event_id,data.competitionEvents,"competition_event_id","competition_event_name")+select("나이대","competition_division_id",row.competition_division_id,data.competitionDivisions,"competition_division_id","competition_division_name")+select("대회유형","competition_type",row.competition_type,[{id:"water",name:"수상대회"},{id:"indoor",name:"실내대회"},{id:"beach",name:"비치대회"}],"id","name")+select("역할","is_cox",row.is_cox,[{id:"0",name:"CREW"},{id:"1",name:"COX"}],"id","name")+input("팀명","note",row.note,"text",'maxlength="300"'):select("종목","event_id",row.event_id,data.events,"event_id","event_name")+input("기록","time_display",row.time_display,"text",'placeholder="예: 7:30.5" required')+input("대회/장소","competition",row.competition,"text",'maxlength="100"')+input("메모","note",row.note,"text",'maxlength="300"')}</div>${competition?`<div class="approved-medal-fields">${input("금","gold",row.gold,"number",'min="0" max="99" required')}${input("은","silver",row.silver,"number",'min="0" max="99" required')}${input("동","bronze",row.bronze,"number",'min="0" max="99" required')}</div>${team.length>1?`<label class="approved-team-toggle"><input type="checkbox" name="applyToTeam" checked><span>같은 팀 ${team.length}명의 공통정보 함께 수정<small>대회·연도·종목·나이대·대회유형·메달·팀명에 적용합니다. 이름과 역할은 선택한 회원만 변경됩니다.</small></span></label>`:""}`:""}<p id="approvedRecordEditResult" class="form-result" role="status"></p><div class="approved-edit-actions"><button id="approvedRecordCancel" class="secondary-button" type="button">취소</button><button class="primary-button" type="submit">변경 내용 저장</button></div></form>`;
  document.body.appendChild(dialog);dialog.querySelector("#approvedRecordCancel").onclick=()=>dialog.close();dialog.onclose=()=>{closeCompetitionMemberMenu();dialog.remove();};let saving=false;dialog.addEventListener("cancel",event=>{if(saving)event.preventDefault();});
  dialog.querySelector("form").onsubmit=async event=>{
    event.preventDefault();if(saving)return;const form=event.currentTarget,values=new FormData(form),changes={};
    const fields=competition?["member_name","year","competition_id","competition_event_id","competition_division_id","competition_type","is_cox","gold","silver","bronze","note"]:["member_name","competition_date","event_id","time_display","competition","note"];
    fields.forEach(field=>changes[field]=String(values.get(field)||"").trim());const applyToTeam=values.get("applyToTeam")==="on",token=state.adminUserId,message=dialog.querySelector("#approvedRecordEditResult"),controls=[...form.querySelectorAll("input,select,button")];
    saving=true;controls.forEach(control=>control.disabled=true);message.textContent="저장 중...";message.classList.remove("is-error");
    try{const saved=await api("saveApprovedRecord",{kind:competition?"competition":"ergo",recordId:id,expectedRecord:row,changes,applyToTeam,expectedTeamRecords:applyToTeam?team:undefined},true);if(state.adminUserId!==token)return;dialog.close();await loadAdmin(view);if($("#approvedRecordCount"))$("#approvedRecordCount").textContent=`${saved.updatedCount}건을 수정했습니다. `+$("#approvedRecordCount").textContent;await refresh();}
    catch(error){message.textContent=error.message;message.classList.add("is-error");}
    finally{saving=false;controls.forEach(control=>control.disabled=false);}
  };dialog.showModal();
}
function adminContent(view,data) {
  if(["ergo-records","competition-records"].includes(view)){renderApprovedRecordsAdmin(view,data);return;}
  const c=$("#adminContent");
  if(view==="competition-dates"){renderCompetitionDateAdmin(c,data.competitionDates||[]);return;}
  if(view==="player-birth-years"||view==="member-info"){renderBirthYearAdmin(c,data.players||[],data.partialYearUpdates===true,data.dormancyUpdates===true,data.accounts||[]);return;}
  if(["events","competitions","competition-events","competition-divisions"].includes(view)){const configs={events:{items:data.events?.length?data.events:state.events,idKey:"event_id",nameKey:"event_name",noun:"에르고 종목",kind:"event"},competitions:{items:data.competitions?.length?data.competitions:state.competitions,idKey:"competition_id",nameKey:"competition_name",noun:"대회",kind:"competition"},"competition-events":{items:data.competitionEvents?.length?data.competitionEvents:state.competitionEvents,idKey:"competition_event_id",nameKey:"competition_event_name",noun:"대회 종목",kind:"competition-event"},"competition-divisions":{items:data.competitionDivisions?.length?data.competitionDivisions:state.competitionDivisions,idKey:"competition_division_id",nameKey:"competition_division_name",noun:"나이대",kind:"competition-division"}},config=configs[view],items=config.items||[];c.innerHTML=`<p class="eyebrow">ADMIN</p><h2>${config.noun}</h2><form id="${config.kind}AddForm" class="inline-form"><input name="itemName" maxlength="100" placeholder="새 ${config.noun} 이름" required><button class="primary-button">${config.noun} 추가</button></form><div class="table-wrap"><table class="admin-table"><thead><tr><th>${config.noun}명</th><th>관리</th></tr></thead><tbody>${items.map(x=>`<tr><td><input value="${esc(x[config.nameKey])}" data-${config.kind}-name="${esc(x[config.idKey])}"></td><td><button class="secondary-button item-save" data-kind="${config.kind}" data-item-id="${esc(x[config.idKey])}">이름 저장</button> <button class="delete-request-button item-delete" data-kind="${config.kind}" data-item-id="${esc(x[config.idKey])}">삭제</button></td></tr>`).join("")||'<tr><td colspan="2" class="empty-cell">등록된 항목이 없습니다.</td></tr>'}</tbody></table></div>`;return;}
  const requestViews=["add","competition-add","delete"],allRequests=(data.requests||[]).filter(row=>!isDormantMember(row.member_name)),requests=requestViews.includes(view)?allRequests.filter(r=>r.status==="pending"):view==="history"?allRequests.filter(r=>r.status!=="pending"):allRequests,isAdd=view==="add",isCompetitionAdd=view==="competition-add",isBatchable=isAdd||isCompetitionAdd,showPhoto=!isCompetitionAdd,titles={"competition-add":"대회 기록 요청",add:"에르고 기록 요청",delete:"기록 삭제 요청",history:"처리 이력"},columnCount=8+(isBatchable?1:0)+(showPhoto?1:0);
  const rows=requests.map(r=>`<tr>${isBatchable?`<td><input class="admin-request-check" type="checkbox" value="${esc(r.request_id)}" aria-label="${esc(r.member_name)} 기록 선택"></td>`:""}<td>${esc(r.member_name)}</td><td>${esc(r.requester_name||"-")}</td><td>${esc(r.event_name||"-")}</td><td>${esc(r.competition_date||"-")}</td><td>${esc(r.time_display||"-")}</td><td>${esc(r.status)}</td>${showPhoto?`<td>${r.proof_photo_url?`<button class="photo-link" data-photo-url="${esc(r.proof_photo_url)}">사진</button>`:"-"}</td>`:""}<td>${esc(formatRequestTime(r.requested_at))}</td><td>${r.status==="pending"?`<button class="primary-button admin-action" data-id="${esc(r.request_id)}" data-decision="approved">승인</button> <button class="secondary-button admin-action" data-id="${esc(r.request_id)}" data-decision="rejected">거절</button>`:"-"}</td></tr>`).join("")||`<tr><td colspan="${columnCount}" class="empty-cell">표시할 요청이 없습니다.</td></tr>`;
  c.innerHTML=`<p class="eyebrow">ADMIN</p><h2>${titles[view]}</h2>${isBatchable&&requests.length?`<div class="admin-batch-toolbar"><label><input id="adminSelectAll" type="checkbox"> 전체 선택</label><span id="adminSelectedCount">0건 선택</span><div class="admin-batch-actions"><button id="adminBatchReject" class="delete-request-button" type="button" data-request-view="${view}" disabled>선택 항목 일괄거절</button><button id="adminBatchApprove" class="primary-button" type="button" data-request-view="${view}" disabled>선택 항목 일괄승인</button></div></div>`:""}<div class="table-wrap"><table class="admin-table"><thead><tr>${isBatchable?'<th class="admin-check-column">선택</th>':""}<th>이름</th><th>등록 요청자</th><th>종목/대회</th><th>날짜/연도</th><th>기록/메달</th><th>상태</th>${showPhoto?"<th>사진</th>":""}<th>요청 시각</th><th>처리</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function showAdminGroup(view) { $("#adminContent").classList.toggle("reference-admin",["competitions","competition-events","competition-divisions","events","member-info","competition-dates"].includes(view)); const referenceViews=["competitions","competition-events","competition-divisions","events","competition-dates"],group=view==="club-events"?"club-events":view==="member-info"?"members":referenceViews.includes(view)?"references":"records";document.querySelectorAll("[data-admin-group]").forEach(button=>button.classList.toggle("is-active",button.dataset.adminGroup===group));document.querySelectorAll("[data-admin-group-panel]").forEach(panel=>panel.hidden=panel.dataset.adminGroupPanel!==group); }
let adminLoadSequence=0;
let memberInfoDraft=null;
function canOpenClubTab(tab){
  if(tab==='admin')return Boolean(state.adminUserId);
  if(tab==='operations')return Boolean(state.operatorUserId);
  return ['home','rowing-quiz','rowing-test','winter-training'].includes(tab)||Boolean(state.memberUserId)&&['ergo','competition','athletes','training','race-lineup','request'].includes(tab);
}
function openClubTab(tab,adminView='add'){
  if(!canOpenClubTab(tab))return;
  setHeaderMenuOpen(false);
  document.querySelectorAll('.tab-button').forEach(button=>button.classList.toggle('is-active',button.dataset.tab===tab));
  const event=tab==='rowing-quiz'||tab==='rowing-test';
  document.querySelectorAll('.tab-panel').forEach(panel=>panel.classList.toggle('is-active',panel.dataset.panel===(event?'club-event':tab)));
  history.replaceState(null,'','#'+tab);
  window.ClubOperations?.route(tab);
  window.ClubWinterTraining?.route(tab);
  window.ClubEventPanel?.show(event?tab:null);
  if(tab==='admin')return loadAdmin(adminView);
}
function syncClubRoute(){
  const sharedPost=window.ClubOperationsLink?.read(),requested=location.hash.slice(1)||(sharedPost?'operations':'home'),tab=canOpenClubTab(requested)?requested:'home';
  const notice=$('#sharedOperationsNotice');
  notice.hidden=!(sharedPost&&requested==='operations'&&tab==='home');
  if(!notice.hidden)notice.textContent=state.memberUserId?'동호회 운영 게시물은 관리자와 임원진만 열 수 있습니다.':'공유 게시물을 보려면 운영진 계정으로 로그인해 주세요.';
  if(tab==='rowing-quiz'||tab==='rowing-test'){openClubTab(tab);return;}
  if(!document.querySelector(`[data-panel="${tab}"]`)?.classList.contains('is-active'))document.querySelector(`[data-tab="${tab}"]`).click();
  else if(requested!==tab&&!sharedPost)history.replaceState(null,'','#home');
}
function syncMemberAdministrator(event){
  const member=event.detail.member,previous=state.adminUserId,previousOperator=state.operatorUserId;
  state.memberUserId=member?.userId||'';
  document.querySelectorAll('[data-member-menu]').forEach(button=>button.hidden=!state.memberUserId);
  $('#memberTools').hidden=!state.memberUserId;
  state.adminUserId=member?.role==='admin'?member.userId:'';
  state.operatorUserId=state.adminUserId||(member?.canOperate===true?member.userId:'');
  const enabled=Boolean(state.adminUserId);document.querySelector('[data-tab="admin"]').hidden=!enabled;$('#adminConsole').hidden=!enabled;
  document.querySelector('[data-tab="operations"]').hidden=!state.operatorUserId;
  if(previousOperator!==state.operatorUserId||previous!==state.adminUserId){
    document.dispatchEvent(new CustomEvent('club-operator-changed',{detail:{userId:state.operatorUserId,admin:enabled}}));
  }
  if(previous!==state.adminUserId){
    adminLoadSequence++;memberInfoDraft=null;$('#adminContent').innerHTML='';delete $('#adminContent')._approvedData;$('#approvedRecordDialog')?.remove();
    document.dispatchEvent(new CustomEvent('club-admin-changed',{detail:{enabled}}));
  }
  if(!state.memberUserId){$('#memberDialog')?.close?.();$('#photoDialog')?.close?.();}
  syncClubRoute();
}
async function loadAdmin(view) {
  const sequence=++adminLoadSequence,token=state.adminUserId;
  if(!token)return;
  const draft=view==='member-info'?(captureMemberInfoDraft()||memberInfoDraft):null;if(draft)memberInfoDraft=draft;
  showAdminGroup(view);
  document.querySelectorAll("[data-admin-view]").forEach(b=>b.classList.toggle("is-active",b.dataset.adminView===view));
  $("#adminContent").innerHTML="<p>불러오는 중입니다.</p>";
  try{
    if(view==="club-events"){
      window.renderClubAdminEvents($("#adminContent"),()=>sequence===adminLoadSequence&&state.adminUserId===token);
      return;
    }
    if(view==='member-info'){
      const [data,{accounts}]=await Promise.all([api('adminList',{view:'player-birth-years'},true),api('memberAccountList',{},true)]);
      if(sequence===adminLoadSequence&&state.adminUserId===token){adminContent(view,{...data,accounts});restoreMemberInfoDraft(draft);memberInfoDraft=null;window.ClubMembership.bindMemberAccounts($('#adminContent'),()=>sequence===adminLoadSequence&&state.adminUserId===token,()=>refreshMemberAccountCells($('#adminContent'),()=>sequence===adminLoadSequence&&state.adminUserId===token));}
      return;
    }
    const data=await api("adminList",{view},true);
    if(sequence===adminLoadSequence&&state.adminUserId===token)adminContent(view,data);
  }catch(e){if(sequence===adminLoadSequence&&state.adminUserId===token)$("#adminContent").innerHTML='<p class="form-result is-error">'+esc(e.message)+'</p>';}
}

async function processSelectedAddRequests(requestIds) { try{return await api("processAddRequests",{requestIds},true);}catch(error){if(!error.message.includes("지원하지 않는 요청"))throw error;let processedCount=0;for(const requestId of requestIds){await api("processRequest",{requestId,decision:"approved"},true);processedCount++;}return {processedCount};} }
async function processSelectedCompetitionRequests(requestIds) { try{return await api("processCompetitionAddRequests",{requestIds},true);}catch(error){if(!error.message.includes("지원하지 않는 요청"))throw error;let processedCount=0;for(const requestId of requestIds){await api("processRequest",{requestId,decision:"approved"},true);processedCount++;}return {processedCount};} }
async function processSelectedRejectRequests(requestIds) { try{return await api("processRejectRequests",{requestIds},true);}catch(error){if(!error.message.includes("지원하지 않는 요청"))throw error;let processedCount=0;for(const requestId of requestIds){await api("processRequest",{requestId,decision:"rejected"},true);processedCount++;}return {processedCount};} }
const DEFAULT_ERGO_PLACE="용인 훈련장";
function bindSelect(select,input,lookup) { $(select).onchange=e=>{const direct=e.target.value==="__new__",found=lookup?lookup(e.target.value):null;$(input).value=direct?"":found||e.target.value;$(input).readOnly=!direct;if(direct)$(input).focus();}; }
function syncSwapSelect(select,input,lookup,focusDirect=false) { const direct=select.value==="__new__",directInput=input.closest(".ergo-direct-input");if(select._dropdownWrapper)select._dropdownWrapper.hidden=direct;if(directInput)directInput.hidden=!direct;if(direct){input.readOnly=false;if(focusDirect){input.value="";input.focus();}}else{const found=lookup?lookup(select.value):null;input.value=found||select.value;input.readOnly=true;if(select.value)select.dataset.lastValue=select.value;}syncDropdownTrigger(select); }
function bindSwapSelect(selectSelector,inputSelector,lookup) { const select=$(selectSelector),input=$(inputSelector);select.onchange=()=>syncSwapSelect(select,input,lookup,true);input.closest(".ergo-swap-field").querySelector(".ergo-swap-return").onclick=()=>{const saved=select.dataset.lastValue,available=saved&&[...select.options].some(option=>option.value===saved),fallback=[...select.options].find(option=>!option.disabled&&option.value!=="__new__")?.value||"";select.value=available?saved:fallback;syncSwapSelect(select,input,lookup);select._dropdownTrigger?.focus();}; }
function setSwapSelectValue(selectSelector,inputSelector,value) { const select=$(selectSelector),input=$(inputSelector);select.value=value;syncSwapSelect(select,input); }
function resetErgoSwapFields(form) { form.querySelectorAll(".ergo-swap-field select").forEach(select=>{const input=select.closest(".ergo-swap-field").querySelector(".ergo-direct-input input"),lookup=select.matches("#bulkRequestEvent")?id=>state.events.find(event=>event.event_id===id)?.event_name:null;syncSwapSelect(select,input,lookup);}); }
function dropdownOptions(select) { return [...select.options].filter(option=>!option.disabled).sort((a,b)=>(b.value==="__new__")-(a.value==="__new__")); }
function closeDropdown(wrapper) { if(!wrapper)return;const menu=wrapper._dropdownMenu||wrapper.querySelector(".dropdown-menu");wrapper.classList.remove("is-open","is-upward");if(menu){menu.hidden=true;menu.classList.remove("is-floating");menu.removeAttribute("style");if(menu.parentElement!==wrapper)wrapper.appendChild(menu);}wrapper.querySelector(".dropdown-trigger").setAttribute("aria-expanded","false"); }
function closeAllDropdowns(except) { document.querySelectorAll(".inline-dropdown.is-open").forEach(wrapper=>{if(wrapper!==except)closeDropdown(wrapper);}); }
function syncDropdownTrigger(select) { if(!select?._dropdownTrigger)return;const option=select.options[select.selectedIndex],text=option?.textContent||"선택";select._dropdownTrigger.querySelector("span").textContent=text;select._dropdownTrigger.disabled=select.disabled;select._dropdownWrapper.classList.toggle("is-placeholder",!select.value); }
function syncDropdownTriggers() { document.querySelectorAll(".dropdown-source").forEach(syncDropdownTrigger); }
function openDropdown(select) { closeCompetitionMemberMenu();const wrapper=select._dropdownWrapper,menu=wrapper._dropdownMenu||wrapper.querySelector(".dropdown-menu"),options=dropdownOptions(select),floating=Boolean(wrapper.closest(".competition-team-table-wrap"));closeAllDropdowns(wrapper);menu.innerHTML=options.map(option=>`<button class="dropdown-option ${option.value===select.value?"is-selected":""}" type="button" role="option" aria-selected="${option.value===select.value}" data-dropdown-value="${esc(option.value)}">${esc(option.textContent)}</button>`).join("")||'<span class="dropdown-empty">선택 가능한 항목이 없습니다.</span>';if(floating){const triggerRect=select._dropdownTrigger.getBoundingClientRect(),width=Math.max(triggerRect.width,180),left=Math.max(8,Math.min(triggerRect.left,window.innerWidth-width-8)),below=window.innerHeight-triggerRect.bottom-8,above=triggerRect.top-8,openAbove=below<180&&above>below,maxHeight=Math.max(120,Math.min(280,openAbove?above-8:below-8));menu.classList.add("is-floating");document.body.appendChild(menu);menu.style.left=`${left}px`;menu.style.width=`${width}px`;menu.style.maxHeight=`${maxHeight}px`;menu.hidden=false;const menuHeight=Math.min(menu.getBoundingClientRect().height,maxHeight);menu.style.top=`${openAbove?Math.max(8,triggerRect.top-menuHeight-6):triggerRect.bottom+6}px`;}else menu.hidden=false;wrapper.classList.add("is-open");select._dropdownTrigger.setAttribute("aria-expanded","true");requestAnimationFrame(()=>{if(!floating){const rect=menu.getBoundingClientRect();if(rect.bottom>window.innerHeight-12&&wrapper.getBoundingClientRect().top>rect.height+12)wrapper.classList.add("is-upward");}menu.querySelector(".is-selected")?.scrollIntoView({block:"nearest"});}); }
function setupDropdowns(root=document) { root.querySelectorAll(".dropdown-source").forEach(select=>{if(select._dropdownWrapper)return;select.classList.add("dropdown-native");const wrapper=document.createElement("div");wrapper.className="inline-dropdown";wrapper.innerHTML='<button class="dropdown-trigger" type="button" aria-haspopup="listbox" aria-expanded="false"><span></span><i aria-hidden="true"></i></button><div class="dropdown-menu" role="listbox" hidden></div>';select.after(wrapper);select._dropdownWrapper=wrapper;select._dropdownTrigger=wrapper.querySelector(".dropdown-trigger");wrapper._dropdownMenu=wrapper.querySelector(".dropdown-menu");select._dropdownTrigger.onclick=()=>wrapper.classList.contains("is-open")?closeDropdown(wrapper):openDropdown(select);wrapper._dropdownMenu.onclick=event=>{const option=event.target.closest("[data-dropdown-value]");if(!option)return;select.value=option.dataset.dropdownValue;select.dispatchEvent(new Event("change",{bubbles:true}));closeDropdown(wrapper);select._dropdownTrigger.focus();};select._dropdownTrigger.onkeydown=event=>{if(event.key==="Escape")closeDropdown(wrapper);if(["ArrowDown","Enter"," "].includes(event.key)&&!wrapper.classList.contains("is-open")){event.preventDefault();openDropdown(select);}};select.addEventListener("change",()=>syncDropdownTrigger(select));syncDropdownTrigger(select);}); }
function renumberBatchRows(type) { document.querySelectorAll(`#${type}BatchRows .batch-row`).forEach((row,index)=>row.querySelector(".batch-row-number").textContent=String(index+1)); }
function addBatchRow(type) { const row=document.createElement("div");row.className="batch-row";row.dataset.batchRow=type;const memberField='<label class="batch-member-field"><input class="batch-member-input ergo-member-input" maxlength="50" placeholder="회원명 입력" aria-label="회원명 입력" autocomplete="off"></label>';row.innerHTML=`<label class="batch-row-check"><input type="checkbox" aria-label="행 선택"></label><span class="batch-row-number"></span>${memberField}<div class="batch-time-field"><div class="time-inputs"><input class="batch-minutes" type="number" min="0" max="99" value="0" aria-label="분"><span>분</span><input class="batch-seconds" type="number" min="0" max="59" aria-label="초"><span>초</span><input class="batch-tenths" type="number" min="0" max="9" value="0" aria-label="소수점 첫째 자리"></div></div><label class="batch-photo-field"><input class="batch-photo" type="file" accept="image/*" aria-label="증빙사진"></label>`;const container=$("#"+type+"BatchRows");container.appendChild(row);renumberBatchRows(type);return row; }
function deleteSelectedBatchRows(type) { const rows=[...document.querySelectorAll(`#${type}BatchRows .batch-row`)],selected=rows.filter(row=>row.querySelector(".batch-row-check input").checked);selected.forEach(row=>row.remove());if(!document.querySelector(`#${type}BatchRows .batch-row`))addBatchRow(type);renumberBatchRows(type); }
function competitionLineupRoles(eventName) { const name=String(eventName||"").trim().toUpperCase().replace(/\s/g,"");if(["4+","4X+"].includes(name))return [...Array(4).fill("0"),"1"];if(name==="8+")return [...Array(8).fill("0"),"1"];if(name==="2X")return ["0","0"];return ["0"]; }
let competitionTeamCounter=0;
let competitionMemberMenu=null,competitionMemberMenuCounter=0;
function competitionMemberNames(query="",names=state.members.map(member=>member.memberName)) {
  return [...new Set(names)].filter(name=>!isDormantMember(name)&&memberNameMatches(name,query)).sort((a,b)=>a.localeCompare(b,"ko"));
}
function memberInputNames(input) {
  if(Array.isArray(input._memberAutocompleteNames))return input._memberAutocompleteNames;
  if(input.id==="birthYearSearch")return [...document.querySelectorAll("[data-birth-year-name]")].map(row=>row.dataset.birthYearName);
  const names=state.members.map(member=>member.memberName);
  if(input.id==="approvedRecordSearch"||input.name==="member_name")names.push(...($("#adminContent")._approvedData?.records||[]).map(row=>row.member_name));
  return names;
}
function updateCompetitionMemberStatus(input) {
  const name=input.value.trim(),isNew=input.dataset?.memberMode!=="search"&&Boolean(name)&&!memberInputNames(input).includes(name);
  input.classList.toggle("is-new-member",isNew);
}
function closeCompetitionMemberMenu() {
  if(!competitionMemberMenu)return;
  competitionMemberMenu.input.setAttribute("aria-expanded","false");competitionMemberMenu.input.removeAttribute("aria-controls");competitionMemberMenu.input.removeAttribute("aria-activedescendant");competitionMemberMenu.element.remove();competitionMemberMenu=null;
}
function chooseCompetitionMember(input,name) {
  if(!input.isConnected||input.disabled)return;
  input.value=name;input.focus({preventScroll:true});input.dispatchEvent(new Event("input",{bubbles:true}));input.dispatchEvent(new Event("change",{bubbles:true}));closeCompetitionMemberMenu();
}
function openCompetitionMemberMenu(input,query=input.value) {
  closeCompetitionMemberMenu();closeAllDropdowns();if(input.disabled||!String(query).trim())return;
  const names=input.id==="birthYearSearch"?[...new Set(memberInputNames(input))].filter(name=>memberNameMatches(name,query)).sort((a,b)=>a.localeCompare(b,"ko")):competitionMemberNames(query,memberInputNames(input)),menu=document.createElement("div"),id=`competition-member-menu-${++competitionMemberMenuCounter}`;
  menu.id=id;menu.className="competition-member-menu dropdown-menu is-floating";menu.setAttribute("role","listbox");menu.setAttribute("aria-label","회원 이름 선택");
  menu.innerHTML=names.map((name,index)=>`<button class="dropdown-option" type="button" role="option" aria-selected="false" id="${id}-${index}" data-member-option="${index}">${esc(name)}</button>`).join("")||`<span class="dropdown-empty">${input.dataset.memberMode==="search"?"일치하는 회원가 없습니다.":"목록에 없는 이름도 직접 입력할 수 있습니다."}</span>`;
  menu.onmousedown=event=>event.preventDefault();menu.onclick=event=>{const option=event.target.closest("[data-member-option]");if(option)chooseCompetitionMember(input,names[Number(option.dataset.memberOption)]);};
  (input.closest("dialog")||document.body).appendChild(menu);const rect=input.getBoundingClientRect(),width=Math.min(Math.max(rect.width,180),window.innerWidth-16),maxHeight=Math.max(40,Math.min(260,window.innerHeight-rect.bottom-12));
  menu.style.width=`${width}px`;menu.style.left=`${Math.max(8,Math.min(rect.left,window.innerWidth-width-8))}px`;menu.style.maxHeight=`${maxHeight}px`;menu.style.top=`${rect.bottom+6}px`;
  input.setAttribute("aria-expanded","true");input.setAttribute("aria-controls",id);competitionMemberMenu={input,element:menu,names,activeIndex:-1};
}
function setupCompetitionMemberInput(input,names) {
  if(Array.isArray(names))input._memberAutocompleteNames=names;
  if(input.dataset.memberAutocomplete)return;
  input.dataset.memberAutocomplete="true";input.classList.add("member-name-autocomplete");input.removeAttribute("list");
  input.setAttribute("role","combobox");input.setAttribute("aria-autocomplete","list");input.setAttribute("aria-expanded","false");input.setAttribute("autocomplete","off");
  input.addEventListener("focus",()=>openCompetitionMemberMenu(input));input.addEventListener("click",()=>{if(competitionMemberMenu?.input!==input)openCompetitionMemberMenu(input);});input.addEventListener("input",()=>{updateCompetitionMemberStatus(input);openCompetitionMemberMenu(input);});
  input.addEventListener("keydown",event=>{
    if(event.isComposing)return;
    if(["Escape","Tab"].includes(event.key)){closeCompetitionMemberMenu();return;}
    if(!["ArrowDown","ArrowUp","Enter"].includes(event.key))return;
    if(event.key==="Enter"&&competitionMemberMenu?.input!==input)return;
    event.preventDefault();if(competitionMemberMenu?.input!==input)openCompetitionMemberMenu(input);
    const menu=competitionMemberMenu;if(!menu)return;if(!menu.names.length){if(event.key==="Enter")closeCompetitionMemberMenu();return;}
    if(event.key==="Enter"){chooseCompetitionMember(input,menu.names[Math.max(0,menu.activeIndex)]);return;}
    menu.activeIndex=(menu.activeIndex+(event.key==="ArrowDown"?1:menu.activeIndex<0?0:-1)+menu.names.length)%menu.names.length;
    menu.element.querySelectorAll("[data-member-option]").forEach((option,index)=>{const active=index===menu.activeIndex;option.classList.toggle("is-selected",active);option.setAttribute("aria-selected",String(active));if(active){input.setAttribute("aria-activedescendant",option.id);option.scrollIntoView({block:"nearest"});}});
  });
  updateCompetitionMemberStatus(input);
}
function addCompetitionParticipantRow(team,role,index) { const row=document.createElement("label"),roleName=role==="1"?"COX":"CREW";row.className=`competition-person competition-person-${roleName.toLowerCase()}`;row.dataset.batchRow="competition";row.innerHTML=`<span class="sr-only">${roleName} ${index} 이름</span><input class="batch-member-input competition-person-input" maxlength="50" placeholder="${roleName} ${index}" aria-label="${roleName} ${index} 이름"><input class="batch-role-select" type="hidden" value="${role}">`;team.querySelector(role==="1"?".competition-team-cox-inputs":".competition-team-crew-inputs").appendChild(row);setupCompetitionMemberInput(row.querySelector(".competition-person-input"));return row; }
function resetCompetitionTeamLineup(team) { closeCompetitionMemberMenu();const roles=competitionLineupRoles(team.querySelector(".competition-team-event-input").value),coxContainer=team.querySelector(".competition-team-cox-inputs"),crewContainer=team.querySelector(".competition-team-crew-inputs");delete team.dataset.lineupGroupId;coxContainer.innerHTML="";crewContainer.innerHTML="";let crewIndex=roles.filter(role=>role!=="1").length,coxIndex=0;roles.forEach(role=>addCompetitionParticipantRow(team,role,role==="1"?++coxIndex:crewIndex--));team.querySelector(".competition-team-cox-group").classList.toggle("is-empty",coxIndex===0); }
function competitionCatalogForType(type) { return {events:state.competitionEvents.filter(e=>catalogCompetitionType(e.competition_event_id)===type),divisions:state.competitionDivisions.filter(d=>competitionDivisionType(d)===type&&d.competition_division_id!=="division-indoor-unspecified")}; }
function competitionTeamNames() { return [...new Set(state.competitionRecords.map(r=>String(r.note||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko")); }
function fitCompetitionTeamColumns() {
  const wrapper=$(".competition-team-table-wrap");if(!wrapper)return;
  const canvas=document.createElement("canvas"),context=canvas.getContext("2d"),trigger=wrapper.querySelector(".dropdown-trigger");context.font=trigger?getComputedStyle(trigger).font:"800 11px sans-serif";
  [["event","종목"],["division","나이대"],["name","팀명"],["medal","메달"]].forEach(([key,label])=>{
    const options=[...wrapper.querySelectorAll(`.competition-team-${key}-select option`)];
    const width=Math.ceil(Math.max(context.measureText(label).width,...options.map(option=>context.measureText(option.textContent).width))+36);
    wrapper.style.setProperty(`--team-${key}-width`,`${width}px`);
  });
}
function populateCompetitionTeamCatalog(team,preserve=false) { const type=$("#bulkCompetitionTypeSelect").value||"water",{events,divisions}=competitionCatalogForType(type),teamNames=competitionTeamNames(),eventSelect=team.querySelector(".competition-team-event-select"),eventInput=team.querySelector(".competition-team-event-input"),divisionSelect=team.querySelector(".competition-team-division-select"),divisionInput=team.querySelector(".competition-team-division-input"),teamNameSelect=team.querySelector(".competition-team-name-select"),teamNameInput=team.querySelector(".competition-team-name-input"),previous={eventId:eventSelect.value,eventName:eventInput.value,divisionId:divisionSelect.value,divisionName:divisionInput.value,teamNameId:teamNameSelect.value,teamName:teamNameInput.value};eventSelect.innerHTML='<option value="" selected disabled>종목 선택</option><option value="__new__">새 종목 등록</option>'+events.map(e=>`<option value="${esc(e.competition_event_id)}">${esc(e.competition_event_name)}</option>`).join("");divisionSelect.innerHTML='<option value="" selected disabled>나이대 선택</option><option value="__new__">새 나이대 등록</option>'+divisions.map(d=>`<option value="${esc(d.competition_division_id)}">${esc(d.competition_division_name)}</option>`).join("");teamNameSelect.innerHTML='<option value="">팀명 없음</option>'+teamNames.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join("")+'<option value="__new__">새 팀명 입력</option>';const defaultEvent=type==="water"?events.find(event=>event.competition_event_name.trim()==="4X+"):type==="indoor"&&events.length===1?events[0]:null,eventId=preserve&&previous.eventId&&[...eventSelect.options].some(option=>option.value===previous.eventId)?previous.eventId:defaultEvent?.competition_event_id||"",divisionId=preserve&&previous.divisionId&&[...divisionSelect.options].some(option=>option.value===previous.divisionId)?previous.divisionId:type==="beach"&&divisions.length===1?divisions[0].competition_division_id:"",knownTeamName=teamNames.includes(previous.teamName),teamNameId=preserve?(previous.teamNameId==="__new__"||previous.teamName&&!knownTeamName?"__new__":knownTeamName?previous.teamName:""):"";eventSelect.value=eventId;divisionSelect.value=divisionId;teamNameSelect.value=teamNameId;eventInput.readOnly=eventId!=="__new__";divisionInput.readOnly=divisionId!=="__new__";teamNameInput.readOnly=teamNameId!=="__new__";eventInput.value=eventId==="__new__"?previous.eventName:events.find(event=>event.competition_event_id===eventId)?.competition_event_name||"";divisionInput.value=divisionId==="__new__"?previous.divisionName:divisions.find(division=>division.competition_division_id===divisionId)?.competition_division_name||"";teamNameInput.value=teamNameId==="__new__"?previous.teamName:teamNameId;syncDropdownTrigger(eventSelect);syncDropdownTrigger(divisionSelect);syncDropdownTrigger(teamNameSelect);fitCompetitionTeamColumns();if(!preserve||!team.querySelector(".competition-person")||competitionLineupRoles(previous.eventName).join()!==competitionLineupRoles(eventInput.value).join())resetCompetitionTeamLineup(team); }
function renumberCompetitionTeams() { const teams=[...document.querySelectorAll("#competitionTeams .competition-team")];teams.forEach((team,index)=>{team.querySelector(".competition-team-title").textContent=`팀 ${index+1}`;team.querySelector(".delete-competition-team").disabled=teams.length===1;}); }
function addCompetitionTeam() { const team=document.createElement("section");++competitionTeamCounter;team.className="competition-team";team.innerHTML=`<strong class="competition-team-title"></strong><div class="competition-team-field"><span class="competition-team-mobile-label">종목</span><select class="dropdown-source competition-team-event-select" aria-label="종목 선택"></select><input class="paired-input competition-team-event-input" maxlength="100" placeholder="새 종목명" aria-label="새 대회 종목명" readonly></div><div class="competition-team-field"><span class="competition-team-mobile-label">나이대</span><select class="dropdown-source competition-team-division-select" aria-label="나이대 선택"></select><input class="paired-input competition-team-division-input" maxlength="100" placeholder="새 나이대명" aria-label="새 나이대명" readonly></div><div class="competition-team-field"><span class="competition-team-mobile-label">팀명</span><select class="dropdown-source competition-team-name-select" aria-label="팀명 선택"></select><input class="paired-input competition-team-name-input" maxlength="100" placeholder="새 팀명" aria-label="새 팀명" readonly></div><div class="competition-team-field"><span class="competition-team-mobile-label">메달</span><select class="dropdown-source competition-team-medal-select" aria-label="메달 선택"><option value="none" selected>메달 없음</option><option value="gold">금메달</option><option value="silver">은메달</option><option value="bronze">동메달</option></select></div><div class="competition-team-person-group competition-team-cox-group"><span class="competition-team-mobile-label">COX</span><div class="competition-team-cox-inputs"></div></div><div class="competition-team-person-group competition-team-crew-group"><span class="competition-team-mobile-label">CREW</span><div class="competition-team-crew-inputs"></div></div><button class="delete-request-button delete-competition-team" type="button">삭제</button>`;$("#competitionTeams").appendChild(team);setupDropdowns(team);const eventSelect=team.querySelector(".competition-team-event-select"),eventInput=team.querySelector(".competition-team-event-input"),divisionSelect=team.querySelector(".competition-team-division-select"),divisionInput=team.querySelector(".competition-team-division-input"),teamNameSelect=team.querySelector(".competition-team-name-select"),teamNameInput=team.querySelector(".competition-team-name-input");eventSelect.onchange=()=>{const direct=eventSelect.value==="__new__";eventInput.value=direct?"":state.competitionEvents.find(event=>event.competition_event_id===eventSelect.value)?.competition_event_name||"";eventInput.readOnly=!direct;if(direct)eventInput.focus();resetCompetitionTeamLineup(team);};eventInput.addEventListener("input",()=>resetCompetitionTeamLineup(team));divisionSelect.onchange=()=>{const direct=divisionSelect.value==="__new__";divisionInput.value=direct?"":state.competitionDivisions.find(division=>division.competition_division_id===divisionSelect.value)?.competition_division_name||"";divisionInput.readOnly=!direct;if(direct)divisionInput.focus();};teamNameSelect.onchange=()=>{const direct=teamNameSelect.value==="__new__";teamNameInput.value=direct?"":teamNameSelect.value;teamNameInput.readOnly=!direct;if(direct)teamNameInput.focus();};team.querySelector(".delete-competition-team").onclick=()=>{team.remove();renumberCompetitionTeams();};populateCompetitionTeamCatalog(team,false);renumberCompetitionTeams();return team; }
function refreshCompetitionTeams(preserve=true) { const teams=[...document.querySelectorAll("#competitionTeams .competition-team")];if(!teams.length)addCompetitionTeam();else teams.forEach(team=>populateCompetitionTeamCatalog(team,preserve));renumberCompetitionTeams(); }
function clearCompetitionTeamParticipants() { document.querySelectorAll("#competitionTeams .competition-team").forEach(team=>{delete team.dataset.lineupGroupId;team.querySelectorAll(".competition-person").forEach(row=>{delete row.dataset.submitted;row.classList.remove("is-submitted");const input=row.querySelector(".batch-member-input");input.disabled=false;input.value="";updateCompetitionMemberStatus(input);});}); }
function medalCounts(value) { return {gold:value==="gold"?1:0,silver:value==="silver"?1:0,bronze:value==="bronze"?1:0}; }
function createLineupGroupId() { return "lineup-"+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)); }
function todayLocal() { const now=new Date(),offset=now.getTimezoneOffset()*60000;return new Date(now-offset).toISOString().slice(0,10); }
function setDefaultErgoDates() { document.querySelectorAll('#bulkRecordRequestForm input[name="competitionDate"]').forEach(input=>{if(!input.value)input.value=todayLocal();}); }
let batchProgressConfirmAction=null;
function openBatchProgress(title,total) { const dialog=$("#batchProgressDialog");dialog.classList.remove("is-complete","is-error");$("#batchProgressTitle").textContent=title;$("#batchProgressMessage").textContent="기록 요청을 준비하고 있습니다.";$("#batchProgressCount").textContent=`0 / ${total}건`;$("#batchProgressBar").style.width="0%";$("#batchProgressConfirm").hidden=true;batchProgressConfirmAction=null;if(!dialog.open)dialog.showModal(); }
function updateBatchProgress(completed,total) { $("#batchProgressMessage").textContent=completed===total?"모든 기록 요청을 전송했습니다.":`${completed+1}번째 기록 요청을 처리하고 있습니다.`;$("#batchProgressCount").textContent=`${completed} / ${total}건`;$("#batchProgressBar").style.width=`${total?completed/total*100:0}%`; }
function finishBatchProgress(completed,total,error,onConfirm) { const dialog=$("#batchProgressDialog"),failed=Boolean(error);dialog.classList.add(failed?"is-error":"is-complete");$("#batchProgressTitle").textContent=failed?"기록 요청이 중단되었습니다.":"기록 요청이 완료되었습니다.";$("#batchProgressMessage").textContent=failed?`${completed}건 접수 후 중단되었습니다. ${error.message}`:`${completed}건의 기록 요청이 접수되었습니다.`;$("#batchProgressCount").textContent=`${completed} / ${total}건`;$("#batchProgressBar").style.width=`${total?completed/total*100:0}%`;batchProgressConfirmAction=onConfirm;$("#batchProgressConfirm").hidden=false;$("#batchProgressConfirm").focus(); }
function clearCompletedBatchRows(type,rows,completed,allComplete) { const container=$("#"+type+"BatchRows");if(allComplete){const rowCount=Math.max(1,rows.length);container.innerHTML="";for(let i=0;i<rowCount;i++)addBatchRow(type);return;}rows.slice(0,completed).forEach(row=>row.remove());if(!container.querySelector(".batch-row"))addBatchRow(type);renumberBatchRows(type); }

$("#currentYear").textContent=new Date().getFullYear();
document.querySelectorAll(".tab-button").forEach(button=>button.onclick=()=>openClubTab(button.dataset.tab));

function setHeaderMenuOpen(open,restoreFocus=false) {
  const toggle=$("#headerMenuToggle");$("#mainNavigation").hidden=!open;toggle.setAttribute("aria-expanded",String(open));toggle.setAttribute("aria-label",open?"메뉴 닫기":"메뉴 열기");if(restoreFocus)toggle.focus();
}
$("#headerMenuToggle").onclick=()=>setHeaderMenuOpen($("#mainNavigation").hidden);
document.addEventListener("click",event=>{if(!event.target.closest(".site-header"))setHeaderMenuOpen(false);});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("#mainNavigation").hidden)setHeaderMenuOpen(false,true);});
$(".brand").onclick=event=>{if(event.button>0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();setHeaderMenuOpen(false);history.replaceState(null,"","#home");window.scrollTo(0,0);location.reload();};
let activeRequestView="ergo";
function showRequestPanel() { document.querySelectorAll("[data-request-view]").forEach(button=>button.classList.toggle("is-active",button.dataset.requestView===activeRequestView));document.querySelectorAll("[data-request-panel]").forEach(panel=>panel.classList.toggle("is-active",panel.dataset.requestPanel===activeRequestView));closeAllDropdowns(); }
document.querySelectorAll("[data-request-view]").forEach(button=>button.onclick=()=>{activeRequestView=button.dataset.requestView;showRequestPanel();});
$("#refreshButton").onclick=()=>refresh(true);$("#competitionYearFilter").onchange=renderCompetitionTables;$("#competitionParticipantSearch").oninput=renderCompetitionTables;
$("#recentErgoThreeYearsOnly").onchange=e=>{state.recentErgoThreeYearsOnly=e.target.checked;build();renderErgo();renderForms();};
$("#excludeIndoorMedals").onchange=e=>{state.excludeIndoorMedals=e.target.checked;build();renderCompetition();};
document.querySelectorAll("[data-competition-type]").forEach(button=>button.onclick=()=>{state.competitionSummaryType=button.dataset.competitionType;document.querySelectorAll("[data-competition-type]").forEach(tab=>{const active=tab===button;tab.classList.toggle("is-active",active);tab.setAttribute("aria-selected",String(active));});renderCompetitionTables();});
$("#memberSearch").oninput=e=>document.querySelectorAll("#memberTable tbody tr").forEach(r=>r.hidden=!memberNameMatches(r.querySelector(".member-name").textContent,e.target.value));
$("#competitionMemberSearch").oninput=e=>document.querySelectorAll("#competitionHistoryBody tr").forEach(r=>r.hidden=!memberNameMatches(r.querySelector(".member-name").textContent,e.target.value));
$("#athleteSearch").oninput=renderAthleteList;
$("#athleteList").onclick=e=>{const button=e.target.closest("[data-athlete-name]");if(!button)return;state.athleteSelectedName=button.dataset.athleteName;if(state.athleteCompareName===state.athleteSelectedName)state.athleteCompareName=state.members.find(member=>member.memberName!==state.athleteSelectedName)?.memberName||state.athleteSelectedName;renderAthleteList();renderAthleteProfile();renderAthleteComparison();};
document.querySelectorAll("[data-athlete-view]").forEach(button=>button.onclick=()=>showAthleteView(button.dataset.athleteView));
$("#athletePrimarySelect").onchange=e=>{if(!state.members.some(member=>member.memberName===e.target.value))return;state.athleteSelectedName=e.target.value;renderAthleteList();renderAthleteProfile();renderAthleteComparison();};
$("#athleteSecondarySelect").onchange=e=>{if(!state.members.some(member=>member.memberName===e.target.value))return;state.athleteCompareName=e.target.value;renderAthleteComparison();};
$("#athleteCard").onclick=e=>{const rival=e.target.closest("[data-rival-name]");if(rival)state.athleteCompareName=rival.dataset.rivalName;if(!rival&&!e.target.closest(".athlete-start-compare"))return;showAthleteView("compare");renderAthleteComparison();};
$("#memberTable").onclick=e=>{const b=e.target.closest("[data-member-index]");if(b)openMember(Number(b.dataset.memberIndex));};
$("#competitionMemberTable").onclick=e=>{const b=e.target.closest("[data-competition-member]");if(b)openCompetitionMember(b.dataset.competitionMember);};
$("#competitionSummaryBody").onclick=e=>{const b=e.target.closest("[data-competition-participants]");if(b)openCompetitionParticipants(b.dataset.competitionParticipants);};
bindSwapSelect("#bulkRequestEvent","#bulkEventNameInput",id=>state.events.find(x=>x.event_id===id)?.event_name);bindSwapSelect("#bulkCompetitionSelect","#bulkCompetitionInput");bindSelect("#bulkRaceSelect","#bulkRaceNameInput",id=>state.competitions.find(x=>x.competition_id===id)?.competition_name);
$("#bulkCompetitionTypeSelect").addEventListener("change",()=>refreshCompetitionTeams(false));
$("#addCompetitionTeam").onclick=()=>addCompetitionTeam();
$("#addErgoBatchRow").onclick=()=>addBatchRow("ergo");$("#deleteErgoBatchRows").onclick=()=>deleteSelectedBatchRows("ergo");
$("#photoDialog").addEventListener("close",resetProofPhoto);
$("#dialogCloseButton").onclick=()=>$("#memberDialog").close();$("#memberDialog").onclick=e=>{if(e.target===e.currentTarget)e.currentTarget.close();};
$("#batchProgressDialog").addEventListener("cancel",event=>event.preventDefault());
$("#batchProgressConfirm").onclick=()=>{const action=batchProgressConfirmAction;batchProgressConfirmAction=null;$("#batchProgressDialog").close();action?.();};

document.addEventListener("click",async e=>{
  const badgeName=e.target.closest(".athlete-badge-name"),badgeCard=badgeName?.closest(".athlete-badge"),willOpen=badgeCard&&!badgeCard.classList.contains("is-explaining");document.querySelectorAll(".athlete-badge.is-explaining").forEach(card=>{card.classList.remove("is-explaining");card.querySelector(".athlete-badge-name")?.setAttribute("aria-expanded","false");});if(badgeName){if(willOpen){badgeCard.classList.add("is-explaining");badgeName.setAttribute("aria-expanded","true");}return;}
  const photo=e.target.closest("[data-photo-url]");if(photo){openProofPhoto(photo.dataset.photoUrl);return;}if(e.target.closest("[data-close-photo]"))$("#photoDialog").close();
  const del=e.target.closest("[data-record-id]");if(del){const r=state.records.find(x=>x.record_id===del.dataset.recordId),reason=prompt("삭제 사유를 입력하세요.");if(reason?.trim())try{await api("requestDelete",{recordId:r.record_id,reason:reason.trim()});state.pendingDeleteIds.add(r.record_id);del.disabled=true;del.textContent="pending";}catch(x){alert(x.message);}}
  const action=e.target.closest(".admin-action");if(action)try{await api("processRequest",{requestId:action.dataset.id,decision:action.dataset.decision},true);await loadAdmin("history");await refresh();}catch(x){alert(x.message);}
  const batchApprove=e.target.closest("#adminBatchApprove");if(batchApprove){const requestIds=[...document.querySelectorAll(".admin-request-check:checked")].map(x=>x.value),view=batchApprove.dataset.requestView,noun=view==="competition-add"?"대회 기록":"에르고 기록";if(requestIds.length&&confirm(`선택한 ${noun} ${requestIds.length}건을 모두 승인할까요?`))try{batchApprove.disabled=true;batchApprove.textContent="승인 처리 중...";const data=view==="competition-add"?await processSelectedCompetitionRequests(requestIds):await processSelectedAddRequests(requestIds);await loadAdmin(view);await refresh();alert(`${data.processedCount}건을 승인했습니다.`);}catch(x){await loadAdmin(view);alert(x.message);}}
  const batchReject=e.target.closest("#adminBatchReject");if(batchReject){const requestIds=[...document.querySelectorAll(".admin-request-check:checked")].map(x=>x.value),view=batchReject.dataset.requestView,noun=view==="competition-add"?"대회 기록":"에르고 기록";if(requestIds.length&&confirm(`선택한 ${noun} ${requestIds.length}건을 모두 거절할까요?`))try{batchReject.disabled=true;batchReject.textContent="거절 처리 중...";const data=await processSelectedRejectRequests(requestIds);await loadAdmin(view);alert(`${data.processedCount}건을 거절했습니다.`);}catch(x){await loadAdmin(view);alert(x.message);}}
  const save=e.target.closest(".item-save");if(save){const configs={event:{action:"manageEvent",id:"eventId",name:"eventName",view:"events"},competition:{action:"manageCompetition",id:"competitionId",name:"competitionName",view:"competitions"},"competition-event":{action:"manageCompetitionEvent",id:"competitionEventId",name:"competitionEventName",view:"competition-events"},"competition-division":{action:"manageCompetitionDivision",id:"competitionDivisionId",name:"competitionDivisionName",view:"competition-divisions"}},config=configs[save.dataset.kind],selector=`[data-${save.dataset.kind}-name="${save.dataset.itemId}"]`;try{await api(config.action,{operation:"rename",[config.id]:save.dataset.itemId,[config.name]:$(selector).value},true);await refresh();await loadAdmin(config.view);}catch(x){alert(x.message);}}
  const remove=e.target.closest(".item-delete");if(remove&&confirm("이 항목을 삭제할까요?")){const configs={event:{action:"manageEvent",id:"eventId",view:"events"},competition:{action:"manageCompetition",id:"competitionId",view:"competitions"},"competition-event":{action:"manageCompetitionEvent",id:"competitionEventId",view:"competition-events"},"competition-division":{action:"manageCompetitionDivision",id:"competitionDivisionId",view:"competition-divisions"}},config=configs[remove.dataset.kind];try{await api(config.action,{operation:"delete",[config.id]:remove.dataset.itemId},true);await refresh();await loadAdmin(config.view);}catch(x){alert(x.message);}}
});

document.addEventListener("click",e=>{const button=e.target.closest("[data-birth-year-step],[data-join-year-step]");if(button){const join=button.hasAttribute("data-join-year-step"),input=button.closest(".birth-year-control").querySelector(join?".join-year-input":".birth-year-input");if(join)stepJoinYear(input,Number(button.dataset.joinYearStep));else stepBirthYear(input,Number(button.dataset.birthYearStep));}});
document.addEventListener("keydown",e=>{if(!e.target.matches(".birth-year-input,.join-year-input")||!["ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();if(e.target.matches(".join-year-input"))stepJoinYear(e.target,e.key==="ArrowUp"?1:-1);else stepBirthYear(e.target,e.key==="ArrowUp"?1:-1);});
document.addEventListener("change",e=>{if(!e.target.matches("#adminSelectAll,.admin-request-check"))return;const checks=[...document.querySelectorAll(".admin-request-check")],selectAll=$("#adminSelectAll");if(e.target===selectAll)checks.forEach(check=>check.checked=selectAll.checked);const selected=checks.filter(check=>check.checked).length;if(selectAll){selectAll.checked=checks.length>0&&selected===checks.length;selectAll.indeterminate=selected>0&&selected<checks.length;}const count=$("#adminSelectedCount");if(count)count.textContent=`${selected}건 선택`;["#adminBatchApprove","#adminBatchReject"].forEach(selector=>{const button=$(selector);if(button)button.disabled=selected===0;});});
document.addEventListener("focusin",event=>{if(event.target.matches('.form-panel input[type="number"]')&&event.target.value==="0")event.target.value="";});
document.addEventListener("focusout",event=>{if(event.target.matches('.form-panel input[type="number"]')&&event.target.value==="")event.target.value="0";});

$("#bulkRecordRequestForm").onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget,f=new FormData(form),eventId=f.get("eventId")==="__new__"?"":String(f.get("eventId")||""),eventName=String(f.get("eventName")||"").trim(),competitionDate=String(f.get("competitionDate")||""),competition=String(f.get("competition")||"").trim(),rows=[...$("#ergoBatchRows").querySelectorAll(".batch-row")];
  if(!competitionDate||!eventName||!competition)return result("#bulkRecordRequestResult","날짜, 종목명, 대회/장소를 입력해 주세요.",true);
  if(!rows.length)return result("#bulkRecordRequestResult","등록할 기록 행을 추가해 주세요.",true);
  for(let i=0;i<rows.length;i++){const row=rows[i],name=row.querySelector(".batch-member-input").value.trim(),minutes=Number(row.querySelector(".batch-minutes").value),seconds=Number(row.querySelector(".batch-seconds").value),tenths=Number(row.querySelector(".batch-tenths").value),photo=row.querySelector(".batch-photo").files[0];if(!name||!photo||![minutes,seconds,tenths].every(Number.isInteger)||minutes<0||seconds<0||seconds>59||tenths<0||tenths>9)return result("#bulkRecordRequestResult",`${i+1}번 행의 이름, 기록, 증빙사진을 확인해 주세요.`,true);}
  const submit=form.querySelector('button[type="submit"]');submit.disabled=true;result("#bulkRecordRequestResult","");openBatchProgress("에르고 기록 요청 진행 중",rows.length);let completed=0,error=null;
  try{for(const row of rows){updateBatchProgress(completed,rows.length);const minutes=Number(row.querySelector(".batch-minutes").value),seconds=Number(row.querySelector(".batch-seconds").value),tenths=Number(row.querySelector(".batch-tenths").value);await api("requestAdd",{memberName:row.querySelector(".batch-member-input").value.trim(),competitionDate,eventId,eventName,timeDisplay:`${minutes}:${String(seconds).padStart(2,"0")}.${tenths}`,competition,note:"",photo:await compress(row.querySelector(".batch-photo").files[0])});completed++;updateBatchProgress(completed,rows.length);}}catch(x){error=x;}finally{submit.disabled=false;}
  finishBatchProgress(completed,rows.length,error,()=>{clearCompletedBatchRows("ergo",rows,completed,!error);result("#bulkRecordRequestResult",error?`${completed}건 접수 후 중단되었습니다. ${error.message}`:`${completed}건의 에르고 기록 요청이 접수되었습니다.`,Boolean(error));});
};
$("#bulkCompetitionRequestForm").onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget,f=new FormData(form),common={competitionId:f.get("competitionId")==="__new__"?"":String(f.get("competitionId")||""),competitionName:String(f.get("competitionName")||"").trim(),competitionType:String(f.get("competitionType")||""),year:Number(f.get("year"))},teams=[...document.querySelectorAll("#competitionTeams .competition-team")],requests=[];
  if(!common.competitionName||!Number.isInteger(common.year))return result("#bulkCompetitionRequestResult","연도, 대회유형, 대회명을 확인해 주세요.",true);
  if(!teams.length)return result("#bulkCompetitionRequestResult","등록할 팀을 추가해 주세요.",true);
  for(let teamIndex=0;teamIndex<teams.length;teamIndex++){const team=teams[teamIndex],eventSelect=team.querySelector(".competition-team-event-select"),divisionSelect=team.querySelector(".competition-team-division-select"),teamNameSelect=team.querySelector(".competition-team-name-select"),eventName=team.querySelector(".competition-team-event-input").value.trim(),divisionName=team.querySelector(".competition-team-division-input").value.trim(),teamName=team.querySelector(".competition-team-name-input").value.trim(),medal=team.querySelector(".competition-team-medal-select").value||"none",rows=[...team.querySelectorAll(".competition-person")],lineupGroupId=team.dataset.lineupGroupId||createLineupGroupId();if(!eventName||!divisionName)return result("#bulkCompetitionRequestResult",`팀 ${teamIndex+1}의 나이대와 종목을 확인해 주세요.`,true);if(teamNameSelect.value==="__new__"&&!teamName)return result("#bulkCompetitionRequestResult",`팀 ${teamIndex+1}의 새 팀명을 입력해 주세요.`,true);team.dataset.lineupGroupId=lineupGroupId;for(let rowIndex=0;rowIndex<rows.length;rowIndex++){const row=rows[rowIndex];if(row.dataset.submitted==="true")continue;const memberName=row.querySelector(".batch-member-input").value.trim();if(!memberName)return result("#bulkCompetitionRequestResult",`팀 ${teamIndex+1}의 ${rowIndex+1}번 참가자 이름을 입력해 주세요.`,true);requests.push({row,payload:{...common,competitionEventId:eventSelect.value==="__new__"?"":eventSelect.value,competitionEventName:eventName,competitionDivisionId:divisionSelect.value==="__new__"?"":divisionSelect.value,competitionDivisionName:divisionName,...medalCounts(medal),lineupGroupId,note:teamName,memberName,isCox:row.querySelector(".batch-role-select").value==="1"}});}}
  if(!requests.length)return result("#bulkCompetitionRequestResult","새로 접수할 참가자가 없습니다.",true);
  const submit=form.querySelector('button[type="submit"]');submit.disabled=true;result("#bulkCompetitionRequestResult","");openBatchProgress("대회 기록 요청 진행 중",requests.length);let completed=0,error=null;
  try{for(const request of requests){updateBatchProgress(completed,requests.length);await api("requestCompetitionAdd",request.payload);completed++;updateBatchProgress(completed,requests.length);}}catch(x){error=x;}finally{submit.disabled=false;}
  finishBatchProgress(completed,requests.length,error,()=>{if(error){requests.slice(0,completed).forEach(request=>{request.row.dataset.submitted="true";request.row.classList.add("is-submitted");request.row.querySelector(".batch-member-input").disabled=true;});}else clearCompetitionTeamParticipants();result("#bulkCompetitionRequestResult",error?`${completed}건 접수 후 중단되었습니다. ${error.message}`:`${completed}건의 대회 기록 요청이 접수되었습니다.`,Boolean(error));});
};
$("#adminConsole").onclick=e=>{const group=e.target.closest("[data-admin-group]");if(group){loadAdmin(group.dataset.adminView||(group.dataset.adminGroup==="references"?"competitions":"add"));return;}const b=e.target.closest("[data-admin-view]");if(b)loadAdmin(b.dataset.adminView);};
$("#adminContent").addEventListener('change',event=>{
  if(event.target.matches('.player-coach-input'))saveMemberCoach(event.target);
  if(event.target.matches('.player-officer-input'))saveMemberOfficer(event.target);
});
$("#adminContent").oninput=e=>{if(e.target.matches(".birth-year-input,.join-year-input,.player-dormant-input")){updatePlayerYearDirtyState(e.target.closest("[data-birth-year-name]"));updatePlayerYearSaveState();return;}if(e.target.id!=="birthYearSearch")return;filterMemberInfo(e.target.value);updatePlayerYearSaveState();};
$("#adminContent").addEventListener('click',event=>{
  const sortButton=event.target.closest('.member-sort-button');
  if(sortButton){toggleMemberInfoSort(sortButton);return;}
  const toggle=event.target.closest('#memberAddToggle');if(!toggle)return;
  const form=$('#memberAddForm');form.hidden=!form.hidden;toggle.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)form.querySelector('[name="memberName"]').focus();
});
$("#adminContent").onsubmit=async e=>{if(e.target.id==="memberAddForm"){e.preventDefault();await addClubMember(e.target);return;}if(e.target.id==="competitionDateForm"){e.preventDefault();await saveCompetitionDates(e.target);return;}if(e.target.id==="birthYearBatchForm"){e.preventDefault();await saveChangedPlayerYears(e.target);return;}const configs={eventAddForm:{action:"manageEvent",name:"eventName",view:"events"},competitionAddForm:{action:"manageCompetition",name:"competitionName",view:"competitions"},"competition-eventAddForm":{action:"manageCompetitionEvent",name:"competitionEventName",view:"competition-events"},"competition-divisionAddForm":{action:"manageCompetitionDivision",name:"competitionDivisionName",view:"competition-divisions"}},config=configs[e.target.id];if(!config)return;e.preventDefault();const name=new FormData(e.target).get("itemName");try{await api(config.action,{operation:"add",[config.name]:name},true);await refresh();loadAdmin(config.view);}catch(x){alert(x.message);}};

window.addEventListener("resize",closeCompetitionMemberMenu);document.addEventListener("scroll",event=>{if(competitionMemberMenu&&!competitionMemberMenu.element.contains(event.target))closeCompetitionMemberMenu();},true);
document.addEventListener("focusin",event=>{const input=event.target;if(!input.matches('input.batch-member-input,#trainingJoinForm input[name="name"],input[name="member_name"],#memberSearch,#competitionMemberSearch,#competitionParticipantSearch,#athleteSearch,#birthYearSearch,#approvedRecordSearch,#athletePrimarySelect,#athleteSecondarySelect'))return;if(input.type==="search"||input.matches("#athletePrimarySelect,#athleteSecondarySelect"))input.dataset.memberMode="search";const initialized=input.dataset.memberAutocomplete;setupCompetitionMemberInput(input);if(!initialized)openCompetitionMemberMenu(input);});
document.addEventListener("club-auth-changed",syncMemberAdministrator);setupDropdowns();document.addEventListener("click",event=>{if(!event.target.closest(".member-name-autocomplete,.competition-member-menu"))closeCompetitionMemberMenu();if(!event.target.closest(".inline-dropdown"))closeAllDropdowns();});document.addEventListener("keydown",event=>{if(event.key!=="Escape")return;closeAllDropdowns();document.querySelectorAll(".athlete-badge.is-explaining").forEach(card=>{card.classList.remove("is-explaining");card.querySelector(".athlete-badge-name")?.setAttribute("aria-expanded","false");});});addBatchRow("ergo");addCompetitionTeam();setDefaultErgoDates();showRequestPanel();const initialTab=location.hash.slice(1);if(initialTab==='home')document.querySelector('[data-tab="home"]').click();window.addEventListener('hashchange',syncClubRoute);const refreshWhenVisible=()=>{if(!document.hidden&&Date.now()-state.refreshedAt>60000)refresh();};window.addEventListener("pageshow",refreshWhenVisible);window.addEventListener("focus",refreshWhenVisible);document.addEventListener("visibilitychange",refreshWhenVisible);setInterval(()=>{if(!document.hidden)refresh();},300000);refresh();
