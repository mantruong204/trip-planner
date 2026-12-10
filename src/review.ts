import {auth,db,google} from './firebase';
import {onAuthStateChanged,signInWithPopup,signOut} from 'firebase/auth';
import {doc,collection,onSnapshot,setDoc,addDoc,updateDoc,deleteDoc,serverTimestamp,query,limit,writeBatch,runTransaction} from 'firebase/firestore';
import type {Unsubscribe,DocumentData} from 'firebase/firestore';
import type {Trip} from './types';
function el(tag:string,text=''){const e=document.createElement(tag);e.textContent=text;return e;}
export function mountReview(root:HTMLElement,trip:Trip){
 const panel=el('div');panel.className='review-panel';root.append(panel);
 const status=el('p');status.className='status';status.setAttribute('role','status');
 const account=el('div'),access=el('div'),content=el('div');panel.append(status,account,access,content);
 const tripRef=doc(db,'trips',trip.id);
 let subscriptions:Unsubscribe[]=[],generation=0;
 const report=(err:unknown)=>{status.textContent='Không thực hiện được: '+(err instanceof Error?err.message:String(err));};
 function action(parent:HTMLElement,label:string,fn:()=>Promise<unknown>){const b=el('button',label) as HTMLButtonElement;b.type='button';b.onclick=async()=>{b.disabled=true;status.textContent='';try{await fn();status.textContent='Đã lưu.';}catch(e){report(e);}finally{b.disabled=false;}};parent.append(b);return b;}
 function stop(){for(const off of subscriptions)off();subscriptions=[];}
 onAuthStateChanged(auth,user=>{
  stop();const epoch=++generation;account.replaceChildren();access.replaceChildren();content.replaceChildren();status.textContent='';
  if(!user){account.append(el('p','Đăng nhập Google để xin quyền review. Guest vẫn xem được kế hoạch.'));action(account,'Đăng nhập Google',()=>signInWithPopup(auth,google));return;}
  account.append(el('p','Đã đăng nhập: '+(user.displayName||'Member')),el('small','UID: '+user.uid));action(account,'Đăng xuất',()=>signOut(auth));
  const membership=doc(tripRef,'members',user.uid);
  const request=doc(tripRef,'requests',user.uid);
  let memberOff:Unsubscribe|undefined,requestOff:Unsubscribe|undefined,childOff:Unsubscribe[]=[];
  const clearChildren=()=>{for(const off of childOff)off();childOff=[];content.replaceChildren();};
  subscriptions.push(()=>{memberOff?.();requestOff?.();clearChildren();});
  subscriptions.push(onSnapshot(tripRef,snap=>{
    if(epoch!==generation)return;
    memberOff?.();requestOff?.();clearChildren();access.replaceChildren();
    if(!snap.exists()){access.append(el('p','Organizer chưa khởi tạo review cho chuyến này.'));return;}
    const organizer=snap.data().ownerId===user.uid;
    if(organizer){access.append(el('p','Organizer'));render(true);return;}
    memberOff=onSnapshot(membership,m=>{
      requestOff?.();clearChildren();access.replaceChildren();
      if(m.exists()&&m.data().role==='MEMBER'){access.append(el('p','Member đã được duyệt'));render(false);}
      else{requestOff=onSnapshot(request,r=>{access.replaceChildren(el('p',r.exists()?'Yêu cầu đang chờ duyệt.':'Chưa có quyền review. Organizer cần duyệt yêu cầu.'));if(!r.exists())action(access,'Gửi yêu cầu tham gia',()=>setDoc(request,{displayName:(user.displayName||'Member').slice(0,100),createdAt:serverTimestamp()}));},report);}
    },report);
  },report));
  function render(organizer:boolean){
   clearChildren();
   if(organizer){
    const dashboard=el('article');dashboard.className='organizer-dashboard';dashboard.append(el('h3','Organizer dashboard'));
    const summary=el('p'),memberList=el('div'),sectionSummary=el('div');dashboard.append(summary,el('h4','Thành viên đã duyệt'),memberList,el('h4','Trạng thái review'),sectionSummary);content.append(dashboard);
    let members=0,pending=0;const refresh=()=>summary.textContent=members+' member · '+pending+' yêu cầu đang chờ';
    childOff.push(onSnapshot(collection(tripRef,'members'),snap=>{members=snap.size;refresh();memberList.replaceChildren();if(snap.empty)memberList.append(el('p','Chưa có member.'));snap.forEach(m=>{const row=el('div');row.className='member-row';row.append(el('small',m.id));action(row,'Thu hồi quyền',async()=>{if(!window.confirm('Thu hồi quyền review của thành viên này?'))return;await deleteDoc(m.ref);});memberList.append(row);});},report));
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
    const card=el('article');card.append(el('h3',item.title));const area=el('div');card.append(area);content.append(card);
    const ref=doc(tripRef,'sections',item.id);let rowOff:Unsubscribe[]=[];
    const clearRow=()=>{rowOff.forEach(off=>off());rowOff=[];area.replaceChildren();};childOff.push(clearRow);
    childOff.push(onSnapshot(ref,snap=>{
     clearRow();if(!snap.exists()){area.append(el('p','Chưa mở review.'));return;}
     const s=snap.data();area.append(el('p',String(s.value)),el('small','Revision '+s.revision+' · '+s.status));
     if(organizer)action(area,s.status==='OPEN'?'Khóa review':'Mở review',()=>updateDoc(ref,{status:s.status==='OPEN'?'LOCKED':'OPEN'}));
     const voteButtons=new Map<string,HTMLButtonElement>();
     if(s.status==='OPEN'){
      const controls=el('div');area.append(controls);
      for(const [id,label] of [['agree','Đồng ý'],['disagree','Không đồng ý'],['neutral','Không ý kiến']]){
       const btn=action(controls,label,()=>setDoc(doc(ref,'votes',user!.uid),{revision:s.revision,optionId:id,updatedAt:serverTimestamp()}));btn.setAttribute('aria-pressed','false');voteButtons.set(id,btn);
      }
      const comment=el('textarea') as HTMLTextAreaElement;comment.placeholder='Nhận xét';comment.maxLength=2000;comment.setAttribute('aria-label','Nhận xét');area.append(comment);
      action(area,'Gửi nhận xét',async()=>{if(!comment.value.trim())throw Error('Nhập nhận xét');await addDoc(collection(ref,'comments'),{authorId:user!.uid,revision:s.revision,body:comment.value.trim(),createdAt:serverTimestamp()});comment.value='';});
      const proposal=el('input') as HTMLInputElement;proposal.placeholder='Phương án đề xuất';proposal.maxLength=500;proposal.setAttribute('aria-label','Phương án đề xuất');
      const timed=/^\d{2}:\d{2}$/.test(item.time);
      const timeInput=el('input') as HTMLInputElement;timeInput.type='time';timeInput.setAttribute('aria-label','Giờ đề xuất');
      const timeLabel=el('label','Giờ mới (tùy chọn)');timeLabel.append(timeInput);
      if(timed)area.append(timeLabel);
      const hint=el('small',timed?'Nhập giờ mới hoặc nội dung thay thế đầy đủ. Không nhập thông tin riêng tư vào phương án sẽ công khai.':'Nhập nội dung thay thế đầy đủ. Không nhập thông tin riêng tư vào phương án sẽ công khai.');area.append(hint);
      const reason=el('textarea') as HTMLTextAreaElement;reason.placeholder='Lý do';reason.maxLength=2000;reason.setAttribute('aria-label','Lý do đề xuất');area.append(proposal,reason);
      action(area,'Gửi đề xuất',async()=>{const value=[timed?timeInput.value:'',proposal.value.trim()].filter(Boolean).join(' — ');if(!value||!reason.value.trim())throw Error('Nhập phương án và lý do');if(value.length>500)throw Error('Phương án tối đa 500 ký tự');await addDoc(collection(ref,'proposals'),{authorId:user!.uid,baseRevision:s.revision,proposedValue:value,reason:reason.value.trim(),status:'PENDING',createdAt:serverTimestamp()});proposal.value='';timeInput.value='';reason.value='';});
     }
     const votes=el('p'),comments=el('div'),proposals=el('div'),history=el('details');history.append(el('summary','Lịch sử phương án được chấp nhận'));area.append(votes,comments,proposals,history);
     rowOff.push(onSnapshot(collection(ref,'votes'),q=>{const counts={agree:0,disagree:0,neutral:0};let own='';q.forEach(v=>{const d=v.data();if(d.revision===s.revision&&Object.hasOwn(counts,d.optionId)){counts[d.optionId as keyof typeof counts]++;if(v.id===user!.uid)own=d.optionId;}});for(const [id,btn] of voteButtons)btn.setAttribute('aria-pressed',String(id===own));votes.textContent='Vote của bạn: '+({agree:'Đồng ý',disagree:'Không đồng ý',neutral:'Không ý kiến'}[own as 'agree'|'disagree'|'neutral']||'Chưa vote')+' · Tổng: '+counts.agree+' đồng ý · '+counts.disagree+' không đồng ý · '+counts.neutral+' trung lập';},report));
     function show(target:HTMLElement,title:string,docs:{id:string;data:()=>DocumentData}[],kind:string){target.replaceChildren(el('h4',title+' ('+docs.length+')'));if(!docs.length)target.append(el('small','Chưa có dữ liệu.'));for(const d of docs){const x=d.data();const p=el('p',kind==='comment'?String(x.body):String(x.proposedValue)+' — '+String(x.reason)+' ('+(x.status==='PENDING'&&x.baseRevision!==s.revision?'STALE':x.status)+')');p.append(el('small',' · rev '+(x.revision??x.baseRevision)+(x.authorId===user!.uid?' · của bạn':'')));target.append(p); const entry=doc(ref,kind==='comment'?'comments':'proposals',d.id); if(kind==='comment'&&x.authorId===user!.uid&&s.status==='OPEN'&&x.revision===s.revision){ const edit=el('textarea') as HTMLTextAreaElement;edit.value=String(x.body);edit.maxLength=2000;edit.setAttribute('aria-label','Sửa nhận xét');target.append(edit);action(target,'Lưu sửa',()=>updateDoc(entry,{body:edit.value.trim()}));action(target,'Xóa nhận xét',()=>deleteDoc(entry)); } if(kind==='proposal'&&x.status==='PENDING'){ if(x.authorId===user!.uid&&s.status==='OPEN'&&x.baseRevision===s.revision)action(target,'Rút đề xuất',()=>updateDoc(entry,{status:'WITHDRAWN'})); if(organizer){action(target,'Reject',()=>updateDoc(entry,{status:'REJECTED',resolvedAt:serverTimestamp(),resolvedBy:user!.uid}));if(x.baseRevision===s.revision)action(target,'Accept',async()=>{if(!window.confirm('Chấp nhận đề xuất và cập nhật kế hoạch công khai? Nội dung phương án sẽ hiển thị cho tất cả khách.'))return;await runTransaction(db,async tx=>{const current=await tx.get(ref),proposal=await tx.get(entry);const a=current.data(),b=proposal.data();if(!a||!b||b.status!=='PENDING'||a.revision!==b.baseRevision)throw Error('Đề xuất đã lỗi thời');tx.update(entry,{status:'ACCEPTED',resolvedAt:serverTimestamp(),resolvedBy:user!.uid});tx.update(ref,{value:b.proposedValue,revision:a.revision+1,status:'OPEN',acceptedProposalId:d.id});});});} }}}
     rowOff.push(onSnapshot(query(collection(ref,'comments'),limit(100)),q=>show(comments,'Nhận xét',q.docs,'comment'),report));
     rowOff.push(onSnapshot(query(collection(ref,'proposals'),limit(100)),q=>{show(proposals,'Đề xuất',q.docs,'proposal');history.replaceChildren(el('summary','Lịch sử phương án được chấp nhận'));const initial=el('p','Revision 1 · '+item.time+' — '+item.detail);history.append(initial);const accepted=q.docs.map(d=>d.data()).filter(d=>d.status==='ACCEPTED').sort((a,b)=>a.baseRevision-b.baseRevision);for(const a of accepted){const date=a.resolvedAt?.toDate?.();history.append(el('p','Revision '+(a.baseRevision+1)+' · '+String(a.proposedValue)),el('small',date?date.toLocaleString('vi-VN',{timeZone:trip.timezone}):'Đang đồng bộ thời gian'));}if(q.size===100)history.append(el('small','Danh sách có giới hạn 100 đề xuất; lịch sử có thể chưa đầy đủ.'));},report));
    },report));
   }
  }
 },report);
}
