"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Part = {
 id:string;make:string;model:string;part_number:string;part_name:string;description:string;
 serial_numbers:string[];serial_range_note:string|null;image_url:string|null;diagram_url:string|null;
 source_name:string;rights_basis:string;rights_reference:string;verification_reference:string|null;verification_status:string;status:string;
};
const columns=["make","model","part_number","part_name","description","serial_numbers","serial_range_note","image_url","diagram_url","diagram_part_label","source_name","source_reference","rights_basis","rights_reference"];
const sample=[{make:"AJAX Fiori",model:"ARGO 2000",part_number:"SITESEVA-DEMO-001",part_name:"Hydraulic filter (sample)",description:"Original sample record. Replace with authorized supplier data.",serial_numbers:[],serial_range_note:"Fitment not verified",image_url:"",diagram_url:"",diagram_part_label:"",source_name:"Authorized dealer name",source_reference:"Dealer authorization / document reference",rights_basis:"DEALER_SUBMITTED",rights_reference:"Written permission or license reference"}];
function parseCsv(input:string) {
 const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
 for(let i=0;i<input.length;i++){const c=input[i];if(c==='"'&&quoted&&input[i+1]==='"'){cell+='"';i++;}else if(c==='"'){quoted=!quoted;}else if(c===","&&!quoted){row.push(cell);cell="";}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&input[i+1]==="\n")i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell="";}else cell+=c;}
 row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
 if(rows.length<2)throw new Error("CSV में header और कम-से-कम एक record होना चाहिए।");
 const headers=rows[0].map(v=>v.trim().toLowerCase());
 return rows.slice(1).map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]||""])));
}
export default function PartsAdminPage(){
 const [items,setItems]=useState<Part[]>([]),[raw,setRaw]=useState(JSON.stringify(sample,null,2));
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const [evidence,setEvidence]=useState<Record<string,string>>({});
 async function load(){setBusy(true);try{const r=await fetch("/api/super-admin/parts",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Queue load failed");setItems(d.items||[]);}catch(e){setError(e instanceof Error?e.message:"Queue load failed");}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 const pending=useMemo(()=>items.filter(x=>x.status==="PENDING").length,[items]);
 async function submit(){setBusy(true);setError("");setMessage("");try{let parsed:unknown;try{parsed=JSON.parse(raw);}catch{parsed=parseCsv(raw);}const records=Array.isArray(parsed)?parsed:[parsed];const r=await fetch("/api/super-admin/parts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:records})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Save failed");setMessage(records.length+" record(s) pending review में जमा हुए।");await load();}catch(e){setError(e instanceof Error?e.message:"Import failed");}finally{setBusy(false);}}
 async function review(item:Part,status:string,verification_status:string){
  const verification_reference=verification_status==="VERIFIED"?(evidence[item.id]||"").trim():"";
  if(verification_status==="VERIFIED"&&verification_reference.length<5){setError("Fitment verify करने से पहले authorized document/reference दर्ज करें।");return;}
  setBusy(true);setError("");setMessage("");
  try {
   const r=await fetch("/api/super-admin/parts",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.id,status,verification_status,verification_reference})});
   const d=await r.json();if(!r.ok)throw new Error(d.error||"Review failed");
   setMessage("Part record updated.");await load();
  } catch(e) {setError(e instanceof Error?e.message:"Review failed");}
  finally {setBusy(false);}
 }
 return <main className="parts-admin-page">
  <header className="parts-admin-header"><div><Link href="/super-admin">← Super Admin Dashboard</Link><div className="parts-eyebrow">CATALOGUE CONTROL · ADMIN ONLY</div><h1>Smart Parts Finder</h1><p>अधिकृत निर्माता/डीलर डेटा जोड़ें, स्रोत और उपयोग-अधिकार दर्ज करें, फिर review करके publish करें।</p></div><div className="parts-admin-count"><strong>{pending}</strong><span>Pending review</span></div></header>
  <section className="parts-admin-panel"><div className="parts-admin-section-title"><div><span>01 · BULK DATA ENTRY</span><h2>JSON या CSV से parts जोड़ें</h2></div><button type="button" className="parts-admin-secondary" onClick={()=>setRaw(JSON.stringify(sample,null,2))}>Sample JSON</button></div>
   <p>एक बार में अधिकतम 100 records। CSV header में ये fields रखें: {columns.join(", ")}। serial_numbers को semicolon से अलग करें।</p>
   <textarea value={raw} onChange={e=>setRaw(e.target.value)} spellCheck={false} aria-label="Bulk parts JSON or CSV"/>
   <div className="parts-admin-actions"><button disabled={busy} onClick={submit}>{busy?"Saving…":"Submit records for review"}</button><small>सभी नए records PENDING रहेंगे; सार्वजनिक खोज में approval के बाद ही दिखेंगे।</small></div>
   {message&&<div className="parts-admin-success">{message}</div>}{error&&<div className="parts-admin-error">{error}</div>}
  </section>
  <section className="parts-admin-panel"><div className="parts-admin-section-title"><div><span>02 · MODERATION QUEUE</span><h2>Parts review queue</h2></div><button className="parts-admin-secondary" onClick={load} disabled={busy}>Refresh</button></div>
   {items.length===0?<p>अभी कोई part record नहीं है।</p>:<div className="parts-admin-list">{items.map(item=><article className="parts-admin-row" key={item.id}>
    <div className="parts-admin-row-main"><div className="parts-admin-meta">{item.make} · {item.model} · {item.part_number}</div><h3>{item.part_name}</h3><p>{item.source_name} · {item.rights_basis}</p><small>Rights reference: {item.rights_reference}</small><small>Status: {item.status} · Fitment: {item.verification_status}</small>{item.verification_reference&&<small>Verification evidence: {item.verification_reference}</small>}</div>
    <div className="parts-admin-row-actions">{item.status==="PENDING"&&<><button disabled={busy} onClick={()=>review(item,"APPROVED",item.verification_status)}>Approve listing</button><button className="parts-admin-danger" disabled={busy} onClick={()=>review(item,"REJECTED","UNVERIFIED")}>Reject</button></>}{item.status==="APPROVED"&&<button className="parts-admin-secondary" disabled={busy} onClick={()=>review(item,"PAUSED",item.verification_status)}>Pause listing</button>}{item.status==="PAUSED"&&<button disabled={busy} onClick={()=>review(item,"APPROVED",item.verification_status)}>Re-approve</button>}<div className="parts-admin-verify"><input aria-label="Fitment verification evidence reference" placeholder="Authorized document / evidence reference" value={evidence[item.id]||""} onChange={e=>setEvidence(v=>({...v,[item.id]:e.target.value}))} /><button className="parts-admin-secondary" disabled={busy} onClick={()=>review(item,item.status,item.verification_status==="VERIFIED"?"UNVERIFIED":"VERIFIED")}>{item.verification_status==="VERIFIED"?"Mark unverified":"Verify fitment with evidence"}</button></div></div>
   </article>)}</div>}
  </section>
  <section className="parts-admin-rights"><strong>महत्वपूर्ण अधिकार-जाँच</strong><p>AJAX Fiori PDFs की सामग्री, part tables, photos या diagrams यहाँ import न करें जब तक लिखित अनुमति/licence न हो। हर record के लिए rights reference अनिवार्य है। “Fitment verified” चुनने से पहले authorized document/evidence reference दर्ज करना अनिवार्य है।</p></section>
 </main>;
}
