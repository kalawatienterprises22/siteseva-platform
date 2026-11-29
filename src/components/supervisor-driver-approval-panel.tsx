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
};

const labels: Record<string, string> = {
  WORK_START: "काम शुरू",
  WORK_STOP: "काम बंद",
  DIESEL: "डीजल",
  HOUR_METER: "मीटर रीडिंग",
  TRIP: "ट्रिप",
  BREAKDOWN: "मशीन खराबी",
  REPAIR: "मरम्मत",
};

export function SupervisorDriverApprovalPanel() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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
          {entry.notes ? <p>{entry.notes}</p> : null}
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
    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => void load()}>Refresh Reports</button>
  </section>;
}
