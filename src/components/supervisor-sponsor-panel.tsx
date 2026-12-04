"use client";
import { useEffect,useState } from "react";
type Assignment={id:string;machine_title?:string;site_name?:string;site_location?:string;status?:string};
type Item={id:string;site_name?:string;site_location?:string;machine_title?:string;supervisor_name?:string};
export function SupervisorSponsorPanel({view,assignments}:{view:"owner"|"contractor";assignments:Assignment[]}){
 const [mobiles,setMobiles]=useState<Record<string,string>>({}),[reasons,setReasons]=useState<Record<string,string>>({}),[approvals,setApprovals]=useState<Item[]>([]),[busy,setBusy]=useState(""),[error,setError]=useState(""),[message,setMessage]=useState("");
 async function load(){const r=await fetch("/api/supervisor/sponsor",{cache:"no-store",credentials:"same-origin"});const d=await r.json();if(r.ok)setApprovals(Array.isArray(d.approvals)?d.approvals:[])}
 useEffect(()=>{void load()},[]);
 async function act(action:"INVITE"|"APPROVE"|"REJECT",id:string){
  setBusy(id);setError("");setMessage("");
  try{const mobile=(mobiles[id]||"").trim(),reason=(reasons[id]||"").trim();if(action==="INVITE"&&!/^\+[1-9][0-9]{7,14}$/.test(mobile))throw new Error("मोबाइल नंबर +91 के साथ सही भरें।");if(action!=="INVITE"&&reason.length<3)throw new Error("कम से कम 3 अक्षर का कारण लिखें।");
   const body=action==="INVITE"?{action,assignmentId:id,mobile}:{action,invitationId:id,reason};
   const r=await fetch("/api/supervisor/sponsor",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify(body)}),d=await r.json();if(!r.ok)throw new Error(d.error||"कार्रवाई पूरी नहीं हुई।");
   if(action==="INVITE")setMobiles(v=>({...v,[id]:""}));else{setReasons(v=>({...v,[id]:""}));await load()}setMessage(d.message||"कार्रवाई पूरी हुई।");
  }catch(e){setError(e instanceof Error?e.message:"कार्रवाई पूरी नहीं हुई।")}finally{setBusy("")}
 }
 return <section className="panel"><div className="eyebrow">{view==="owner"?"OWNER · PRIVATE SUPERVISOR CONTROL":"CONTRACTOR · PRIVATE SUPERVISOR CONTROL"}</div><h2>निजी Supervisor आमंत्रण और मंजूरी</h2><p>Supervisor के मौजूदा SITE SEVA अकाउंट के मोबाइल नंबर पर निजी आमंत्रण भेजें। नंबर का अकाउंट मौजूद है या नहीं, यह जानकारी यहाँ नहीं दिखाई जाएगी। Supervisor लॉगिन करके आमंत्रण स्वीकार करेगा; अंतिम मंजूरी और Assignment आप ही करेंगे। आमंत्रण 7 दिन मान्य रहेगा।</p>
 {error?<p className="error" role="alert">{error}</p>:null}{message?<p className="success" role="status">{message}</p>:null}
 {assignments.filter(a=>["ACTIVE","PLANNED"].includes(String(a.status||"ACTIVE"))).map(a=><article className="tender-row" key={a.id}><div><strong>{a.machine_title||"मशीन"} · {a.site_name||"साइट"}</strong><small>{a.site_location && a.site_location !== a.site_name ? a.site_location : ""}</small></div><div className="login-form"><label>Supervisor का अकाउंट मोबाइल (+91)</label><input type="tel" inputMode="tel" placeholder="+919876543210" value={mobiles[a.id]||""} onChange={e=>setMobiles(v=>({...v,[a.id]:e.target.value.trim()}))}/><button type="button" className="secondary" disabled={Boolean(busy)} onClick={()=>void act("INVITE",a.id)}>{busy===a.id?"भेज रहे हैं…":"निजी आमंत्रण भेजें"}</button></div></article>)}
 {approvals.length?<><h3>स्वीकार किए गए आमंत्रण — आपकी मंजूरी बाकी</h3>{approvals.map(x=><article className="tender-row" key={x.id}><div><strong>{x.supervisor_name||"Supervisor"} · {x.machine_title||"Machine"}</strong><small>{x.site_name||"Site"} · {x.site_location||""}</small></div><div className="login-form"><label>मंजूरी / अस्वीकृति का कारण</label><textarea rows={2} maxLength={1000} value={reasons[x.id]||""} onChange={e=>setReasons(v=>({...v,[x.id]:e.target.value}))} placeholder="कारण लिखें"/><div className="button-row"><button type="button" disabled={Boolean(busy)||(reasons[x.id]||"").trim().length<3} onClick={()=>void act("APPROVE",x.id)}>Approve और Assign</button><button type="button" className="secondary" disabled={Boolean(busy)||(reasons[x.id]||"").trim().length<3} onClick={()=>void act("REJECT",x.id)}>Reject</button></div></div></article>)}</>:null}
 {assignments.length===0?<p className="empty-state">अभी कोई Active या Planned Assignment उपलब्ध नहीं है।</p>:null}</section>
}
