export type ResourceKind='PLACE'|'CHECKLIST'|'LINK'|'GPX';
export interface TripResource {id:string;kind:ResourceKind;title:string;detail:string;url:string}
export function safeResourceUrl(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!!u.hostname?u.href:null;}catch{return null;}}
export function validateResource(r:Omit<TripResource,'id'>){if(!['PLACE','CHECKLIST','LINK','GPX'].includes(r.kind)||!r.title.trim()||r.title.length>150||r.detail.length>500||r.url.length>1500)return false;return r.kind==='PLACE'||r.kind==='CHECKLIST'?r.url==='':safeResourceUrl(r.url)!==null;}
