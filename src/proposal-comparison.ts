import type {PlanValue} from './plan-value';
export function comparePlans(current:PlanValue,alternative:PlanValue){
 return (['time','place','detail'] as const).map(key=>({key,before:current[key],after:alternative[key],changed:current[key]!==alternative[key]}));
}
