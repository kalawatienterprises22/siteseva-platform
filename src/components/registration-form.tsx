"use client";
import {FormEvent,useEffect,useState} from "react";

type Language="hi"|"en";
const roleLabels:Record<string,{hi:string;en:string}>={
 CONTRACTOR:{hi:"ठेकेदार",en:"Contractor"},
 LABOUR_CONTRACTOR:{hi:"लेबर ठेकेदार",en:"Labour Contractor"},
 MACHINE_OWNER:{hi:"मशीन / वाहन मालिक",en:"Machine / Vehicle Owner"},
 DRIVER:{hi:"ड्राइवर",en:"Driver"},
 OPERATOR:{hi:"मशीन ऑपरेटर",en:"Machine Operator"},
 PUBLIC_USER:{hi:"सामान्य ग्राहक",en:"Customer"},
 SUPPLIER:{hi:"सामग्री सप्लायर",en:"Material Supplier"},
 TRANSPORT_PROVIDER:{hi:"परिवहन सेवा प्रदाता",en:"Transport Service Provider"},
 SITE_SUPERVISOR:{hi:"साइट सुपरवाइज़र",en:"Site Supervisor"}
};
export function RegistrationForm(){
 const [language,setLanguage]=useState<Language>("hi");
 const [role,setRole]=useState("CONTRACTOR"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const contractor=["CONTRACTOR","LABOUR_CONTRACTOR"].includes(role),supplier=["SUPPLIER","TRANSPORT_PROVIDER"].includes(role),supervisor=role==="SITE_SUPERVISOR";
 const en=language==="en";
 useEffect(()=>{
  const read=()=>{const saved=document.cookie.split("; ").find(x=>x.startsWith("siteSevaLanguage="))?.split("=")[1];const next:Language=saved==="en"?"en":"hi";setLanguage(next);document.documentElement.lang=next;};
  read();window.addEventListener("siteseva-language-change",read);return()=>window.removeEventListener("siteseva-language-change",read);
 },[]);
 function chooseLanguage(next:Language){setLanguage(next);document.documentElement.lang=next;document.cookie=`siteSevaLanguage=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;window.dispatchEvent(new Event("siteseva-language-change"));}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const el=event.currentTarget;setBusy(true);setError("");setSuccess("");
  const f=new FormData(el),payload={fullName:String(f.get("fullName")||"").trim(),mobile:String(f.get("mobile")||"").trim(),role,organizationName:String(f.get("organizationName")||"").trim(),gstNumber:String(f.get("gstNumber")||"").trim().toUpperCase(),password:String(f.get("password")||"")};
  try{const r=await fetch("/api/register",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify(payload)}),d=await r.json();if(!r.ok){setError(d.error||(en?"Registration request failed.":"रजिस्ट्रेशन अनुरोध असफल रहा।"));return;}setSuccess(d.message||(en?"Request received.":"अनुरोध प्राप्त हो गया।"));el.reset();setRole("CONTRACTOR");}
  catch{setError(en?"Network error. Please try again.":"नेटवर्क समस्या। कृपया दोबारा कोशिश करें।");}
  finally{setBusy(false);}
 }
 const intro=supervisor?(en?"Supervisors can register privately using their mobile number and password. The account is created immediately. The Supervisor role becomes active after a private invitation from the Machine Owner or Contractor is approved.":"सुपरवाइज़र अपना मोबाइल नंबर और पासवर्ड देकर निजी पंजीकरण कर सकते हैं। लॉगिन अकाउंट तुरंत बनेगा। मशीन मालिक या ठेकेदार का निजी आमंत्रण मंजूर होने पर सुपरवाइज़र की भूमिका सक्रिय होगी।"):contractor?(en?"GSTIN is required for Contractors and Labour Contractors. Contractor accounts can log in immediately; the Company Super Admin will verify the GSTIN.":"ठेकेदार और लेबर ठेकेदार के लिए GSTIN अनिवार्य है। Contractor अकाउंट बनते ही लॉगिन कर सकता है; GSTIN की जाँच Company Super Admin करेगा।"):(en?"Choose your account role. Your account will be activated after the required document and role checks.":"अपनी भूमिका चुनें। आवश्यक दस्तावेज़ और भूमिका की जाँच के बाद अकाउंट सक्रिय होगा।");
 const note=supervisor?(en?"You can sign in with your mobile number and password. Your Supervisor profile will not appear in public listings; only the Owner or Contractor for the relevant Assignment can invite you.":"आप अपने मोबाइल और पासवर्ड से लॉगिन कर सकेंगे। आपका Supervisor प्रोफाइल सार्वजनिक सूची में नहीं दिखेगा; संबंधित Assignment का Owner या Contractor ही आमंत्रण भेज सकता है।"):contractor?(en?(role==="CONTRACTOR"?"The Contractor account is created immediately. GSTIN verification remains PENDING until the Company Super Admin verifies it.":"The Labour Contractor request will be activated after Super Admin review. GSTIN will also be checked."):(role==="CONTRACTOR"?"Contractor अकाउंट तुरंत बनता है; Company Super Admin द्वारा GSTIN सत्यापित किए जाने तक स्थिति लंबित रहेगी।":"लेबर ठेकेदार का अनुरोध Super Admin की जाँच के बाद सक्रिय होगा; GSTIN की जाँच भी की जाएगी।")):(en?"Your account will be activated after your mobile number and required documents are checked. SMS OTP/WhatsApp verification is not active yet.":"मोबाइल नंबर और आवश्यक दस्तावेज़ की जाँच के बाद अकाउंट सक्रिय होगा। SMS OTP/WhatsApp सत्यापन अभी सक्रिय नहीं है।");
 return <main><section className="panel login-panel">
  <div className="login-topline"><div className="eyebrow">{en?"SiteSeva · New account request":"SiteSeva · नया अकाउंट अनुरोध"}</div><div className="language-switch" role="group" aria-label={en?"Choose language":"भाषा चुनें"}><button type="button" className={language==="hi"?"language-option active":"language-option"} aria-pressed={language==="hi"} onClick={()=>chooseLanguage("hi")}>हिंदी</button><button type="button" className={language==="en"?"language-option active":"language-option"} aria-pressed={language==="en"} onClick={()=>chooseLanguage("en")}>English</button></div></div>
  <h1>{en?"Register":"रजिस्ट्रेशन"}</h1><p>{intro}</p>
  <form className="login-form" onSubmit={submit}>
   <label htmlFor="fullName">{en?"Full name":"पूरा नाम"}</label><input id="fullName" name="fullName" minLength={2} maxLength={120} autoComplete="name" required/>
   <label htmlFor="mobile">{en?"Mobile number":"मोबाइल नंबर"}</label><input id="mobile" name="mobile" type="tel" inputMode="tel" defaultValue="+91" placeholder="+919876543210" required/>
   <label htmlFor="role">{en?"Account type":"आपकी भूमिका"}</label><select id="role" value={role} onChange={e=>setRole(e.target.value)}>{Object.entries(roleLabels).map(([v,l])=><option key={v} value={v}>{l[language]}</option>)}</select>
   {contractor||supplier?<><label htmlFor="organizationName">{en?"Company / Firm Name":"कंपनी / फर्म का नाम"}</label><input id="organizationName" name="organizationName" minLength={2} maxLength={160} required/>{contractor?<><label htmlFor="gstNumber">{en?"GSTIN (Required · Super Admin review)":"GSTIN (अनिवार्य · Super Admin जाँच)"}</label><input id="gstNumber" name="gstNumber" autoCapitalize="characters" maxLength={15} minLength={15} pattern="[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z]Z[0-9A-Za-z]" required/></>:<input type="hidden" name="gstNumber" value=""/>}</>:<><input type="hidden" name="organizationName" value=""/><input type="hidden" name="gstNumber" value=""/></>}
   <label htmlFor="password">{en?"Strong password (at least 12 characters)":"मजबूत पासवर्ड (कम-से-कम 12 अक्षर)"}</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required/>
   {error?<p className="error" role="alert">{error}</p>:null}{success?<p className="success" role="status">{success}</p>:null}
   <button type="submit" disabled={busy}>{busy?(en?"Submitting…":"भेजा जा रहा है…"):(en?"Create Account":"अकाउंट बनाएँ")}</button>
  </form><p className="small-note">{note}</p>
 </section></main>;
}
