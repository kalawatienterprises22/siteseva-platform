"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";

type Part = {
  id: string; make: string; model: string; part_number: string; part_name: string;
  description: string; image_url: string | null; diagram_url: string | null;
  diagram_part_label: string | null; serial_range_note: string | null;
  source_name: string; verification_status: string;
  compatibility: "EXACT_SERIAL_VERIFIED" | "MODEL_VERIFIED" | "SERIAL_RANGE_CONFIRMATION_REQUIRED" | "NOT_VERIFIED";
};

export default function PartsFinderPage() {
  const [make, setMake] = useState("AJAX Fiori");
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Part[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true); setError(""); setSearched(true);
    try {
      const params = new URLSearchParams({ make, model, serial, q });
      const response = await fetch("/api/parts-finder?" + params.toString(), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Search अभी पूरा नहीं हो पाया।");
      setItems(data.items || []);
    } catch (e) {
      setItems([]);
      setError(e instanceof Error ? e.message : "कुछ गलत हुआ। दोबारा कोशिश करें।");
    } finally { setLoading(false); }
  }

  function statusLabel(status: Part["compatibility"]) {
    if (status === "EXACT_SERIAL_VERIFIED") return "Exact serial verified";
    if (status === "MODEL_VERIFIED") return "Model verified · serial not checked";
    if (status === "SERIAL_RANGE_CONFIRMATION_REQUIRED") return "Serial range confirmation required";
    return "Compatibility not verified";
  }

  return (
    <main className="parts-finder-page">
      <header className="parts-finder-top">
        <Link href="/" className="parts-back">← SITE SEVA</Link>
        <span className="parts-top-label">SMART PARTS FINDER</span>
      </header>
      <section className="parts-finder-hero">
        <div className="parts-eyebrow">CONSTRUCTION EQUIPMENT · SPARE PARTS</div>
        <h1>Find the right part.<br/><em>Know where it fits.</em></h1>
        <p>Search by machine model, serial number, part number or part name. View approved part photos and machine-location diagrams when supplied by authorized sources.</p>
      </section>

      <form className="parts-search-panel" onSubmit={search}>
        <div className="parts-form-heading"><span>01</span><div><strong>Machine & part details</strong><small>Enter the details printed on your machine plate or old part</small></div></div>
        <div className="parts-form-grid">
          <label>Machine make<input value={make} onChange={e=>setMake(e.target.value)} placeholder="e.g. AJAX Fiori" /></label>
          <label>Machine model<input value={model} onChange={e=>setModel(e.target.value)} placeholder="e.g. ARGO 2000 / ARGO 4000" /></label>
          <label>Serial number<input value={serial} onChange={e=>setSerial(e.target.value)} placeholder="Enter full machine serial number" /></label>
          <label>Part number or name<input value={q} onChange={e=>setQ(e.target.value)} placeholder="e.g. filter, hydraulic pump, part no." /></label>
        </div>
        <button className="parts-search-button" type="submit" disabled={loading}>{loading ? "Searching…" : "Search spare parts  →"}</button>
        <small className="parts-search-hint">Tip: Part number से सबसे सटीक खोज मिलेगी। Serial number की compatibility तभी verified दिखाई जाएगी जब अधिकृत डेटा में उसका स्पष्ट मिलान हो।</small>
      </form>

      {error && <p className="parts-error">{error}</p>}
      {searched && !loading && !error && items.length === 0 && (
        <section className="parts-empty"><div>⚙</div><h2>अभी इस खोज के लिए कोई approved part उपलब्ध नहीं है</h2><p>जब निर्माता-अधिकृत या सत्यापित डीलर डेटा जोड़ा जाएगा, पार्ट की फोटो और मशीन में उसकी जगह का डायग्राम यहाँ दिखाई देगा।</p><small>यह परिणाम AJAX Fiori के मूल कैटलॉग की कॉपी नहीं है।</small></section>
      )}
      {items.length > 0 && <section className="parts-results">
        <div className="parts-results-heading"><div><div className="parts-eyebrow">APPROVED PARTS</div><h2>{items.length} matching result{items.length===1?"":"s"}</h2></div><span>Verified status is shown separately</span></div>
        <div className="parts-results-grid">{items.map(part=><article className="parts-result-card" key={part.id}>
          <div className="parts-image-grid">
            <div className="parts-product-image">{part.image_url ? <img src={part.image_url} alt={part.part_name}/> : <span>⚙<small>Part photo pending</small></span>}</div>
            <div className="parts-diagram-image">{part.diagram_url ? <img src={part.diagram_url} alt={"Machine location: "+(part.diagram_part_label||part.part_name)}/> : <span>Machine location diagram<small>Authorized diagram pending</small></span>}</div>
          </div>
          <div className="parts-result-body">
            <div className="parts-part-number">PART NO. {part.part_number}</div><h3>{part.part_name}</h3>
            <p>{part.make} · {part.model}</p>
            {part.description && <p className="parts-description">{part.description}</p>}
            <div className={"parts-compatibility "+(part.compatibility==="EXACT_SERIAL_VERIFIED"?"is-verified":"")}>{statusLabel(part.compatibility)}</div>
            {part.serial_range_note && <small className="parts-range-note">{part.serial_range_note}</small>}
            <small className="parts-source">Source: {part.source_name}</small>
          </div>
        </article>)}</div>
      </section>}
      <section className="parts-trust-note"><strong>Fitment safety</strong><p>Part photos and diagrams are displayed only when an approved source provides them. If serial-number compatibility is not verified, confirm fitment with the dealer before ordering.</p></section>
    </main>
  );
}
