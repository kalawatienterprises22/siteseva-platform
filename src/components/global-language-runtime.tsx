"use client";

import { useEffect } from "react";

const translations: Array<[string, string]> = [
["India's Complete Construction Network","India's Complete Construction Network"],
["आपकी ड्यूटी और काम की जानकारी","Your duty and work information"],
["लॉगआउट","Log out"],["लॉगिन","Login"],["हिन्दी","Hindi"],
["ड्राइवर डैशबोर्ड","Driver Dashboard"],["मशीन मालिक डैशबोर्ड","Machine Owner Dashboard"],["कॉन्ट्रैक्टर डैशबोर्ड","Contractor Dashboard"],
["नमस्ते,","Hello,"],["Dashboard लोड हो रहा है…","Loading dashboard…"],["My Account लोड हो रहा है…","Loading My Account…"],
["डेटा नहीं मिला","Data not found"],["जानकारी नहीं मिली","Account information could not be loaded"],["अकाउंट नहीं मिला।","Account not found."],
["Driver Dashboard पर वापस जाएँ","Back to Driver Dashboard"],["अपनी व्यक्तिगत जानकारी और अकाउंट सेटिंग्स यहाँ संभालें।","Manage your personal information and account settings here."],
["अकाउंट की जानकारी","Account Information"],["प्रोफाइल नहीं बनी","Profile not created"],["लॉगिन मोबाइल:","Login mobile:"],["अकाउंट बनाया:","Account created:"],["अकाउंट प्रकार:","Account type:"],
["प्रोफाइल और सेटिंग्स","Profile & Settings"],["पूरा नाम","Full name"],["काम / संपर्क मोबाइल नंबर","Work / Contact mobile number"],["यह प्रोफाइल का संपर्क नंबर है। लॉगिन मोबाइल नंबर अलग से ऊपर दिखाया गया है।","This is your profile contact number. Your login mobile number is shown separately above."],
["ईमेल","Email"],["अनुभव (वर्ष)","Experience (years)"],["आपके कौशल (कॉमा लगाकर लिखें)","Your skills (separate with commas)"],["काम का क्षेत्र / शहर","Work area / City"],["इमरजेंसी संपर्क नंबर","Emergency contact number"],["ड्राइविंग लाइसेंस नंबर","Driving licence number"],["लाइसेंस समाप्ति तारीख","Licence expiry date"],["भाषा","Language"],["आवाज़ से सहायता चालू रखें","Enable voice assistance"],
["पासवर्ड बदलें","Change Password"],["पासवर्ड बदलना हो तभी पुराना और नया पासवर्ड भरें। खाली छोड़ने पर पासवर्ड नहीं बदलेगा।","Enter the old and new password only if you want to change it. Leave these fields blank to keep your current password."],
["पुराना पासवर्ड","Current password"],["नया पासवर्ड (कम-से-कम 8 अक्षर)","New password (at least 8 characters)"],["नया पासवर्ड दोबारा लिखें","Confirm new password"],["नया पासवर्ड फिर से लिखें","Re-enter new password"],["नया पासवर्ड","New password"],["पुराना पासवर्ड डालें","Enter current password"],
["जानकारी सेव करें","Save changes"],["सेव हो रहा है…","Saving…"],["सेव हो गया।","Saved successfully."],["सेव नहीं हुआ","Could not save changes"],["नया पासवर्ड और पुष्टि वाला पासवर्ड एक जैसा नहीं है।","New password and confirmation do not match."],
["सुरक्षा","Security"],["अपना पासवर्ड किसी के साथ साझा न करें। काम खत्म होने पर लॉगआउट करें।","Never share your password. Log out when you finish your work."],["← Driver Dashboard","← Driver Dashboard"],
["आज की ड्यूटी, मशीन और साइट की जानकारी यहाँ देखें।","View your duty, machine and site information here."],["मेरी प्रोफाइल","My Profile"],["नाम:","Name:"],["मोबाइल:","Mobile:"],["काम का प्रकार:","Work type:"],["अनुभव:","Experience:"],["कार्य क्षेत्र:","Work area:"],["कौशल:","Skills:"],["सत्यापन:","Verification:"],
["आपकी Driver प्रोफाइल अभी उपलब्ध नहीं है। Super Admin से प्रोफाइल विवरण की जाँच करवाएँ।","Your driver profile is not available yet. Please ask the Super Admin to check your profile details."],
["मेरी मशीनें","My Machines"],["कुल Entries","Total Entries"],["मंजूरी बाकी","Pending Approval"],["Active / Planned","Active / Planned"],["आपके जमा किए रिकॉर्ड","Records submitted by you"],["Supervisor review","Supervisor review"],
["मेरी Assigned Machine और Site","My Assigned Machine & Site"],["अपडेटेड डेटा","Updated data"],["अभी आपके नाम कोई मशीन Assign नहीं है। Admin द्वारा मशीन Assign होने पर यहाँ दिखेगी।","No machine is assigned to you yet. It will appear here when Admin assigns one."],
["काम की Entry दर्ज करें","Record a Work Entry"],["काम शुरू/बंद, डीजल, Hour Meter, Trip या Breakdown की जानकारी Supervisor को भेजें।","Send work start/stop, diesel, hour meter, trip or breakdown details to your Supervisor."],["मशीन / साइट चुनें","Select Machine / Site"],["Entry का प्रकार","Entry Type"],["रीडिंग / मात्रा (यदि लागू हो)","Reading / Quantity (if applicable)"],["नोट / विवरण","Notes / Details"],["काम, डीजल या खराबी का विवरण लिखें…","Enter work, diesel or breakdown details…"],["Supervisor को Entry भेजें","Send Entry to Supervisor"],["भेज रहे हैं…","Sending…"],["आपकी Entry Supervisor की मंजूरी के लिए भेज दी गई है।","Your entry has been sent for Supervisor approval."],["Entry दर्ज करने के लिए आपकी मशीन का Assignment ACTIVE होना जरूरी है।","Your machine assignment must be ACTIVE to record an entry."],
["मेरी हाल की Entries","My Recent Entries"],["आपकी भेजी हुई Entries यहाँ दिखाई देंगी।","Your submitted entries will appear here."],["मंजूरी बाकी","Pending approval"],["मंजूर","Approved"],["सुधार जरूरी","Changes required"],["काम शुरू","Work started"],["काम बंद","Work stopped"],["डीजल भरा","Diesel filled"],["डीजल","Diesel"],["Trip पूरी हुई","Trip completed"],["मशीन खराब / Breakdown","Machine breakdown"],["Repair पूरी हुई","Repair completed"],["रनिंग घंटे","Running hours"],["ब्रेकडाउन घंटे","Breakdown hours"],["डीजल (लीटर)","Diesel (litres)"],
["मुख्य Dashboard","Main Dashboard"],["मशीन लिस्ट करें","List a Machine"],["नई मशीन लिस्ट करें","List a New Machine"],["अभी कोई मशीन लिस्ट नहीं है।","No machines have been listed yet."],["अभी कोई Assignment नहीं है।","There are no assignments yet."],["अभी कोई Work Post नहीं है।","There are no work posts yet."],["अभी कोई मशीन आपके काम पर Assign नहीं हुई है।","No machine has been assigned to your work yet."],["आपकी साइट पर मशीनें","Machines at Your Site"],["आपके Work / Tender Posts","Your Work / Tender Posts"],["आपकी मशीनें","Your Machines"],["काम पर लगी मशीनें","Machines at Work"],["लॉगबुक Entries","Logbook Entries"],
["अपनी मशीन लिस्ट करें","List Your Machine"],["सभी नई लिस्टिंग पहले Super Admin Review में जाएँगी।","All new listings will first go through Super Admin review."],["Owner Dashboard","Owner Dashboard"],
["भाषा","Language"],["हिंदी","Hindi"],["English","English"],["My Work","My Work"],["My Account","My Account"],["Driver Portal","Driver Portal"],["Driver Workspace","Driver Workspace"],
["कार्य क्षेत्र उपलब्ध नहीं है","Workspace unavailable"],["आपके खाते के लिए सक्रिय संगठन सदस्यता नहीं मिली। Company Super Admin से संपर्क करें।","No active organization membership was found for your account. Please contact the Company Super Admin."],
["सभी नई लिस्टिंग पहले Super Admin Review में जाएँगी।","All new listings will first go through Super Admin review."],
["अभी कोई Work Post नहीं है।","There are no work posts yet."],
["मशीन Assign होने पर यहाँ दिखेगी।","It will appear here after a machine is assigned."]
];

function translateText(value: string) {
  let result = value;
  for (const [hi, en] of translations) {
    if (hi !== en && result.includes(hi)) result = result.split(hi).join(en);
  }
  return result;
}

export function GlobalLanguageRuntime() {
  useEffect(() => {
    const getLanguage = () =>
      document.cookie.split("; ").find((item) => item.startsWith("siteSevaLanguage="))?.split("=")[1] || "hi";

    const translateNode = (node: Text) => {
      const parent = node.parentElement;
      if (!parent || ["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"].includes(parent.tagName) ||
          parent.closest("input,textarea,select,[data-no-translate]")) return;
      const current = node.nodeValue || "";
      const next = translateText(current);
      if (next !== current) node.nodeValue = next;
    };

    const translateAttributes = (element: Element) => {
      if (!(element instanceof HTMLElement) || element.closest("[data-no-translate]")) return;
      for (const attribute of ["placeholder", "aria-label", "title"]) {
        const current = element.getAttribute(attribute);
        if (current) {
          const next = translateText(current);
          if (next !== current) element.setAttribute(attribute, next);
        }
      }
    };

    const translateSubtree = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) {
        translateNode(root as Text);
        return;
      }
      if (!(root instanceof Element)) return;
      translateAttributes(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) translateNode(walker.currentNode as Text);
      root.querySelectorAll<HTMLElement>("[placeholder],[aria-label],[title]").forEach(translateAttributes);
    };

    const english = getLanguage() === "en";
    document.documentElement.lang = english ? "en" : "hi";
    if (!english) return;

    // Translate the initial page once; later React updates are handled incrementally.
    translateSubtree(document.body);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData" && record.target.nodeType === Node.TEXT_NODE) {
          translateNode(record.target as Text);
        } else if (record.type === "attributes" && record.target instanceof Element) {
          translateAttributes(record.target);
        } else if (record.type === "childList") {
          record.addedNodes.forEach(translateSubtree);
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["placeholder", "aria-label", "title"],
    });
    return () => observer.disconnect();
  }, []);
  return null;
}
