import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type CategoryRow={id:string;category_key:string;name:string;subcategory_id:string|null;subcategory_key:string|null;subcategory_name:string|null};
export async function GET(){
 try{
  const r=await getDb().query(`SELECT c.id,c.category_key,c.name,s.id AS subcategory_id,s.subcategory_key,s.name AS subcategory_name
   FROM marketplace_categories c LEFT JOIN marketplace_subcategories s ON s.category_id=c.id AND s.is_active
   WHERE c.is_active ORDER BY c.sort_order,s.sort_order`);
  const map=new Map<string,{id:string;key:string;name:string;subcategories:{id:string;key:string;name:string}[]}>();
  for(const row of r.rows as CategoryRow[]){
   if(!map.has(row.id))map.set(row.id,{id:row.id,key:row.category_key,name:row.name,subcategories:[]});
   if(row.subcategory_id && row.subcategory_key && row.subcategory_name)map.get(row.id)!.subcategories.push({id:row.subcategory_id,key:row.subcategory_key,name:row.subcategory_name});
  }
  return NextResponse.json({items:[...map.values()]},{headers:{"Cache-Control":"public, max-age=300, stale-while-revalidate=600"}});
 }catch{return NextResponse.json({error:"Categories अभी उपलब्ध नहीं हैं।"},{status:503});}
}