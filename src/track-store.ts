export interface SavedTrack {id:string;tripId:string;name:string;xml:string}
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open('trip-planner-gpx',1);req.onupgradeneeded=()=>{req.result.createObjectStore('tracks',{keyPath:'id'}).createIndex('tripId','tripId');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function transact<T>(mode:IDBTransactionMode,fn:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const db=await open();try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction('tracks',mode);const request=fn(tx.objectStore('tracks'));tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
export const saveTrack=(track:SavedTrack)=>transact('readwrite',s=>s.put(track));
export const removeTrack=(id:string)=>transact('readwrite',s=>s.delete(id));
export const readTracks=(tripId:string):Promise<SavedTrack[]>=>transact('readonly',s=>s.index('tripId').getAll(tripId));
