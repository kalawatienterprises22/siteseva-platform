"use client";

import { useEffect, useState } from "react";

type Entry = {
  id: string;
  entry_type: string;
  entry_at: string;
  numeric_value: number | null;
  notes: string;
  approval_status: string;
  site_name: string;
  site_location: string;
  machine_title: string;
  driver_name: string;
  revision_no: number;
  evidence?: {id:string;mime_type:string}[];
};

function parseDailyReport(notes: string | null) { try { const value = JSON.parse(notes || "{}"); return value?.reportType === "DAILY_REPORT" ? value as {workDate:string;meterStart:number;meterEnd:number;runningHours:number;dieselLitres:number;breakdownHours:number;remarks:string} : null; } catch { return null; } }

const labels: Record<string, string> = {
  WORK_START: "काम शुरू",
  WORK_STOP: "काम बंद",
  DIESEL: "डीजल",
  HOUR_METER: "मीटर रीडिंग",
  TRIP: "ट्रिप",
  BREAKDOWN: "मशीन खराबी",
  REPAIR: "मरम्मत",
  DAILY_REPORT: "पूरी Daily Report",
};

export function SupervisorDriverApprovalPanel() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  async function load() {
    setError("");
    try {
      const response = await fetch("/api/supervisor/driver-entries", { cache: "no-store", credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "रिपोर्ट लोड नहीं हुई।");
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "रिपोर्ट लोड नहीं हुई।");
    }
  }

  async function loadHistory() {
    setHistoryLoading(true);
    setError("");
    try {
      const response = await fetch("/api/supervisor/driver-entries?history=1", { cache: "no-store", credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Approval History लोड नहीं हुई।");
      setHistory(Array.isArray(data.entries) ? data.entries : []);
      setShowHistory(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approval History लोड नहीं हुई।");
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function decide(entryId: string, decision: "APPROVE" | "REJECT" | "REQUEST_CORRECTION") {
    setBusy(entryId);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/supervisor/driver-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ entryId, decision, note: notes[entryId] || "" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "निर्णय सेव नहीं हुआ।");
      setMessage(decision === "APPROVE" ? "रिपोर्ट स्वीकृत हो गई।" : decision === "REJECT" ? "रिपोर्ट अस्वीकार कर दी गई।" : "Correction का अनुरोध Driver के लिए दर्ज हो गया।");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "निर्णय सेव नहीं हुआ।");
    } finally {
      setBusy("");
    }
  }

  return <section className="panel">
    <div className="eyebrow">SITE SUPERVISOR · DAILY REPORT REVIEW</div>
    <h2>Driver की Daily Reports</h2>
    <p>यहाँ केवल उन्हीं Active साइटों की Pending रिपोर्ट दिखेंगी जिन पर आपको Supervisor नियुक्त किया गया है।</p>
    {error ? <p className="error" role="alert">{error}</p> : null}
    {message ? <p className="success" role="status">{message}</p> : null}
    {entries.length ? entries.map((entry) => (
      <article className="tender-row" key={entry.id}>
        <div>
          <h3>{entry.machine_title} · {entry.site_name}</h3>
          <p>{entry.site_location} · Driver: {entry.driver_name}</p>
          <p><strong>{labels[entry.entry_type] || entry.entry_type}</strong>{entry.numeric_value !== null ? " · " + Number(entry.numeric_value).toLocaleString("en-IN") : ""}</p>
          <small>{new Date(entry.entry_at).toLocaleString("hi-IN")} · Revision {entry.revision_no}</small>
          {entry.evidence?.length ? <div className="button-row">{entry.evidence.map((photo)=><a className="secondary" key={photo.id} href={"/api/driver/evidence?id="+encodeURIComponent(photo.id)} target="_blank" rel="noreferrer">Photo Proof देखें</a>)}</div> : null}{entry.entry_type === "DAILY_REPORT" && parseDailyReport(entry.notes) ? <div className="daily-report-detail"><p><strong>काम की तारीख:</strong> {parseDailyReport(entry.notes)?.workDate}</p><p><strong>Meter:</strong> {parseDailyReport(entry.notes)?.meterStart} → {parseDailyReport(entry.notes)?.meterEnd}</p><p><strong>Running:</strong> {parseDailyReport(entry.notes)?.runningHours} घंटे · <strong>Diesel:</strong> {parseDailyReport(entry.notes)?.dieselLitres} L · <strong>Breakdown:</strong> {parseDailyReport(entry.notes)?.breakdownHours} घंटे</p>{parseDailyReport(entry.notes)?.remarks ? <p>Remarks: {parseDailyReport(entry.notes)?.remarks}</p> : null}</div> : entry.notes ? <p>{entry.notes}</p> : null}
        </div>
        <div className="login-form">
          <label htmlFor={"review-note-" + entry.id}>Reject / Correction का कारण</label>
          <textarea id={"review-note-" + entry.id} value={notes[entry.id] || ""} onChange={(event) => setNotes((old) => ({ ...old, [entry.id]: event.target.value }))} maxLength={500} rows={2} placeholder="जरूरत हो तो कारण लिखें" />
          <button type="button" disabled={Boolean(busy)} onClick={() => void decide(entry.id, "APPROVE")}>Approve</button>
          <button type="button" className="secondary" disabled={Boolean(busy) || (notes[entry.id] || "").trim().length < 3} onClick={() => void decide(entry.id, "REQUEST_CORRECTION")}>Correction माँगें</button>
          <button type="button" className="secondary" disabled={Boolean(busy) || (notes[entry.id] || "").trim().length < 3} onClick={() => void decide(entry.id, "REJECT")}>Reject</button>
        </div>
      </article>
    )) : <p className="empty-state">अभी आपकी Active साइट पर कोई Pending Driver Report नहीं है।</p>}
    <div className="button-row">
      <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => void load()}>Refresh Reports</button>
      <button type="button" className="secondary" disabled={historyLoading} onClick={() => showHistory ? setShowHistory(false) : void loadHistory()}>{historyLoading ? "Loading…" : showHistory ? "History छिपाएँ" : "Approval History देखें"}</button>
    </div>
    {showHistory ? <div className="approval-history">
      <h3>पुराने निर्णय और Revision History</h3>
      {history.length ? history.map((item) => {
        const row = item as {id:string;machine_title:string;site_name:string;driver_name:string;entry_type:string;entry_at:string;approval_status:string;review_note:string|null;reviewed_at:string|null;revision_no:number;revisions?:{revision_no:number;status:string;entry_type:string;entry_at:string;numeric_value:number|null;notes:string|null;review_note:string|null;reviewed_at:string|null}[]};
        return <article className="tender-row" key={row.id}>
          <div><strong>{row.machine_title} · {row.site_name}</strong><p>Driver: {row.driver_name} · {labels[row.entry_type] || row.entry_type}</p>
          <small>{new Date(row.entry_at).toLocaleString("hi-IN")} · अंतिम स्थिति: {row.approval_status}</small>
          {row.review_note ? <p>Supervisor Note: {row.review_note}</p> : null}
          {(row.revisions || []).map((revision) => <div className="revision-row" key={revision.revision_no}>
            <small>Revision {revision.revision_no} · {revision.status} · {new Date(revision.entry_at).toLocaleString("hi-IN")}</small>
            {revision.numeric_value !== null ? <small>मात्रा/रीडिंग: {revision.numeric_value}</small> : null}
            {revision.entry_type === "DAILY_REPORT" && parseDailyReport(revision.notes) ? <small>Meter {parseDailyReport(revision.notes)?.meterStart} → {parseDailyReport(revision.notes)?.meterEnd} · Running {parseDailyReport(revision.notes)?.runningHours}h · Diesel {parseDailyReport(revision.notes)?.dieselLitres}L · Breakdown {parseDailyReport(revision.notes)?.breakdownHours}h {parseDailyReport(revision.notes)?.remarks}</small> : revision.notes ? <small>Driver Note: {revision.notes}</small> : null}
            {revision.review_note ? <small>Review: {revision.review_note}</small> : null}
            {revision.reviewed_at ? <small>निर्णय समय: {new Date(revision.reviewed_at).toLocaleString("hi-IN")}</small> : null}
          </div>)}
          </div>
        </article>;
      }) : <p className="empty-state">अभी कोई पुरानी रिपोर्ट या निर्णय उपलब्ध नहीं है।</p>}
    </div> : null}
  </section>;
}
