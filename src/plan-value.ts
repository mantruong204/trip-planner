import type {Trip} from './types';
type Item=Trip['itinerary'][number];
export interface PlanValue {time:string;place:string;detail:string}
const prefix='PLAN1:';
export function originalPlan(item:Item):PlanValue{return {time:item.time,place:item.location||'',detail:item.detail};}
export function readPlan(item:Item,value?:unknown,revision=1):PlanValue{
 const base=originalPlan(item);if(revision<=1||typeof value!=='string')return base;
 if(value.startsWith(prefix)){try{const v=JSON.parse(value.slice(prefix.length));if(v&&typeof v.time==='string'&&typeof v.place==='string'&&typeof v.detail==='string')return {time:v.time,place:v.place,detail:v.detail};}catch{}}
 const m=value.match(/^(\d{2}:\d{2}(?:\s*[–-]\s*\d{2}:\d{2})?)(?:\s*—\s*(.*))?$/s);
 return m?{time:m[1],place:base.place,detail:m[2]||base.detail}:{time:base.time,place:'',detail:value};
}
export function encodePlan(p:PlanValue):string{
 const valid=/^(?:[01]\d|2[0-3]):[0-5]\d(?:[–-](?:[01]\d|2[0-3]):[0-5]\d)?$/;
 if(!valid.test(p.time))throw Error('Giờ phải có dạng HH:MM hoặc HH:MM–HH:MM');
 if(p.time.length>5&&p.time.slice(0,5)>=p.time.slice(-5))throw Error('Giờ kết thúc phải sau giờ bắt đầu');
 const v=prefix+JSON.stringify({time:p.time,place:p.place.trim(),detail:p.detail.trim()});if(v.length>500)throw Error('Phương án quá dài (tối đa 500 ký tự lưu trữ)');return v;
}
export function formatPlan(item:Item,value:unknown,revision:number):string{
 const p=readPlan(item,value,revision);return [p.time,p.place,p.detail].filter(Boolean).join(' · ');
}
