"use client";
import { useEffect, useState } from "react";
import { AssignmentChangeAuditPanel } from "@/components/assignment-change-audit-panel";

type Assignment = { id: string; organization_id: string; site_name: string; site_location: string; status: string; machine_title: string; supervisor_user_id: string | null; supervisor_name: string | null };
type Supervisor = { id: string; organization_id: string; name: string };
type RequestItem = { id: string; assignment_id: string; status: string; created_at: string; decision_note: string | null; machine_title: string; site_name: string; site_location: string; contractor_name?: string; supervisor_user_id?: string; supervisor_name?: string };
type Payload = { assignments: Assignment[]; supervisors: Supervisor[]; requests: RequestItem[] };

export function SupervisorAssignmentPanel({ mode }: { mode: "contractor" | "supervisor" }) {
  const [data, setData] = useState<Payload>({ assignments: [], supervisors: [], requests: [] });
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setError("");
    try {
      const response = await fetch("/api/contractor/assignments/supervisor", { cache: "no-store", credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "डेटा लोड नहीं हुआ।");
      setData({
        assignments: Array.isArray(result.assignments) ? result.assignments : [],
        supervisors: Array.isArray(result.supervisors) ? result.supervisors : [],
        requests: Array.isArray(result.requests) ? result.requests : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "डेटा लोड नहीं हुआ।");
    }
  }

  useEffect(() => { void load(); }, []);

  async function act(payload: Record<string, string>, key: string) {
    setBusy(key); setError(""); setMessage("");
    try {
      const response = await fetch("/api/contractor/assignments/supervisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "कार्रवाई पूरी नहीं हुई।");
      setMessage(payload.action === "REQUEST" ? "नियुक्ति अनुरोध Supervisor को भेज दिया गया है।" : payload.action === "ACCEPT" ? "आपने Supervisor नियुक्ति स्वीकार कर ली है।" : "आपने अनुरोध अस्वीकार कर दिया है।");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "कार्रवाई पूरी नहीं हुई।");
    } finally {
      setBusy("");
    }
  }

  return <section className="panel">
    <div className="eyebrow">{mode === "contractor" ? "CONTRACTOR · SITE CONTROL" : "SUPERVISOR · ASSIGNMENT INBOX"}</div>
    <h2>{mode === "contractor" ? "Supervisor नियुक्ति" : "मेरे Pending Assignment Requests"}</h2>
    {mode === "supervisor" ? <AssignmentChangeAuditPanel mode="supervisor"/> : null}
    <p>{mode === "contractor" ? "हर साइट के लिए अपनी संस्था के सक्रिय Supervisor को चुनें। नियुक्ति Supervisor की स्वीकृति के बाद ही लागू होगी।" : "केवल आपकी संस्था और आपके नाम भेजे गए अनुरोध यहाँ दिखेंगे। स्वीकार या अस्वीकार करने के बाद निर्णय रिकॉर्ड होगा।"}</p>
    {error ? <p className="error" role="alert">{error}</p> : null}
    {message ? <p className="success" role="status">{message}</p> : null}

    {mode === "contractor" ? <>
      {data.assignments.length ? data.assignments.map((assignment) => {
        const eligible = data.supervisors.filter((person) => person.organization_id === assignment.organization_id);
        const existing = data.requests.find((item) => item.assignment_id === assignment.id && item.status === "PENDING");
        return <article className="tender-row" key={assignment.id}>
          <div>
            <h3>{assignment.machine_title}</h3>
            <p>{assignment.site_name} · {assignment.site_location} · {assignment.status}</p>
            <p>{assignment.supervisor_name ? "नियुक्त Supervisor: " + assignment.supervisor_name : "अभी Supervisor नियुक्त नहीं है।"}</p>
            {existing ? <small>अनुरोध लंबित है — Supervisor के उत्तर की प्रतीक्षा करें।</small> : null}
          </div>
          <div className="login-form">
            <label htmlFor={"supervisor-" + assignment.id}>Supervisor चुनें</label>
            <select id={"supervisor-" + assignment.id} value={selected[assignment.id] || ""} onChange={(e) => setSelected((old) => ({ ...old, [assignment.id]: e.target.value }))} disabled={busy === assignment.id || Boolean(existing)}>
              <option value="">Supervisor चुनें</option>
              {eligible.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
            <button type="button" disabled={!selected[assignment.id] || Boolean(existing) || busy === assignment.id} onClick={() => void act({ action: "REQUEST", assignmentId: assignment.id, supervisorUserId: selected[assignment.id] }, assignment.id)}>
              {busy === assignment.id ? "भेज रहे हैं…" : "नियुक्ति अनुरोध भेजें"}
            </button>
            {!eligible.length ? <small>इस संस्था में कोई सक्रिय Supervisor उपलब्ध नहीं है।</small> : null}
          </div>
        </article>;
      }) : <p className="empty-state">आपकी संस्था के लिए अभी कोई Active या Planned Machine Assignment नहीं है।</p>}
      <h3>नियुक्ति अनुरोधों का इतिहास</h3>
      {data.requests.length ? data.requests.map((item) => <article className="tender-row" key={item.id}><div><strong>{item.machine_title} · {item.site_name}</strong><p>Supervisor: {item.supervisor_name || "—"} · {new Date(item.created_at).toLocaleString("hi-IN")}</p>{item.decision_note ? <small>कारण: {item.decision_note}</small> : null}</div><strong>{item.status === "PENDING" ? "लंबित" : item.status === "ACCEPTED" ? "स्वीकृत" : item.status === "REJECTED" ? "अस्वीकृत" : item.status}</strong></article>) : <p className="empty-state">अभी कोई नियुक्ति अनुरोध नहीं है।</p>}
    </> : <>
      {data.requests.length ? data.requests.map((item) => <article className="tender-row" key={item.id}>
        <div><h3>{item.machine_title}</h3><p>{item.contractor_name || "Contractor"} · {item.site_name} · {item.site_location}</p><small>अनुरोध: {new Date(item.created_at).toLocaleString("hi-IN")}</small></div>
        <div className="login-form">
          <button type="button" disabled={Boolean(busy)} onClick={() => void act({ action: "ACCEPT", requestId: item.id }, item.id)}>स्वीकार करें</button>
          <label htmlFor={"reject-note-" + item.id}>अस्वीकार करने का कारण</label>
          <input id={"reject-note-" + item.id} value={notes[item.id] || ""} onChange={(e) => setNotes((old) => ({ ...old, [item.id]: e.target.value }))} maxLength={500} placeholder="कारण लिखें (कम से कम 3 अक्षर)"/>
          <button type="button" className="secondary" disabled={(notes[item.id] || "").trim().length < 3 || Boolean(busy)} onClick={() => void act({ action: "REJECT", requestId: item.id, note: notes[item.id].trim() }, item.id)}>अस्वीकार करें</button>
        </div>
      </article>) : <p className="empty-state">अभी आपके नाम कोई Pending अनुरोध नहीं आया है।</p>}
    </>}
    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => void load()}>Refresh</button>
  </section>;
}
