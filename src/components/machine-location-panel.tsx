"use client";
import {useCallback,useEffect,useRef,useState} from "react";
type Assignment={
 assignment_id:string;site_name:string;site_location:string;driver_user_id:string|null;driver_name:string|null;
 sharing_enabled:boolean;latitude:number|null;longitude:number|null;accuracy_m:number|null;captured_at:string|null;
};
export function MachineLocationPanel({view}:{view:"owner"|"contractor"|"driver"}){
 const [items,setItems]=useState<Assignment[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [watching,setWatching]=useState(false),[selected,setSelected]=useState("");
 const watchRef=useRef<number|null>(null);
 const driver=view==="driver";
 const load=useCallback(async()=>{try{const r=await fetch("/api/machine/location",{credentials:"same-origin",cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Location डेटा नहीं मिला।");setItems(Array.isArray(d.assignments)?d.assignments:[]);setSelected(old=>old||d.assignments?.[0]?.assignment_id||"");}catch(e){setError(e instanceof Error?e.message:"Location डेटा नहीं मिला।");}finally{setLoading(false);}},[]);
 const stopWatch=useCallback(()=>{if(watchRef.current!==null&&"geolocation" in navigator)navigator.geolocation.clearWatch(watchRef.current);watchRef.current=null;setWatching(false);},[]);
 useEffect(()=>{void load();return()=>{if(watchRef.current!==null&&"geolocation" in navigator)navigator.geolocation.clearWatch(watchRef.current);};},[load]);
 const post=async(action:"ENABLE"|"DISABLE"|"UPDATE",assignmentId:string,coords?:GeolocationCoordinates)=>{
  const r=await fetch("/api/machine/location",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,assignmentId,latitude:coords?.latitude,longitude:coords?.longitude,accuracyM:coords?.accuracy})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Location अपडेट नहीं हुई।");return d;
 };
 const startWatch=(assignmentId:string)=>{
  if(!navigator.geolocation){setError("इस डिवाइस में GPS/Location सुविधा उपलब्ध नहीं है।");return;}
  stopWatch();setBusy(assignmentId);setError("");setMessage("");
  const id=navigator.geolocation.watchPosition(async position=>{
   try{await post("UPDATE",assignmentId,position.coords);setWatching(true);setMessage("आपकी Live Location साझा हो रही है। इसे कभी भी बंद कर सकते हैं।");void load();}
   catch(e){setError(e instanceof Error?e.message:"Location अपडेट नहीं हुई।");stopWatch();}
   finally{setBusy("");}
  },err=>{setBusy("");setError(err.code===1?"Location Permission अस्वीकार है। Browser Settings में अनुमति दें।":"GPS Location नहीं मिल सकी। खुले स्थान पर दोबारा कोशिश करें।");stopWatch();},{enableHighAccuracy:true,maximumAge:15000,timeout:20000});
  watchRef.current=id;
 };
 const enable=async(item:Assignment)=>{
  setBusy(item.assignment_id);setError("");setMessage("");
  try{await post("ENABLE",item.assignment_id);startWatch(item.assignment_id);await load();}
  catch(e){setError(e instanceof Error?e.message:"अनुमति चालू नहीं हो सकी।");setBusy("");}
 };
 const disable=async(item:Assignment)=>{
  stopWatch();setBusy(item.assignment_id);setError("");
  try{await post("DISABLE",item.assignment_id);setMessage("Location Sharing बंद है। Live Location हटा दी गई है।");await load();}
  catch(e){setError(e instanceof Error?e.message:"Location बंद नहीं हो सकी।");}
  finally{setBusy("");}
 };
 useEffect(()=>{
  const onVisibility=()=>{if(document.visibilityState==="hidden")stopWatch();};
  document.addEventListener("visibilitychange",onVisibility);return()=>document.removeEventListener("visibilitychange",onVisibility);
 },[stopWatch]);
 if(loading)return <section className="panel"><p>Machine Location लोड हो रही है…</p></section>;
 return <section className="panel">
  <div className="eyebrow">GPS · PRIVACY CONTROL</div>
  <h2>{driver?"मेरी Machine Location Sharing":"Assigned Machines की Live Location"}</h2>
  <p>{driver?"Location केवल आपकी स्पष्ट अनुमति के बाद, Active Assignment के दौरान साझा होगी। ऐप/पेज बंद या छिपने पर Live Updates रुक जाते हैं।":"केवल आपकी Active Assignment से जुड़ी मशीनों की Location दिखाई जाएगी, और वह भी Driver की अनुमति के बाद।"}</p>
  {error?<p className="error" role="alert">{error}</p>:null}{message?<p className="success" role="status">{message}</p>:null}
  <div className="button-row"><button type="button" className="secondary" onClick={()=>void load()}>Refresh Location</button></div>
  {items.length?items.map(item=><article className="tender-row" key={item.assignment_id}>
   <div><strong>{item.site_name}</strong><small>{item.site_location && item.site_location !== item.site_name ? item.site_location+" · " : ""}{driver?"आपकी Duty":("Driver: "+(item.driver_name||"नियुक्त नहीं"))}</small>
   {item.latitude!==null&&item.longitude!==null?<small>Location: {Number(item.latitude).toFixed(5)}, {Number(item.longitude).toFixed(5)} · Accuracy ±{Math.round(Number(item.accuracy_m||0))} m · {item.captured_at?new Date(item.captured_at).toLocaleString("en-IN"):""}</small>:<small>{item.sharing_enabled?"Driver ने Sharing चालू की है; अभी नया GPS Update नहीं मिला।":"Driver की Location Sharing बंद है।"}</small>}
   {item.latitude!==null&&item.longitude!==null?<a href={"https://maps.google.com/?q="+item.latitude+","+item.longitude} target="_blank" rel="noreferrer">Map पर देखें</a>:null}
   </div>
   {driver?<div className="button-row">{item.sharing_enabled?<><span className="driver-live-tag">{watching&&selected===item.assignment_id?"Sharing चालू":"अनुमति चालू"}</span><button type="button" className="secondary" disabled={busy===item.assignment_id} onClick={()=>startWatch(item.assignment_id)}>Resume Sharing</button><button type="button" className="secondary" disabled={busy===item.assignment_id} onClick={()=>void disable(item)}>बंद करें</button></>:<button type="button" disabled={busy===item.assignment_id} onClick={()=>{setSelected(item.assignment_id);void enable(item);}}>{busy===item.assignment_id?"शुरू हो रहा है…":"मैं Location Share करने की अनुमति देता/देती हूँ"}</button>}</div>:<span className="driver-live-tag">{item.latitude!==null?"Live / Recent":"No Live Location"}</span>}
  </article>):<p className="empty-state">{driver?"अभी आपके नाम कोई Active Machine Assignment नहीं है।":"अभी कोई Active Machine Assignment उपलब्ध नहीं है।"}</p>}
  {driver?<small>Location Sharing बंद करने पर Live Location तुरंत हटेगी। Assignment समाप्त होने पर Server आगे के Location Updates रोक देता है। GPS accuracy और मोबाइल नेटवर्क के अनुसार बदल सकती है।</small>:null}
 </section>;
}
