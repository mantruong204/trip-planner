import {auth,db,google} from './firebase';
import {onAuthStateChanged,signInWithPopup,signOut} from 'firebase/auth';
import {collection,doc,getDoc,onSnapshot,query,limit,serverTimestamp,writeBatch,updateDoc} from 'firebase/firestore';
import type {CatalogEntry} from './trip-catalog';
import {isTripState,stateLabels,nextStates,canBuild,canReview,type TripState} from './trip-lifecycle';
import {mountItineraryBuilder,type Activity} from './itinerary-builder';
import {mountReview} from './review';
import {readPlan} from './plan-value';
import type {Trip} from './types';
import {mountTripResources,mountLocalGPX} from './online-resources';
const creatorTrip='toc-tien-thi-vai-20261212';
const el=(tag:string,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
export function mountOnlineCatalog(root:HTMLElement,onEntries:(entries:CatalogEntry[])=>void){
 const box=el('div');box.className='online-trip-manager';root.prepend(box);
 const status=el('p');status.setAttribute('role','status');const controls=el('div');box.append(controls,status);
 onSnapshot(query(collection(db,'onlineTrips'),limit(100)),snap=>{onEntries(snap.docs.flatMap(d=>{const x=d.data();return typeof x.title==='string'&&typeof x.date==='string'&&typeof x.summary==='string'&&isTripState(x.state)?[{id:d.id,title:x.title,date:x.date,summary:x.summary,state:x.state as CatalogEntry['state']}]:[];}));},()=>{status.textContent='Không tải được danh sách chuyến đi online; danh sách có sẵn vẫn dùng được.';});
 onAuthStateChanged(auth,async user=>{
  controls.replaceChildren();if(!user){const b=el('button','Đăng nhập Google để quản lý') as HTMLButtonElement;b.onclick=()=>{void signInWithPopup(auth,google).catch(e=>status.textContent=String(e));};controls.append(b);return;}
  const out=el('button','Đăng xuất') as HTMLButtonElement;out.onclick=()=>{void signOut(auth).catch(e=>status.textContent=String(e));};controls.append(out);
  try{const creator=await getDoc(doc(db,'trips',creatorTrip));if(auth.currentUser?.uid!==user.uid||creator.data()?.ownerId!==user.uid)return;
   const form=document.createElement('form');form.className='online-trip-form';form.append(el('h3','Tạo chuyến đi mới'));
   const title=document.createElement('input');title.required=true;title.maxLength=100;
   const date=document.createElement('input');date.type='date';date.required=true;
   const summary=document.createElement('textarea');summary.required=true;summary.maxLength=500;
   for(const [label,input] of [['Tên chuyến đi',title],['Ngày đi',date],['Mô tả công khai',summary]] as const){const l=el('label',label);l.append(input);form.append(l);}
   form.append(el('small','Thông tin sẽ công khai. Sau khi tạo, có thể thêm các hoạt động trong lịch trình.'));
   const submit=el('button','Tạo chuyến đi') as HTMLButtonElement;submit.type='submit';form.append(submit);controls.append(form);
   form.onsubmit=async e=>{e.preventDefault();if(!title.value.trim()||!summary.value.trim())return;submit.disabled=true;try{const id='online-'+crypto.randomUUID();const b=writeBatch(db);b.set(doc(db,'trips',id),{ownerId:user.uid});b.set(doc(db,'onlineTrips',id),{ownerId:user.uid,title:title.value.trim(),date:date.value,summary:summary.value.trim(),state:'PLANNING',createdAt:serverTimestamp()});await b.commit();location.href='?trip='+id;}catch(err){status.textContent=String(err);}finally{submit.disabled=false;}};
  }catch(e){status.textContent='Không kiểm tra được quyền tạo chuyến đi.';}
 });
}
export async function showOnlineTrip(root:HTMLElement,id:string){
 const ref=doc(db,'onlineTrips',id),snap=await getDoc(ref);if(!snap.exists())throw Error('Không tìm thấy chuyến đi');
 const heading=el('h1'),summary=el('p'),date=el('p'),status=el('p'),header=el('header');header.className='hero';const back=document.createElement('a');back.href='?view=trips';back.textContent='← Tất cả chuyến đi';header.append(back,heading,date,summary,status);root.append(header);
 const body=el('main'),section=el('section');body.append(section);root.append(body);section.append(el('h2','Lịch trình'));
 const publicRows=el('div');section.append(publicRows);
 const builder=el('section');builder.append(el('h2','Xây dựng lịch trình · Organizer'));builder.hidden=true;body.append(builder);
 const collaboration=el('section');collaboration.id='review';collaboration.append(el('h2','Tài khoản & quản lý'));body.append(collaboration);
 let disposeReview:()=>void=()=>{},planOff:(()=>void)[]=[],lastKey='';
 function renderCollaboration(next:Activity[]){
  const key=JSON.stringify(next);if(key===lastKey)return;lastKey=key;disposeReview();planOff.forEach(off=>off());planOff=[];publicRows.replaceChildren();
  const data=snap.data();if(!data)throw Error('Không tìm thấy chuyến đi');const trip:Trip={schemaVersion:1,id,title:String(data.title),date:String(data.date),timezone:'Asia/Ho_Chi_Minh',status:'DRAFT',summary:String(data.summary),distance:'',duration:'',ascent:'',center:[0,0],zoom:2,itinerary:next,places:[],tracks:[],resources:[],checklist:[],weather:{updated:'',note:'',range:'',rain:''}};
  const slots=new Map<string,HTMLElement>();
  if(!next.length)publicRows.append(el('p','Chưa có hoạt động.'));
  for(const item of next){const card=el('article');card.className='builder-activity';card.id='activity-'+item.id;const heading=el('h3',item.time+' · '+item.title),place=el('p',item.location),detail=el('p',item.detail),state=el('small',item.reviewable?'Chưa xác minh review':'Mốc tham khảo');card.append(heading,place,detail,state);publicRows.append(card);
   if(item.reviewable){const slot=el('div');slot.className='inline-review-slot';slots.set(item.id,slot);slot.hidden=!canReview(current.state);card.append(slot);planOff.push(onSnapshot(doc(db,'trips',id,'sections',item.id),s=>{const d=s.data(),plan=readPlan(item,d?.value,d?.revision??1);heading.textContent=plan.time+' · '+item.title;place.textContent=plan.place;detail.textContent=plan.detail;state.textContent=!d?'Chưa mở review':(d.status==='LOCKED'?'Đã khóa':'Đang nhận góp ý')+' · revision '+d.revision;},()=>{state.textContent='Không tải được cập nhật review';}));}
  }
  disposeReview=mountReview(collaboration,trip,slots);
 }
 mountItineraryBuilder(builder,id,String(snap.data().ownerId),renderCollaboration);
 onAuthStateChanged(auth,user=>{builder.hidden=user?.uid!==snap.data().ownerId;});
 const resources=el('section');resources.append(el('h2','Tài nguyên & checklist'));body.append(resources);mountTripResources(resources,id,String(snap.data().ownerId));
 const map=el('section');map.append(el('h2','Bản đồ & GPX cá nhân'));body.append(map);mountLocalGPX(map,id);
 const editor=el('section');body.append(editor);editor.hidden=true;
 let current=snap.data();let refreshLifecycle=()=>{};function draw(){collaboration.hidden=!canReview(current.state);for(const slot of publicRows.querySelectorAll<HTMLElement>('.inline-review-slot'))slot.hidden=!canReview(current.state);heading.textContent=String(current.title);document.title=heading.textContent+' | Trip Planner';summary.textContent=String(current.summary);date.textContent=String(current.date);status.textContent=isTripState(current.state)?stateLabels[current.state]:'Trạng thái không xác định';refreshLifecycle();}
 draw();onSnapshot(ref,s=>{if(s.exists()){current=s.data();draw();}});
 onAuthStateChanged(auth,user=>{refreshLifecycle=()=>{};editor.replaceChildren();editor.hidden=user?.uid!==current.ownerId;if(editor.hidden)return;
 const form=document.createElement('form');form.className='online-trip-form';form.append(el('h2','Quản lý chuyến đi'));
 const title=document.createElement('input');title.value=String(current.title);title.maxLength=100;title.required=true;
 const day=document.createElement('input');day.type='date';day.value=String(current.date);day.required=true;
 const desc=document.createElement('textarea');desc.value=String(current.summary);desc.maxLength=500;desc.required=true;
 for(const [label,input] of [['Tên chuyến đi',title],['Ngày đi',day],['Mô tả công khai',desc]] as const){const l=el('label',label);l.append(input);form.append(l);}
 const feedback=el('p');feedback.setAttribute('role','status');const save=el('button','Lưu thông tin') as HTMLButtonElement;save.type='submit';const stateControl=document.createElement('select');stateControl.setAttribute('aria-label','Trạng thái tiếp theo');const transition=el('button','Chuyển trạng thái') as HTMLButtonElement;transition.type='button';const stateHint=el('p');
 form.append(save,stateHint,stateControl,transition,feedback);editor.append(form);
 refreshLifecycle=()=>{const choices=nextStates(current.state);stateControl.replaceChildren();for(const value of choices){const o=document.createElement('option');o.value=value;o.textContent=stateLabels[value];stateControl.append(o);}transition.disabled=!choices.length;save.disabled=!canBuild(current.state);title.disabled=day.disabled=desc.disabled=!canBuild(current.state);stateHint.textContent='Trạng thái hiện tại: '+(isTripState(current.state)?stateLabels[current.state]:'Không xác định')+' · Đã chốt là xác nhận của Organizer, không phải chứng nhận tất cả mục review đã khóa.';};refreshLifecycle();
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await updateDoc(ref,{title:title.value.trim(),date:day.value,summary:desc.value.trim()});feedback.textContent='Đã lưu.';}catch(err){feedback.textContent=String(err);}finally{save.disabled=false;}};
 transition.onclick=async()=>{const next=stateControl.value as TripState;if(!nextStates(current.state).includes(next))return;if(!window.confirm('Chuyển sang '+stateLabels[next]+'?'+(next==='FINALIZED'?' Hãy kiểm tra và khóa các mục review trước khi xác nhận.':'')))return;transition.disabled=true;try{await updateDoc(ref,{state:next});feedback.textContent='Đã cập nhật.';}catch(err){feedback.textContent=String(err);}finally{refreshLifecycle();}};
 });
}
