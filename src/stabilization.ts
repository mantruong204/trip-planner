import type {LivePlan} from './trip-summary';
export function finalizationCheck(items:readonly {id:string;reviewable:boolean}[],live:ReadonlyMap<string,LivePlan>,verified:boolean){
 if(!verified)return {ready:false,reason:'Chưa xác minh danh sách hoạt động từ máy chủ.'};
 if(!items.length)return {ready:false,reason:'Cần ít nhất một hoạt động.'};
 const pending=items.filter(x=>x.reviewable&&(!live.get(x.id)?.verified||live.get(x.id)?.status!=='LOCKED'));
 return {ready:pending.length===0,reason:pending.length?pending.length+' mục review chưa khóa hoặc chưa xác minh.':'Tất cả mục cần review đã khóa.'};
}
