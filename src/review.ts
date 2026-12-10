import {auth,db,google} from './firebase';
import {onAuthStateChanged,signInWithPopup,signOut,getIdTokenResult} from 'firebase/auth';
import {doc,collection,onSnapshot,setDoc,addDoc,updateDoc,deleteDoc,serverTimestamp,query,limit,writeBatch,runTransaction,orderBy,getDocs} from 'firebase/firestore';
import type {Unsubscribe,DocumentData} from 'firebase/firestore';
import type {Trip} from './types';
import {readPlan,encodePlan,formatPlan} from './plan-value';
function el(tag:string,text=''){const e=document.createElement(tag);e.textContent=text;return e;}
function person(name:string,photo:string){const row=el('span');row.className='person';const avatar=el('span',name.trim().charAt(0).toUpperCase()||'?');avatar.className='person-avatar';if(/^https:\/\/[a-zA-Z0-9.-]*googleusercontent\.com\//.test(photo)){const img=document.createElement('img');img.src=photo;img.alt='';img.referrerPolicy='no-referrer';img.loading='lazy';img.onerror=()=>img.remove();avatar.append(img);}row.append(avatar,el('span',name));return row;}
export function mountReview(root:HTMLElement,trip:Trip,slots:Map<string,HTMLElement>){
 const panel=el('div');panel.className='review-panel';root.append(panel);
 const status=el('p');status.className='status';status.setAttribute('role','status');
 const account=el('div'),access=el('div'),content=el('div');panel.append(status,account,access,content);
 const tripRef=doc(db,'trips',trip.id);
 let subscriptions:Unsubscribe[]=[],generation=0;
 function gate(message:string){for(const slot of slots.values()){slot.replaceChildren();const a=el('a',message) as HTMLAnchorElement;a.href='#review';slot.append(a);}}
 gate('Đăng nhập để đồng ý hoặc góp ý');
 const report=(err:unknown)=>{status.textContent='Không thực hiện được: '+(err instanceof Error?err.message:String(err));};
 function action(parent:HTMLElement,label:string,fn:()=>Promise<unknown>,feedback:HTMLElement=status){const b=el('button',label) as HTMLButtonElement;b.type='button';b.onclick=async()=>{b.disabled=true;feedback.textContent='';try{const result=await fn();feedback.textContent=result===false?'Đã hủy.':'Đã lưu.';}catch(e){feedback.textContent='Không thực hiện được: '+(e instanceof Error?e.message:String(e));}finally{b.disabled=false;}};parent.append(b);return b;}
 function stop(){for(const off of subscriptions)off();subscriptions=[];}
 onAuthStateChanged(auth,user=>{
  stop();const epoch=++generation;account.replaceChildren();access.replaceChildren();content.replaceChildren();status.textContent='';
  if(!user){gate('Đăng nhập để đồng ý hoặc góp ý');account.append(el('p','Đăng nhập Google để xin quyền review. Guest vẫn xem được kế hoạch.'));action(account,'Đăng nhập Google',()=>signInWithPopup(auth,google));return;}
  gate('Đang kiểm tra quyền review…');account.append(person(user.displayName||'Member',user.photoURL||''),el('small','UID: '+user.uid));action(account,'Đăng xuất',()=>signOut(auth));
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
      if(m.exists()&&m.data().role==='MEMBER'){access.append(el('p','Member đã được duyệt'));action(access,'Rời nhóm',async()=>{if(!window.confirm('Rời nhóm? Bạn sẽ mất quyền review và sự kiện này sẽ được ghi lại cho nhóm.'))return;const event=doc(collection(tripRef,'departures'));const batch=writeBatch(db);batch.set(event,{uid:user.uid,createdAt:serverTimestamp()});batch.set(membership,{role:'LEFT',departureId:event.id});await batch.commit();});render(false,String(snap.data().ownerId));}
      else{requestOff=onSnapshot(request,r=>{gate(r.exists()?'Đang chờ Organizer duyệt':'Gửi yêu cầu tham gia để góp ý');access.replaceChildren(el('p',r.exists()?'Yêu cầu đang chờ duyệt.':'Chưa có quyền review. Organizer cần duyệt yêu cầu.'));if(!r.exists())action(access,'Gửi yêu cầu tham gia',()=>setDoc(request,{displayName:(user.displayName||'Member').slice(0,100),createdAt:serverTimestamp()}));},report);}
    },report);
  },report));
  function render(organizer:boolean,ownerId:string){
   clearChildren();
   const profiles=new Map<string,{displayName:string;photoURL:string}>();
   const activeMembers=new Set<string>([ownerId]);
   let directoryReady=false;
   const roster=el('article');roster.className='group-directory';roster.append(el('h3','Thành viên nhóm'));const people=el('div');roster.append(people);content.append(roster);
   const activity=el('article');activity.append(el('h3','Hoạt động nhóm'));const events=el('div');activity.append(events);content.append(activity);
   let departures:{uid:string;date:string}[]=[];
   const labelFor=(uid:string)=>profiles.get(uid)?.displayName||(uid===ownerId?'Organizer':'Member '+uid.slice(0,8));
   const profileFor=(uid:string)=>person(labelFor(uid),profiles.get(uid)?.photoURL||'');
   const voteRefresh=new Set<()=>void>();
   const redraw=()=>{people.replaceChildren();for(const uid of activeMembers){const row=el('div');row.className='member-row';row.append(profileFor(uid),el('small',uid===ownerId?'Organizer':'Member'));people.append(row);}events.replaceChildren();if(!departures.length)events.append(el('small','Chưa có sự kiện rời nhóm.'));for(const e of departures){const row=el('p');row.append(profileFor(e.uid),document.createTextNode(' đã rời nhóm · '+e.date));events.append(row);}for(const refresh of voteRefresh)refresh();};
   childOff.push(onSnapshot(collection(tripRef,'profiles'),q=>{profiles.clear();q.forEach(p=>profiles.set(p.id,{displayName:String(p.data().displayName),photoURL:String(p.data().photoURL)}));redraw();},report));
   childOff.push(onSnapshot(collection(tripRef,'members'),q=>{activeMembers.clear();activeMembers.add(ownerId);q.forEach(m=>{if(m.data().role==='MEMBER')activeMembers.add(m.id);});directoryReady=true;redraw();},report));
   childOff.push(onSnapshot(query(collection(tripRef,'departures'),orderBy('createdAt','desc'),limit(100)),q=>{departures=q.docs.map(e=>({uid:String(e.data().uid),date:e.data().createdAt?.toDate?.().toLocaleString('vi-VN',{timeZone:trip.timezone})||'Đang đồng bộ'}));redraw();},report));
   const profileEpoch=generation;
   void getIdTokenResult(user!).then(token=>{if(profileEpoch!==generation||auth.currentUser?.uid!==user!.uid)return;const name=String(token.claims.name||'Member'),photo=String(token.claims.picture||'');return setDoc(doc(tripRef,'profiles',user!.uid),{displayName:name,photoURL:photo});}).catch(report);
   if(organizer){
    const dashboard=el('article');dashboard.className='organizer-dashboard';dashboard.append(el('h3','Organizer dashboard'));
    const summary=el('p'),memberList=el('div'),sectionSummary=el('div');dashboard.append(summary,el('h4','Thành viên đã duyệt'),memberList,el('h4','Trạng thái review'),sectionSummary);content.append(dashboard);
    let members=0,pending=0;const refresh=()=>summary.textContent=members+' member · '+pending+' yêu cầu đang chờ';
    childOff.push(onSnapshot(collection(tripRef,'members'),snap=>{members=snap.docs.filter(m=>m.data().role==='MEMBER').length;refresh();memberList.replaceChildren();if(!members)memberList.append(el('p','Chưa có member.'));snap.forEach(m=>{if(m.data().role!=='MEMBER')return;const row=el('div');row.className='member-row';row.append(el('small',m.id));action(row,'Thu hồi quyền',async()=>{if(!window.confirm('Thu hồi quyền review của thành viên này?'))return;await deleteDoc(m.ref);});memberList.append(row);});},report));
    const reviewItems=trip.itinerary.filter(x=>x.reviewable);const sectionState=new Map<string,string>();
    for(const item of reviewItems){childOff.push(onSnapshot(doc(tripRef,'sections',item.id),snap=>{sectionState.set(item.id,snap.exists()?String(snap.data().status):'Chưa tạo');sectionSummary.replaceChildren();for(const x of reviewItems){const p=el('p',x.title+' — '+(sectionState.get(x.id)||'Đang tải'));sectionSummary.append(p);}},report));}
    action(dashboard,'Khóa tất cả review',async()=>{if(!window.confirm('Khóa toàn bộ review?'))return;await runTransaction(db,async tx=>{const refs=reviewItems.map(x=>doc(tripRef,'sections',x.id));const snaps=await Promise.all(refs.map(r=>tx.get(r)));snaps.forEach((s,i)=>{if(s.exists())tx.update(refs[i],{status:'LOCKED'});});});});
    action(dashboard,'Mở lại tất cả review',async()=>{if(!window.confirm('Mở lại toàn bộ review?'))return;await runTransaction(db,async tx=>{const refs=reviewItems.map(x=>doc(tripRef,'sections',x.id));const snaps=await Promise.all(refs.map(r=>tx.get(r)));snaps.forEach((s,i)=>{if(s.exists())tx.update(refs[i],{status:'OPEN'});});});});
    const requests=el('article');requests.append(el('h3','Yêu cầu tham gia'));content.append(requests);
    const list=el('div');requests.append(list);
    childOff.push(onSnapshot(query(collection(tripRef,'requests'),limit(100)),snap=>{
      pending=snap.size;refresh();list.replaceChildren();if(snap.empty)list.append(el('p','Chưa có yêu cầu.'));
      snap.forEach(r=>{const row=el('div');row.append(el('p',String(r.data().displayName||'Member')));action(row,'Approve',async()=>{const batch=writeBatch(db);batch.set(doc(tripRef,'members',r.id),{role:'MEMBER'});batch.delete(r.ref);await batch.commit();});action(row,'Reject',()=>deleteDoc(r.ref));list.append(row);});
    },report));
    action(requests,'Khởi tạo review còn thiếu',async()=>{
      const {getDoc}=await import('firebase/firestore');
      for(const item of trip.itinerary.filter(x=>x.reviewable)){
       const ref=doc(tripRef,'sections',item.id);if(!(await getDoc(ref)).exists())await setDoc(ref,{title:item.title,value:item.time+' — '+item.detail,revision:1,status:'OPEN'});
      }
    });
   }
   for(const item of trip.itinerary.filter(x=>x.reviewable)){
    const slot=slots.get(item.id);if(!slot)continue;slot.replaceChildren();const area=el('div');area.className='inline-review';slot.append(area);
    const ref=doc(tripRef,'sections',item.id);let rowOff:Unsubscribe[]=[];
    let refreshVotes:()=>void=()=>{};const clearRow=()=>{voteRefresh.delete(refreshVotes);rowOff.forEach(off=>off());rowOff=[];area.replaceChildren();};childOff.push(clearRow);
    childOff.push(onSnapshot(ref,snap=>{
     clearRow();if(!snap.exists()){area.append(el('p','Chưa mở review.'));return;}
     const s=snap.data();const localStatus=el('p');localStatus.className='inline-status';localStatus.setAttribute('role','status');const meta=el('div');meta.className='inline-meta';const state=el('small',s.status==='OPEN'?'Đang nhận góp ý':'Đã khóa');state.className='review-state';state.dataset.state=s.status;meta.append(state,el('small','v'+s.revision));const doAction=(parent:HTMLElement,label:string,fn:()=>Promise<unknown>)=>action(parent,label,fn,localStatus);const feedback=el('details') as HTMLDetailsElement;feedback.className='inline-feedback';const toggle=el('summary','Thảo luận');feedback.append(toggle);
     if(organizer){const manage=doAction(meta,s.status==='OPEN'?'Khóa':'Mở lại',()=>updateDoc(ref,{status:s.status==='OPEN'?'LOCKED':'OPEN'}));manage.className='review-manage';manage.setAttribute('aria-label',s.status==='OPEN'?'Khóa review':'Mở review');}
     const voteButtons=new Map<string,HTMLButtonElement>();
     const cast=async(optionId:string,proposalVersion:number,newProposal?:{id:string;value:string;reason:string})=>{
      await runTransaction(db,async tx=>{
       const ballot=doc(ref,'votes',user!.uid);const prev=(await tx.get(ballot)).data();
       if(!newProposal&&prev&&prev.revision===s.revision&&prev.optionId===optionId&&(prev.proposalVersion??0)===proposalVersion)return;
       const event=doc(collection(ref,'voteEvents'));
       if(newProposal)tx.set(doc(ref,'proposals',newProposal.id),{authorId:user!.uid,baseRevision:s.revision,proposedValue:newProposal.value,reason:newProposal.reason,status:'PENDING',createdAt:serverTimestamp()});
       tx.set(ballot,{revision:s.revision,optionId,proposalVersion,eventId:event.id,updatedAt:serverTimestamp()});
       tx.set(event,{uid:user!.uid,revision:s.revision,optionId,proposalVersion,previousOption:prev?.optionId??'',previousRevision:prev?.revision??0,previousVersion:prev?.proposalVersion??0,createdAt:serverTimestamp()});
      });
     };
     if(s.status==='OPEN'){
      const controls=el('div');controls.className='inline-actions';area.append(controls);
      for(const [id,label] of [['agree','Đồng ý']]){
       const btn=doAction(id==='agree'?controls:feedback,label,()=>cast(id,0));btn.setAttribute('aria-pressed','false');btn.className=id==='agree'?'agree-action':'secondary-vote';voteButtons.set(id,btn);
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
      doAction(form,'Gửi đề xuất',async()=>{const next={time:time.value.trim(),place:place.value.trim(),detail:detail.value.trim()};if(JSON.stringify(next)===JSON.stringify(plan))throw Error('Cần thay đổi ít nhất một nội dung');const value=encodePlan(next);const id=doc(collection(ref,'proposals')).id;await cast(id,1,{id,value,reason:reason.value.trim()});reason.value='';});
      feedback.append(form);
     }
     const votes=el('p'),proposals=el('div'),history=el('details'),voters=el('details');voters.append(el('summary','Danh sách biểu quyết'));const voterBody=el('div');voters.append(voterBody);history.append(el('summary','Lịch sử phương án được chấp nhận'));votes.className='vote-summary';area.append(votes,meta,voters,feedback,localStatus);feedback.append(proposals,history);
     let voteDocs:{id:string;data:()=>DocumentData}[]=[];let proposalDocs:{id:string;data:()=>DocumentData}[]=[];let ballotsReady=false,proposalsReady=false;
     const validOptions=new Map<string,{version:number;label:string}>();
     const proposalControls=new Map<string,HTMLButtonElement>();
     refreshVotes=()=>{
      validOptions.clear();validOptions.set('agree',{version:0,label:'Phương án hiện tại'});
      for(const p of proposalDocs){const d=p.data();if(d.status==='PENDING'&&d.baseRevision===s.revision)validOptions.set(p.id,{version:d.version??1,label:formatPlan(item,d.proposedValue,d.baseRevision+1)});}
      if(!directoryReady||!ballotsReady||!proposalsReady){votes.textContent='Đang tải kết quả…';return;}
      const groups=new Map<string,string[]>();for(const id of validOptions.keys())groups.set(id,[]);
      let own='';for(const v of voteDocs){const d=v.data(),option=validOptions.get(d.optionId);if(activeMembers.has(v.id)&&d.revision===s.revision&&option&&(d.proposalVersion??0)===option.version){groups.get(d.optionId)!.push(v.id);if(v.id===user!.uid)own=d.optionId;}}
      const agreed=groups.get('agree')!.length;const voted=[...groups.values()].reduce((sum,g)=>sum+g.length,0);const total=activeMembers.size;
      votes.textContent=agreed+'/'+total+' đồng ý · '+(voted-agreed)+' chọn đề xuất · '+(total-voted)+' chưa biểu quyết';
      const agree=voteButtons.get('agree');if(agree){agree.textContent=(own==='agree'?'✓ Đã đồng ý':'Đồng ý')+' · '+agreed;agree.setAttribute('aria-pressed',String(own==='agree'));}
      for(const [id,btn] of proposalControls){btn.textContent=(own===id?'✓ Đã chọn':'Ủng hộ')+' · '+(groups.get(id)?.length??0);btn.setAttribute('aria-pressed',String(own===id));}
      voterBody.replaceChildren();for(const [id,g] of groups){const label=validOptions.get(id)!.label;voterBody.append(el('h4',label+' · '+g.length+'/'+total));const people=el('div');people.className='voter-list';for(const uid of g)people.append(profileFor(uid));voterBody.append(people);}
      const selected=new Set([...groups.values()].flat());voterBody.append(el('h4','Chưa biểu quyết · '+(total-voted)));const unvoted=el('div');unvoted.className='voter-list';for(const uid of activeMembers)if(!selected.has(uid))unvoted.append(profileFor(uid));voterBody.append(unvoted);
      const label='Góp ý · '+(validOptions.size-1);const btn=area.querySelector<HTMLButtonElement>('.feedback-action');if(btn)btn.textContent=label;toggle.textContent='Các đề xuất · '+(validOptions.size-1);
     };voteRefresh.add(refreshVotes);rowOff.push(onSnapshot(collection(ref,'votes'),q=>{voteDocs=q.docs;ballotsReady=true;refreshVotes();},report));
     if(organizer){const audit=el('details');audit.className='ballot-audit';audit.append(el('summary','Lịch sử biểu quyết (Organizer)'));const auditBody=el('div');audit.append(auditBody);feedback.append(audit);rowOff.push(onSnapshot(query(collection(ref,'voteEvents'),orderBy('createdAt','desc'),limit(100)),q=>{auditBody.replaceChildren();for(const e of q.docs){const d=e.data();const describe=(id:string)=>id==='agree'?'Phương án hiện tại':id||'Chưa vote';const p=el('p');p.append(profileFor(d.uid),document.createTextNode(' · '+describe(d.previousOption)+' → '+describe(d.optionId)+' · '+(d.createdAt?.toDate?.().toLocaleString('vi-VN',{timeZone:trip.timezone})||'Đang đồng bộ')));auditBody.append(p);}if(q.empty)auditBody.append(el('small','Chưa có lịch sử.'));},report));}
     function showProposals(){
      proposalControls.clear();proposals.replaceChildren(el('h4','Các phương án đề xuất'));
      if(!proposalDocs.length)proposals.append(el('small','Chưa có đề xuất.'));
      for(const d of proposalDocs){const x=d.data();const entry=doc(ref,'proposals',d.id),card=el('div');card.className='proposal-card';card.append(profileFor(x.authorId),el('p',formatPlan(item,x.proposedValue,x.baseRevision+1)));if(x.reason)card.append(el('small',String(x.reason)));card.append(el('small',(x.status==='PENDING'&&x.baseRevision!==s.revision?'Đã lỗi thời':String(x.status))+' · Phiên bản '+(x.version??1)));
       if(x.status==='PENDING'&&x.baseRevision===s.revision&&s.status==='OPEN'){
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
         doAction(card,'Rút đề xuất',()=>updateDoc(entry,{status:'WITHDRAWN'}));
        }
        if(organizer)doAction(card,'Accept',async()=>{if(!window.confirm('Chấp nhận đề xuất và cập nhật kế hoạch công khai?'))return;await runTransaction(db,async tx=>{const current=await tx.get(ref),proposal=await tx.get(entry);const a=current.data(),b=proposal.data();if(!a||!b||a.status!=='OPEN'||b.status!=='PENDING'||a.revision!==b.baseRevision)throw Error('Đề xuất đã lỗi thời');tx.update(entry,{status:'ACCEPTED',resolvedAt:serverTimestamp(),resolvedBy:user!.uid});tx.update(ref,{value:b.proposedValue,revision:a.revision+1,status:'OPEN',acceptedProposalId:d.id});});});
       }
       if(organizer&&x.status==='PENDING')doAction(card,'Reject',()=>updateDoc(entry,{status:'REJECTED',resolvedAt:serverTimestamp(),resolvedBy:user!.uid}));
       if(x.editId){const edits=document.createElement('details');edits.append(el('summary','Lịch sử chỉnh sửa'));const body=el('div');edits.append(body);edits.addEventListener('toggle',async()=>{if(!edits.open)return;body.replaceChildren(el('small','Đang tải…'));try{const q=await getDocs(query(collection(entry,'edits'),orderBy('createdAt','desc'),limit(100)));body.replaceChildren();for(const e of q.docs){const h=e.data();body.append(el('p','v'+h.previousVersion+' → v'+h.version+' · '+(h.createdAt?.toDate?.().toLocaleString('vi-VN',{timeZone:trip.timezone})||'Đang đồng bộ')),el('small','Trước: '+formatPlan(item,h.previousValue,x.baseRevision+1)+(h.previousReason?' · '+h.previousReason:'')),el('small','Sau: '+formatPlan(item,h.value,x.baseRevision+1)+(h.reason?' · '+h.reason:'')));}if(q.size===100)body.append(el('small','Hiển thị tối đa 100 lần chỉnh sửa gần nhất.'));}catch(err){body.replaceChildren(el('p','Không tải được lịch sử.'));report(err);}});card.append(edits);}
       proposals.append(card);
      }
     }
     rowOff.push(onSnapshot(collection(ref,'proposals'),q=>{proposalDocs=q.docs;proposalsReady=true;showProposals();refreshVotes();history.replaceChildren(el('summary','Lịch sử phương án được chấp nhận'));const initial=el('p','Revision 1 · '+item.time+' — '+item.detail);history.append(initial);const accepted=q.docs.map(d=>d.data()).filter(d=>d.status==='ACCEPTED').sort((a,b)=>a.baseRevision-b.baseRevision);for(const a of accepted){const date=a.resolvedAt?.toDate?.();history.append(el('p','Revision '+(a.baseRevision+1)+' · '+formatPlan(item,a.proposedValue,a.baseRevision+1)),el('small',date?date.toLocaleString('vi-VN',{timeZone:trip.timezone}):'Đang đồng bộ thời gian'));}},report));
    },report));
   }
  }
 },report);
}
