import {NextRequest,NextResponse} from "next/server";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function approvedDriverReportCte(scope:"owner"|"contractor"){
 const scopeSql=scope==="owner"
  ? "a.owner_user_id=$1"
  : "a.contractor_organization_id IN (SELECT m.organization_id FROM app_org_memberships m WHERE m.user_id=$1 AND m.membership_status='ACTIVE')";
 return `WITH latest AS (
   SELECT DISTINCT ON (rr.entry_id) rr.entry_id,rr.status,rr.entry_type,rr.entry_at,rr.numeric_value
   FROM driver_activity_entry_revisions rr ORDER BY rr.entry_id,rr.revision_no DESC
 ), effective AS (
   SELECT e.id,e.assignment_id,COALESCE(r.status,e.approval_status) AS approval_status,
          COALESCE(r.entry_type,e.entry_type) AS entry_type,
          COALESCE(r.entry_at,e.entry_at) AS entry_at,
          COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,
          (COALESCE(r.entry_at,e.entry_at) AT TIME ZONE 'Asia/Kolkata')::date AS local_date
   FROM driver_activity_entries e
   JOIN machine_assignments a ON a.id=e.assignment_id
   LEFT JOIN latest r ON r.entry_id=e.id
   WHERE ${scopeSql} AND COALESCE(r.status,e.approval_status)='APPROVED'
 ), ordered AS (
   SELECT e.*,
     CASE WHEN e.entry_type='WORK_START' THEN (
       SELECT MIN(stop.entry_at) FROM effective stop
       WHERE stop.assignment_id=e.assignment_id AND stop.entry_type='WORK_STOP' AND stop.entry_at>e.entry_at
         AND NOT EXISTS (
           SELECT 1 FROM effective next_start
           WHERE next_start.assignment_id=e.assignment_id AND next_start.entry_type='WORK_START'
             AND next_start.entry_at>e.entry_at AND next_start.entry_at<stop.entry_at
         )
     ) END AS next_entry_at
   FROM effective e
 )`;
}
export async function GET(request:NextRequest){
 const user=await getCurrentUser(); if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const view=request.nextUrl.searchParams.get("view");
 const required=view==="owner"?"MACHINE_OWNER":view==="contractor"?"CONTRACTOR":view==="driver"?(user.roles.includes("DRIVER")||user.roles.includes("OPERATOR"))?"DRIVER":null:null;
 if(!required||!user.roles.includes(required))return NextResponse.json({error:"इस Dashboard की अनुमति नहीं है।"},{status:403});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN"); await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  if(view==="owner"){
   const [machines,assignments,logs,driverReports,summary,daily,monthly]=await Promise.all([
    c.query("SELECT id,title,category,make,model,location_text,daily_rate,hourly_rate,status,availability_status,created_at FROM marketplace_listings WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 100",[user.id]),
    c.query("SELECT a.id,a.site_name,a.site_location,a.status,a.starts_at,l.title AS machine_title,u.display_name AS driver_name FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id LEFT JOIN app_users u ON u.id=a.driver_user_id WHERE a.owner_user_id=$1 ORDER BY a.starts_at DESC LIMIT 100",[user.id]),
    c.query("SELECT w.id,w.work_date,w.running_hours,w.diesel_litres,w.breakdown_hours,w.approval_status,l.title AS machine_title FROM work_logs w LEFT JOIN marketplace_listings l ON l.id=w.equipment_listing_id WHERE l.owner_user_id=$1 ORDER BY w.work_date DESC LIMIT 30",[user.id]),
    c.query("SELECT e.id,e.assignment_id,e.approval_status AS original_status,COALESCE(r.status,e.approval_status) AS approval_status,COALESCE(r.entry_type,e.entry_type) AS entry_type,COALESCE(r.entry_at,e.entry_at) AS entry_at,COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,COALESCE(r.notes,e.notes) AS notes,COALESCE(r.review_note,e.review_note) AS review_note,COALESCE(r.revision_no,1) AS revision_no,r.reviewed_at,a.site_name,a.site_location,l.title AS machine_title,u.display_name AS driver_name FROM driver_activity_entries e JOIN machine_assignments a ON a.id=e.assignment_id JOIN marketplace_listings l ON l.id=a.machine_listing_id LEFT JOIN app_users u ON u.id=e.driver_user_id LEFT JOIN LATERAL (SELECT rr.* FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) r ON true WHERE a.owner_user_id=$1 ORDER BY COALESCE(r.entry_at,e.entry_at) DESC LIMIT 100",[user.id]),
    c.query(`${approvedDriverReportCte("owner")} SELECT COALESCE(SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END) FILTER (WHERE local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date),0) AS today_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL' AND local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date),0) AS today_diesel,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN' AND local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date),0) AS today_breakdown,COUNT(*) FILTER (WHERE local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date) AS today_entries,COALESCE(SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END),0) AS month_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL'),0) AS month_diesel,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN'),0) AS month_breakdown,COUNT(*) AS month_entries FROM ordered WHERE local_date>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')::date`,[user.id]),
    c.query(`${approvedDriverReportCte("owner")} SELECT local_date AS work_date,COUNT(*) AS entries,SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END) AS running_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL'),0) AS diesel_litres,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN'),0) AS breakdown_hours FROM ordered WHERE local_date>=(now() AT TIME ZONE 'Asia/Kolkata')::date-13 GROUP BY local_date ORDER BY local_date DESC`,[user.id]),
    c.query(`${approvedDriverReportCte("owner")} SELECT date_trunc('month',local_date)::date AS month,COUNT(*) AS entries,SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END) AS running_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL'),0) AS diesel_litres,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN'),0) AS breakdown_hours FROM ordered WHERE local_date>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')::date-interval '11 months' GROUP BY 1 ORDER BY 1 DESC`,[user.id])
   ]);
   await c.query("COMMIT"); return NextResponse.json({machines:machines.rows,assignments:assignments.rows,workLogs:logs.rows,driverReports:driverReports.rows,reportSummary:{today:summary.rows[0],daily:daily.rows,monthly:monthly.rows}},{headers:{"Cache-Control":"no-store"}});
  }
  if(view==="contractor"){
   const [assignments,tenders,logs,summary,daily,monthly]=await Promise.all([
    c.query("SELECT a.id,a.site_name,a.site_location,a.status,a.starts_at,l.title AS machine_title,u.display_name AS driver_name FROM machine_assignments a JOIN app_org_memberships m ON m.organization_id=a.contractor_organization_id AND m.user_id=$1 AND m.membership_status='ACTIVE' JOIN marketplace_listings l ON l.id=a.machine_listing_id LEFT JOIN app_users u ON u.id=a.driver_user_id ORDER BY a.starts_at DESC LIMIT 100",[user.id]),
    c.query("SELECT id,title,category,location_text,status,deadline,created_at FROM tenders WHERE created_by=$1 ORDER BY created_at DESC LIMIT 50",[user.id]),
    c.query("SELECT w.id,w.work_date,w.running_hours,w.diesel_litres,w.breakdown_hours,w.approval_status FROM work_logs w JOIN app_org_memberships m ON m.organization_id=w.organization_id AND m.user_id=$1 AND m.membership_status='ACTIVE' ORDER BY w.work_date DESC LIMIT 30",[user.id]),
    c.query(`${approvedDriverReportCte("contractor")} SELECT COALESCE(SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END) FILTER (WHERE local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date),0) AS today_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL' AND local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date),0) AS today_diesel,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN' AND local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date),0) AS today_breakdown,COUNT(*) FILTER (WHERE local_date=(now() AT TIME ZONE 'Asia/Kolkata')::date) AS today_entries,COALESCE(SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END),0) AS month_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL'),0) AS month_diesel,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN'),0) AS month_breakdown,COUNT(*) AS month_entries FROM ordered WHERE local_date>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')::date`,[user.id]),
    c.query(`${approvedDriverReportCte("contractor")} SELECT local_date AS work_date,COUNT(*) AS entries,SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END) AS running_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL'),0) AS diesel_litres,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN'),0) AS breakdown_hours FROM ordered WHERE local_date>=(now() AT TIME ZONE 'Asia/Kolkata')::date-13 GROUP BY local_date ORDER BY local_date DESC`,[user.id]),
    c.query(`${approvedDriverReportCte("contractor")} SELECT date_trunc('month',local_date)::date AS month,COUNT(*) AS entries,SUM(CASE WHEN entry_type='WORK_START' AND next_entry_at>entry_at THEN EXTRACT(EPOCH FROM (next_entry_at-entry_at))/3600 ELSE 0 END) AS running_hours,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='DIESEL'),0) AS diesel_litres,COALESCE(SUM(numeric_value) FILTER (WHERE entry_type='BREAKDOWN'),0) AS breakdown_hours FROM ordered WHERE local_date>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')::date-interval '11 months' GROUP BY 1 ORDER BY 1 DESC`,[user.id])
   ]);
   await c.query("COMMIT"); return NextResponse.json({assignments:assignments.rows,tenders:tenders.rows,workLogs:logs.rows,reportSummary:{today:summary.rows[0],daily:daily.rows,monthly:monthly.rows}},{headers:{"Cache-Control":"no-store"}});
  }
  // A transaction-bound PoolClient must execute queries sequentially.
  // Running Promise.all on one pg client can queue overlapping queries and slow the dashboard.
  const profile=await c.query("SELECT full_name,worker_type,phone,experience_years,skills,service_area,verification_status FROM worker_profiles WHERE user_id=$1",[user.id]);
  const assignments=await c.query("SELECT a.id,a.site_name,a.site_location,a.status,a.starts_at,a.ends_at,l.title AS machine_title,l.category,l.make,l.model FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id WHERE a.driver_user_id=$1 AND a.status IN ('ACTIVE','PLANNED') ORDER BY a.starts_at DESC LIMIT 30",[user.id]);
  const entries=await c.query(`SELECT e.id,e.assignment_id,COALESCE(r.entry_type,e.entry_type) AS entry_type,COALESCE(r.entry_at,e.entry_at) AS entry_at,COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,COALESCE(r.notes,e.notes) AS notes,e.approval_status,COALESCE(r.review_note,e.review_note) AS review_note,COALESCE(r.revision_no,1) AS revision_no FROM driver_activity_entries e LEFT JOIN LATERAL (SELECT rr.* FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) r ON true WHERE e.driver_user_id=$1 ORDER BY COALESCE(r.entry_at,e.entry_at) DESC LIMIT 30`,[user.id]);
  await c.query("COMMIT"); return NextResponse.json({profile:profile.rows[0]??null,assignments:assignments.rows,entries:entries.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Dashboard डेटा अभी उपलब्ध नहीं है।"},{status:503});}finally{c.release();}
}
