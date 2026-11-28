import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
import {AnalyticsDashboardPreview} from "@/components/analytics-dashboard-preview";

export const dynamic = "force-dynamic";

type RoleCount = { role_key: string; users: number };
type CountRow = { status: string; count: number };
type MonthRow = { month: string; work_days: number; running_hours: number; diesel_litres: number; breakdown_hours: number };
type CategoryRow = { category: string; listings: number };
type ContractorRow = { name: string; work_days: number; running_hours: number };
type SupplierRow = { name: string; approved_products: number };

export default async function AnalyticsPreviewPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/super-admin/login");
  if (!user.roles.includes("SUPER_ADMIN")) redirect("/dashboard");

  const client = await getDb().connect();
  let data = {
    totalUsers: 0, activeUsers: 0, roleCounts: [] as RoleCount[],
    listings: 0, listingStatuses: [] as CountRow[], assignmentStatuses: [] as CountRow[],
    publishedTenders: 0, totalTenders: 0, workLogCount: 0,
    workDays: 0, runningHours: 0, dieselLitres: 0, breakdownHours: 0,
    monthly: [] as MonthRow[], categories: [] as CategoryRow[], contractors: [] as ContractorRow[], suppliers: [] as SupplierRow[],
    supplierRoleExists: false, financeSourceExists: false,
  };

  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await client.query("SELECT set_config('app.is_super_admin','true',true)");

    const users = await client.query<{total:number;active:number}>(
      "SELECT count(*)::int AS total, count(*) FILTER (WHERE status='ACTIVE')::int AS active FROM app_users"
    );
    const roles = await client.query<RoleCount>(
      "SELECT r.role_key, count(DISTINCT ur.user_id)::int AS users FROM app_roles r LEFT JOIN app_user_roles ur ON ur.role_id=r.id GROUP BY r.role_key ORDER BY r.role_key"
    );
    const listings = await client.query<CountRow>(
      "SELECT status, count(*)::int AS count FROM marketplace_listings GROUP BY status ORDER BY status"
    );
    const assignment = await client.query<CountRow>(
      "SELECT status, count(*)::int AS count FROM machine_assignments GROUP BY status ORDER BY status"
    );
    const tender = await client.query<{total:number;published:number}>(
      "SELECT count(*)::int AS total, count(*) FILTER (WHERE status='PUBLISHED')::int AS published FROM tenders"
    );
    const operations = await client.query<{entries:number;days:number;hours:string;diesel:string;breakdown:string}>(
      "SELECT count(*)::int AS entries, count(DISTINCT work_date)::int AS days, COALESCE(sum(running_hours),0)::numeric::text AS hours, COALESCE(sum(diesel_litres),0)::numeric::text AS diesel, COALESCE(sum(breakdown_hours),0)::numeric::text AS breakdown FROM work_logs"
    );
    const monthly = await client.query<MonthRow>(
      "SELECT to_char(month_start,'Mon YY') AS month, COALESCE(w.work_days,0)::int AS work_days, COALESCE(w.running_hours,0)::numeric::float8 AS running_hours, COALESCE(w.diesel_litres,0)::numeric::float8 AS diesel_litres, COALESCE(w.breakdown_hours,0)::numeric::float8 AS breakdown_hours FROM (SELECT date_trunc('month',current_date) - (n || ' months')::interval AS month_start FROM generate_series(5,0,-1) n) m LEFT JOIN LATERAL (SELECT count(DISTINCT work_date)::int AS work_days, sum(running_hours)::float8 AS running_hours, sum(diesel_litres)::float8 AS diesel_litres, sum(breakdown_hours)::float8 AS breakdown_hours FROM work_logs WHERE work_date >= m.month_start::date AND work_date < (m.month_start + interval '1 month')::date) w ON true ORDER BY m.month_start"
    );
    const categories = await client.query<CategoryRow>(
      "SELECT category, count(*)::int AS listings FROM marketplace_listings GROUP BY category ORDER BY listings DESC, category LIMIT 10"
    );
    const contractors = await client.query<ContractorRow>(
      "SELECT o.name, count(DISTINCT w.work_date)::int AS work_days, COALESCE(sum(w.running_hours),0)::numeric::float8 AS running_hours FROM app_organizations o JOIN app_user_roles ur ON ur.organization_id=o.id JOIN app_roles r ON r.id=ur.role_id AND r.role_key='CONTRACTOR' LEFT JOIN work_logs w ON w.organization_id=o.id GROUP BY o.id,o.name ORDER BY running_hours DESC, work_days DESC LIMIT 10"
    );
    const suppliers = await client.query<SupplierRow>(
      "SELECT o.name, count(p.id)::int AS approved_products FROM app_organizations o JOIN supplier_products p ON p.organization_id=o.id AND p.status='APPROVED' WHERE o.organization_type='SUPPLIER' GROUP BY o.id,o.name ORDER BY approved_products DESC,o.name LIMIT 10"
    );
    const capabilities = await client.query<{supplier:boolean;finance:boolean}>(
      "SELECT EXISTS(SELECT 1 FROM app_roles WHERE role_key='SUPPLIER') AS supplier, EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('payments','transactions','invoices','settlements','wallet_transactions')) AS finance"
    );

    data = {
      totalUsers: users.rows[0]?.total ?? 0,
      activeUsers: users.rows[0]?.active ?? 0,
      roleCounts: roles.rows,
      listings: listings.rows.reduce((sum,row)=>sum+Number(row.count),0),
      listingStatuses: listings.rows,
      assignmentStatuses: assignment.rows,
      publishedTenders: tender.rows[0]?.published ?? 0,
      totalTenders: tender.rows[0]?.total ?? 0,
      workLogCount: operations.rows[0]?.entries ?? 0,
      workDays: operations.rows[0]?.days ?? 0,
      runningHours: Number(operations.rows[0]?.hours ?? 0),
      dieselLitres: Number(operations.rows[0]?.diesel ?? 0),
      breakdownHours: Number(operations.rows[0]?.breakdown ?? 0),
      monthly: monthly.rows,
      categories: categories.rows,
      contractors: contractors.rows,
      suppliers: suppliers.rows,
      supplierRoleExists: capabilities.rows[0]?.supplier ?? false,
      financeSourceExists: capabilities.rows[0]?.finance ?? false,
    };
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK");
    throw new Error("Analytics preview data could not be loaded from the database.");
  } finally {
    client.release();
  }

  return <AnalyticsDashboardPreview data={data} userName={user.displayName} />;
}
