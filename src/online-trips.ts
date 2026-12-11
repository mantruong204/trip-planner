import {mountSharedGPX} from './shared-gpx';
import {geographyRef,validGeography,mountGeography,type Geography} from './trip-geography';
import {mountWeather} from './weather';
import {mountPlaces,placeMarkers} from './places-map';
import {mountPlaceSuggestions} from './place-suggestions';
import {styleButton} from './ui';
import {auth,db} from './firebase';
import {onAuthStateChanged} from 'firebase/auth';
import {collection,doc,getDoc,onSnapshot,query,limit,orderBy,serverTimestamp,writeBatch,updateDoc} from 'firebase/firestore';
import type {CatalogEntry} from './trip-catalog';
import {isTripState,stateLabels,nextStates,canBuild,canReview,canManageResources,type TripState} from './trip-lifecycle';
import {mountItineraryBuilder,type Activity} from './itinerary-builder';
import {mountReview} from './review';
import {mountTabs} from './app-shell';
import {readPlan} from './plan-value';
import {tripSummary,summaryText,type LivePlan} from './trip-summary';
import {finalizationCheck} from './stabilization';
import type {TripResource} from './resource-model';
import type {Trip} from './types';
import {mountTripResources,mountLocalGPX} from './online-resources';
const creatorTrip='toc-tien-thi-vai-20261212';
const el=(tag:string,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
export function mountOnlineCatalog(root:HTMLElement,onEntries:(entries:CatalogEntry[])=>void){
 const box=el('div');box.className='online-trip-manager';root.prepend(box);
 const status=el('p');status.setAttribute('role','status');const controls=el('div');box.append(controls,status);
 onSnapshot(query(collection(db,'onlineTrips'),limit(100)),snap=>{onEntries(snap.docs.flatMap(d=>{const x=d.data();return typeof x.title==='string'&&typeof x.date==='string'&&typeof x.summary==='string'&&isTripState(x.state)?[{id:d.id,title:x.title,date:x.date,summary:x.summary,state:x.state as CatalogEntry['state']}]:[];}));},()=>{status.textContent='Không tải được danh sách chuyến đi online; danh sách có sẵn vẫn dùng được.';});
 onAuthStateChanged(auth,async user=>{
  controls.replaceChildren();if(!user)return;
  try{const creator=await getDoc(doc(db,'trips',creatorTrip));if(auth.currentUser?.uid!==user.uid||creator.data()?.ownerId!==user.uid)return;
   const form=document.createElement('form');form.className='online-trip-form';form.append(el('h3','Tạo chuyến đi mới'));
   const title=document.createElement('input');title.required=true;title.maxLength=100;
   const date=document.createElement('input');date.type='date';date.required=true;
   const summary=document.createElement('textarea');summary.required=true;summary.maxLength=500;
   for(const [label,input] of [['Tên chuyến đi',title],['Ngày đi',date],['Mô tả công khai',summary]] as const){const l=el('label',label);l.append(input);form.append(l);}
   form.append(el('small','Thông tin sẽ công khai. Sau khi tạo, có thể thêm các hoạt động trong lịch trình.'));
   const submit=styleButton(el('button','Tạo chuyến đi'),'primary') as HTMLButtonElement;submit.type='submit';form.append(submit);controls.append(form);
   form.onsubmit=async e=>{e.preventDefault();if(!title.value.trim()||!summary.value.trim())return;submit.disabled=true;try{const id='online-'+crypto.randomUUID();const b=writeBatch(db);b.set(doc(db,'trips',id),{ownerId:user.uid});b.set(doc(db,'onlineTrips',id),{ownerId:user.uid,title:title.value.trim(),date:date.value,summary:summary.value.trim(),state:'PLANNING',createdAt:serverTimestamp()});await b.commit();location.href='?trip='+id;}catch(err){status.textContent=String(err);}finally{submit.disabled=false;}};
  }catch(e){status.textContent='Không kiểm tra được quyền tạo chuyến đi.';}
 });
}
export async function showOnlineTrip(root:HTMLElement,id:string){
 const ref=doc(db,'onlineTrips',id),snap=await getDoc(ref);if(!snap.exists())throw Error('Không tìm thấy chuyến đi');
 const heading=el('h1'),summary=el('p'),date=el('p'),status=el('p'),header=el('header');header.className='hero';const back=document.createElement('a');back.href='?view=trips';back.textContent='← Tất cả chuyến đi';header.append(back,heading,date,summary,status);root.append(header);
 const body=el('main'),section=el('section');body.append(section);root.append(body);section.append(el('h2','Lịch trình'));
 const publicRows=el('div');section.append(publicRows);section.id='itinerary';
 let geo:Geography|undefined;try{const gs=await getDoc(geographyRef(id));if(validGeography(gs.data()))geo=gs.data() as Geography;}catch{}
 let current=snap.data(),refreshLifecycle=()=>{},activityVerified=false,resourceVerified=false;
 let activityItems:Activity[]=[],resourceItems:TripResource[]=[];
 const live=new Map<string,LivePlan>();
 const download=styleButton(el('button','Tải lịch trình offline (.txt)'),'primary') as HTMLButtonElement;const actions=el('div');actions.className='day-actions';actions.append(download);section.insertBefore(actions,publicRows);
 function makeTrip():Trip{return {schemaVersion:1,id,title:String(current.title),date:String(current.date),timezone:geo?.timezone??'Asia/Ho_Chi_Minh',status:String(current.state),summary:String(current.summary),distance:'',duration:'',ascent:'',center:geo?[geo.lat,geo.lon]:[0,0],zoom:geo?.zoom??2,weatherHours:geo?[geo.startHour,geo.endHour]:undefined,itinerary:activityItems,places:resourceItems.filter(x=>x.kind==='PLACE').map(x=>({name:x.title,note:x.detail,query:x.title+' '+x.detail})),tracks:[],resources:resourceItems.filter(x=>x.kind==='LINK'||x.kind==='GPX').map(x=>({title:x.title,url:x.url})),checklist:resourceItems.filter(x=>x.kind==='CHECKLIST').map(x=>x.title),weather:{updated:'',note:'Chưa có dự báo thời tiết được cập nhật.',range:'',rain:''}};}
 download.onclick=()=>{const t=makeTrip(),s=tripSummary(t,live,new Date().toLocaleString('vi-VN',{timeZone:t.timezone}));const content=summaryText(s)+'\n\nTrạng thái: '+(isTripState(current.state)?stateLabels[current.state]:'Không xác định')+'\n'+finalizationCheck(activityItems,live,activityVerified).reason+'\n'+(resourceVerified?'':'Tài nguyên chưa xác minh.\n')+'\nTÀI LIỆU / GPX\n'+t.resources.map(r=>r.title+' — '+r.url).join('\n');const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=id+'-lich-trinh.txt';document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);};
 window.addEventListener('offline',()=>{activityVerified=false;resourceVerified=false;for(const p of live.values())p.verified=false;refreshLifecycle();});
 
 const builder=el('section');builder.id='builder';builder.append(el('h2','Xây dựng lịch trình · Organizer'));builder.hidden=true;body.append(builder);
 const collaboration=el('section');collaboration.id='review';collaboration.append(el('h2','Nhóm & quyết định'));body.append(collaboration);
 let disposeReview:()=>void=()=>{},planOff:(()=>void)[]=[],lastKey='';
 function renderCollaboration(next:Activity[]){
  const key=JSON.stringify([next,canReview(current.state),canManageResources(current.state)]);if(key===lastKey)return;lastKey=key;disposeReview();planOff.forEach(off=>off());planOff=[];publicRows.replaceChildren();live.clear();
  const trip=makeTrip();
  const slots=new Map<string,HTMLElement>();
  if(!next.length)publicRows.append(el('p','Chưa có hoạt động.'));
  for(const item of next){const card=el('article');card.className='builder-activity';card.id='activity-'+item.id;const heading=el('h3',item.time+' · '+item.title),place=el('p',item.location),detail=el('p',item.detail),state=el('small',item.reviewable?'Chưa xác minh review':'Mốc tham khảo');card.append(heading,place,detail,state);publicRows.append(card);
   if(item.reviewable){const slot=el('div');slot.className='inline-review-slot';slots.set(item.id,slot);card.append(slot);planOff.push(onSnapshot(doc(db,'trips',id,'sections',item.id),{includeMetadataChanges:true},s=>{const d=s.data(),plan=readPlan(item,d?.value,d?.revision??1);live.set(item.id,{plan,status:d?.status??'MISSING',revision:d?.revision??1,verified:!s.metadata.fromCache&&!s.metadata.hasPendingWrites&&navigator.onLine});refreshLifecycle();heading.textContent=plan.time+' · '+item.title;place.textContent=plan.place;detail.textContent=plan.detail;state.textContent=!d?'Chưa mở review':(d.status==='LOCKED'?'Đã khóa':'Đang nhận góp ý')+' · revision '+d.revision;},()=>{live.delete(item.id);refreshLifecycle();state.textContent='Không tải được cập nhật review';}));}
  }
  disposeReview=mountReview(collaboration,trip,slots,{decisions:canReview(current.state),join:canManageResources(current.state)});refreshLifecycle();
 }
 mountItineraryBuilder(builder,id,String(snap.data().ownerId));
 onSnapshot(query(collection(db,'onlineTrips',id,'activities'),orderBy('position'),limit(101)),{includeMetadataChanges:true},q=>{activityVerified=!q.metadata.fromCache&&!q.metadata.hasPendingWrites&&navigator.onLine&&q.size<=100;activityItems=q.docs.slice(0,100).map(d=>({id:d.id,...d.data()} as Activity));renderCollaboration(activityItems);refreshLifecycle();},()=>{activityVerified=false;refreshLifecycle();});
 onAuthStateChanged(auth,user=>{builder.hidden=user?.uid!==snap.data().ownerId;});
 const resources=el('section');resources.id='gear';resources.append(el('h2','Tài nguyên & checklist'));body.append(resources);mountTripResources(resources,id,String(snap.data().ownerId),(items,verified)=>{resourceItems=items;resourceVerified=verified;});
 const map=el('section');map.id='map';map.append(el('h2','Bản đồ & GPX cá nhân'));body.append(map);const localMap=mountLocalGPX(map,id,geo?[geo.lat,geo.lon]:undefined,geo?.zoom);mountSharedGPX(map,localMap,id);const places=el('section');places.id='places';places.append(el('h2','Địa điểm'));body.append(places);const placeTrip=makeTrip();const placeView=mountPlaces(places,placeTrip);const pins=placeMarkers(localMap,placeTrip.places);mountPlaceSuggestions(places,placeTrip,placeView.map,(official,pending)=>{placeView.set([...makeTrip().places,...official,...pending]);pins.set([...makeTrip().places,...official]);});const weather=el('section');weather.id='weather';weather.append(el('h2','Thời tiết'));body.append(weather);if(geo)mountWeather(weather,makeTrip());else weather.append(el('p','Organizer cần cấu hình tọa độ dự báo trong Cài đặt.'));
 const editor=el('section');editor.id='settings';body.append(editor);editor.hidden=true;
 mountTabs(root,body,[{id:'map',label:'Bản đồ',panels:[map]},{id:'itinerary',label:'Lịch trình',panels:[section]},{id:'places',label:'Địa điểm',panels:[places]},{id:'weather',label:'Thời tiết',panels:[weather]},{id:'gear',label:'Tài nguyên & checklist',panels:[resources]},{id:'review',label:'Nhóm & quyết định',panels:[collaboration]},{id:'builder',label:'Xây dựng lịch',panels:[builder],ownerOnly:true},{id:'settings',label:'Cài đặt',panels:[editor],ownerOnly:true}],String(snap.data().ownerId));
 function draw(){if(lastKey)renderCollaboration(activityItems);heading.textContent=String(current.title);document.title=heading.textContent+' | Trip Planner';summary.textContent=String(current.summary);date.textContent=String(current.date);status.textContent=isTripState(current.state)?stateLabels[current.state]:'Trạng thái không xác định';refreshLifecycle();}
 draw();onSnapshot(ref,s=>{if(s.exists()){current=s.data();draw();}});
 onAuthStateChanged(auth,user=>{refreshLifecycle=()=>{};editor.replaceChildren();editor.hidden=user?.uid!==current.ownerId;if(editor.hidden)return;
 const form=document.createElement('form');form.className='online-trip-form';form.append(el('h2','Quản lý chuyến đi'));
 const title=document.createElement('input');title.value=String(current.title);title.maxLength=100;title.required=true;
 const day=document.createElement('input');day.type='date';day.value=String(current.date);day.required=true;
 const desc=document.createElement('textarea');desc.value=String(current.summary);desc.maxLength=500;desc.required=true;
 for(const [label,input] of [['Tên chuyến đi',title],['Ngày đi',day],['Mô tả công khai',desc]] as const){const l=el('label',label);l.append(input);form.append(l);}
 const feedback=el('p');feedback.setAttribute('role','status');const save=styleButton(el('button','Lưu thông tin'),'primary') as HTMLButtonElement;save.type='submit';const stateControl=document.createElement('select');stateControl.setAttribute('aria-label','Trạng thái tiếp theo');const transition=el('button','Chuyển trạng thái') as HTMLButtonElement;transition.type='button';const stateHint=el('p');
 form.append(save,stateHint,stateControl,transition,feedback);editor.append(form);mountGeography(editor,id,String(current.ownerId));
 refreshLifecycle=()=>{const choices=nextStates(current.state);stateControl.replaceChildren();for(const value of choices){const o=document.createElement('option');o.value=value;o.textContent=stateLabels[value];stateControl.append(o);}transition.disabled=!choices.length;save.disabled=!canBuild(current.state);title.disabled=day.disabled=desc.disabled=!canBuild(current.state);stateHint.textContent='Trạng thái hiện tại: '+(isTripState(current.state)?stateLabels[current.state]:'Không xác định')+' · '+finalizationCheck(activityItems,live,activityVerified).reason;};refreshLifecycle();
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await updateDoc(ref,{title:title.value.trim(),date:day.value,summary:desc.value.trim()});feedback.textContent='Đã lưu.';}catch(err){feedback.textContent=String(err);}finally{save.disabled=false;}};
 transition.onclick=async()=>{const next=stateControl.value as TripState;if(!nextStates(current.state).includes(next))return;if(next==='FINALIZED'){const check=finalizationCheck(activityItems,live,activityVerified);if(!check.ready){feedback.textContent=check.reason;return;}}if(!window.confirm('Chuyển sang '+stateLabels[next]+'?'+(next==='FINALIZED'?' Hãy kiểm tra và khóa các mục review trước khi xác nhận.':'')))return;transition.disabled=true;try{await updateDoc(ref,{state:next});feedback.textContent='Đã cập nhật.';}catch(err){feedback.textContent=String(err);}finally{refreshLifecycle();}};
 });
}
