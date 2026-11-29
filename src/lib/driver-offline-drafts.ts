"use client";
export type DriverOfflineDraft = {
 id:string;
 payload:Record<string,unknown>;
 photos:Array<{name:string;type:string;blob:Blob}>;
 evidenceIds?:string[];
 savedAt:string;
};
const DB_NAME="siteseva-driver-offline",STORE="daily-report-drafts";
function openDb():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==="undefined"){reject(new Error("इस ब्राउज़र में Offline Storage उपलब्ध नहीं है।"));return;}
  const request=indexedDB.open(DB_NAME,1);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:"id"});};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error("Offline Storage नहीं खुल सका।"));
 });
}
export async function saveDriverOfflineDraft(draft:DriverOfflineDraft){
 const db=await openDb();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(draft);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();
}
export async function listDriverOfflineDrafts():Promise<DriverOfflineDraft[]>{
 const db=await openDb();const rows=await new Promise<DriverOfflineDraft[]>((resolve,reject)=>{const tx=db.transaction(STORE,"readonly"),r=tx.objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result as DriverOfflineDraft[]);r.onerror=()=>reject(r.error);});db.close();return rows.sort((a,b)=>a.savedAt.localeCompare(b.savedAt));
}
export async function deleteDriverOfflineDraft(id:string){
 const db=await openDb();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();
}
