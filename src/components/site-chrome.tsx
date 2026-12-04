import { GlobalLanguageSelector } from "@/components/global-language-selector";
import { LogoutButton } from "@/components/logout-button";
import { getCurrentUser } from "@/lib/auth";
import Link from "next/link";

const links=[["Machinery","/categories/machinery"],["Materials","/categories/materials"],["Labour","/categories/labour"],["Contractors","/categories/contractors"],["Tenders & Work","/categories/tenders-work"],["Services","/categories/tools"]];
const roleLabels:Record<string,string>={MACHINE_OWNER:"Machine Owner",CONTRACTOR:"Contractor",DRIVER:"Driver",OPERATOR:"Operator",SITE_SUPERVISOR:"Supervisor",SUPPLIER:"Supplier",TRANSPORT_PROVIDER:"Transport Provider",STAFF:"Staff",PUBLIC_USER:"Customer",LABOUR_CONTRACTOR:"Labour Contractor"};
function roleLabel(roles:string[]){return roles.map(r=>roleLabels[r]??r.replaceAll("_"," ")).join(" · ");}

export async function SiteHeader({driverMode=false}:{driverMode?:boolean}){
 const user=await getCurrentUser();
 return <><div className="top-strip"><div className="site-container top-strip-inner"><span>{driverMode?"SITE SEVA · DRIVER WORKSPACE":"India&apos;s Complete Construction Network"}</span><span>{driverMode?"आपकी ड्यूटी और काम की जानकारी":"Machinery · Materials · Manpower · Contracts · Services"}</span></div></div><header className="market-header"><div className="site-container market-header-inner"><Link href={driverMode?"/driver":"/"} className="market-brand"><span className="market-brand-mark">S</span><span>SITE SEVA<small>{driverMode?"Driver Portal":"India&apos;s Complete Construction Network"}</small></span></Link>{driverMode?null:<><form action="/categories/machinery" className="header-search"><input name="q" aria-label="Search" placeholder="Search machinery, materials, services..."/><button type="submit" aria-label="Search">⌕</button></form><nav className="desktop-nav" aria-label="Main navigation">{links.map(([label,href])=><Link href={href} key={href}>{label}</Link>)}</nav></>}<div className="header-actions"><GlobalLanguageSelector/><Link href="/" className="marketplace-access">Marketplace</Link>{user?<><div className="signed-in-greeting"><strong>Hello, {user.displayName}</strong><small>{roleLabel(user.roles)}</small></div><details className="account-menu">
  <summary aria-label="Account and settings" title="Account and settings"><span aria-hidden="true">⋮</span></summary>
  <div className="account-menu-panel" role="menu" aria-label="Account menu">
    <Link href="/notifications" role="menuitem"><span className="account-menu-icon" aria-hidden="true">♧</span><span>Notifications</span></Link>
    <Link href="/account/notifications" role="menuitem"><span className="account-menu-icon" aria-hidden="true">⚙</span><span>Notification Settings</span></Link>
    <Link href="/account" role="menuitem"><span className="account-menu-icon" aria-hidden="true">♙</span><span>My Profile & Settings</span></Link>
    <Link href="/dashboard" role="menuitem"><span className="account-menu-icon" aria-hidden="true">▦</span><span>My Dashboard</span></Link>
    <div className="account-menu-logout"><LogoutButton/></div>
  </div>
</details></>:<><Link href="/login" className="header-login">Login</Link><Link href="/register" className="button button-orange">Join SITE SEVA</Link></>}</div></div></header></>;
}
export function SiteFooter(){return <footer className="market-footer"><div className="site-container footer-grid"><div><Link href="/" className="market-brand footer-brand"><span className="market-brand-mark">S</span><span>SITE SEVA<small>India&apos;s Complete Construction Network</small></span></Link><p>Connecting India&apos;s construction ecosystem — contractors, suppliers, workers and service providers.</p></div><div><strong>Marketplace</strong><Link href="/categories/machinery">Machinery & Equipment</Link><Link href="/categories/materials">Construction Materials</Link><Link href="/categories/labour">Labour & Manpower</Link><Link href="/categories/tenders-work">Private Tenders & Work</Link><Link href="/government-tenders">Government Tender Sources</Link></div><div><strong>Company</strong><Link href="/about">About</Link><Link href="/contact">Contact</Link><Link href="/help">Help Centre</Link><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms & Conditions</Link></div><div><strong>Get started</strong><Link href="/register">Create an account</Link><Link href="/dashboard">My Dashboard</Link></div></div><div className="site-container footer-bottom"><span>© {new Date().getFullYear()} SITE SEVA. All rights reserved.</span><span>Built for India&apos;s construction industry.</span></div></footer>;}
export async function MobileNavigation({driverMode=false}:{driverMode?:boolean}){
 const user=await getCurrentUser();
 return <nav className="mobile-bottom-nav" aria-label="Mobile navigation"><Link href="/"><span>⌂</span><small>Home</small></Link><Link href={user?"/post":"/login?next=/post"} className="mobile-post"><span>＋</span><small>Post</small></Link><Link href="/dashboard"><span>▦</span><small>My Dashboard</small></Link><Link href={user?"/account":"/login"}><span>♙</span><small>Account</small></Link>{user?<LogoutButton className="mobile-nav-logout"><span>↪</span><small>Logout</small></LogoutButton>:<Link href="/login"><span>↪</span><small>Login</small></Link>}</nav>;
}
