"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type Language = "hi" | "en";

function readLanguage(): Language {
  return document.cookie.split("; ").find((item) => item.startsWith("siteSevaLanguage="))?.split("=")[1] === "en" ? "en" : "hi";
}

export function GlobalLanguageSelector() {
  const pathname = usePathname();
  const [language, setLanguage] = useState<Language>("hi");

  useEffect(() => {
    setLanguage(readLanguage());
    const sync = () => setLanguage(readLanguage());
    window.addEventListener("siteseva-language-change", sync);
    return () => window.removeEventListener("siteseva-language-change", sync);
  }, []);

  if (pathname === "/super-admin") return null;

  function choose(next: Language) {
    document.cookie = `siteSevaLanguage=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setLanguage(next);
    document.documentElement.lang = next;
    window.dispatchEvent(new Event("siteseva-language-change"));
  }

  return <div className="global-language" role="group" aria-label="Choose language">
    <span>{language === "hi" ? "भाषा" : "Language"}</span>
    <button type="button" className={language === "hi" ? "active" : ""} aria-pressed={language === "hi"} onClick={() => choose("hi")}>हिंदी</button>
    <button type="button" className={language === "en" ? "active" : ""} aria-pressed={language === "en"} onClick={() => choose("en")}>English</button>
  </div>;
}
