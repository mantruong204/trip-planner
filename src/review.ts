import {styleButton} from './ui';
import {auth,db,google} from './firebase';
import {onAuthStateChanged,signInWithPopup,signOut,getIdTokenResult} from 'firebase/auth';
import {doc,collection,onSnapshot,setDoc,addDoc,updateDoc,deleteDoc,serverTimestamp,query,limit,writeBatch,runTransaction,orderBy,getDocs} from 'firebase/firestore';
import type {Unsubscribe,DocumentData} from 'firebase/firestore';
import type {Trip} from './types';
import {readPlan,encodePlan,formatPlan} from './plan-value';
import {tallyBallots} from './ballot-tally';
import {comparePlans} from './proposal-comparison';
function el(tag:string,text=''){const e=document.createElement(tag);e.textContent=text;return e;}
function person(name:string,photo:string){const row=el('span');row.className='person';const avatar=el('span',name.trim().charAt(0).toUpperCase()||'?');avatar.className='person-avatar';if(/^https:\/\/[a-zA-Z0-9.-]*googleusercontent\.com\//.test(photo)){const img=document.createElement('img');img.src=photo;img.alt='';img.referrerPolicy='no-referrer';img.loading='lazy';img.onerror=()=>img.remove();avatar.append(img);}row.append(avatar,el('span',name));return row;}
export function mountReview(root:HTMLElement,trip:Trip,slots:Map<string,HTMLElement>,permissions={decisions:true,join:true}){
 const panel=el('div');panel.className='review-panel';root.append(panel);
 const status=el('p');status.className='status';status.setAttribute('role','status');
 const account=el('div'),access=el('div'),content=el('div');account.className='account-strip';access.className='access-strip';content.className='review-content';panel.append(status,account,access,content);account.hidden=true;
 const tripRef=doc(db,'trips',trip.id);
 let subscriptions:Unsubscribe[]=[],generation=0;
 function gate(message:string){for(const slot of slots.values()){slot.replaceChildren();const a=el('a',message) as HTMLAnchorElement;a.href='#review';slot.append(a);}}
 gate(permissions.decisions?'Đăng nhập để đồng ý hoặc góp ý':'Đăng nhập để xem lịch sử nhóm');
 if(!permissions.decisions)panel.prepend(el('p','Chế độ xem lịch sử · Không nhận biểu quyết mới.'));
 const report=(err:unknown)=>{status.textContent='Không thực hiện được: '+(err instanceof Error?err.message:String(err));};
 function action(parent:HTMLElement,label:string,fn:()=>Promise<unknown>,feedback:HTMLElement=status){const b=styleButton(el('button',label)) as HTMLButtonElement;b.type='button';b.onclick=async()=>{b.disabled=true;feedback.textContent='';try{const result=await fn();feedback.textContent=result===false?'Đã hủy.':'Đã lưu.';}catch(e){feedback.textContent='Không thực hiện được: '+(e instanceof Error?e.message:String(e));}finally{b.disabled=false;}};parent.append(b);return b;}
 function stop(){for(const off of subscriptions)off();subscriptions=[];}
 const authOff=onAuthStateChanged(auth,user=>{
  stop();const epoch=++generation;account.replaceChildren();access.replaceChildren();content.replaceChildren();status.textContent='';
  if(!user){gate(permissions.decisions?'Đăng nhập để đồng ý hoặc góp ý':'Đăng nhập để xem lịch sử nhóm');account.append(el('p','Đăng nhập Google để xin quyền review. Guest vẫn xem được kế hoạch.'));action(account,'Đăng nhập Google',()=>signInWithPopup(auth,google));return;}
  gate('Đang kiểm tra quyền review…');account.append(person(user.displayName||'Member',user.photoURL||''));action(account,'Đăng xuất',()=>signOut(auth));
  const membership=doc(tripRef,'members',user.uid);
  const request=doc(tripRef,'requests',user.uid);
  let memberOff:Unsubscribe|undefined,requestOff:Unsubscribe|undefined,childOff:Unsubscribe[]=[];
  const clearChildren=()=>{for(const off of childOff)off();childOff=[];content.replaceChildren();gate('Xem trạng thái tài khoản để góp ý');};
  subscriptions.push(()=>{memberOff?.();requestOff?.();clearChildren();});
  subscriptions.push(onSnapshot(tripRef,snap=>{
    if(epoch!==generation)return;
    memberOff?.();requestOff?.();clearChildren();access.replaceChildren();
    if(!snap.exists()){access.append(el('p','Organizer chưa khởi tạo review cho chuyến này.'));return;}
    const organizer=snap.data().ownerId===user.uid;
    if(organizer){access.append(el('p','Organizer'));render(true,user.uid);return;}
    memberOff=onSnapshot(membership,m=>{
      requestOff?.();clearChildren();access.replaceChildren();
      if(m.exists()&&m.data().role==='MEMBER'){access.append(el('p','Member đã được duyệt'));action(access,'Rời nhóm',async()=>{if(!window.confirm('Rời nhóm? Bạn sẽ mất quyền review và sự kiện này sẽ được ghi lại cho nhóm.'))return false;const event=doc(collection(tripRef,'departures'));const batch=writeBatch(db);batch.set(event,{uid:user.uid,createdAt:serverTimestamp()});batch.set(membership,{role:'LEFT',departureId:event.id});await batch.commit();});render(false,String(snap.data().ownerId));}
      else{requestOff=onSnapshot(request,r=>{gate(r.exists()?'Đang chờ Organizer duyệt':'Gửi yêu cầu tham gia để góp ý');access.replaceChildren(el('p',r.exists()?'Yêu cầu đang chờ duyệt.':'Chưa có quyền review. Organizer cần duyệt yêu cầu.'));if(!r.exists()&&permissions.join)action(access,'Gửi yêu cầu tham gia',()=>setDoc(request,{displayName:(user.displayName||'Member').slice(0,100),createdAt:serverTimestamp()}));},report);}
    },report);
  },report));
  function render(organizer:boolean,ownerId:string){
   clearChildren();
   const profiles=new Map<string,{displayName:string;photoURL:string}>();
   const activeMembers=new Set<string>([ownerId]);const joinedAt=new Map<string,number>();
   let directoryReady=false;
   type OverviewEntry={status:string;revision:number;agreed:number;voted:number;total:number;alternatives:number;own:string};
   const overviewEntries=new Map<string,OverviewEntry>();
   const overview=el('article');overview.className='decision-overview';overview.append(el('h3','Tiến độ chốt lịch trình'));
   const overviewText=el('p'),overviewRows=el('div'),overviewFilter=document.createElement('select');overviewFilter.setAttribute('aria-label','Lọc tiến độ lịch trình');
   for(const [value,label] of [['all','Tất cả hoạt động'],['mine','Tôi chưa biểu quyết'],['attention','Cần xem xét'],['locked','Đã khóa']]){const option=document.createElement('option');option.value=value;option.textContent=label;overviewFilter.append(option);}
   overview.append(overviewText,overviewFilter,overviewRows);content.append(overview);
   const reviewable=trip.itinerary.filter(x=>x.reviewable);
   function redrawOverview(){
    const ready=[...overviewEntries.values()];const locked=ready.filter(x=>x.status==='LOCKED').length;const open=ready.filter(x=>x.status==='OPEN');const voted=open.filter(x=>x.own).length;
    overviewText.textContent=locked+'/'+reviewable.length+' đã khóa · '+voted+'/'+open.length+' mục đang mở bạn đã biểu quyết'+(ready.length!==reviewable.length?' · Đang tải hoặc chưa khởi tạo một số mục':'');
    overviewRows.replaceChildren();
    for(const item of reviewable){const e=overviewEntries.get(item.id);const mode=overviewFilter.value;
     if(mode==='mine'&&(!e||e.status!=='OPEN'||e.own))continue;
     if(mode==='attention'&&(!e||e.status!=='OPEN'||(e.voted===e.total&&e.agreed===e.total&&e.alternatives===0)))continue;
     if(mode==='locked'&&e?.status!=='LOCKED')continue;
     const row=el('div');row.className='overview-row';const heading=el('div');heading.className='overview-heading';heading.append(el('strong',item.title),el('small',!e?'Chưa có kết quả':e.status==='LOCKED'?'Đã khóa':e.alternatives>0?'Có đề xuất':e.voted<e.total?'Chưa đủ vote':'Đã đủ vote'));
     const a=document.createElement('a');a.href='#activity-'+item.id;a.textContent='Xem';a.onclick=()=>{const card=slots.get(item.id)?.closest('article');if(card){card.scrollIntoView({block:'start'});}};heading.append(a);row.append(heading);
     if(e){const meter=document.createElement('progress');meter.max=Math.max(1,e.total);meter.value=e.voted;meter.setAttribute('aria-label','Tiến độ biểu quyết '+item.title);row.append(meter,el('small',e.agreed+'/'+e.total+' đồng ý · '+(e.voted-e.agreed)+' chọn đề xuất · '+(e.total-e.voted)+' chưa vote · '+e.alternatives+' đề xuất'),el('small',e.own?'Bạn đã biểu quyết':'Bạn chưa biểu quyết'));}
     overviewRows.append(row);
    }if(!overviewRows.children.length)overviewRows.append(el('p','Không có hoạt động phù hợp.'));
   }
   overviewFilter.onchange=redrawOverview;redrawOverview();
   const roster=el('article');roster.className='group-directory';roster.append(el('h3','Thành viên nhóm'));const people=el('div');roster.append(people);content.append(roster);
   const activity=el('article');activity.append(el('h3','Hoạt động nhóm'));const events=el('div');activity.append(events);content.append(activity);
   type ActivityEntry={key:string;uid:string;at:number;kind:string;section:string;message:string};
   const activitySources=new Map<string,ActivityEntry[]>(),auditSources=new Map<string,ActivityEntry[]>();
   const sourceErrors=new Set<string>(),sourcePending=new Set<string>(['departures','membership',...trip.itinerary.filter(x=>x.reviewable).flatMap(x=>organizer?['proposal:'+x.id,'vote:'+x.id,'status:'+x.id]:['proposal:'+x.id,'status:'+x.id])]);
   const timestamp=(value:unknown):number=>{if(value&&typeof value==='object'&&'toMillis' in value&&typeof value.toMillis==='function')return Number(value.toMillis());return 0;};
   const filter=document.createElement('select');filter.setAttribute('aria-label','Lọc hoạt động nhóm');for(const [value,label] of [['all','Tất cả hoạt động'],['membership','Thành viên'],['proposal','Đề xuất'],['decision','Quyết định']]){const o=document.createElement('option');o.value=value;o.textContent=label;filter.append(o);}activity.insertBefore(filter,events);
   const audit=organizer?document.createElement('article'):null;
   const auditBody=el('div'),auditFilter=document.createElement('select');
   if(audit){audit.className='activity-log';audit.append(el('h3','Lịch sử biểu quyết — Organizer'));auditFilter.setAttribute('aria-label','Lọc lịch sử theo hoạt động');for(const [value,label] of [['all','Tất cả mục lịch trình'],...trip.itinerary.filter(x=>x.reviewable).map(x=>[x.id,x.title])]){const o=document.createElement('option');o.value=value;o.textContent=label;auditFilter.append(o);}audit.append(auditFilter,auditBody);content.append(audit);}
   activity.className='activity-log';
   function fold(article:HTMLElement,label:string,open=false){const d=document.createElement('details');d.className='dashboard-fold';d.open=open;d.append(el('summary',label));article.replaceWith(d);d.append(article);const heading=article.querySelector('h3');if(heading)heading.hidden=true;}
   fold(overview,'Tiến độ chốt lịch trình',true);fold(roster,'Thành viên nhóm',true);fold(activity,'Hoạt động nhóm');if(audit)fold(audit,'Lịch sử biểu quyết · Organizer');
   function renderFeed(target:HTMLElement,sources:Map<string,ActivityEntry[]>,predicate:(e:ActivityEntry)=>boolean,prefix:string){
    const entries=[...sources.values()].flat().filter(predicate).sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key));target.replaceChildren();
    const relevant=(key:string)=>prefix==='vote'?key.startsWith('vote:'):!key.startsWith('vote:');
    if([...sourceErrors].some(relevant))target.append(el('small','Một phần lịch sử không tải được.'));
    if([...sourcePending].some(relevant))target.append(el('small','Đang tải lịch sử…'));
    if(!entries.length)target.append(el('small','Chưa có hoạt động phù hợp.'));
    for(const e of entries.slice(0,100)){const row=el('div');row.className='activity-entry';const head=el('div');head.className='activity-entry-head';head.append(profileFor(e.uid),el('small',e.at?new Date(e.at).toLocaleString('vi-VN',{timeZone:trip.timezone}):'Đang đồng bộ'));row.append(head,el('p',e.message));if(e.section)row.append(el('small',trip.itinerary.find(x=>x.id===e.section)?.title||e.section));target.append(row);}
    target.append(el('small','Hiển thị tối đa 100 sự kiện gần nhất trong dữ liệu đã tải.'));
   }
   const redrawFeeds=()=>{renderFeed(events,activitySources,e=>filter.value==='all'||e.kind===filter.value,'group');if(audit)renderFeed(auditBody,auditSources,e=>auditFilter.value==='all'||e.section===auditFilter.value,'vote');};
   filter.onchange=redrawFeeds;auditFilter.onchange=redrawFeeds;
   const feedError=(key:string)=>(err:unknown)=>{sourcePending.delete(key);sourceErrors.add(key);redrawFeeds();report(err);};
   const feedLoaded=(key:string)=>{sourcePending.delete(key);sourceErrors.delete(key);redrawFeeds();};
   const labelFor=(uid:string)=>profiles.get(uid)?.displayName||(uid===ownerId?'Organizer':'Member '+uid.slice(0,8));
   const profileFor=(uid:string)=>person(labelFor(uid),profiles.get(uid)?.photoURL||'');
   const voteRefresh=new Set<()=>void>();
   const redraw=()=>{people.replaceChildren();for(const uid of activeMembers){const row=el('div');row.className='member-row';row.append(profileFor(uid),el('small',uid===ownerId?'Organizer':'Member'));people.append(row);}redrawFeeds();for(const refresh of voteRefresh)refresh();};
   childOff.push(onSnapshot(collection(tripRef,'profiles'),q=>{profiles.clear();q.forEach(p=>profiles.set(p.id,{displayName:String(p.data().displayName),photoURL:String(p.data().photoURL)}));redraw();},report));
   childOff.push(onSnapshot(collection(tripRef,'members'),q=>{activeMembers.clear();activeMembers.add(ownerId);joinedAt.clear();q.forEach(m=>{if(m.data().role==='MEMBER'){activeMembers.add(m.id);joinedAt.set(m.id,timestamp(m.data().joinedAt));}});directoryReady=true;redraw();},report));
   childOff.push(onSnapshot(query(collection(tripRef,'departures'),orderBy('createdAt','desc'),limit(100)),q=>{activitySources.set('departures',q.docs.map(e=>({key:e.id,uid:String(e.data().uid),at:timestamp(e.data().createdAt),kind:'membership',section:'',message:'Đã rời nhóm'})));feedLoaded('departures');},feedError('departures')));
   childOff.push(onSnapshot(query(collection(tripRef,'membershipEvents'),orderBy('createdAt','desc'),limit(100)),q=>{activitySources.set('membership',q.docs.map(e=>({key:e.id,uid:String(e.data().uid),at:timestamp(e.data().createdAt),kind:'membership',section:'',message:e.data().kind==='JOINED'?'Đã tham gia nhóm':'Đã bị thu hồi quyền'})));feedLoaded('membership');},feedError('membership')));
   const profileEpoch=generation;
   void getIdTokenResult(user!).then(token=>{if(profileEpoch!==generation||auth.currentUser?.uid!==user!.uid)return;const name=String(token.claims.name||'Member'),photo=String(token.claims.picture||'');return setDoc(doc(tripRef,'profiles',user!.uid),{displayName:name,photoURL:photo});}).catch(report);
   async function changeStatus(itemId:string,next:'OPEN'|'LOCKED'){
    const ref=doc(tripRef,'sections',itemId);
    await runTransaction(db,async tx=>{const current=(await tx.get(ref)).data();if(!current||current.status===next)return;const event=doc(collection(ref,'statusEvents'));tx.set(event,{uid:user!.uid,status:next,createdAt:serverTimestamp()});tx.update(ref,{status:next,statusEventId:event.id});});
   }
   if(organizer){
    const dashboard=el('article');dashboard.className='organizer-dashboard';dashboard.append(el('h3','Organizer dashboard'));
    const summary=el('p'),memberList=el('div'),sectionSummary=el('div');dashboard.append(summary,el('h4','Thành viên đã duyệt'),memberList,el('h4','Trạng thái review'),sectionSummary);content.append(dashboard);fold(dashboard,'Quản lý chuyến đi',true);
    let members=0,pending=0;const refresh=()=>summary.textContent=members+' member · '+pending+' yêu cầu đang chờ';
    childOff.push(onSnapshot(collection(tripRef,'members'),snap=>{members=snap.docs.filter(m=>m.data().role==='MEMBER').length;refresh();memberList.replaceChildren();if(!members)memberList.append(el('p','Chưa có member.'));snap.forEach(m=>{if(m.data().role!=='MEMBER')return;const row=el('div');row.className='member-row';row.append(profileFor(m.id));action(row,'Thu hồi quyền',async()=>{if(!window.confirm('Thu hồi quyền review của thành viên này?'))return false;const event=doc(collection(tripRef,'membershipEvents'));const batch=writeBatch(db);batch.set(event,{uid:m.id,kind:'REVOKED',createdAt:serverTimestamp()});batch.set(m.ref,{role:'REVOKED',membershipEventId:event.id});await batch.commit();});memberList.append(row);});},report));
    const reviewItems=trip.itinerary.filter(x=>x.reviewable);const sectionState=new Map<string,string>();
    for(const item of reviewItems){childOff.push(onSnapshot(doc(tripRef,'sections',item.id),snap=>{sectionState.set(item.id,snap.exists()?String(snap.data().status):'Chưa tạo');sectionSummary.replaceChildren();for(const x of reviewItems){const p=el('p',x.title+' — '+(sectionState.get(x.id)||'Đang tải'));sectionSummary.append(p);}},report));}
    if(permissions.decisions)action(dashboard,'Khóa tất cả review',async()=>{if(!window.confirm('Khóa toàn bộ review?'))return false;for(const item of reviewItems)await changeStatus(item.id,'LOCKED');});
    if(permissions.decisions)action(dashboard,'Mở lại tất cả review',async()=>{if(!window.confirm('Mở lại toàn bộ review?'))return false;for(const item of reviewItems)await changeStatus(item.id,'OPEN');});
    const requests=el('article');requests.append(el('h3','Yêu cầu tham gia'));content.append(requests);fold(requests,'Yêu cầu tham gia',true);
    const list=el('div');requests.append(list);
    childOff.push(onSnapshot(query(collection(tripRef,'requests'),limit(100)),snap=>{
      pending=snap.size;refresh();list.replaceChildren();if(snap.empty)list.append(el('p','Chưa có yêu cầu.'));
      snap.forEach(r=>{const row=el('div');row.append(el('p',String(r.data().displayName||'Member')));if(permissions.join)action(row,'Duyệt',async()=>{const batch=writeBatch(db);const event=doc(collection(tripRef,'membershipEvents'));batch.set(event,{uid:r.id,kind:'JOINED',createdAt:serverTimestamp()});batch.set(doc(tripRef,'members',r.id),{role:'MEMBER',membershipEventId:event.id,joinedAt:serverTimestamp()});batch.delete(r.ref);await batch.commit();});if(permissions.join)action(row,'Từ chối',()=>deleteDoc(r.ref));list.append(row);});
    },report));
    if(permissions.decisions)action(requests,'Khởi tạo review còn thiếu',async()=>{
      for(const item of trip.itinerary.filter(x=>x.reviewable)){
       const ref=doc(tripRef,'sections',item.id);await runTransaction(db,async tx=>{if(!(await tx.get(ref)).exists())tx.set(ref,{title:item.title,value:item.time+' — '+item.detail,revision:1,status:'OPEN'});});
      }
    });
   }
   for(const item of trip.itinerary.filter(x=>x.reviewable)){
    const slot=slots.get(item.id);if(!slot)continue;const card=slot.closest('article');if(card)card.id='activity-'+item.id;slot.replaceChildren();const area=el('div');area.className='inline-review';slot.append(area);
    const ref=doc(tripRef,'sections',item.id);let rowOff:Unsubscribe[]=[];
    childOff.push(onSnapshot(query(collection(ref,'statusEvents'),orderBy('createdAt','desc'),limit(100)),q=>{activitySources.set('status:'+item.id,q.docs.map(e=>({key:e.id,uid:String(e.data().uid),at:timestamp(e.data().createdAt),kind:'decision',section:item.id,message:e.data().status==='LOCKED'?'Đã khóa review':'Đã mở lại review'})));feedLoaded('status:'+item.id);},feedError('status:'+item.id)));
    let refreshVotes:()=>void=()=>{};const clearRow=()=>{overviewEntries.delete(item.id);redrawOverview();voteRefresh.delete(refreshVotes);rowOff.forEach(off=>off());rowOff=[];area.replaceChildren();};childOff.push(clearRow);
    childOff.push(onSnapshot(ref,snap=>{
     clearRow();if(!snap.exists()){area.append(el('p','Chưa mở review.'));return;}
     const s=snap.data();const localStatus=el('p');localStatus.className='inline-status';localStatus.setAttribute('role','status');const meta=el('div');meta.className='inline-meta';const state=el('small',s.status==='OPEN'?'Đang nhận góp ý':'Đã khóa');state.className='review-state';state.dataset.state=s.status;meta.append(state,el('small','v'+s.revision));const doAction=(parent:HTMLElement,label:string,fn:()=>Promise<unknown>)=>action(parent,label,fn,localStatus);const feedback=el('details') as HTMLDetailsElement;feedback.className='inline-feedback';const toggle=el('summary','Các đề xuất');feedback.append(toggle);
     if(organizer&&permissions.decisions){const manage=doAction(meta,s.status==='OPEN'?'Khóa':'Mở lại',()=>changeStatus(item.id,s.status==='OPEN'?'LOCKED':'OPEN'));manage.className='review-manage';manage.setAttribute('aria-label',s.status==='OPEN'?'Khóa review':'Mở review');}
     const voteButtons=new Map<string,HTMLButtonElement>();
     const cast=async(optionId:string,proposalVersion:number,newProposal?:{id:string;value:string;reason:string})=>{
      await runTransaction(db,async tx=>{
       const ballot=doc(ref,'votes',user!.uid);const prev=(await tx.get(ballot)).data();
       if(!newProposal&&prev&&timestamp(prev.updatedAt)>=(joinedAt.get(user!.uid)||0)&&prev.revision===s.revision&&prev.optionId===optionId&&(prev.proposalVersion??0)===proposalVersion)return;
       const event=doc(collection(ref,'voteEvents'));
       if(newProposal)tx.set(doc(ref,'proposals',newProposal.id),{authorId:user!.uid,baseRevision:s.revision,proposedValue:newProposal.value,reason:newProposal.reason,status:'PENDING',createdAt:serverTimestamp()});
       tx.set(ballot,{revision:s.revision,optionId,proposalVersion,eventId:event.id,updatedAt:serverTimestamp()});
       tx.set(event,{uid:user!.uid,revision:s.revision,optionId,proposalVersion,previousOption:prev?.optionId??'',previousRevision:prev?.revision??0,previousVersion:prev?.proposalVersion??0,createdAt:serverTimestamp()});
      });
     };
     if(permissions.decisions&&s.status==='OPEN'){
      const controls=el('div');controls.className='inline-actions';area.append(controls);
      for(const [id,label] of [['agree','Đồng ý']]){
       const btn=doAction(id==='agree'?controls:feedback,label,()=>cast(id,0));btn.setAttribute('aria-pressed','false');btn.classList.add(id==='agree'?'agree-action':'secondary-vote');if(id==='agree')styleButton(btn,'positive');voteButtons.set(id,btn);
      }
      const open=el('button','Góp ý') as HTMLButtonElement;open.type='button';open.className='feedback-action';open.setAttribute('aria-expanded','false');open.onclick=()=>{feedback.open=!feedback.open;};feedback.addEventListener('toggle',()=>open.setAttribute('aria-expanded',String(feedback.open)));controls.append(open);feedback.classList.add('button-controlled');
      const plan=readPlan(item,s.value,s.revision);
      const form=el('div');form.className='proposal-form';
      const time=el('input') as HTMLInputElement;time.value=plan.time;time.placeholder='HH:MM hoặc HH:MM–HH:MM';time.maxLength=11;time.setAttribute('aria-label','Thời điểm đề xuất');
      const place=el('input') as HTMLInputElement;place.value=plan.place;place.maxLength=200;place.setAttribute('aria-label','Địa điểm đề xuất');
      const detail=el('textarea') as HTMLTextAreaElement;detail.value=plan.detail;detail.maxLength=300;detail.setAttribute('aria-label','Nội dung kế hoạch');
      const reason=el('textarea') as HTMLTextAreaElement;reason.placeholder='Lý do (không bắt buộc)';reason.maxLength=2000;reason.setAttribute('aria-label','Lý do góp ý');
      function field(label:string,input:HTMLElement){const l=el('label',label);l.append(input);form.append(l);}
      form.append(el('h4','Đề xuất thay đổi'),el('small','Giữ nguyên các ô không muốn đổi. Chỉ giờ, địa điểm và nội dung được chấp nhận mới công khai; lý do vẫn nội bộ.'));
      field('Thời điểm',time);field('Địa điểm (tên hoặc địa chỉ)',place);field('Nội dung',detail);field('Lý do (tùy chọn)',reason);
      styleButton(doAction(form,'Gửi đề xuất',async()=>{const next={time:time.value.trim(),place:place.value.trim(),detail:detail.value.trim()};if(JSON.stringify(next)===JSON.stringify(plan))throw Error('Cần thay đổi ít nhất một nội dung');const value=encodePlan(next);const id=doc(collection(ref,'proposals')).id;await cast(id,1,{id,value,reason:reason.value.trim()});reason.value='';}),'primary');
      const formFold=document.createElement('details');formFold.className='new-proposal-fold';formFold.append(el('summary','+ Tạo đề xuất mới'),form);feedback.append(formFold);
      open.onclick=()=>{feedback.open=!feedback.open;if(feedback.open&&proposalDocs.length===0)formFold.open=true;};
     }
     const votes=el('p'),proposals=el('div'),history=el('details'),voters=el('details');const meter=el('div');meter.className='consensus-meter';meter.setAttribute('aria-hidden','true');const agreePart=el('span'),alternativePart=el('span'),waitingPart=el('span');meter.append(agreePart,alternativePart,waitingPart);const consensus=el('div');consensus.className='consensus';consensus.append(votes,meter);voters.append(el('summary','Danh sách biểu quyết'));const voterBody=el('div');voters.append(voterBody);history.append(el('summary','Lịch sử phương án được chấp nhận'));votes.className='vote-summary';area.append(consensus,meta,voters,feedback,localStatus);feedback.prepend(proposals);feedback.prepend(toggle);feedback.append(history);
     let voteDocs:{id:string;data:()=>DocumentData}[]=[];let proposalDocs:{id:string;data:()=>DocumentData}[]=[];let ballotsReady=false,proposalsReady=false;
     const validOptions=new Map<string,{version:number;label:string}>();
     const proposalControls=new Map<string,HTMLButtonElement>();
     const comparison=document.createElement('details');comparison.className='proposal-comparison';
     const comparisonTitle=el('summary','So sánh phương án');const comparisonBody=el('div');comparison.append(comparisonTitle,comparisonBody);feedback.insertBefore(comparison,proposals);comparison.hidden=true;
     const comparisonSelect=document.createElement('select');comparisonSelect.setAttribute('aria-label','Chọn đề xuất để so sánh');const comparisonRows=el('div'),comparisonVotes=el('p');comparisonBody.append(comparisonSelect,comparisonVotes,comparisonRows);
     let comparisonCounts=new Map<string,number>(),comparisonTotal=0,comparisonReady=false;
     function drawComparison(){
      const active=proposalDocs.filter(p=>p.data().status==='PENDING'&&p.data().baseRevision===s.revision);
      comparison.hidden=active.length===0;comparisonTitle.textContent='So sánh phương án · '+active.length;
      const selected=comparisonSelect.value;comparisonSelect.replaceChildren();
      for(const p of active){const option=document.createElement('option');option.value=p.id;const d=p.data();option.textContent='Đề xuất #'+p.id.slice(0,8)+' · '+labelFor(d.authorId)+' · v'+(d.version??1);comparisonSelect.append(option);}
      if(active.some(p=>p.id===selected))comparisonSelect.value=selected;
      const p=active.find(p=>p.id===comparisonSelect.value);comparisonRows.replaceChildren();if(!p){comparisonVotes.textContent='';return;}
      const d=p.data();comparisonVotes.textContent=comparisonReady?'Hiện tại: '+(comparisonCounts.get('agree')??0)+'/'+comparisonTotal+' · Đề xuất: '+(comparisonCounts.get(p.id)??0)+'/'+comparisonTotal:'Đang tải kết quả biểu quyết…';
      const labels={time:'Thời điểm',place:'Địa điểm',detail:'Nội dung'};
      for(const field of comparePlans(readPlan(item,s.value,s.revision),readPlan(item,d.proposedValue,d.baseRevision+1))){
       const row=el('div');row.className='comparison-field';row.dataset.changed=String(field.changed);row.append(el('strong',labels[field.key]),el('small',field.changed?'Đã thay đổi':'Giữ nguyên'));
       if(field.changed){const pair=el('div');pair.className='comparison-pair';for(const [label,value] of [['Hiện tại',field.before],['Đề xuất',field.after]]){const cell=el('div');cell.append(el('small',label),el('p',value||'Không có'));pair.append(cell);}row.append(pair);}else row.append(el('p',field.before||'Không có'));comparisonRows.append(row);
      }
      if(d.reason)comparisonRows.append(el('small','Lý do: '+d.reason));
      const note=el('small','So sánh chỉ để tham khảo; Organizer quyết định phương án cuối cùng.');comparisonRows.append(note);
     }
     comparisonSelect.onchange=drawComparison;
     refreshVotes=()=>{
      validOptions.clear();validOptions.set('agree',{version:0,label:'Phương án hiện tại'});
      for(const p of proposalDocs){const d=p.data();if(d.status==='PENDING'&&d.baseRevision===s.revision)validOptions.set(p.id,{version:d.version??1,label:formatPlan(item,d.proposedValue,d.baseRevision+1)});}
      if(!directoryReady||!ballotsReady||!proposalsReady){votes.textContent='Đang tải kết quả…';comparisonReady=false;drawComparison();return;}
      const {groups,own,agreed,voted,total,unvoted:waiting}=tallyBallots(activeMembers,validOptions,s.revision,voteDocs.filter(v=>timestamp(v.data().updatedAt)>=(joinedAt.get(v.id)||0)).map(v=>{const d=v.data();return {uid:v.id,revision:d.revision,optionId:d.optionId,proposalVersion:d.proposalVersion};}),user!.uid);
      comparisonCounts=new Map([...groups].map(([id,uids])=>[id,uids.length]));comparisonTotal=total;comparisonReady=true;drawComparison();
      overviewEntries.set(item.id,{status:s.status,revision:s.revision,agreed,voted,total,alternatives:validOptions.size-1,own});redrawOverview();
      votes.textContent=agreed+'/'+total+' đồng ý · '+(voted-agreed)+' chọn đề xuất · '+(total-voted)+' chưa biểu quyết';agreePart.style.width=(100*agreed/Math.max(1,total))+'%';alternativePart.style.width=(100*(voted-agreed)/Math.max(1,total))+'%';waitingPart.style.width=(100*(total-voted)/Math.max(1,total))+'%';
      const agree=voteButtons.get('agree');if(agree){agree.textContent=(own==='agree'?'✓ Đã đồng ý':'Đồng ý')+' · '+agreed;agree.setAttribute('aria-pressed',String(own==='agree'));}
      for(const [id,btn] of proposalControls){btn.textContent=(own===id?'✓ Đã chọn':'Ủng hộ')+' · '+(groups.get(id)?.length??0);btn.setAttribute('aria-pressed',String(own===id));}
      voterBody.replaceChildren();for(const [id,g] of groups){const label=validOptions.get(id)!.label;voterBody.append(el('h4',label+' · '+g.length+'/'+total));const people=el('div');people.className='voter-list';for(const uid of g)people.append(profileFor(uid));voterBody.append(people);}
      voterBody.append(el('h4','Chưa biểu quyết · '+(total-voted)));const unvoted=el('div');unvoted.className='voter-list';for(const uid of waiting)unvoted.append(profileFor(uid));voterBody.append(unvoted);
      const label='Góp ý · '+(validOptions.size-1);const btn=area.querySelector<HTMLButtonElement>('.feedback-action');if(btn)btn.textContent=label;toggle.textContent='Các đề xuất · '+(validOptions.size-1);
     };voteRefresh.add(refreshVotes);rowOff.push(onSnapshot(collection(ref,'votes'),q=>{voteDocs=q.docs;ballotsReady=true;refreshVotes();},err=>{ballotsReady=false;comparisonReady=false;drawComparison();overviewEntries.delete(item.id);redrawOverview();votes.textContent='Không tải được kết quả';report(err);}));
     if(organizer){rowOff.push(onSnapshot(query(collection(ref,'voteEvents'),orderBy('createdAt','desc'),limit(100)),q=>{
      auditSources.set('vote:'+item.id,q.docs.map(e=>{const d=e.data();const describe=(id:string,rev:number,version:number)=>id==='agree'?'Phương án hiện tại (rev '+rev+')':id==='neutral'?'Trung lập (cũ)':id==='disagree'?'Không đồng ý (cũ)':id?'Đề xuất #'+id.slice(0,8)+' (v'+version+', rev '+rev+')':'Chưa vote';return {key:e.id,uid:String(d.uid),at:timestamp(d.createdAt),kind:'vote',section:item.id,message:describe(d.previousOption,d.previousRevision,d.previousVersion)+' → '+describe(d.optionId,d.revision,d.proposalVersion)};}));feedLoaded('vote:'+item.id);
     },feedError('vote:'+item.id)));}
     function showProposals(){
      proposalControls.clear();proposals.replaceChildren(el('h4','Các phương án đề xuất'));
      if(!proposalDocs.length)proposals.append(el('small','Chưa có đề xuất.'));
      for(const d of [...proposalDocs].sort((a,b)=>{const rank=(d:{data:()=>DocumentData})=>d.data().status==='PENDING'&&d.data().baseRevision===s.revision?0:1;return rank(a)-rank(b);})){const x=d.data();const entry=doc(ref,'proposals',d.id),card=el('div');card.className='proposal-card';card.append(el('small','Đề xuất #'+d.id.slice(0,8)),profileFor(x.authorId),el('p',formatPlan(item,x.proposedValue,x.baseRevision+1)));if(x.reason)card.append(el('small',String(x.reason)));const proposalState=el('small',(x.status==='PENDING'?(x.baseRevision!==s.revision?'Đã lỗi thời':'Chờ duyệt'):x.status==='ACCEPTED'?'Đã chấp nhận':x.status==='REJECTED'?'Đã từ chối':x.status==='WITHDRAWN'?'Đã rút':String(x.status))+' · Phiên bản '+(x.version??1));proposalState.className='proposal-state';card.append(proposalState);
       if(permissions.decisions&&x.status==='PENDING'&&x.baseRevision===s.revision&&s.status==='OPEN'){
        const support=doAction(card,'Ủng hộ',()=>cast(d.id,x.version??1));support.setAttribute('aria-pressed','false');proposalControls.set(d.id,support);
        if(x.authorId===user!.uid){
         const editor=document.createElement('details');editor.className='proposal-editor';editor.append(el('summary','Sửa đề xuất'));
         const original=readPlan(item,x.proposedValue,x.baseRevision+1);
         const time=document.createElement('input');time.value=original.time;time.setAttribute('aria-label','Sửa thời điểm');time.maxLength=11;
         const place=document.createElement('input');place.value=original.place;place.setAttribute('aria-label','Sửa địa điểm');place.maxLength=200;
         const detail=document.createElement('textarea');detail.value=original.detail;detail.setAttribute('aria-label','Sửa nội dung');detail.maxLength=300;
         const reason=document.createElement('textarea');reason.value=String(x.reason||'');reason.setAttribute('aria-label','Sửa lý do');reason.maxLength=2000;
         for(const [label,input] of [['Thời điểm',time],['Địa điểm',place],['Nội dung',detail],['Lý do (tùy chọn)',reason]] as const){const field=el('label',label);field.append(input);editor.append(field);}
         editor.append(el('small','Đổi thời điểm, địa điểm hoặc nội dung sẽ yêu cầu mọi người biểu quyết lại. Chỉ sửa lý do sẽ giữ nguyên vote.'));
         doAction(editor,'Lưu chỉnh sửa',async()=>{
          const next={time:time.value.trim(),place:place.value.trim(),detail:detail.value.trim()};
          const changed=JSON.stringify(next)!==JSON.stringify(original);
          const value=changed?encodePlan(next):String(x.proposedValue),why=reason.value.trim();
          if(!changed&&why===String(x.reason||''))throw Error('Chưa có thay đổi');
          if(changed&&!window.confirm('Lưu phương án mới? Các vote cho phiên bản trước sẽ không còn được tính.'))return false;
          await runTransaction(db,async tx=>{
           const current=(await tx.get(entry)).data();
           if(!current||current.status!=='PENDING'||current.baseRevision!==s.revision||current.proposedValue!==x.proposedValue||current.reason!==x.reason||(current.version??1)!==(x.version??1))throw Error('Đề xuất đã thay đổi; mở lại để chỉnh sửa');
           const event=doc(collection(entry,'edits'));const version=(current.version??1)+(changed?1:0);
           tx.set(event,{authorId:user!.uid,createdAt:serverTimestamp(),previousValue:current.proposedValue,previousReason:current.reason,previousVersion:current.version??1,value,reason:why,version});
           tx.update(entry,{proposedValue:value,reason:why,version,editId:event.id});
          });
         });card.append(editor);
         styleButton(doAction(card,'Rút đề xuất',()=>updateDoc(entry,{status:'WITHDRAWN',withdrawnAt:serverTimestamp()})),'danger');
        }
        if(organizer)doAction(card,'Chấp nhận',async()=>{if(!window.confirm('Chấp nhận đề xuất và cập nhật kế hoạch công khai?'))return false;await runTransaction(db,async tx=>{const current=await tx.get(ref),proposal=await tx.get(entry);const a=current.data(),b=proposal.data();if(!a||!b||a.status!=='OPEN'||b.status!=='PENDING'||a.revision!==b.baseRevision||(b.version??1)!==(x.version??1)||b.proposedValue!==x.proposedValue)throw Error('Đề xuất đã thay đổi; hãy xem lại trước khi chấp nhận');tx.update(entry,{status:'ACCEPTED',resolvedAt:serverTimestamp(),resolvedBy:user!.uid});tx.update(ref,{value:b.proposedValue,revision:a.revision+1,status:'OPEN',acceptedProposalId:d.id});});});
       }
       if(permissions.decisions&&organizer&&x.status==='PENDING')doAction(card,'Từ chối',()=>updateDoc(entry,{status:'REJECTED',resolvedAt:serverTimestamp(),resolvedBy:user!.uid}));
       if(x.editId&&(organizer||x.authorId===user!.uid)){const edits=document.createElement('details');edits.append(el('summary','Lịch sử chỉnh sửa'));const body=el('div');edits.append(body);edits.addEventListener('toggle',async()=>{if(!edits.open)return;body.replaceChildren(el('small','Đang tải…'));try{const q=await getDocs(query(collection(entry,'edits'),orderBy('createdAt','desc'),limit(100)));body.replaceChildren();for(const e of q.docs){const h=e.data();body.append(el('p','v'+h.previousVersion+' → v'+h.version+' · '+(h.createdAt?.toDate?.().toLocaleString('vi-VN',{timeZone:trip.timezone})||'Đang đồng bộ')),el('small','Trước: '+formatPlan(item,h.previousValue,x.baseRevision+1)+(h.previousReason?' · '+h.previousReason:'')),el('small','Sau: '+formatPlan(item,h.value,x.baseRevision+1)+(h.reason?' · '+h.reason:'')));}if(q.size===100)body.append(el('small','Hiển thị tối đa 100 lần chỉnh sửa gần nhất.'));}catch(err){body.replaceChildren(el('p','Không tải được lịch sử.'));report(err);}});card.append(edits);}
       proposals.append(card);
      }
     }
     rowOff.push(onSnapshot(collection(ref,'proposals'),q=>{proposalDocs=q.docs;proposalsReady=true;
      const entries:ActivityEntry[]=[];
      for(const p of q.docs){const d=p.data(),label='Đề xuất #'+p.id.slice(0,8);entries.push({key:p.id+':created',uid:String(d.authorId),at:timestamp(d.createdAt),kind:'proposal',section:item.id,message:'Đã gửi '+label});if(d.status==='WITHDRAWN'&&d.withdrawnAt)entries.push({key:p.id+':withdrawn',uid:String(d.authorId),at:timestamp(d.withdrawnAt),kind:'proposal',section:item.id,message:'Đã rút '+label});if(d.status==='ACCEPTED'||d.status==='REJECTED')entries.push({key:p.id+':resolved',uid:String(d.resolvedBy||ownerId),at:timestamp(d.resolvedAt),kind:'decision',section:item.id,message:(d.status==='ACCEPTED'?'Đã chấp nhận: ':'Đã từ chối: ')+formatPlan(item,d.proposedValue,d.baseRevision+1)});}
      activitySources.set('proposal:'+item.id,entries);feedLoaded('proposal:'+item.id);showProposals();refreshVotes();history.replaceChildren(el('summary','Lịch sử phương án được chấp nhận'));const initial=el('p','Revision 1 · '+item.time+' — '+item.detail);history.append(initial);const accepted=q.docs.map(d=>d.data()).filter(d=>d.status==='ACCEPTED').sort((a,b)=>a.baseRevision-b.baseRevision);for(const a of accepted){const date=a.resolvedAt?.toDate?.();history.append(el('p','Revision '+(a.baseRevision+1)+' · '+formatPlan(item,a.proposedValue,a.baseRevision+1)),el('small',date?date.toLocaleString('vi-VN',{timeZone:trip.timezone}):'Đang đồng bộ thời gian'));}},feedError('proposal:'+item.id)));
    },report));
   }
  }
 },report);
 return ()=>{generation++;authOff();stop();panel.remove();};
}
