"use client";

import {useMemo, useState} from "react";

type RoleCount = {role_key:string;users:number};
type CountRow = {status:string;count:number};
type MonthRow = {month:string;work_days:number;running_hours:number;diesel_litres:number;breakdown_hours:number};
type CategoryRow = {category:string;listings:number};
type ContractorRow = {name:string;work_days:number;running_hours:number};
type DashboardData = {
  totalUsers:number;activeUsers:number;roleCounts:RoleCount[];listings:number;
  listingStatuses:CountRow[];assignmentStatuses:CountRow[];publishedTenders:number;totalTenders:number;
  workLogCount:number;workDays:number;runningHours:number;dieselLitres:number;breakdownHours:number;
  monthly:MonthRow[];categories:CategoryRow[];contractors:ContractorRow[];
  supplierRoleExists:boolean;financeSourceExists:boolean;
};
type RoleKey = "SUPER_ADMIN"|"CONTRACTOR"|"SUPPLIER"|"MACHINE_OWNER"|"PUBLIC_USER";

const roleOptions:{key:RoleKey;label:string;short:string;icon:string}[]=[
  {key:"SUPER_ADMIN",label:"Super Admin",short:"Admin",icon:"⌂"},
  {key:"CONTRACTOR",label:"Contractor",short:"Contractor",icon:"▦"},
  {key:"SUPPLIER",label:"Supplier",short:"Supplier",icon:"◈"},
  {key:"MACHINE_OWNER",label:"Machine Owner",short:"Owner",icon:"⚙"},
  {key:"PUBLIC_USER",label:"Normal User",short:"User",icon:"◎"},
];
const number=(value:number)=>new Intl.NumberFormat("en-IN",{maximumFractionDigits:1}).format(value);
const roleName=(key:string)=>key.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());

function Icon({name}:{name:string}) {
  const paths:Record<string,string>={overview:"M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z",machines:"M3 17h18 M5 17l2-7h10l2 7 M8 10V6h8v4 M10 6V4h4v2",operations:"M4 19V5 M4 19h17 M8 15l3-4 3 2 5-7",people:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M23 11h-6",categories:"M4 4h7v7H4z M14 4h6v7h-6z M4 14h7v6H4z M14 14h6v6h-6z",revenue:"M3 3v18h18 M7 14l4-4 4 3 6-8",settings:"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.8.2l-.1.1h-3.4l-.1-.2a1.7 1.7 0 0 0-1.5-1 1.7 1.7 0 0 0-1.5 1l-.1.2H6l-.1-.2a1.7 1.7 0 0 0-1.8-.2l-.2.1-1.7-2.9.1-.1a1.7 1.7 0 0 0 .3-1.9l-.1-.2v-3.4l.2-.1a1.7 1.7 0 0 0 .2-1.8l-.1-.2 1.7-2.9.2.1a1.7 1.7 0 0 0 1.8-.2l.1-.1h3.4l.1.2a1.7 1.7 0 0 0 1.5 1 1.7 1.7 0 0 0 1.5-1l.1-.2h3.4l.1.2a1.7 1.7 0 0 0 1.8.2l.2-.1 1.7 2.9-.1.1a1.7 1.7 0 0 0-.3 1.9l.1.2v3.4z"};
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]||paths.overview}/></svg>;
}

function Metric({label,value,detail,icon,tone="blue"}:{label:string;value:string;detail:string;icon:string;tone?:string}) {
  return <article className="sa-metric"><div className="sa-metric-top"><span>{label}</span><i className={"sa-metric-icon "+tone}>{icon}</i></div><strong>{value}</strong><small>{detail}</small></article>;
}

function Empty({title,body}:{title:string;body:string}) {
  return <div className="sa-empty"><span>◌</span><strong>{title}</strong><p>{body}</p></div>;
}

export function AnalyticsDashboardPreview({data,userName}:{data:DashboardData;userName:string}) {
  const [role,setRole]=useState<RoleKey>("SUPER_ADMIN");
  const [section,setSection]=useState("overview");
  const [range,setRange]=useState("6M");
  const roleUsers=useMemo(()=>Object.fromEntries(data.roleCounts.map(r=>[r.role_key,r.users])),[data.roleCounts]);
  const activeRole=roleOptions.find(r=>r.key===role)!;
  const months=data.monthly;
  const publicUser=role==="PUBLIC_USER";
  const nav=[{id:"overview",label:"Overview",icon:"overview"},{id:"machines",label:"Machinery",icon:"machines"},{id:"operations",label:"Operations",icon:"operations"},{id:"categories",label:"Categories",icon:"categories"},{id:"people",label:"People & Partners",icon:"people"},{id:"revenue",label:"Revenue",icon:"revenue"}];
  const visibleMonths=range==="3M"?months.slice(-3):months;
  const monthlyMax=Math.max(1,...visibleMonths.map(m=>m.running_hours));
  const lineCoords=visibleMonths.map((m,i)=>({x:24+i*(552/Math.max(1,visibleMonths.length-1)),y:138-(m.running_hours/monthlyMax)*104}));
  const linePoints=lineCoords.map(p=>p.x+","+p.y).join(" ");
  const areaPoints=lineCoords.length?("24,150 "+linePoints+" "+lineCoords[lineCoords.length-1].x+",150"):"";
  const totalAssignments=data.assignmentStatuses.reduce((s,x)=>s+x.count,0);
  const approvedMachines=data.listingStatuses.filter(x=>x.status==="APPROVED").reduce((s,x)=>s+x.count,0);
  const pendingMachines=data.listingStatuses.filter(x=>x.status==="PENDING").reduce((s,x)=>s+x.count,0);
  const renderRoleEmpty=()=> <section className="sa-role-empty"><div className="sa-role-empty-icon">{activeRole.icon}</div><div className="sa-eyebrow">ROLE EXPERIENCE PREVIEW</div><h2>{role==="SUPPLIER"&&!data.supplierRoleExists?"Supplier role is not configured yet":(roleUsers[role]||0)===0?"No registered accounts for this role yet":"Account-specific data is protected"}</h2><p>{role==="SUPPLIER"&&!data.supplierRoleExists?"The current database does not contain a SUPPLIER role. This preview keeps the Supplier experience separate without inventing supplier records.":(roleUsers[role]||0)===0?"The layout is ready to review. Real account data will appear after users are registered and their records are created in SITE SEVA.":"Only the signed-in account can see its private business records. This Super Admin design preview does not expose another user's data."}</p><div className="sa-role-empty-facts"><span><b>{role==="SUPPLIER"&&!data.supplierRoleExists?"Not configured":number(roleUsers[role]||0)}</b><small>Registered accounts</small></span><span><b>Live</b><small>Database connection</small></span><span><b>Read only</b><small>Preview mode</small></span></div></section>;

  return <div className="sa-app">
    <aside className="sa-sidebar">
      <a className="sa-brand" href="/super-admin"><span className="sa-brand-mark">S</span><span>SITE SEVA<small>ENTERPRISE ANALYTICS</small></span></a>
      <div className="sa-workspace"><span className="sa-workspace-dot"></span><span>Company workspace</span><b>⌄</b></div>
      <div className="sa-nav-label">WORKSPACE</div>
      <nav className="sa-side-nav">{nav.map(item=><button key={item.id} className={section===item.id?"active":""} onClick={()=>setSection(item.id)}><Icon name={item.icon}/><span>{item.label}</span>{item.id==="revenue"&&!data.financeSourceExists?<i className="sa-nav-lock">!</i>:null}</button>)}</nav>
      <div className="sa-sidebar-bottom"><div className="sa-help-card"><b>Need a hand?</b><span>Analytics guide and support</span><button onClick={()=>setSection("operations")}>View data sources ↗</button></div><a href="/super-admin" className="sa-back-link">← Back to Super Admin</a></div>
    </aside>
    <main className="sa-main">
      <header className="sa-topbar"><div className="sa-breadcrumb">SITE SEVA <span>/</span> Analytics <span>/</span> <b>{activeRole.label}</b></div><div className="sa-top-actions"><span className="sa-live"><i/> Live database</span><button className="sa-icon-button" title="Notifications">♧</button><div className="sa-user"><span>{userName.slice(0,1).toUpperCase()}</span><div><b>{userName}</b><small>Super Admin</small></div><a href="/super-admin">⌄</a></div></div></header>
      <div className="sa-content">
        <div className="sa-title-row"><div><div className="sa-eyebrow">BUSINESS INTELLIGENCE · READ ONLY PREVIEW</div><h1>{publicUser?"Welcome to SITE SEVA":role==="SUPER_ADMIN"?"Business overview":activeRole.label+" dashboard"}</h1><p>{publicUser?"Find construction services, machinery and opportunities in one place.":role==="SUPER_ADMIN"?"Your operations at a glance. All figures are read from the connected SITE SEVA database.":"A focused workspace designed around "+activeRole.label.toLowerCase()+" tasks."}</p></div><div className="sa-title-actions"><label>View as</label><select value={role} onChange={e=>{setRole(e.target.value as RoleKey);setSection("overview")}}>{roleOptions.map(r=><option value={r.key} key={r.key}>{r.label}</option>)}</select><button className="sa-export" onClick={()=>window.print()}>⇩ <span>Print view</span></button></div></div>
        <div className="sa-role-tabs">{roleOptions.map(r=><button key={r.key} className={role===r.key?"selected":""} onClick={()=>{setRole(r.key);setSection("overview")}}><span>{r.icon}</span>{r.label}{r.key==="SUPPLIER"&&!data.supplierRoleExists?<i>Not set up</i>:null}</button>)}</div>

        {publicUser?<div className="sa-public-view"><section className="sa-public-hero"><div><span>WELCOME TO SITE SEVA</span><h2>Build better. Connect faster.</h2><p>Discover machinery and construction opportunities with a simpler workspace.</p><button onClick={()=>setSection("machines")}>Explore marketplace →</button></div><div className="sa-public-hero-art">⌂<span>⚙</span><i>▥</i></div></section><div className="sa-public-cards"><Metric label="Approved machinery" value={number(approvedMachines)} detail="Published listings" icon="⚙"/><Metric label="Open opportunities" value={number(data.publishedTenders)} detail="Published tenders" icon="▤" tone="orange"/><Metric label="Your enquiries" value="—" detail="Sign in to view your activity" icon="✉" tone="purple"/></div><section className="sa-panel"><div className="sa-panel-head"><div><h3>Explore SITE SEVA</h3><p>Choose a service to get started.</p></div></div><div className="sa-explore-grid"><button onClick={()=>setSection("machines")}>⚙<b>Machinery</b><small>Browse available equipment</small></button><button onClick={()=>setSection("operations")}>▤<b>Tenders</b><small>Find published opportunities</small></button><button onClick={()=>setSection("people")}>♙<b>Service providers</b><small>Connect with professionals</small></button></div></section></div>
        :role!=="SUPER_ADMIN"?renderRoleEmpty()
        :section==="overview"?<>
          <div className="sa-metric-grid"><Metric label="Total registered users" value={number(data.totalUsers)} detail={number(data.activeUsers)+" active accounts"} icon="♙"/><Metric label="Machinery listings" value={number(data.listings)} detail={number(approvedMachines)+" approved · "+number(pendingMachines)+" pending"} icon="⚙" tone="orange"/><Metric label="Machine assignments" value={number(totalAssignments)} detail="Across all recorded sites" icon="▦" tone="purple"/><Metric label="Recorded work days" value={number(data.workDays)} detail={number(data.workLogCount)+" work log entries"} icon="◷" tone="green"/></div>
          <div className="sa-grid-main"><section className="sa-panel sa-chart-panel"><div className="sa-panel-head"><div><h3>Site operations trend</h3><p>Recorded running hours · real work logs</p></div><select value={range} onChange={e=>setRange(e.target.value)}><option>6M</option><option>3M</option></select></div>{data.workLogCount===0?<Empty title="No work-log history yet" body="The chart will populate automatically when approved site activity is recorded in the database."/>:<div className="sa-bar-chart">{visibleMonths.map(m=><div key={m.month} className="sa-bar-col"><div className="sa-bar-value">{number(m.running_hours)}h</div><div className="sa-bar-track"><i style={{height:Math.max(3,m.running_hours/monthlyMax*100)+"%"}}/></div><small>{m.month}</small></div>)}</div>}<div className="sa-area-trend"><div className="sa-area-label">Monthly running-hour trend</div>{data.workLogCount===0?<div className="sa-area-empty">Area and line trend will appear when real work logs are recorded.</div>:<svg viewBox="0 0 600 165" role="img" aria-label="Monthly running hours area and line chart"><defs><linearGradient id="saAreaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#f28c28" stopOpacity=".28"/><stop offset="100%" stopColor="#f28c28" stopOpacity=".02"/></linearGradient></defs><polygon points={areaPoints} fill="url(#saAreaFill)"/><polyline points={linePoints} fill="none" stroke="#e98227" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{lineCoords.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="4" fill="#fff" stroke="#e98227" strokeWidth="2"/>)}</svg>}</div><div className="sa-chart-legend"><span><i className="legend-orange"/> Running hours</span><span><i className="legend-blue"/> Diesel consumption</span></div></section>
          <section className="sa-panel sa-ops-panel"><div className="sa-panel-head"><div><h3>Operations snapshot</h3><p>All-time recorded totals</p></div><span className="sa-chip">LIVE</span></div><div className="sa-donut-wrap"><div className="sa-donut"><div><b>{number(data.runningHours)}</b><small>Running hrs</small></div></div><div className="sa-donut-legend"><span><i className="dot-orange"/> Diesel <b>{number(data.dieselLitres)} L</b></span><span><i className="dot-blue"/> Breakdown <b>{number(data.breakdownHours)} hrs</b></span><span><i className="dot-grey"/> Work days <b>{number(data.workDays)}</b></span></div></div></section></div>
          <div className="sa-grid-bottom"><section className="sa-panel"><div className="sa-panel-head"><div><h3>Top categories</h3><p>Ranked by live machinery listings, not profit</p></div><span className="sa-chip muted">TOP 10</span></div>{data.categories.length? <div className="sa-ranking">{data.categories.map((c,i)=><div className="sa-rank-row" key={c.category}><span className="sa-rank-num">{String(i+1).padStart(2,"0")}</span><b>{roleName(c.category)}</b><div className="sa-rank-track"><i style={{width:(c.listings/Math.max(1,data.categories[0].listings)*100)+"%"}}/></div><strong>{c.listings}</strong></div>)}</div>:<Empty title="No machinery categories to rank" body="Category rankings will appear when real machinery listings are added."/>}</section>
          <section className="sa-panel"><div className="sa-panel-head"><div><h3>Top contractors</h3><p>Ranked by recorded running hours</p></div><span className="sa-chip muted">TOP 10</span></div>{data.contractors.length?<div className="sa-ranking">{data.contractors.map(c=><div className="sa-partner-row" key={c.name}><span className="sa-avatar">{c.name.slice(0,1)}</span><div><b>{c.name}</b><small>{c.work_days} recorded work days</small></div><strong>{number(c.running_hours)} hrs</strong></div>)}</div>:<Empty title="No contractor activity yet" body="Contractor rankings will appear from real organization work logs. Supplier ranking is unavailable until the Supplier role and supplier records are added."/>}</section></div>
          <section className="sa-panel sa-revenue-panel"><div className="sa-panel-head"><div><h3>Revenue & business growth</h3><p>Financial performance · actual transactions only</p></div><span className="sa-chip warning">SOURCE REQUIRED</span></div><div className="sa-revenue-empty"><span>₹</span><div><b>{data.financeSourceExists?"Financial source detected — integration pending":"Revenue analytics are not available yet"}</b><p>{data.financeSourceExists?"The finance data source exists, but verified revenue metrics are not part of this preview.":"The current database has no payments, transactions, invoices, settlements or wallet transaction table. No estimated revenue is shown."}</p></div></div></section>
        </>:section==="machines"? <section className="sa-panel"><div className="sa-panel-head"><div><h3>Machinery inventory</h3><p>Live listing status from marketplace_listings</p></div></div><div className="sa-status-grid">{data.listingStatuses.length?data.listingStatuses.map(s=><div key={s.status}><small>{s.status}</small><b>{s.count}</b></div>):<Empty title="No machinery listings found" body="Real listing status counts will appear here as owners add machinery."/ >}</div></section>
        :section==="operations"? <section className="sa-panel"><div className="sa-panel-head"><div><h3>Site operations</h3><p>Verified work-log totals</p></div></div><div className="sa-metric-grid"><Metric label="Running hours" value={number(data.runningHours)} detail="Recorded work logs" icon="◷"/><Metric label="Diesel consumed" value={number(data.dieselLitres)+" L"} detail="Recorded litres" icon="♨" tone="orange"/><Metric label="Breakdown hours" value={number(data.breakdownHours)} detail="Recorded downtime" icon="⚠" tone="purple"/><Metric label="Work days" value={number(data.workDays)} detail="Distinct dates" icon="▦" tone="green"/></div>{data.workLogCount===0?<Empty title="No site activity recorded" body="Running hours, diesel and breakdown reports will appear after work logs are submitted."/ >:null}</section>
        :section==="categories"? <section className="sa-panel"><div className="sa-panel-head"><div><h3>Category performance</h3><p>Current ranking is by listing volume. Profit cannot be calculated without transaction data.</p></div></div>{data.categories.length?<div className="sa-ranking">{data.categories.map((c,i)=><div className="sa-rank-row" key={c.category}><span className="sa-rank-num">{i+1}</span><b>{roleName(c.category)}</b><div className="sa-rank-track"><i style={{width:(c.listings/Math.max(1,data.categories[0].listings)*100)+"%"}}/></div><strong>{c.listings}</strong></div>)}</div>:<Empty title="No category data yet" body="No live machinery listings exist in the database right now."/ >}</section>
        :section==="people"? <div className="sa-grid-bottom"><section className="sa-panel"><h3>Role distribution</h3><p>Registered users by assigned role</p>{data.roleCounts.map(r=><div className="sa-role-row" key={r.role_key}><span>{roleName(r.role_key)}</span><b>{r.users}</b></div>)}</section><section className="sa-panel"><h3>Contractor & supplier leaderboard</h3><p>Ranked by actual recorded operations</p><Empty title="No contractor work logs yet" body="Supplier role is not configured in the current database."/ ></section></div>
        :<section className="sa-panel"><h3>Revenue analytics</h3><p>Financial reporting is intentionally disabled until verified transaction records are available.</p><Empty title="No financial source available" body="Add an approved payment, invoice or settlement data model before displaying revenue or profit."/ ></section>}
        <footer className="sa-footer"><span>© SITE SEVA · ENTERPRISE ANALYTICS</span><span>Data source: Neon · Production branch · Read only</span><span>Preview build · No database writes</span></footer>
      </div>
    </main>
  </div>;
}
