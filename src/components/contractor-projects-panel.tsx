"use client";
import {useEffect,useState,FormEvent} from "react";
type Project={id:string;project_name:string;site_location:string;notes:string;status:string;created_at:string};
export function ContractorProjectsPanel({organizationId}:{organizationId:string}){
 const [items,setItems]=useState<Project[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 async function load(){
  setLoading(true);setError("");
  try{const r=await fetch("/api/contractor/projects",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Project सूची नहीं मिली");setItems(Array.isArray(d.items)?d.items:[]);}
  catch(e){setError(e instanceof Error?e.message:"Project सूची नहीं मिली");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!organizationId){setError("आपकी Active Organization नहीं मिली।");return;}
  const form=e.currentTarget,fd=new FormData(form);setBusy(true);setError("");setMessage("");
  try{
   const r=await fetch("/api/contractor/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({organizationId,projectName:fd.get("projectName"),siteLocation:fd.get("siteLocation"),notes:fd.get("notes")||""})});
   const d=await r.json();if(!r.ok)throw new Error(d.error||"Project सेव नहीं हुआ");
   setMessage("Project/Site बन गया। अब उपलब्ध Machine Assignment को इस Project से जोड़ने का अगला चरण बाकी है।");form.reset();await load();
  }catch(e){setError(e instanceof Error?e.message:"Project सेव नहीं हुआ");}
  finally{setBusy(false);}
 }
 return <section className="panel">
  <div className="eyebrow">CONTRACTOR · PROJECT MANAGEMENT</div>
  <h2>मेरे Projects और Sites</h2>
  <p>अपनी कंपनी के लिए Project/Site बनाएँ। यह सूची केवल आपकी Active Contractor Organization के लिए है।</p>
  {error?<p className="error" role="alert">{error}</p>:null}
  {message?<p className="success" role="status">{message}</p>:null}
  <form className="login-form" onSubmit={submit}>
   <label htmlFor="projectName">Project / Site का नाम</label>
   <input id="projectName" name="projectName" required minLength={3} maxLength={160} placeholder="जैसे Highway Expansion – Site A"/>
   <label htmlFor="siteLocation">Site Location</label>
   <input id="siteLocation" name="siteLocation" required minLength={2} maxLength={240} placeholder="गाँव / शहर / जिला / राज्य"/>
   <label htmlFor="projectNotes">काम का विवरण (वैकल्पिक)</label>
   <textarea id="projectNotes" name="notes" rows={2} maxLength={2000} placeholder="Project का संक्षिप्त विवरण"/>
   <button disabled={busy||!organizationId}>{busy?"सेव हो रहा है…":"＋ Project / Site बनाएँ"}</button>
  </form>
  <div className="section-heading"><h3>आपके Project</h3><span>{items.length} कुल</span></div>
  {loading?<p>Project सूची लोड हो रही है…</p>:items.length?items.map(p=><article className="tender-row" key={p.id}><div><h3>{p.project_name}</h3><p>{p.site_location}</p>{p.notes?<small>{p.notes}</small>:null}</div><strong>{p.status}</strong></article>):<p className="empty-state">अभी कोई Project नहीं बनाया गया है। ऊपर से पहला Project बनाएँ।</p>}
 </section>;
}