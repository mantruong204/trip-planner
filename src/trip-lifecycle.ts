export type TripState='ACTIVE'|'PLANNING'|'REVIEW'|'FINALIZED'|'IN_PROGRESS'|'COMPLETED'|'ARCHIVED';
export const stateLabels:Record<TripState,string>={ACTIVE:'Đang lên kế hoạch',PLANNING:'Chuẩn bị',REVIEW:'Đang biểu quyết',FINALIZED:'Đã chốt',IN_PROGRESS:'Đang đi',COMPLETED:'Hoàn thành',ARCHIVED:'Lưu trữ'};
export function isTripState(s:unknown):s is TripState{return typeof s==='string'&&Object.prototype.hasOwnProperty.call(stateLabels,s);}
const transitions:Record<TripState,TripState[]>={ACTIVE:['PLANNING','REVIEW','ARCHIVED'],PLANNING:['REVIEW','ARCHIVED'],REVIEW:['PLANNING','FINALIZED','ARCHIVED'],FINALIZED:['REVIEW','IN_PROGRESS','ARCHIVED'],IN_PROGRESS:['COMPLETED'],COMPLETED:['ARCHIVED'],ARCHIVED:['ACTIVE']};
export function nextStates(s:unknown):TripState[]{return isTripState(s)?[...transitions[s]]:[];}
export function canBuild(s:unknown){return s==='ACTIVE'||s==='PLANNING';}
export function canReview(s:unknown){return s==='ACTIVE'||s==='REVIEW';}
export function canManageResources(s:unknown){return canBuild(s)||s==='REVIEW';}
