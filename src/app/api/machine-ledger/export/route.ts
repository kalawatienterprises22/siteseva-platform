import {NextRequest,NextResponse} from "next/server";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";

export const runtime="nodejs";
export const dynamic="force-dynamic";

function csvCell(value:unknown){
 let text=value===null||value===undefined?"":String(value);
 if(/^\\s*[=+@-]/.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
function html(value:unknown){
 return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[char]||char);
}
const labels:Record<string,string>={RENT_CHARGE:"Machine Rent",DIESEL_CHARGE:"Diesel Expense",DRIVER_WAGE:"Driver Wages",OTHER_CHARGE:"Other Expense",PAYMENT:"Payment"};

export async function GET(request:NextRequest){
 const user=await getCurrentUser();
 if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const view=request.nextUrl.searchParams.get("view");
 const format=request.nextUrl.searchParams.get("format")||"csv";
 const month=request.nextUrl.searchParams.get("month")||"";
 if(view!=="owner"&&view!=="contractor")return NextResponse.json({error:"Invalid report view."},{status:400});
 if(!user.roles.includes(view==="owner"?"MACHINE_OWNER":"CONTRACTOR"))return NextResponse.json({error:"इस रिपोर्ट की अनुमति नहीं है।"},{status:403});
 if(format!=="csv"&&format!=="print")return NextResponse.json({error:"Unsupported export format."},{status:400});
 if(!/^\\d{4}-(0[1-9]|1[0-2])$/.test(month))return NextResponse.json({error:"महीना YYYY-MM format में चुनें।"},{status:400});

 const scope=view==="owner"
  ?"a.owner_user_id=$1"
  :"a.contractor_organization_id IN (SELECT m.organization_id FROM app_org_memberships m WHERE m.user_id=$1 AND m.membership_status='ACTIVE')";
 const client=await getDb().connect();
 let rows:Array<Record<string,any>>=[];
 try{
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const result=await client.query(`
   SELECT e.id,e.entry_date,e.entry_type,e.payer_side,e.amount,e.currency,e.status,e.description,e.response_note,
    a.site_name,a.site_location,l.title AS machine_title,
    creator.display_name AS created_by_name,responder.display_name AS responded_by_name,e.responded_at
   FROM machine_ledger_entries e
   JOIN machine_assignments a ON a.id=e.assignment_id
   JOIN marketplace_listings l ON l.id=a.machine_listing_id
   LEFT JOIN app_users creator ON creator.id=e.created_by
   LEFT JOIN app_users responder ON responder.id=e.responded_by
   WHERE ${scope} AND e.entry_date >= $2::date AND e.entry_date < ($2::date + interval '1 month')
   ORDER BY e.entry_date,e.created_at,e.id
   LIMIT 5000
  `,[user.id,month+"-01"]);
  rows=result.rows;
  await client.query("COMMIT");
 }catch{
  await client.query("ROLLBACK");
  return NextResponse.json({error:"Monthly Statement तैयार नहीं हो सका।"},{status:503});
 }finally{client.release();}

 const confirmed=rows.filter(x=>x.status==="CONFIRMED");
 const totals={ownerCharges:0,ownerPayments:0,contractorCharges:0,contractorPayments:0};
 for(const row of confirmed){
  const key=row.payer_side==="OWNER"?(row.entry_type==="PAYMENT"?"ownerPayments":"ownerCharges"):(row.entry_type==="PAYMENT"?"contractorPayments":"contractorCharges");
  totals[key as keyof typeof totals]+=Number(row.amount);
 }
 const fmt=(v:number)=>"₹"+v.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 const netOwner=totals.ownerCharges-totals.ownerPayments;
 const netContractor=totals.contractorCharges-totals.contractorPayments;
 const stamp=new Date().toISOString().slice(0,10);
 const headers=["Date","Machine","Site","Site Location","Entry Type","Payer Side","Amount INR","Status","Description","Response Note","Created By","Responded By","Responded At"];
 const values=rows.map(x=>[x.entry_date,x.machine_title,x.site_name,x.site_location,labels[x.entry_type]||x.entry_type,x.payer_side,x.amount,x.status,x.description,x.response_note,x.created_by_name,x.responded_by_name,x.responded_at]);
 if(format==="csv"){
  const csv="\\uFEFF"+[headers,...values].map(line=>line.map(csvCell).join(",")).join("\\r\\n");
  return new NextResponse(csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="siteseva-${view}-monthly-ledger-${month}.csv"`,"Cache-Control":"private, no-store"}});
 }
 const body=rows.map(x=>`<tr><td>${html(new Date(String(x.entry_date).slice(0,10)+"T12:00:00").toLocaleDateString("en-IN"))}</td><td>${html(x.machine_title)}</td><td>${html(x.site_name)}<br>${html(x.site_location)}</td><td>${html(labels[x.entry_type]||x.entry_type)}</td><td>${html(x.payer_side)}</td><td>${html(fmt(Number(x.amount)))}</td><td>${html(x.status)}</td><td>${html(x.description)}</td><td>${html(x.response_note||"")}</td><td>${html(x.created_by_name||"")}</td><td>${html(x.responded_by_name||"")}</td></tr>`).join("");
 const title=view==="owner"?"Machine Owner":"Contractor";
 const document=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SITE SEVA ${title} Statement ${month}</title><style>
 body{font:12px Arial,sans-serif;color:#172033;margin:24px}header{display:flex;justify-content:space-between;gap:16px;align-items:start}h1{font-size:22px;margin:0 0 6px}h2{font-size:16px;margin:24px 0 10px}.muted{color:#596579}button{padding:9px 14px;border:0;border-radius:6px;background:#142b47;color:#fff;font-weight:700}.totals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:18px 0}.total{border:1px solid #ccd3dd;border-radius:8px;padding:12px}.total strong{display:block;font-size:18px;margin-top:5px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd2dc;padding:7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#edf1f5}.note{margin:12px 0;padding:10px;background:#f5f7fa}@media print{body{margin:8mm}button{display:none}tr{break-inside:avoid}thead{display:table-header-group}}
 </style></head><body><header><div><h1>SITE SEVA · ${title} Monthly Statement</h1><p class="muted">Month: ${html(month)} · Generated: ${html(new Date().toLocaleString("en-IN"))}</p><p class="muted">Entries: ${rows.length} · Confirmed: ${confirmed.length} · Pending: ${rows.filter(x=>x.status==="PENDING").length} · Disputed: ${rows.filter(x=>x.status==="DISPUTED").length}</p></div><button onclick="window.print()">Print / Save as PDF</button></header>
 <div class="totals"><div class="total">Owner · Confirmed charges / payments<strong>${html(fmt(totals.ownerCharges))} / ${html(fmt(totals.ownerPayments))}</strong><span>Net: ${html(fmt(netOwner))}</span></div><div class="total">Contractor · Confirmed charges / payments<strong>${html(fmt(totals.contractorCharges))} / ${html(fmt(totals.contractorPayments))}</strong><span>Net: ${html(fmt(netContractor))}</span></div></div>
 <p class="note">Only Confirmed entries are included in financial totals. Pending and Disputed entries remain visible below but are not included. This is a record/statement only; SITE SEVA does not transfer money.</p>
 <h2>Ledger Entries</h2><table><thead><tr><th>Date</th><th>Machine / Site</th><th>Entry</th><th>Payer</th><th>Amount</th><th>Status</th><th>Description / Response</th><th>Created / Confirmed By</th></tr></thead><tbody>${body||'<tr><td colspan="8">No ledger entries found for this month.</td></tr>'}</tbody></table></body></html>`;
 return new NextResponse(document,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
