"use client";

import {FormEvent} from "react";

export function LogoutButton({className="button button-orange",children="लॉगआउट"}:{className?:string;children?:React.ReactNode}) {
  function confirmLogout(event:FormEvent<HTMLFormElement>) {
    if(!window.confirm("क्या आप वाकई SITE SEVA से लॉगआउट करना चाहते हैं?")) event.preventDefault();
  }
  return <form action="/api/auth/logout" method="post" onSubmit={confirmLogout}><button type="submit" className={className}>{children}</button></form>;
}
