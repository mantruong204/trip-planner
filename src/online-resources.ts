import {styleButton} from './ui';
import L from 'leaflet';
import {auth,db} from './firebase';
import {canManageResources} from './trip-lifecycle';
import {onAuthStateChanged} from 'firebase/auth';
import {collection,doc,onSnapshot,query,limit,addDoc,updateDoc,deleteDoc} from 'firebase/firestore';
import {safeResourceUrl,validateResource,type TripResource,type ResourceKind} from './resource-model';
import {parseGPX} from './gpx';
import {saveTrack,readTracks,removeTrack} from './track-store';
const el=(tag:string,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
const labels:Record<ResourceKind,string>={PLACE:'Địa điểm',CHECKLIST:'Checklist',LINK:'Tài liệu',GPX:'Link GPX'};
export function mountTripResources(root:HTMLElement,tripId:string,ownerId:string,onItems:(items:TripResource[],verified:boolean)=>void=()=>{}){
 const ref=collection(db,'onlineTrips',tripId,'resources');let items:TripResource[]=[],active=false,ready=false,selected:string|null=null;
 const list=el('div'),editor=el('div'),status=el('p');let filter:ResourceKind='PLACE';const categories=el('div');categories.className='resource-tabs';categories.setAttribute('aria-label','Loại tài nguyên');status.setAttribute('role','status');root.append(categories,list,editor,status);
 const form=document.createElement('form');form.className='online-trip-form';const kind=document.createElement('select');for(const [value,label] of Object.entries(labels)){const o=document.createElement('option');o.value=value;o.textContent=label;kind.append(o);}
 const title=document.createElement('input');title.required=true;title.maxLength=150;
 const detail=document.createElement('textarea');detail.maxLength=500;
 const url=document.createElement('input');url.type='url';url.maxLength=1500;url.placeholder='https://...';
 const urlLabel=el('label','Link HTTPS');urlLabel.append(url);
 const formHeading=el('h3','Thêm tài nguyên');form.append(formHeading);
 for(const [label,input] of [['Loại',kind],['Tên',title],['Ghi chú',detail]] as const){const l=el('label',label);l.append(input);form.append(l);}form.append(urlLabel);
 const save=styleButton(el('button','Lưu tài nguyên'),'primary') as HTMLButtonElement;save.type='submit';const cancel=styleButton(el('button','Hủy sửa'),'quiet') as HTMLButtonElement;cancel.type='button';cancel.hidden=true;form.append(save,cancel);editor.append(form);editor.hidden=true;
 function syncKind(){const linked=kind.value==='LINK'||kind.value==='GPX';urlLabel.hidden=!linked;url.required=linked;if(!linked)url.value='';}kind.onchange=syncKind;syncKind();
 function reset(){selected=null;form.reset();kind.value=filter;formHeading.textContent='Thêm tài nguyên';cancel.hidden=true;syncKind();}cancel.onclick=reset;
 const canEdit=()=>ready&&active&&auth.currentUser?.uid===ownerId;
 const key='trip-planner:'+tripId+':resource-checklist';let checked=new Set<string>();try{const data:unknown=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(data))checked=new Set(data.filter(x=>typeof x==='string'));}catch{}
 function action(parent:HTMLElement,label:string,fn:()=>Promise<unknown>,variant:'secondary'|'danger'='secondary'){const b=styleButton(el('button',label),variant) as HTMLButtonElement;b.type='button';b.onclick=async()=>{b.disabled=true;try{const r=await fn();status.textContent=r===false?'Đã hủy.':'Đã lưu.';}catch(e){status.textContent=String(e);}finally{b.disabled=false;}};parent.append(b);}
 function draw(){editor.hidden=!canEdit();for(const b of categories.querySelectorAll<HTMLButtonElement>('button'))b.setAttribute('aria-pressed',String(b.dataset.kind===filter));list.replaceChildren();if(!ready){list.append(el('p','Đang tải tài nguyên…'));return;}
 for(const k of [filter]){const group=el('div');group.className='resource-group';const entries=items.filter(x=>x.kind===k);group.append(el('h3',labels[k]+(k==='CHECKLIST'?' · '+entries.filter(x=>checked.has(x.id)).length+'/'+entries.length:'')));
 if(!entries.length)group.append(el('small','Chưa có mục.'));
 for(const item of entries){const row=el('article');row.className='builder-activity';if(k==='CHECKLIST'){const label=el('label');label.className='check';const cb=document.createElement('input');cb.type='checkbox';cb.checked=checked.has(item.id);cb.onchange=()=>{if(cb.checked)checked.add(item.id);else checked.delete(item.id);try{localStorage.setItem(key,JSON.stringify([...checked]));}catch{status.textContent='Không lưu được checklist trên thiết bị.';}draw();};label.append(cb,document.createTextNode(item.title));row.append(label);}else row.append(el('strong',item.title));
 if(item.detail)row.append(el('p',item.detail));
 const href=k==='PLACE'?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(item.title+' '+item.detail):safeResourceUrl(item.url);
 if(href&&k!=='CHECKLIST'){const a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=k==='PLACE'?'Mở Google Maps':k==='GPX'?'Mở nguồn / tải GPX':'Mở tài liệu';row.append(a);}
 if(canEdit()){const actions=el('div');actions.className='builder-actions';const edit=el('button','Sửa') as HTMLButtonElement;edit.onclick=()=>{selected=item.id;formHeading.textContent='Sửa tài nguyên';kind.value=item.kind;title.value=item.title;detail.value=item.detail;url.value=item.url;syncKind();cancel.hidden=false;form.scrollIntoView({block:'nearest'});};actions.append(edit);action(actions,'Xóa',async()=>{if(!window.confirm('Xóa tài nguyên công khai này?'))return false;await deleteDoc(doc(ref,item.id));if(selected===item.id)reset();},'danger');row.append(actions);}group.append(row);}list.append(group);}}
 for(const [value,label] of Object.entries(labels)){const b=el('button',label) as HTMLButtonElement;b.type='button';b.dataset.kind=value;b.setAttribute('aria-pressed',String(value===filter));b.onclick=()=>{filter=value as ResourceKind;if(!selected){kind.value=filter;syncKind();}draw();};categories.append(b);}
 form.onsubmit=async e=>{e.preventDefault();if(!canEdit())return;const value={kind:kind.value as ResourceKind,title:title.value.trim(),detail:detail.value.trim(),url:url.value.trim()};if(!validateResource(value)){status.textContent='Thông tin không hợp lệ. Chỉ dùng link HTTPS không chứa thông tin đăng nhập.';return;}save.disabled=true;try{if(selected)await updateDoc(doc(ref,selected),value);else{if(items.length>=100)throw Error('Tối đa 100 tài nguyên trên giao diện.');await addDoc(ref,value);}filter=value.kind;reset();kind.value=filter;syncKind();draw();status.textContent='Đã lưu tài nguyên.';}catch(err){status.textContent=String(err);}finally{save.disabled=false;}};
 onAuthStateChanged(auth,()=>{reset();draw();});onSnapshot(doc(db,'onlineTrips',tripId),s=>{active=canManageResources(s.data()?.state);draw();},()=>{active=false;draw();});onSnapshot(query(ref,limit(101)),{includeMetadataChanges:true},q=>{items=q.docs.slice(0,100).map(d=>({id:d.id,...d.data()} as TripResource));ready=true;draw();onItems(items,!q.metadata.fromCache&&!q.metadata.hasPendingWrites&&navigator.onLine&&q.size<=100);},e=>{ready=false;draw();onItems(items,false);status.textContent=String(e);});
}
export function mountLocalGPX(root:HTMLElement,tripId:string,center?:[number,number],zoom?:number){
 const info=el('p','GPX nhập từ file chỉ lưu trên thiết bị này. Muốn chia sẻ với nhóm, thêm link nguồn GPX trong tài nguyên. Bản đồ nền cần Internet.');const mapDiv=el('div');mapDiv.className='map';const status=el('p');status.setAttribute('role','status');const rows=el('div');const input=document.createElement('input');input.type='file';input.accept='.gpx,application/gpx+xml';const label=el('label','Nhập GPX cá nhân');label.append(input);root.append(info,mapDiv,label,status,rows);
 const map=L.map(mapDiv).setView(center??[0,0],zoom??2);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
 const layers=L.featureGroup().addTo(map);window.addEventListener('trip-tab-change',()=>{if(mapDiv.getClientRects().length)requestAnimationFrame(()=>{map.invalidateSize();if(layers.getLayers().length)map.fitBounds(layers.getBounds(),{padding:[20,20]});});});
 function drawTrack(id:string,name:string,xml:string){const segments=parseGPX(xml);if(!segments.length)throw Error('GPX không có đường đi hợp lệ');const layer=L.featureGroup(segments.map(s=>L.polyline(s.map(p=>[p.lat,p.lon] as L.LatLngTuple),{color:'#b93630',weight:4})));layers.addLayer(layer);map.fitBounds(layers.getBounds(),{padding:[20,20]});const row=el('div');row.className='track';row.append(el('strong',name),el('small',segments.reduce((n,s)=>n+s.length,0)+' điểm GPS'));const remove=styleButton(el('button','Xóa GPX'),'danger') as HTMLButtonElement;remove.onclick=async()=>{try{await removeTrack(id);layers.removeLayer(layer);row.remove();}catch(e){status.textContent=String(e);}};row.append(remove);rows.append(row);}
 input.onchange=async()=>{const file=input.files?.[0];if(!file)return;try{if(file.size>10*1024*1024)throw Error('GPX vượt 10 MB');const xml=await file.text(),id=tripId+':'+crypto.randomUUID();drawTrack(id,file.name,xml);try{await saveTrack({id,tripId,name:file.name,xml});status.textContent='Đã lưu GPX trên thiết bị.';}catch{status.textContent='Đã vẽ nhưng không lưu được GPX.';}}catch(e){status.textContent=String(e);}finally{input.value='';}};
 void readTracks(tripId).then(items=>{for(const t of items){try{drawTrack(t.id,t.name,t.xml);}catch(e){status.textContent=String(e);}}}).catch(e=>status.textContent=String(e));
 return map;
}
