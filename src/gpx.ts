import type {TrackPoint} from './types';
export function parseGPX(xml:string):TrackPoint[][] {
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='gpx')throw Error('File GPX không hợp lệ');
 const segments=[...doc.getElementsByTagNameNS('*','trkseg')];
 const groups=segments.length?segments:[...doc.getElementsByTagNameNS('*','rte')];
 return groups.map(group=>[...group.children].filter(p=>['trkpt','rtept'].includes(p.localName)).map(p=>{
 const lat=Number(p.getAttribute('lat')),lon=Number(p.getAttribute('lon'));
 if(!p.getAttribute('lat')?.trim()||!p.getAttribute('lon')?.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Tọa độ GPX không hợp lệ');
 const e=[...p.children].find(x=>x.localName==='ele')?.textContent;
 return {lat,lon,ele:e?.trim()&&Number.isFinite(Number(e))?Number(e):null};
 })).filter(s=>s.length>1);
}
export function distance(a:TrackPoint,b:TrackPoint){const rad=Math.PI/180;const x=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,x)));}