import Link from "next/link";
import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";

export const dynamic="force-dynamic";

const choices=[
 {title:"मशीन बेचना",en:"Sell Machinery",icon:"🚜",description:"अपनी मशीन की जानकारी, फोटो और बिक्री कीमत पोस्ट करें।",href:"/machine-listing/new?type=SELL"},
 {title:"मशीन किराये पर देना",en:"Rent Out Machinery",icon:"🏗️",description:"मशीन की उपलब्धता और किराया पोस्ट करें।",href:"/machine-listing/new?type=RENT"},
 {title:"मशीन खरीदना",en:"Buy Machinery",icon:"🔎",description:"अपनी जरूरत और खरीद बजट पोस्ट करें।",href:"/requirements/new?category=MACHINERY_BUY"},
 {title:"काम / नौकरी",en:"Work / Job",icon:"👷",description:"काम की उपलब्धता, योग्यता या नौकरी की जरूरत पोस्ट करें।",href:"/requirements/new?category=WORK"},
 {title:"प्रोजेक्ट / कॉन्ट्रैक्ट",en:"Project / Contract",icon:"🏗️",description:"प्रोजेक्ट, कॉन्ट्रैक्ट या सब-कॉन्ट्रैक्ट की जरूरत पोस्ट करें।",href:"/requirements/new?category=PROJECT"},
 {title:"मटेरियल खरीदना / बेचना",en:"Buy / Sell Materials",icon:"🧱",description:"सीमेंट, स्टील और अन्य निर्माण सामग्री पोस्ट करें।",href:"/supplier"},
 {title:"ट्रांसपोर्ट सेवा",en:"Transport Service",icon:"🚛",description:"ट्रक, ट्रेलर और मशीन ट्रांसपोर्ट की सेवा पोस्ट करें।",href:"/transport"},
 {title:"अन्य जरूरत",en:"Other Requirement",icon:"📋",description:"अपनी निर्माण संबंधी दूसरी जरूरत साझा करें।",href:"/requirements/new"}
];

export default async function PostPage(){
 const user=await getCurrentUser();
 if(!user) redirect("/login?next=/post");
 return <main className="market-page"><SiteHeader/><section className="site-container market-section"><div className="eyebrow">SITE SEVA · POSTING</div><h1>आप क्या पोस्ट करना चाहते हैं?</h1><p>What would you like to post? सभी यूज़र अपनी जरूरत के अनुसार कैटेगरी चुन सकते हैं।</p><div className="category-grid">{choices.map(choice=><Link href={choice.href} key={choice.en} className="home-category-card"><div className="category-card-top"><span className="category-icon">{choice.icon}</span></div><h3>{choice.title}</h3><strong>{choice.en}</strong><p>{choice.description}</p><span className="card-arrow">आगे बढ़ें / Continue →</span></Link>)}</div></section><SiteFooter/><MobileNavigation/></main>;
}
