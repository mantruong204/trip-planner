import {isTripState,type TripState} from './trip-lifecycle';
export interface CatalogEntry {id:string;title:string;date:string;summary:string;state:TripState}
export function readCatalog(raw:unknown):CatalogEntry[]{
 if(!raw||typeof raw!=='object'||!('schemaVersion' in raw)||raw.schemaVersion!==1||!('trips' in raw)||!Array.isArray(raw.trips))throw Error('Danh sách chuyến đi không hợp lệ');
 const seen=new Set<string>();return raw.trips.map((x:unknown)=>{
 if(!x||typeof x!=='object')throw Error('Trip không hợp lệ');const t=x as CatalogEntry;
 if(typeof t.id!=='string'||!/^[a-z0-9-]+$/.test(t.id)||seen.has(t.id)||typeof t.title!=='string'||!t.title.trim()||typeof t.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||typeof t.summary!=='string'||!isTripState(t.state))throw Error('Trip không hợp lệ');
 seen.add(t.id);return t;
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
export function tripUrl(id:string){return '?trip='+encodeURIComponent(id);}
