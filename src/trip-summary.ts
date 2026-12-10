import type {Trip} from './types';
import {originalPlan,type PlanValue} from './plan-value';
export type LivePlan={plan:PlanValue;status:string;revision:number;verified:boolean};
export function tripSummary(t:Trip,live:ReadonlyMap<string,LivePlan>,savedAt:string){
 const rows=t.itinerary.map(item=>{const x=live.get(item.id);return {title:item.title,...(x?.plan??originalPlan(item)),status:item.reviewable?(x?.verified?x.status:'UNVERIFIED'):'ESTIMATE',revision:x?.revision??1};});
 const reviewable=t.itinerary.filter(x=>x.reviewable).length,locked=rows.filter(x=>x.status==='LOCKED').length;
 return {title:t.title,date:t.date,savedAt,reviewable,locked,rows,checklist:t.checklist,places:t.places.map(p=>({name:p.name,note:p.note,query:p.query})),weather:t.weather};
}
export function summaryText(s:ReturnType<typeof tripSummary>){
 const labels:Record<string,string>={LOCKED:'Đã khóa',OPEN:'Còn mở',UNVERIFIED:'Chưa xác minh',MISSING:'Chưa khởi tạo',ESTIMATE:'Ước tính'};
 return [s.title,s.date,'Lưu lúc: '+s.savedAt,s.locked+'/'+s.reviewable+' mục review đã khóa','Bản sao tại thời điểm lưu, không đồng bộ offline.','',...s.rows.flatMap(r=>[r.time+' — '+r.title+' ['+(labels[r.status]??r.status)+']',r.place,r.detail,'']),'CHECKLIST',...s.checklist.map(x=>'[ ] '+x),'','ĐỊA ĐIỂM',...s.places.flatMap(p=>[p.name,p.note,p.query]),'','THỜI TIẾT THAM KHẢO ('+s.weather.updated+')',s.weather.range,s.weather.rain,s.weather.note,'','AN TOÀN: Không đi khi có dông. Không cắt ngang rừng nếu lệch track. Dùng ứng dụng GPS offline, quay lui nếu không đảm bảo an toàn.'].join('\n');
}
