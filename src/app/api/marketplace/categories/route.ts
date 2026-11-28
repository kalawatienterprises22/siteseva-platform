import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type CategoryRow={id:string;category_key:string;name:string;subcategory_id:string|null;subcategory_key:string|null;subcategory_name:string|null;service_type_id:string|null;service_key:string|null;service_type_name:string|null};
type ServiceType={id:string;key:string;name:string};
type Subcategory={id:string;key:string;name:string;serviceTypes:ServiceType[]};
type Category={id:string;key:string;name:string;subcategories:Subcategory[]};
export async function GET(){
 try{
  const r=await getDb().query(`SELECT c.id,c.category_key,c.name,s.id AS subcategory_id,s.subcategory_key,s.name AS subcategory_name,st.id AS service_type_id,st.service_key,st.name AS service_type_name
   FROM marketplace_categories c
   LEFT JOIN marketplace_subcategories s ON s.category_id=c.id AND s.is_active
   LEFT JOIN marketplace_service_types st ON st.subcategory_id=s.id AND st.is_active
   WHERE c.is_active ORDER BY c.sort_order,s.sort_order,st.sort_order`);
  const map=new Map<string,Category>();
  for(const row of r.rows as CategoryRow[]){
   if(!map.has(row.id))map.set(row.id,{id:row.id,key:row.category_key,name:row.name,subcategories:[]});
   if(row.subcategory_id&&row.subcategory_key&&row.subcategory_name){
    let sub=map.get(row.id)!.subcategories.find(x=>x.id===row.subcategory_id);
    if(!sub){sub={id:row.subcategory_id,key:row.subcategory_key,name:row.subcategory_name,serviceTypes:[]};map.get(row.id)!.subcategories.push(sub);}
    if(row.service_type_id&&row.service_key&&row.service_type_name)sub.serviceTypes.push({id:row.service_type_id,key:row.service_key,name:row.service_type_name});
   }
  }
  return NextResponse.json({items:[...map.values()]},{headers:{"Cache-Control":"public, max-age=300, stale-while-revalidate=600"}});
 }catch{return NextResponse.json({error:"Categories अभी उपलब्ध नहीं हैं।"},{status:503});}
}