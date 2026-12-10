import {styleButton} from './ui';
import {auth,db} from './firebase';
import {canBuild} from './trip-lifecycle';
import {onAuthStateChanged} from 'firebase/auth';
import {collection,doc,onSnapshot,query,orderBy,limit,runTransaction} from 'firebase/firestore';
export interface Activity {id:string;title:string;time:string;location:string;detail:string;reviewable:boolean;position:number}
export function validActivityTime(time:string){return /^(?:[01]\d|2[0-3]):[0-5]\d(?:[–-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(time)&&(time.length===5||time.slice(0,5)<time.slice(-5));}
export function sortedActivities(items:Activity[]){return [...items].sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));}
const el=(tag:string,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
export function mountItineraryBuilder(root:HTMLElement,tripId:string,ownerId:string,onItems:(items:Activity[])=>void=()=>{}){
 const itemsRef=collection(db,'onlineTrips',tripId,'activities'),tripRef=doc(db,'onlineTrips',tripId);
 let items:Activity[]=[],active=false,loaded=false,selected:string|null=null,dirty=false;const initialized=new Set<string>();const sectionOff=new Map<string,()=>void>();
 const list=el('div'),editor=el('div'),feedback=el('p');feedback.setAttribute('role','status');root.append(list,editor,feedback);
 const form=document.createElement('form');form.className='online-trip-form';
 const title=document.createElement('input');title.required=true;title.maxLength=100;
 const time=document.createElement('input');time.required=true;time.maxLength=11;time.placeholder='06:00 hoặc 06:00–07:00';
 const location=document.createElement('input');location.maxLength=200;
 const detail=document.createElement('textarea');detail.maxLength=300;
 const review=document.createElement('input');review.type='checkbox';review.checked=true;
 const formTitle=el('h3','Thêm hoạt động');
 form.append(formTitle);
 for(const [label,input] of [['Tên hoạt động',title],['Thời điểm',time],['Địa điểm',location],['Nội dung',detail],['Cho phép góp ý',review]] as const){const l=el('label',label);l.append(input);form.append(l);}
 const save=styleButton(el('button','Lưu hoạt động'),'primary') as HTMLButtonElement;save.type='submit';
 const cancel=styleButton(el('button','Hủy chỉnh sửa'),'quiet') as HTMLButtonElement;cancel.type='button';cancel.hidden=true;
 form.append(save,cancel);editor.append(form);editor.hidden=true;
 const canEdit=()=>active&&loaded&&auth.currentUser?.uid===ownerId;
 function reset(){selected=null;dirty=false;form.reset();review.checked=true;formTitle.textContent='Thêm hoạt động';cancel.hidden=true;}
 form.oninput=()=>{dirty=true;};cancel.onclick=reset;
 function edit(item:Activity){if(dirty&&!window.confirm('Bỏ thay đổi chưa lưu?'))return;selected=item.id;dirty=false;formTitle.textContent='Sửa hoạt động';title.value=item.title;time.value=item.time;location.value=item.location;detail.value=item.detail;review.checked=item.reviewable;cancel.hidden=false;form.scrollIntoView({block:'nearest'});}
 function action(row:HTMLElement,label:string,fn:()=>Promise<void>,variant:'secondary'|'danger'='secondary'){const b=styleButton(el('button',label),variant) as HTMLButtonElement;b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();feedback.textContent='Đã lưu.';}catch(e){feedback.textContent=String(e);}finally{b.disabled=false;}};row.append(b);return b;}
 function draw(){editor.hidden=!canEdit();list.replaceChildren();if(!loaded){list.append(el('p','Đang tải lịch trình…'));return;}if(!items.length)list.append(el('p','Chưa có hoạt động.'));items.forEach((item,i)=>{
  const row=el('article');row.className='builder-activity';const h=el('h3',item.time+' · '+item.title);row.append(h,el('p',item.location),el('p',item.detail),el('small',item.reviewable?(initialized.has(item.id)?'Đã khởi tạo review':'Có thể góp ý'):'Mốc tham khảo'));
  if(canEdit()){const controls=el('div');controls.className='builder-actions';row.append(controls);const b=el('button','Sửa') as HTMLButtonElement;b.onclick=()=>edit(item);if(!initialized.has(item.id))controls.append(b);
   const move=(other:Activity)=>runTransaction(db,async tx=>{const a=doc(itemsRef,item.id),b=doc(itemsRef,other.id);const [x,y]=await Promise.all([tx.get(a),tx.get(b)]);if(!x.exists()||!y.exists()||x.data().position!==item.position||y.data().position!==other.position||item.position===other.position)throw Error('Thứ tự đã thay đổi; tải lại hoặc thử lại.');tx.update(a,{position:other.position});tx.update(b,{position:item.position});});
   if(i>0)action(controls,'↑ Lên',()=>move(items[i-1]));if(i<items.length-1)action(controls,'↓ Xuống',()=>move(items[i+1]));
   if(!initialized.has(item.id))action(controls,'Xóa',async()=>{if(!window.confirm('Xóa hoạt động này?'))return;await runTransaction(db,async tx=>{const ref=doc(itemsRef,item.id);const s=await tx.get(ref);if(!s.exists())return;tx.delete(ref);});if(selected===item.id)reset();},'danger');
  }list.append(row);
 });}
 form.onsubmit=async e=>{e.preventDefault();if(!canEdit())return;const value={title:title.value.trim(),time:time.value.trim(),location:location.value.trim(),detail:detail.value.trim(),reviewable:review.checked};if(!value.title||!validActivityTime(value.time)){feedback.textContent='Nhập tên và giờ hợp lệ (HH:MM hoặc HH:MM–HH:MM).';return;}
 const id=selected;save.disabled=true;try{if(!id&&items.length>=100)throw Error('Tối đa 100 hoạt động trên giao diện.');const ref=id?doc(itemsRef,id):doc(itemsRef);
 await runTransaction(db,async tx=>{const s=await tx.get(ref);if(id){if(!s.exists())throw Error('Hoạt động không còn tồn tại');tx.update(ref,value);}else{if(s.exists())throw Error('Trùng ID');const position=Math.max(-1,...items.map(x=>x.position))+1;tx.set(ref,{...value,position});}});reset();feedback.textContent='Đã lưu hoạt động.';
 }catch(err){feedback.textContent=String(err);}finally{save.disabled=false;}};
 onAuthStateChanged(auth,()=>{reset();draw();});onSnapshot(tripRef,s=>{active=canBuild(s.data()?.state);draw();},e=>{active=false;draw();feedback.textContent=String(e);});
 onSnapshot(query(itemsRef,orderBy('position'),limit(100)),q=>{items=sortedActivities(q.docs.map(d=>({id:d.id,...d.data()} as Activity)));loaded=true;for(const [id,off] of sectionOff)if(!items.some(x=>x.id===id)){off();sectionOff.delete(id);initialized.delete(id);}for(const item of items)if(!sectionOff.has(item.id))sectionOff.set(item.id,onSnapshot(doc(db,'trips',tripId,'sections',item.id),s=>{if(s.exists())initialized.add(item.id);else initialized.delete(item.id);draw();}));draw();onItems(items);},e=>{loaded=false;draw();feedback.textContent=String(e);});
}
