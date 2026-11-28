import { NextRequest,NextResponse,after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({
 title:z.string().trim().min(5).max(200),description:z.string().max(12000).default(""),
 categoryId:z.string().uuid(),subcategoryId:z.string().uuid().optional().nullable(),serviceTypeId:z.string().uuid().optional().nullable(),
 quantity:z.number().positive().optional(),quantityUnit:z.string().max(40).optional(),
 locationText:z.string().trim().min(2).max(240),stateCode:z.string().trim().min(2).max(8),stateName:z.string().trim().min(2).max(80),
 district:z.string().max(100).optional(),pincode:z.string().regex(/^\d{6}$/).optional(),
 latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),
 geoScope:z.enum(["RADIUS","STATE","MULTI_STATE","ALL_INDIA"]),radiusKm:z.union([z.literal(25),z.literal(50),z.literal(60),z.literal(100),z.literal(200),z.literal(500)]).optional(),
 targetStates:z.array(z.string().min(2).max(8)).max(36).default([]),
 visibilityTier:z.enum(["BASIC","PREMIUM"]).default("BASIC"),contactPreference:z.enum(["IN_PLATFORM","REQUEST_CONTACT","PHONE_WITH_CONSENT"]).default("IN_PLATFORM"),
 startsAt:z.string().datetime().optional(),expiresAt:z.string().datetime()
}).superRefine((v,ctx)=>{
 if(v.geoScope==="RADIUS"&&!v.radiusKm)ctx.addIssue({code:"custom",path:["radiusKm"],message:"कृपया Notification Radius चुनें।"});
 if(v.geoScope==="MULTI_STATE"&&!v.targetStates.length)ctx.addIssue({code:"custom",path:["targetStates"],message:"कम-से-कम एक State चुनें।"});
 if(v.geoScope==="STATE"&&v.targetStates.length)ctx.addIssue({code:"custom",path:["targetStates"],message:"State Scope में चुना हुआ State ही लागू होगा।"});
 if(new Date(v.expiresAt)<=new Date(v.startsAt??Date.now()))ctx.addIssue({code:"custom",path:["expiresAt"],message:"Expiry Date शुरू होने के बाद की होनी चाहिए।"});
});
export async function GET(){
 const user=await getCurrentUser(); if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const c=await getDb().connect();
 try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 const r=await c.query(`SELECT p.id,p.title,p.description,p.location_text,p.state_name,p.district,p.geo_scope,p.radius_km,p.visibility_tier,p.status,p.expires_at,p.created_at,c.name AS category_name,s.name AS subcategory_name
 FROM requirement_posts p JOIN marketplace_categories c ON c.id=p.category_id LEFT JOIN marketplace_subcategories s ON s.id=p.subcategory_id
 WHERE (p.owner_user_id=$1 OR EXISTS(SELECT 1 FROM notifications n WHERE n.requirement_post_id=p.id AND n.recipient_user_id=$1))
 AND (p.visibility_tier='BASIC' OR p.owner_user_id=$1 OR EXISTS(
   SELECT 1 FROM member_subscriptions ms JOIN membership_plans mp ON mp.id=ms.plan_id
   WHERE ms.user_id=$1 AND ms.status='ACTIVE' AND mp.is_active AND mp.is_premium
    AND ms.starts_at<=now() AND (ms.ends_at IS NULL OR ms.ends_at>now())
 ))
 ORDER BY p.created_at DESC LIMIT 100`,[user.id]);
 await c.query("COMMIT");return NextResponse.json({items:r.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Requirements अभी उपलब्ध नहीं हैं।"},{status:503});}finally{c.release();}
}
export async function POST(request:NextRequest){
 const origin=request.headers.get("origin"),host=request.headers.get("host");
 if(origin&&host&&new URL(origin).host!==host)return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"Requirement की जानकारी जाँचें।",details:parsed.error.flatten()},{status:400});
 const d=parsed.data,db=getDb(),c=await db.connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  // This trusted server-side matching transaction uses the admin RLS context only after authenticating the poster.
  await c.query("SELECT set_config('app.is_super_admin','true',true)");
  const cat=await c.query(`SELECT c.id,c.name AS category_name,s.id AS subcategory_id,s.name AS subcategory_name,st.id AS service_type_id,st.name AS service_type_name
    FROM marketplace_categories c
    LEFT JOIN marketplace_subcategories s ON s.id=$2 AND s.category_id=c.id
    LEFT JOIN marketplace_service_types st ON st.id=$3 AND st.subcategory_id=s.id
    WHERE c.id=$1 AND c.is_active`,[d.categoryId,d.subcategoryId??null,d.serviceTypeId??null]);
  if(!cat.rowCount || (d.subcategoryId&&!cat.rows[0].subcategory_id) || (d.serviceTypeId&&!cat.rows[0].service_type_id)){await c.query("ROLLBACK");return NextResponse.json({error:"Category, Subcategory या Service Type सही नहीं है।"},{status:400});}
  if(d.visibilityTier==="PREMIUM"){
   const ownPremium=await c.query(`SELECT 1 FROM member_subscriptions ms JOIN membership_plans mp ON mp.id=ms.plan_id
    WHERE ms.user_id=$1 AND ms.status='ACTIVE' AND mp.is_active AND mp.is_premium
    AND ms.starts_at<=now() AND (ms.ends_at IS NULL OR ms.ends_at>now()) LIMIT 1`,[user.id]);
   if(!ownPremium.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"Premium Requirement पोस्ट करने के लिए सक्रिय Premium Membership जरूरी है।"},{status:403});}
  }
  const org=await c.query("SELECT organization_id FROM app_org_memberships WHERE user_id=$1 AND membership_status='ACTIVE' ORDER BY created_at LIMIT 1",[user.id]);
  const post=await c.query(`INSERT INTO requirement_posts(owner_user_id,organization_id,title,description,category_id,subcategory_id,service_type_id,quantity,quantity_unit,location_text,state_code,state_name,district,pincode,latitude,longitude,geo_scope,radius_km,target_states,visibility_tier,contact_preference,starts_at,expires_at,status)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,COALESCE($22::timestamptz,now()),$23,'PUBLISHED')
   RETURNING id,title,status`,[user.id,org.rows[0]?.organization_id??null,d.title,d.description,d.categoryId,d.subcategoryId??null,d.serviceTypeId??null,d.quantity??null,d.quantityUnit??null,d.locationText,d.stateCode.toUpperCase(),d.stateName,d.district??null,d.pincode??null,d.latitude,d.longitude,d.geoScope,d.geoScope==="RADIUS"?d.radiusKm:null,d.geoScope==="MULTI_STATE"?d.targetStates:[],d.visibilityTier,d.contactPreference,d.startsAt??null,d.expiresAt]);
  const postId=post.rows[0].id;
  const matching=await c.query(`WITH candidates AS (
   SELECT DISTINCT mcs.user_id
   FROM member_category_services mcs
   JOIN app_users u ON u.id=mcs.user_id AND u.status='ACTIVE'
   LEFT JOIN app_org_memberships om ON om.user_id=u.id AND om.membership_status='ACTIVE'
   LEFT JOIN app_organizations o ON o.id=om.organization_id AND o.status='ACTIVE'
   WHERE mcs.is_active AND mcs.category_id=$1
    AND ($2 IS NULL OR mcs.subcategory_id IS NULL OR mcs.subcategory_id=$2)
    AND ($3 IS NULL OR mcs.service_type_id IS NULL OR mcs.service_type_id=$3)
    AND mcs.user_id<>$4
    AND (SELECT count(*) FROM notifications recent WHERE recent.recipient_user_id=u.id AND recent.created_at>now()-interval '1 hour')<20
    AND (SELECT count(*) FROM notifications recent WHERE recent.recipient_user_id=u.id AND recent.created_at>now()-interval '1 day')<100
    AND (
      ($5='RADIUS' AND EXISTS(SELECT 1 FROM member_service_areas a WHERE a.user_id=u.id AND a.is_active AND a.center_lat IS NOT NULL AND a.center_lon IS NOT NULL
       AND 6371*2*asin(sqrt(least(1,power(sin(radians(a.center_lat-$6)/2),2)+cos(radians($6))*cos(radians(a.center_lat))*power(sin(radians(a.center_lon-$7)/2),2)))) <= $8))
      OR ($5='STATE' AND (
        EXISTS(SELECT 1 FROM member_service_areas a WHERE a.user_id=u.id AND a.is_active AND (
          (a.area_type='STATE' AND a.state_code=$9) OR
          (a.area_type='DISTRICT' AND a.state_code=$9 AND lower(a.district)=lower($14))
        ))
        OR (NOT EXISTS(SELECT 1 FROM member_service_areas a WHERE a.user_id=u.id AND a.is_active) AND lower(o.state)=lower($10))
      ))
      OR ($5='MULTI_STATE' AND (
        EXISTS(SELECT 1 FROM member_service_areas a WHERE a.user_id=u.id AND a.is_active AND (
          (a.area_type='STATE' AND a.state_code=ANY($11::text[])) OR
          (a.area_type='DISTRICT' AND a.state_code=ANY($11::text[]) AND lower(a.district)=lower($14))
        ))
        OR (NOT EXISTS(SELECT 1 FROM member_service_areas a WHERE a.user_id=u.id AND a.is_active)
          AND EXISTS(SELECT 1 FROM marketplace_states st WHERE st.state_code=ANY($11::text[]) AND lower(o.state)=lower(st.state_name)))
      ))
      OR ($5='ALL_INDIA' AND EXISTS(SELECT 1 FROM member_notification_preferences p WHERE p.user_id=u.id AND p.all_india_enabled))
    )
    AND NOT EXISTS(SELECT 1 FROM member_notification_preferences p WHERE p.user_id=u.id AND p.notifications_enabled=false
      AND (p.category_id IS NULL OR p.category_id=$1) AND (p.subcategory_id IS NULL OR p.subcategory_id=$2))
    AND NOT EXISTS(SELECT 1 FROM member_notification_preferences p WHERE p.user_id=u.id AND p.paused_until>now())
    AND NOT EXISTS(SELECT 1 FROM member_notification_preferences p WHERE p.user_id=u.id AND p.category_id=$1 AND p.nearby_enabled=false AND $5<>'ALL_INDIA')
    AND NOT EXISTS(SELECT 1 FROM member_notification_preferences p WHERE p.user_id=u.id AND p.category_id=$1 AND p.all_india_enabled=false AND $5='ALL_INDIA')
    AND ($12='BASIC' OR EXISTS(
      SELECT 1 FROM member_subscriptions ms JOIN membership_plans mp ON mp.id=ms.plan_id
      WHERE ms.user_id=u.id AND ms.status='ACTIVE' AND mp.is_active AND mp.is_premium
        AND ms.starts_at<=now() AND (ms.ends_at IS NULL OR ms.ends_at>now())
    ))
    AND NOT EXISTS(SELECT 1 FROM member_notification_preferences p WHERE p.user_id=u.id AND p.category_id=$1
      AND p.quiet_start IS NOT NULL AND p.quiet_end IS NOT NULL
      AND CASE WHEN p.quiet_start<=p.quiet_end THEN (now() AT TIME ZONE 'Asia/Kolkata')::time BETWEEN p.quiet_start AND p.quiet_end
       ELSE (now() AT TIME ZONE 'Asia/Kolkata')::time>=p.quiet_start OR (now() AT TIME ZONE 'Asia/Kolkata')::time<=p.quiet_end END)
  ), inserted AS (
   INSERT INTO notifications(requirement_post_id,recipient_user_id,title,body)
   SELECT $13,user_id,$14,$15 FROM candidates
   ON CONFLICT(requirement_post_id,recipient_user_id,notification_type) DO NOTHING
   RETURNING id
  ), queued AS (
   INSERT INTO notification_outbox(notification_id,channel)
   SELECT i.id,v.channel FROM inserted i CROSS JOIN (VALUES('IN_APP'),('WEB_PUSH')) v(channel)
   ON CONFLICT DO NOTHING
   RETURNING notification_id
  )
  SELECT (SELECT count(*)::int FROM candidates) AS matching_members,
         (SELECT count(DISTINCT notification_id)::int FROM queued) AS notifications_queued`,
  [d.categoryId,d.subcategoryId??null,d.serviceTypeId??null,user.id,d.geoScope,d.latitude,d.longitude,d.radiusKm??0,d.stateCode.toUpperCase(),d.stateName,d.geoScope==="MULTI_STATE"?d.targetStates:[],d.visibilityTier,postId,d.title,`${cat.rows[0].category_name}${cat.rows[0].subcategory_name ? " · "+cat.rows[0].subcategory_name : ""}${cat.rows[0].service_type_name ? " · "+cat.rows[0].service_type_name : ""} · ${d.locationText}`,d.district??null]);
  await c.query("COMMIT");
  const dispatchSecret=process.env.NOTIFICATION_CRON_SECRET;
  if(dispatchSecret){const dispatchUrl=new URL("/api/notifications/dispatch",request.url);after(async()=>{try{await fetch(dispatchUrl,{method:"POST",headers:{authorization:`Bearer ${dispatchSecret}`}});}catch{}});}
  return NextResponse.json({ok:true,requirement:post.rows[0],matchingMembers:matching.rows[0]?.matching_members??0,notificationsQueued:matching.rows[0]?.notifications_queued??0,message:"Requirement पोस्ट हो गई है। Eligible Members के लिए Notification Queue कर दी गई है।"},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch(e){await c.query("ROLLBACK");return NextResponse.json({error:"Requirement सेव या Match नहीं हो सकी।",detail:process.env.NODE_ENV==="development"?String(e):undefined},{status:503});}finally{c.release();}
}
