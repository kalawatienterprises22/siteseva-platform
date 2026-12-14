import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const tripSchema=z.object({action:z.literal("CREATE_TRIP"),vehicleListingId:z.string().uuid(),driverUserId:z.string().uuid().optional().or(z.literal("")),customerName:z.string().trim().min(2).max(160),origin:z.string().trim().min(2).max(240),destination:z.string().trim().min(2).max(240),revenueAmount:z.number().min(0).max(100000000).default(0),notes:z.string().max(1000).default("")});
const statusSchema=z.object({action:z.literal("UPDATE_TRIP"),tripId:z.string().uuid(),status:z.enum(["IN_PROGRESS","COMPLETED","CANCELLED"]),startMeter:z.number().min(0).optional(),endMeter:z.number().min(0).optional()});
const expenseSchema=z.object({action:z.literal("ADD_EXPENSE"),tripId:z.string().uuid(),expenseType:z.enum(["FUEL","TOLL","MAINTENANCE","DRIVER_WAGE","OTHER"]),amount:z.number().positive().max(10000000),litres:z.number().min(0).optional(),expenseDate:z.string().date(),notes:z.string().max(500).default("")});
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  if(user.roles.includes("SUPER_ADMIN")){
   await c.query("SELECT set_config('app.is_super_admin','true',true)");
   const [machines,trips]=await Promise.all([
    c.query("SELECT count(*)::int AS total,count(*) FILTER(WHERE availability_status='ON_RENT')::int AS active FROM marketplace_listings WHERE category IN ('EXCAVATOR','JCB','CRANE','DUMPER','TRUCK','TRACTOR') AND status='APPROVED'"),
    c.query("SELECT count(*)::int AS total,count(*) FILTER(WHERE status='IN_PROGRESS')::int AS active FROM transport_fleet_trips")
   ]);
   await c.query("COMMIT");return NextResponse.json({mode:"admin",machines:machines.rows[0],trips:trips.rows[0]},{headers:{"Cache-Control":"private,no-store"}});
  }
  if(user.roles.includes("TRANSPORT_PROVIDER")){
   const [vehicles,trips,drivers]=await Promise.all([
    c.query("SELECT id,title,category,registration_number,location_text,availability_status,status FROM marketplace_listings WHERE owner_user_id=$1 AND category IN ('TRUCK','DUMPER','OTHER') ORDER BY created_at DESC LIMIT 100",[user.id]),
    c.query("SELECT t.id,t.customer_name,t.origin,t.destination,t.status,t.revenue_amount,t.start_meter,t.end_meter,t.started_at,t.completed_at,t.created_at,l.title AS vehicle_title,l.registration_number,u.display_name AS driver_name,COALESCE((SELECT sum(e.amount) FROM transport_fleet_expenses e WHERE e.trip_id=t.id),0)::numeric AS expense_total,COALESCE((SELECT json_agg(json_build_object('id',e.id,'expense_type',e.expense_type,'amount',e.amount,'litres',e.litres,'expense_date',e.expense_date,'notes',e.notes) ORDER BY e.expense_date DESC,e.created_at DESC) FROM transport_fleet_expenses e WHERE e.trip_id=t.id),'[]'::json) AS expenses FROM transport_fleet_trips t JOIN marketplace_listings l ON l.id=t.vehicle_listing_id LEFT JOIN app_users u ON u.id=t.driver_user_id WHERE t.provider_user_id=$1 ORDER BY t.created_at DESC LIMIT 200",[user.id]),
    c.query("SELECT wp.user_id,wp.full_name,wp.worker_type,wp.service_area FROM worker_profiles wp JOIN app_users u ON u.id=wp.user_id WHERE wp.verification_status='VERIFIED' AND wp.worker_type IN ('DRIVER','OPERATOR') AND u.status='ACTIVE' AND EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=wp.user_id AND r.role_key IN ('DRIVER','OPERATOR')) ORDER BY wp.full_name LIMIT 200")
   ]);
   await c.query("COMMIT");return NextResponse.json({mode:"transport",vehicles:vehicles.rows,trips:trips.rows,drivers:drivers.rows},{headers:{"Cache-Control":"private,no-store"}});
  }
  if(user.roles.includes("DRIVER")||user.roles.includes("OPERATOR")){
   const q=await c.query("SELECT t.id,t.customer_name,t.origin,t.destination,t.status,t.start_meter,t.end_meter,t.started_at,t.completed_at,l.title AS vehicle_title,l.registration_number,p.display_name AS provider_name FROM transport_fleet_trips t JOIN marketplace_listings l ON l.id=t.vehicle_listing_id JOIN app_users p ON p.id=t.provider_user_id WHERE t.driver_user_id=$1 ORDER BY t.created_at DESC LIMIT 100",[user.id]);
   await c.query("COMMIT");return NextResponse.json({mode:"driver",trips:q.rows},{headers:{"Cache-Control":"private,no-store"}});
  }
  if(user.roles.includes("MACHINE_OWNER")){
   const [vehicles,assignments,logs]=await Promise.all([
    c.query("SELECT id,title,category,registration_number,availability_status,status FROM marketplace_listings WHERE owner_user_id=$1 AND status<>'ARCHIVED' ORDER BY created_at DESC LIMIT 100",[user.id]),
    c.query("SELECT a.id,a.site_name,a.site_location,a.status,a.starts_at,a.ends_at,l.title AS vehicle_title,l.category,u.display_name AS driver_name FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id LEFT JOIN app_users u ON u.id=a.driver_user_id WHERE a.owner_user_id=$1 ORDER BY a.starts_at DESC LIMIT 100",[user.id]),
    c.query("SELECT count(*)::int AS entries,COALESCE(sum(running_hours),0)::numeric AS hours,COALESCE(sum(diesel_litres),0)::numeric AS diesel,COALESCE(sum(breakdown_hours),0)::numeric AS breakdown FROM work_logs w JOIN marketplace_listings l ON l.id=w.equipment_listing_id WHERE l.owner_user_id=$1 AND w.approval_status='APPROVED'",[user.id])
   ]);
   await c.query("COMMIT");return NextResponse.json({mode:"owner",vehicles:vehicles.rows,assignments:assignments.rows,logs:logs.rows[0]},{headers:{"Cache-Control":"private,no-store"}});
  }
  if(user.roles.includes("CONTRACTOR")){
   const [assignments,logs]=await Promise.all([
    c.query("SELECT a.id,a.site_name,a.site_location,a.status,a.starts_at,a.ends_at,l.title AS vehicle_title,l.category,u.display_name AS driver_name FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id LEFT JOIN app_users u ON u.id=a.driver_user_id WHERE a.contractor_organization_id IN (SELECT organization_id FROM app_org_memberships WHERE user_id=$1 AND membership_status='ACTIVE') ORDER BY a.starts_at DESC LIMIT 100",[user.id]),
    c.query("SELECT count(*)::int AS entries,COALESCE(sum(w.running_hours),0)::numeric AS hours,COALESCE(sum(w.diesel_litres),0)::numeric AS diesel,COALESCE(sum(w.breakdown_hours),0)::numeric AS breakdown FROM work_logs w WHERE w.organization_id IN (SELECT organization_id FROM app_org_memberships WHERE user_id=$1 AND membership_status='ACTIVE') AND w.approval_status='APPROVED'",[user.id])
   ]);
   await c.query("COMMIT");return NextResponse.json({mode:"contractor",assignments:assignments.rows,logs:logs.rows[0]},{headers:{"Cache-Control":"private,no-store"}});
  }
  await c.query("ROLLBACK");return NextResponse.json({error:"Fleet dashboard access denied."},{status:403});
 }catch(e){await c.query("ROLLBACK");return NextResponse.json({error:"Fleet data unavailable."},{status:503});}finally{c.release();}
}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin"),host=req.headers.get("host");if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Invalid request origin."},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 if(!user.roles.includes("TRANSPORT_PROVIDER"))return NextResponse.json({error:"Transport Provider role required."},{status:403});
 const raw=await req.json().catch(()=>null);const trip=tripSchema.safeParse(raw),status=statusSchema.safeParse(raw),expense=expenseSchema.safeParse(raw);
 if(!trip.success&&!status.success&&!expense.success)return NextResponse.json({error:"Fleet details are invalid."},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  if(trip.success){
   const d=trip.data;
   const vehicle=await c.query("SELECT id FROM marketplace_listings WHERE id=$1 AND owner_user_id=$2 AND status='APPROVED' AND category IN ('TRUCK','DUMPER','OTHER') FOR UPDATE",[d.vehicleListingId,user.id]);
   if(!vehicle.rowCount)throw new Error("Select one of your approved transport vehicles.");
   if(d.driverUserId){const driver=await c.query("SELECT 1 FROM worker_profiles wp JOIN app_users u ON u.id=wp.user_id WHERE wp.user_id=$1 AND wp.verification_status='VERIFIED' AND wp.worker_type IN ('DRIVER','OPERATOR') AND u.status='ACTIVE' AND EXISTS(SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=wp.user_id AND r.role_key IN ('DRIVER','OPERATOR'))",[d.driverUserId]);if(!driver.rowCount)throw new Error("Select a verified active driver from the directory.");}
   const q=await c.query("INSERT INTO transport_fleet_trips(provider_user_id,vehicle_listing_id,driver_user_id,customer_name,origin,destination,revenue_amount,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status",[user.id,d.vehicleListingId,d.driverUserId||null,d.customerName,d.origin,d.destination,d.revenueAmount,d.notes]);
   await c.query("COMMIT");return NextResponse.json({ok:true,trip:q.rows[0]},{status:201});
  }
  if(status.success){
   const d=status.data;const existing=await c.query("SELECT id,status,start_meter FROM transport_fleet_trips WHERE id=$1 AND provider_user_id=$2 FOR UPDATE",[d.tripId,user.id]);if(!existing.rowCount)throw new Error("Trip not found.");
   if(d.status==="IN_PROGRESS"){if(existing.rows[0].status!=="PLANNED"||d.startMeter===undefined)throw new Error("Enter the starting meter. Only planned trips can be started.");await c.query("UPDATE transport_fleet_trips SET status='IN_PROGRESS',start_meter=$2,started_at=now(),updated_at=now() WHERE id=$1",[d.tripId,d.startMeter]);}
   else if(d.status==="COMPLETED"){if(existing.rows[0].status!=="IN_PROGRESS")throw new Error("Only an in-progress trip can be completed.");if(d.endMeter===undefined)throw new Error("Enter final meter reading to complete the trip.");if(existing.rows[0].start_meter!==null&&Number(d.endMeter)<Number(existing.rows[0].start_meter))throw new Error("Final meter cannot be lower than starting meter.");await c.query("UPDATE transport_fleet_trips SET status='COMPLETED',end_meter=$2,completed_at=now(),updated_at=now() WHERE id=$1",[d.tripId,d.endMeter]);}
   else {if(!["PLANNED","IN_PROGRESS"].includes(existing.rows[0].status))throw new Error("This trip can no longer be cancelled.");await c.query("UPDATE transport_fleet_trips SET status='CANCELLED',updated_at=now() WHERE id=$1",[d.tripId]);}
   await c.query("COMMIT");return NextResponse.json({ok:true});
  }
  if(expense.success){const d=expense.data;const tripRow=await c.query("SELECT id FROM transport_fleet_trips WHERE id=$1 AND provider_user_id=$2",[d.tripId,user.id]);if(!tripRow.rowCount)throw new Error("Trip not found.");await c.query("INSERT INTO transport_fleet_expenses(trip_id,created_by,expense_type,amount,litres,expense_date,notes) VALUES($1,$2,$3,$4,$5,$6,$7)",[d.tripId,user.id,d.expenseType,d.amount,d.litres??null,d.expenseDate,d.notes]);await c.query("COMMIT");return NextResponse.json({ok:true},{status:201});}
  await c.query("ROLLBACK");return NextResponse.json({error:"Invalid action."},{status:400});
 }catch(e){await c.query("ROLLBACK");return NextResponse.json({error:e instanceof Error?e.message:"Fleet action failed."},{status:409});}finally{c.release();}
}
