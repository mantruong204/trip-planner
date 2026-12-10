import {styleButton} from './ui';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import './design-system.css';
import {mountReview} from './review';
import {mountAppBar,mountTabs} from './app-shell';
import {readPlan} from './plan-value';
import {readCatalog,tripUrl,type CatalogEntry} from './trip-catalog';
import {stateLabels} from './trip-lifecycle';
import {tripSummary,summaryText,type LivePlan} from './trip-summary';
import {db} from './firebase';
import {mountOnlineCatalog,showOnlineTrip} from './online-trips';
import {doc,onSnapshot} from 'firebase/firestore';
import {saveTrack,readTracks,removeTrack} from './track-store';
import {parseGPX,distance} from './gpx';
import type {Trip,TrackPoint} from './types';
const app=document.querySelector<HTMLDivElement>('#app')!;
const base=import.meta.env.BASE_URL;
const defaultId='toc-tien-thi-vai-20261212';
const el=(tag:string,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;};
function link(title:string,url:string){const a=document.createElement('a');a.textContent=title;a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
async function loadCatalog(){const r=await fetch(base+'trips/catalog.json');if(!r.ok)throw Error('Không tải được danh sách chuyến đi');return readCatalog(await r.json());}
function showCatalog(entries:CatalogEntry[]){
 let onlineEntries:CatalogEntry[]=[];
 const header=el('header','','hero');header.append(el('small','TRIP PLANNER'),el('h1','Danh sách chuyến đi'),el('p','Chọn một chuyến đi để xem lịch trình và bản đồ.'));app.append(header);
 const body=el('main');app.append(body);const section=el('section');body.append(section);const select=document.createElement('select');select.setAttribute('aria-label','Lọc chuyến đi');
 for(const [value,title] of [['all','Tất cả'],['ACTIVE','Chưa lưu trữ'],['ARCHIVED','Lưu trữ']]){const o=document.createElement('option');o.value=value;o.textContent=title;select.append(o);}
 const rows=el('div','','trip-catalog-grid');section.append(select,rows);
 function draw(){rows.replaceChildren();const filtered=[...entries,...onlineEntries].sort((a,b)=>b.date.localeCompare(a.date)).filter(x=>select.value==='all'||(select.value==='ACTIVE'?x.state!=='ARCHIVED':x.state===select.value));if(!filtered.length)rows.append(el('p','Chưa có chuyến đi trong nhóm này.'));for(const t of filtered){const row=el('article','','trip-catalog-card');row.append(el('small',t.date+' · '+stateLabels[t.state]),el('h2',t.title),el('p',t.summary));const a=styleButton(document.createElement('a'),'primary');a.href=tripUrl(t.id);a.textContent='Mở chuyến đi';row.append(a);rows.append(row);}}
 select.onchange=draw;draw();mountOnlineCatalog(section,items=>{onlineEntries=items;draw();});
}
async function main(){
 mountAppBar(app);
 if(new URLSearchParams(location.search).get('view')==='trips'){document.title='Danh sách chuyến đi | Trip Planner';showCatalog(await loadCatalog());return;}
 const id=new URLSearchParams(location.search).get('trip')||defaultId;
 if(!/^[a-z0-9-]+$/.test(id))throw Error('Trip ID không hợp lệ');
 if(id.startsWith('online-')){await showOnlineTrip(app,id);return;}
 const root=base+'trips/'+id+'/';const res=await fetch(root+'manifest.json');if(!res.ok)throw Error('Không tìm thấy trip');
 const t:Trip=await res.json();if(t.schemaVersion!==1)throw Error('Schema không được hỗ trợ');
 if(t.id!==id)throw Error('Trip ID không khớp manifest');
 document.title=t.title+' | Trip Planner';
 const hero=el('header','','hero');hero.append(el('small','TRIP PLANNER / '+t.date),el('h1',t.title),el('p',t.summary),el('p',[t.distance,t.ascent,t.duration].join('  ·  '),'stats'),el('small',t.status+' · Số liệu tham khảo'));app.append(hero);const allTrips=document.createElement('a');allTrips.href='?view=trips';allTrips.className='trip-catalog-link';allTrips.textContent='← Tất cả chuyến đi';hero.prepend(allTrips);
 const body=el('main');app.append(body);
 function section(id:string,title:string){const s=el('section');s.id=id;s.append(el('h2',title));body.append(s);return s;}
 const live=new Map<string,LivePlan>();
 const day=section('trip-day','Ngày đi');day.className='trip-day';const dayStatus=el('p','Đang tải lịch trình…','notice'),dayRows=el('div','','day-rows'),exportStatus=el('p');exportStatus.setAttribute('role','status');const dayActions=el('div','','day-actions');
 const toggle=el('button','Bật chế độ ngày đi');toggle.setAttribute('aria-pressed','false');toggle.onclick=()=>{const enabled=body.classList.toggle('day-mode');toggle.textContent=enabled?'Thoát chế độ ngày đi':'Bật chế độ ngày đi';toggle.setAttribute('aria-pressed',String(enabled));if(enabled)day.scrollIntoView({block:'start'});};
 const download=styleButton(el('button','Tải lịch trình offline (.txt)'),'primary');download.onclick=()=>{const snapshot=tripSummary(t,live,new Date().toLocaleString('vi-VN',{timeZone:t.timezone}));const url=URL.createObjectURL(new Blob([summaryText(snapshot)],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=t.id+'-lich-trinh.txt';document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);exportStatus.textContent='Đã yêu cầu tải bản sao. Mở file đã tải để kiểm tra trước khi mất mạng.';};
 dayActions.append(toggle,download);day.append(dayStatus,dayActions,exportStatus,dayRows,el('small','File TXT mở được khi mất mạng; không chứa bản đồ, GPX hay dữ liệu biểu quyết. Hãy tải GPX riêng và dùng ứng dụng GPS offline.'));
 function redrawDay(){const snapshot=tripSummary(t,live,new Date().toISOString());dayStatus.textContent=snapshot.locked===snapshot.reviewable&&snapshot.reviewable>0?'Tất cả mục review đã khóa (theo dữ liệu đã xác minh). Các mốc ước tính vẫn có thể thay đổi.':snapshot.locked+'/'+snapshot.reviewable+' mục đã khóa · Chưa phải lịch trình chốt hoàn toàn';dayRows.replaceChildren();for(const r of snapshot.rows){const row=el('article','','day-row');row.append(el('strong',r.time),el('h3',r.title));if(r.place)row.append(el('p',r.place));row.append(el('p',r.detail),el('small',r.status==='LOCKED'?'Đã khóa':r.status==='OPEN'?'Còn mở':r.status==='ESTIMATE'?'Mốc ước tính':'Chưa xác minh'));dayRows.append(row);}}
 redrawDay();
 window.addEventListener('offline',()=>{for(const value of live.values())value.verified=false;redrawDay();});
 const mapSec=section('map','Bản đồ');mapSec.append(el('p','Bản đồ khảo sát online; dùng ứng dụng GPS offline khi trekking.','notice'));
 mapSec.append(el('h3','Bản đồ trekking (Leaflet)'));
 const mapDiv=el('div','','map');mapSec.append(mapDiv);
 const map=L.map(mapDiv).setView(t.center,t.zoom);window.addEventListener('trip-tab-change',()=>{if(mapDiv.getClientRects().length)requestAnimationFrame(()=>{map.invalidateSize();if(loaded.getLayers().length)map.fitBounds(loaded.getBounds(),{padding:[20,20]});});});
 const street=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
 const topo=L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{maxZoom:17,attribution:'© OpenStreetMap contributors, SRTM | OpenTopoMap (CC-BY-SA)'});
 const layers=L.control.layers({'Đường phố':street,'Địa hình':topo}).addTo(map);
 for(const p of t.places){if(p.coordinates){const m=L.circleMarker(p.coordinates,{radius:7}).addTo(map);const pop=el('div');pop.append(el('strong',p.name),el('p',p.note));m.bindPopup(pop);}}
 const full=el('button','Toàn màn hình');full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(mapDiv.requestFullscreen)await mapDiv.requestFullscreen();else{mapDiv.style.height=mapDiv.style.height?'':'80vh';mapDiv.style.maxHeight=mapDiv.style.maxHeight?'':'80vh';}map.invalidateSize();}catch{map.invalidateSize();}};mapSec.append(full);document.addEventListener('fullscreenchange',()=>map.invalidateSize());
 const label=el('label','Chọn file GPX để vẽ trail trực tiếp (chỉ lưu trên thiết bị này)');const input=document.createElement('input');input.type='file';input.accept='.gpx,application/gpx+xml';input.multiple=true;label.append(input);mapSec.append(label);
 const status=el('p');status.setAttribute('role','status');mapSec.append(status);const tracks=el('div');mapSec.append(tracks);const colors=['#ce473b','#7548b2','#157f87'];let count=0; const loaded=L.featureGroup(); status.textContent=t.tracks.length?'Đang tải cung đường…':'Chưa có track trên Leaflet. Chọn file GPX một lần; website sẽ tự khôi phục ở lần mở sau.';
 function addTrack(name:string,xml:string,cacheId?:string){const segments=parseGPX(xml);if(!segments.length)throw Error('GPX không có đường đi hợp lệ');
 const color=colors[count++%colors.length];const layer=L.featureGroup(segments.map(s=>L.polyline(s.map(p=>[p.lat,p.lon] as L.LatLngTuple),{color,weight:4}))).addTo(map);
 const layerTitle=document.createElement('span');layerTitle.textContent=name;layers.addOverlay(layer,layerTitle.outerHTML);loaded.addLayer(layer);map.fitBounds(loaded.getBounds(),{padding:[20,20]});
 const row=el('div','','track');row.append(el('strong',name),el('small',segments.reduce((n,s)=>n+s.length,0)+' điểm GPS')); const first=segments[0][0],last=segments.at(-1)!.at(-1)!;L.circleMarker([first.lat,first.lon],{radius:7,color:'#20844b'}).bindTooltip('Start').addTo(layer);L.circleMarker([last.lat,last.lon],{radius:7,color:'#b93630'}).bindTooltip('Finish').addTo(layer);
 const chart=drawElevation(segments);if(chart)row.append(chart);
 const focus=el('button','Xem toàn bộ track');focus.onclick=()=>{if(!map.hasLayer(layer))layer.addTo(map);map.fitBounds(layer.getBounds(),{padding:[20,20]});};row.append(focus);
 const btn=styleButton(el('button','Xóa track'),'danger');btn.onclick=async()=>{try{if(cacheId)await removeTrack(cacheId);loaded.removeLayer(layer);map.removeLayer(layer);layers.removeLayer(layer);row.remove();status.textContent='Đã xóa track.';}catch(e){status.textContent=String(e);}};row.append(btn);tracks.append(row);}
 input.onchange=async()=>{for(const file of Array.from(input.files||[])){try{if(file.size>10*1024*1024)throw Error('GPX vượt 10 MB');const xml=await file.text();const cacheId=t.id+':'+crypto.randomUUID();addTrack(file.name,xml,cacheId);try{await saveTrack({id:cacheId,tripId:t.id,name:file.name,xml});status.textContent='Đã vẽ và lưu GPX trên thiết bị. Lần mở sau sẽ tự tải.';}catch{status.textContent='Đã vẽ GPX, nhưng trình duyệt không cho lưu. Lần sau cần nhập lại.';}}catch(e){status.textContent=String(e);}}input.value='';};
 for(const tr of t.tracks){try{const response=await fetch(root+tr.path);if(!response.ok)throw Error('Không tải được GPX');addTrack(tr.name,await response.text());const a=link('Tải '+tr.name,root+tr.path);a.download=tr.path.split('/').pop()||'track.gpx';mapSec.append(a);}catch(e){status.textContent=String(e);}}
 try{const cached=await readTracks(t.id);for(const track of cached){try{addTrack(track.name,track.xml,track.id);}catch(e){status.textContent=String(e);}}if(cached.length)status.textContent='Đã khôi phục '+cached.length+' GPX từ thiết bị.';}catch{status.textContent='Không đọc được GPX đã lưu; hãy chọn file.';}
 if(t.tracks.length&&loaded.getLayers().length)status.textContent='Đã tải cung đường.';
 if(t.trailSource && /^\d+$/.test(t.trailSource.id)){
 const source=t.trailSource;const block=document.createElement('details');block.append(el('summary','Bản đồ Wikiloc tham khảo'),el('p',source.title+' · '+source.author+' / Wikiloc'));
 const frame=document.createElement('iframe');frame.title='Bản đồ cung đường Wikiloc';frame.className='trail-embed';frame.src='https://www.wikiloc.com/wikiloc/spatialArtifacts.do?event=view&id='+encodeURIComponent(source.id)+'&measures=on&title=on&near=off&images=off&maptype=S';frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';block.append(frame,link('Mở bản đồ gốc / tải GPX trên Wikiloc',source.url),el('p','Nếu bản đồ nhúng không hiển thị, mở link gốc hoặc nhập GPX bên dưới.','notice'));mapSec.append(block);
 }


 const schedule=section('itinerary','Lịch trình');const reviewSlots=new Map<string,HTMLElement>();const finalStatus=el('p','Đang tải trạng thái review…','schedule-status');const scheduleProgress=document.createElement('progress');scheduleProgress.max=1;scheduleProgress.value=0;scheduleProgress.setAttribute('aria-label','Tiến độ chốt lịch trình');const progressWrap=el('div','','schedule-progress');progressWrap.append(finalStatus,scheduleProgress);schedule.append(progressWrap);const timeline=el('div','','itinerary-timeline');schedule.append(timeline);const sectionStatuses=new Map<string,string>();const reviewCount=t.itinerary.filter(x=>x.reviewable).length;function updateFinal(){scheduleProgress.max=Math.max(1,reviewCount);scheduleProgress.value=[...sectionStatuses.values()].filter(x=>x==='LOCKED').length;if(!reviewCount){finalStatus.textContent='Lịch trình tham khảo';return;}if(sectionStatuses.size!==reviewCount){finalStatus.textContent='Chưa xác minh đầy đủ trạng thái review';return;}const locked=[...sectionStatuses.values()].filter(x=>x==='LOCKED').length;finalStatus.textContent=locked===reviewCount?'Tất cả mục review đã khóa · kiểm tra phương án cập nhật trước chuyến đi':locked+'/'+reviewCount+' mục review đã khóa · kế hoạch còn có thể thay đổi';}for(const item of t.itinerary){
 const row=el('article','','timeline itinerary-card');row.dataset.activity=item.id;row.dataset.reviewable=String(item.reviewable);
 const marker=el('span',String(t.itinerary.indexOf(item)+1).padStart(2,'0'),'timeline-marker');marker.setAttribute('aria-hidden','true');
 const header=el('div','','itinerary-card-header');const time=el('strong',item.time,'itinerary-time'),title=el('h3',item.title),place=el('p',item.location||'','itinerary-place'),detail=el('p',item.detail,'itinerary-detail');place.hidden=!item.location;const heading=el('div','','itinerary-heading');heading.append(time,title);header.append(heading);row.append(marker,header,place,detail);
 if(item.reviewable){const current=el('small','','review');current.hidden=true;const slot=el('div','','inline-review-slot');slot.dataset.reviewSection=item.id;reviewSlots.set(item.id,slot);row.append(current,slot);onSnapshot(doc(db,'trips',t.id,'sections',item.id),{includeMetadataChanges:true},snap=>{const d=snap.data();sectionStatuses.set(item.id,d?.status||'MISSING');updateFinal();const plan=readPlan(item,d?.value,d?.revision||1);live.set(item.id,{plan,status:d?.status||'MISSING',revision:d?.revision||1,verified:!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&navigator.onLine});redrawDay();time.textContent=plan.time;place.textContent=plan.place;place.hidden=!plan.place;detail.textContent=plan.detail;current.hidden=!d||d.revision<=1;current.textContent=current.hidden?'':'Đã cập nhật · revision '+d?.revision;},()=>{sectionStatuses.delete(item.id);updateFinal();const previous=live.get(item.id);if(previous)previous.verified=false;redrawDay();current.hidden=false;current.textContent='Chưa tải được cập nhật review; lịch gốc chỉ để tham khảo.';});}
 else row.append(el('small','Mốc ước tính · ưu tiên an toàn','review'));
 timeline.append(row);
 }
 const food=section('places','Địa điểm');for(const p of t.places){const row=el('article');row.append(el('h3',p.name),el('p',p.note),link('Mở Google Maps','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.query)));food.append(row);}
 const weather=section('weather','Thời tiết');weather.append(el('p',t.weather.note,'notice'),el('h3',t.weather.range),el('p',t.weather.rain),el('small','Nguồn tham khảo ngày '+t.weather.updated));
 const gear=section('gear','Checklist cá nhân');const key='trip-planner:'+t.id+':checklist';let saved:number[]=[];try{const x=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(x))saved=[...new Set(x.filter(i=>Number.isInteger(i)&&i>=0&&i<t.checklist.length))];}catch{}
 const checklistProgress=el('p');gear.append(checklistProgress);function update(){checklistProgress.textContent=saved.length+'/'+t.checklist.length+' đã chuẩn bị';try{localStorage.setItem(key,JSON.stringify(saved));}catch{checklistProgress.textContent+=' · không lưu được trên thiết bị';}}
 t.checklist.forEach((item,i)=>{const label=el('label','','check');const cb=document.createElement('input');cb.type='checkbox';cb.checked=saved.includes(i);cb.onchange=()=>{saved=cb.checked?[...new Set([...saved,i])]:saved.filter(x=>x!==i);update();};label.append(cb,document.createTextNode(item));gear.append(label);});update();
 const resources=section('resources','Tài liệu');for(const r of t.resources){const row=el('p');row.append(link(r.title,r.url));resources.append(row);}resources.append(el('p','Các link nguồn từ kế hoạch trước, chưa kiểm tra lại nội dung. GPX cần tải và thử offline trước chuyến đi.','notice'));
 const review=section('review','Nhóm & quyết định');mountReview(review,t,reviewSlots);
 const safety=section('safety','An toàn');safety.append(el('p','Không đi khi có dông. Dừng kiểm tra ở mỗi ngã rẽ. Không cắt ngang rừng nếu lệch track. Có phương án quay lui và không cố hoàn thành khi trời tối. Website không thay thế ứng dụng GPS offline.'));
 mountTabs(app,body,[{id:'itinerary',label:'Lịch trình',panels:[schedule]},{id:'map',label:'Bản đồ',panels:[mapSec]},{id:'places',label:'Địa điểm',panels:[food]},{id:'gear',label:'Checklist',panels:[gear]},{id:'weather',label:'Thời tiết',panels:[weather]},{id:'resources',label:'Tài liệu',panels:[resources]},{id:'safety',label:'An toàn',panels:[safety]},{id:'review',label:'Nhóm & quyết định',panels:[review]},{id:'trip-day',label:'Ngày đi',panels:[day]}]);
}
function drawElevation(segments:TrackPoint[][]){
 let min=Infinity,max=-Infinity,valid=0,total=0;
 for(const seg of segments){for(let i=0;i<seg.length;i++){const p=seg[i];if(i)total+=distance(seg[i-1],p);if(p.ele!==null){valid++;min=Math.min(min,p.ele);max=Math.max(max,p.ele);}}}
 if(valid<2)return null;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 320 100');svg.setAttribute('role','img');svg.setAttribute('aria-label','Cao độ theo khoảng cách');let traveled=0;
 for(const seg of segments){let d='';let started=false;for(let i=0;i<seg.length;i++){const p=seg[i];if(i)traveled+=distance(seg[i-1],p);const x=10+300*traveled/Math.max(1,total);if(p.ele===null){started=false;continue;}const y=90-80*(p.ele-min)/Math.max(1,max-min);d+=(started?'L':'M')+x+' '+y+' ';started=true;}
 const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2');svg.append(path);}
 const wrap=el('div');wrap.append(el('small','Cao độ '+Math.round(min)+'–'+Math.round(max)+' m · '+(total/1000).toFixed(2)+' km'),svg);return wrap;
}
main().catch(e=>app.append(el('p',String(e),'notice')));