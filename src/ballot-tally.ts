export interface BallotRecord {uid:string;revision:number;optionId:string;proposalVersion?:number}
export function tallyBallots(active:ReadonlySet<string>,options:ReadonlyMap<string,{version:number}>,revision:number,ballots:readonly BallotRecord[],ownUid:string){
 const groups=new Map<string,string[]>();for(const id of options.keys())groups.set(id,[]);
 const selected=new Map<string,string>();
 for(const b of ballots){const option=options.get(b.optionId);if(active.has(b.uid)&&b.revision===revision&&option&&(b.proposalVersion??0)===option.version)selected.set(b.uid,b.optionId);}
 for(const [uid,id] of selected)groups.get(id)!.push(uid);
 return {groups,own:selected.get(ownUid)||'',agreed:groups.get('agree')?.length??0,voted:selected.size,total:active.size,unvoted:[...active].filter(uid=>!selected.has(uid))};
}
