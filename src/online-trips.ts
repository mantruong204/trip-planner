import {auth,db,google} from './firebase';
import {onAuthStateChanged,signInWithPopup,signOut} from 'firebase/auth';
import {collection,doc,getDoc,onSnapshot,query,limit,serverTimestamp,writeBatch,updateDoc} from 'firebase/firestore';
import type {CatalogEntry} from './trip-catalog';
const creatorTrip='toc-tien-thi-vai-20261212';
const el=(tag:string,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
export function mountOnlineCatalog(root:HTMLElement,onEntries:(entries:CatalogEntry[])=>void){
 const box=el('div');box.className='online-trip-manager';root.prepend(box);
 const status=el('p');status.setAttribute('role','status');const controls=el('div');box.append(controls,status);
 onSnapshot(query(collection(db,'onlineTrips'),limit(100)),snap=>{onEntries(snap.docs.flatMap(d=>{const x=d.data();return typeof x.title==='string'&&typeof x.date==='string'&&typeof x.summary==='string'&&['ACTIVE','ARCHIVED'].includes(x.state)?[{id:d.id,title:x.title,date:x.date,summary:x.summary,state:x.state as CatalogEntry['state']}]:[];}));},()=>{status.textContent='Không tải được danh sách chuyến đi online; danh sách có sẵn vẫn dùng được.';});
 onAuthStateChanged(auth,async user=>{
  controls.replaceChildren();if(!user){const b=el('button','Đăng nhập Google để quản lý') as HTMLButtonElement;b.onclick=()=>{void signInWithPopup(auth,google).catch(e=>status.textContent=String(e));};controls.append(b);return;}
  const out=el('button','Đăng xuất') as HTMLButtonElement;out.onclick=()=>{void signOut(auth).catch(e=>status.textContent=String(e));};controls.append(out);
  try{const creator=await getDoc(doc(db,'trips',creatorTrip));if(auth.currentUser?.uid!==user.uid||creator.data()?.ownerId!==user.uid)return;
   const form=document.createElement('form');form.className='online-trip-form';form.append(el('h3','Tạo chuyến đi mới'));
   const title=document.createElement('input');title.required=true;title.maxLength=100;
   const date=document.createElement('input');date.type='date';date.required=true;
   const summary=document.createElement('textarea');summary.required=true;summary.maxLength=500;
   for(const [label,input] of [['Tên chuyến đi',title],['Ngày đi',date],['Mô tả công khai',summary]] as const){const l=el('label',label);l.append(input);form.append(l);}
   form.append(el('small','Thông tin sẽ công khai. Chỉ tạo thông tin cơ bản; lịch trình chi tiết bổ sung ở bước sau.'));
   const submit=el('button','Tạo chuyến đi') as HTMLButtonElement;submit.type='submit';form.append(submit);controls.append(form);
   form.onsubmit=async e=>{e.preventDefault();if(!title.value.trim()||!summary.value.trim())return;submit.disabled=true;try{const id='online-'+crypto.randomUUID();const b=writeBatch(db);b.set(doc(db,'trips',id),{ownerId:user.uid});b.set(doc(db,'onlineTrips',id),{ownerId:user.uid,title:title.value.trim(),date:date.value,summary:summary.value.trim(),state:'ACTIVE',createdAt:serverTimestamp()});await b.commit();location.href='?trip='+id;}catch(err){status.textContent=String(err);}finally{submit.disabled=false;}};
  }catch(e){status.textContent='Không kiểm tra được quyền tạo chuyến đi.';}
 });
}
export async function showOnlineTrip(root:HTMLElement,id:string){
 const ref=doc(db,'onlineTrips',id),snap=await getDoc(ref);if(!snap.exists())throw Error('Không tìm thấy chuyến đi');
 const heading=el('h1'),summary=el('p'),date=el('p'),status=el('p'),header=el('header');header.className='hero';const back=document.createElement('a');back.href='?view=trips';back.textContent='← Tất cả chuyến đi';header.append(back,heading,date,summary,status);root.append(header);
 const body=el('main'),section=el('section');body.append(section);root.append(body);section.append(el('h2','Lịch trình'),el('p','Chuyến đi mới chưa có lịch trình. Chức năng xây dựng lịch trình sẽ được bổ sung ở phiên bản tiếp theo.'));
 const editor=el('section');body.append(editor);editor.hidden=true;
 let current=snap.data();function draw(){heading.textContent=String(current.title);document.title=heading.textContent+' | Trip Planner';summary.textContent=String(current.summary);date.textContent=String(current.date);status.textContent=current.state==='ARCHIVED'?'Đã lưu trữ':'Đang lên kế hoạch';}
 draw();onSnapshot(ref,s=>{if(s.exists()){current=s.data();draw();}});
 onAuthStateChanged(auth,user=>{editor.replaceChildren();editor.hidden=user?.uid!==current.ownerId;if(editor.hidden)return;
 const form=document.createElement('form');form.className='online-trip-form';form.append(el('h2','Quản lý chuyến đi'));
 const title=document.createElement('input');title.value=String(current.title);title.maxLength=100;title.required=true;
 const day=document.createElement('input');day.type='date';day.value=String(current.date);day.required=true;
 const desc=document.createElement('textarea');desc.value=String(current.summary);desc.maxLength=500;desc.required=true;
 for(const [label,input] of [['Tên chuyến đi',title],['Ngày đi',day],['Mô tả công khai',desc]] as const){const l=el('label',label);l.append(input);form.append(l);}
 const feedback=el('p');feedback.setAttribute('role','status');const save=el('button','Lưu thông tin') as HTMLButtonElement;save.type='submit';const archive=el('button','Đổi trạng thái lưu trữ') as HTMLButtonElement;archive.type='button';
 form.append(save,archive,feedback);editor.append(form);
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await updateDoc(ref,{title:title.value.trim(),date:day.value,summary:desc.value.trim()});feedback.textContent='Đã lưu.';}catch(err){feedback.textContent=String(err);}finally{save.disabled=false;}};
 archive.onclick=async()=>{const next=current.state==='ARCHIVED'?'ACTIVE':'ARCHIVED';if(!window.confirm(next==='ARCHIVED'?'Lưu trữ chuyến đi?':'Khôi phục chuyến đi?'))return;archive.disabled=true;try{await updateDoc(ref,{state:next});feedback.textContent='Đã cập nhật.';}catch(err){feedback.textContent=String(err);}finally{archive.disabled=false;}};
 });
}
