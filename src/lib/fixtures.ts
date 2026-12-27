import type { ActionPayload, LanguageOption } from "./types";

export const PRIMARY_LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "en-HI", label: "Hinglish", shortTag: "HI+EN" },
  { code: "hi-IN", label: "Hindi · HI", shortTag: "HI" },
  { code: "en-IN", label: "English", shortTag: "EN" },
  { code: "mr-IN", label: "Marathi · MR", shortTag: "MR" },
  { code: "ta-IN", label: "Tamil · TA", shortTag: "TA" },
];

export const EXTRA_LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "bn-IN", label: "Bengali · BN", shortTag: "BN" },
  { code: "te-IN", label: "Telugu · TE", shortTag: "TE" },
  { code: "gu-IN", label: "Gujarati · GU", shortTag: "GU" },
  { code: "kn-IN", label: "Kannada · KN", shortTag: "KN" },
  { code: "ml-IN", label: "Malayalam · ML", shortTag: "ML" },
  { code: "pa-IN", label: "Punjabi · PA", shortTag: "PA" },
  { code: "od-IN", label: "Odia · OD", shortTag: "OD" },
];

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  ...PRIMARY_LANGUAGE_OPTIONS,
  ...EXTRA_LANGUAGE_OPTIONS,
];

export const DEFAULT_KEYTERMS = [
  "assignment",
  "WhatsApp",
  "resume",
  "internship",
  "exam",
  "Engineering Graphics",
  "electricity bill",
  "landlord",
  "mentor",
];

export const DEMO_SAMPLES: ActionPayload[] = [
  {
    id: "exam-sheet",
    source: "sample",
    title: "Exam prep block",
    langTag: "Hinglish",
    input:
      "Yaar kal Engineering Graphics exam hai, drawing board set karke projection sheet revise karne ka bilkul mann nahi kar raha.",
    transcript:
      "Yaar kal Engineering Graphics exam hai, drawing board set karke projection sheet revise karne ka bilkul mann nahi kar raha.",
    keyterms: ["Engineering Graphics", "projection sheet", "exam tomorrow", "hi-IN + en-IN"],
    shouldDoNowPct: 86,
    blockerType: "overwhelm",
    prismRoutes: [
      { label: "Start 2-min step", pct: 78 },
      { label: "Draft study ping", pct: 15 },
      { label: "Schedule later", pct: 7 },
    ],
    frictionBefore: 8,
    frictionAfter: 2,
    prismSummary: "High dread, low setup cost once split into one border box.",
    routeBadge: "Quick Win",
    draftLabel: "Study-partner ping (WhatsApp draft)",
    translations: {
      "en-HI": {
        step: "Bas drawing board table par rakho aur 1 pencil + scale nikaalo. Poora sheet nahi, sirf border box draw karo.",
        why: "Zero-pressure setup breaks the starting freeze in under 2 minutes.",
        draft:
          "Bhai 10 min ke liye Orthographic Projections ke 2 solved problems compare karein? Main bas border box start kar raha hoon.",
        nudge:
          "Chalo, poora syllabus mat socho. Sirf pencil uthao aur pehli line kheench do, baaki apne aap flow hoga.",
      },
      "hi-IN": {
        step: "बस ड्राइंग बोर्ड मेज़ पर रखो और 1 पेंसिल व स्केल निकालो। पूरी शीट नहीं, केवल बॉर्डर बॉक्स बनाओ।",
        why: "छोटा पहला कदम शुरू करने की झिझक 2 मिनट में तोड़ देता है।",
        draft:
          "भाई 10 मिनट के लिए ऑर्थोग्राफिक प्रोजेक्शन के 2 सवाल मिला लें? मैं अभी सिर्फ़ बॉर्डर शुरू कर रहा हूँ।",
        nudge: "पूरा सिलेबस मत सोचो। बस पेंसिल उठाओ और पहली लाइन खींच दो।",
      },
      "en-IN": {
        step: "Put the drawing board on your desk and take out one pencil and scale. Draw only the outer border box.",
        why: "Lowering the start cost beats dread faster than forcing a full session.",
        draft:
          "Hey, quick 10-min check on 2 solved orthographic projection problems? I'm setting up my border box now.",
        nudge: "Skip the whole syllabus for now. Just place the board and draw the first border line.",
      },
      "mr-IN": {
        step: "फक्त ड्रॉइंग बोर्ड टेबलावर ठेवा आणि 1 पेन्सिल व स्केल काढा. पूर्ण शीट नको, फक्त बॉर्डर बॉक्स काढा.",
        why: "लहान सुरुवातीमुळे टाळाटाळ 2 मिनिटांत कमी होते.",
        draft:
          "अरे, 10 मिनिटं ऑर्थोग्राफिक प्रोजेक्शनचे 2 प्रॉब्लेम्स चेक करूया का? मी आत्ता बॉर्डर सुरू करतोय.",
        nudge: "पूर्ण अभ्यासक्रम विसरा. फक्त पहिली रेष ओढा आणि पुढे जा.",
      },
      "ta-IN": {
        step: "Drawing board-ai table-la vachittu oru pencil, scale edunga. Full sheet vendam, border box mattum podunga.",
        why: "2 nimishathula start panna resistance romba kammiyaagum.",
        draft:
          "Macha, 10 min orthographic projection 2 solved sums check pannalama? Naan ippo border start panren.",
        nudge: "Full syllabus yosikka vendam. Oru line podunga, flow automatic-aa varum.",
      },
    },
  },
  {
    id: "bill-reply",
    source: "sample",
    title: "Pending bill & reply",
    langTag: "Hinglish",
    input:
      "Electricity bill pay karna hai aur landlord ko reply dena hai ki rent Friday ko milega, dono soch kar stress ho raha hai.",
    transcript:
      "Electricity bill pay karna hai aur landlord ko reply dena hai ki rent Friday ko milega, dono soch kar stress ho raha hai.",
    keyterms: ["electricity bill", "landlord reply", "rent Friday", "hi-IN + en-IN"],
    shouldDoNowPct: 91,
    blockerType: "fear_or_social",
    prismRoutes: [
      { label: "Draft reply first", pct: 64 },
      { label: "Start 2-min step", pct: 29 },
      { label: "Schedule later", pct: 7 },
    ],
    frictionBefore: 7,
    frictionAfter: 1,
    prismSummary: "Message anxiety dominates; a polite ready draft clears it fast.",
    routeBadge: "Draft Reply",
    draftLabel: "WhatsApp reply to landlord (sample draft)",
    translations: {
      "en-HI": {
        step: "Pehle sirf ready WhatsApp reply copy karke bhejo. Bill payment app sirf open karo, baad mein 2-min step mein pay karo.",
        why: "Replying politely stops the mental loop before money tasks.",
        draft:
          "Namaste ji, bas update dena tha ki is mahine ka rent Friday tak transfer kar dunga. Confirmation bhej dunga. Thank you!",
        nudge: "Draft ready hai. Copy dabao, send karo, dimaag ka half load abhi khatam.",
      },
      "hi-IN": {
        step: "पहले तैयार WhatsApp संदेश कॉपी करके भेजें। बिजली बिल वाला ऐप सिर्फ़ खोलकर रखें।",
        why: "संदेश भेजने से मानसिक तनाव तुरंत कम होता है।",
        draft:
          "नमस्ते जी, बस जानकारी देनी थी कि इस महीने का किराया शुक्रवार तक ट्रांसफर कर दूँगा। धन्यवाद!",
        nudge: "संदेश तैयार है। कॉपी करें और भेज दें, आधा बोझ अभी हल्का हो जाएगा।",
      },
      "en-IN": {
        step: "Copy and send the landlord update first. Then just open your electricity bill screen.",
        why: "Closing an awkward reply immediately relieves background stress.",
        draft:
          "Hi, quick update: I will transfer this month's rent by Friday and share the confirmation right away. Thanks for your patience!",
        nudge: "The hard wording is already written. Hit copy, send it, and breathe.",
      },
      "mr-IN": {
        step: "आधी तयार WhatsApp मेसेज कॉपी करून पाठवा. त्यानंतर फक्त वीज बिल ॲप उघडा.",
        why: "अडलेला मेसेज पाठवल्यावर मनावरचा ताण लगेच कमी होतो.",
        draft:
          "नमस्कार, या महिन्याचे भाडे शुक्रवारपर्यंत ट्रान्सफर करेन आणि स्क्रीनशॉट पाठवेन. धन्यवाद!",
        nudge: "मेसेज तयार आहे. कॉपी करा आणि पाठवून मोकळे व्हा.",
      },
      "ta-IN": {
        step: "Modhalla ready WhatsApp reply copy panni anuppunga. Appuram bill app mattum open pannunga.",
        why: "Pending reply mudinja udane stress paadhi koraiyum.",
        draft:
          "Hi, oru chinna update: indha maasam rent Friday-kulla transfer panniduren. Confirmation share panren. Thanks!",
        nudge: "Message ready-aa irukku. Copy panni anuppi free aagunga.",
      },
    },
  },
  {
    id: "resume-mail",
    source: "sample",
    title: "Career follow-up",
    langTag: "Tanglish",
    input:
      "Bro resume update pannanum and mentor-ku follow-up mail anuppanum, romba lazy-aa irukku start panna.",
    transcript:
      "Bro resume update pannanum and mentor-ku follow-up mail anuppanum, romba lazy-aa irukku start panna.",
    keyterms: ["resume update", "mentor follow-up", "ta-IN + en-IN"],
    shouldDoNowPct: 82,
    blockerType: "distraction",
    prismRoutes: [
      { label: "Draft reply first", pct: 58 },
      { label: "Start 2-min step", pct: 34 },
      { label: "Schedule later", pct: 8 },
    ],
    frictionBefore: 9,
    frictionAfter: 2,
    prismSummary: "Two separate tasks bundled as one giant blocker.",
    routeBadge: "Split & Send",
    draftLabel: "Short mentor follow-up email (sample draft)",
    translations: {
      "en-HI": {
        step: "Abhi poora resume rewrite mat karo. Sirf 1 latest project bullet add karo, aur niche wala short email draft send karo.",
        why: "One bullet beats staring at a blank resume for an hour.",
        draft:
          "Hi [Mentor Name], hope your week is going well! Sharing a quick update on my latest project and would love 10 minutes for your feedback on my updated resume whenever convenient. Thanks!",
        nudge: "Perfection trap mein mat pado. Ek bullet add karo, mail bhejo, kaam chalu!",
      },
      "hi-IN": {
        step: "अभी पूरा रिज़्यूमे दोबारा मत लिखो। बस 1 नए प्रोजेक्ट की लाइन जोड़ो और यह छोटा ईमेल भेज दो।",
        why: "पूरी परफेक्शन से बेहतर है एक छोटी ठोस प्रगति।",
        draft:
          "नमस्ते [मेंटर का नाम], मैं अपने नए प्रोजेक्ट पर एक छोटा अपडेट साझा कर रहा हूँ। समय मिलने पर मेरे रिज़्यूमे पर आपके सुझाव बहुत मदद करेंगे। धन्यवाद!",
        nudge: "परफेक्शन के चक्कर में मत रुको। बस एक लाइन जोड़ो और आगे बढ़ो।",
      },
      "en-IN": {
        step: "Do not rewrite your entire resume. Add just 1 bullet for your latest project, then copy the follow-up mail.",
        why: "Unbundling two tasks turns vague dread into a 2-minute check.",
        draft:
          "Hi [Mentor Name], hope you are doing well! Sharing a quick update on my latest project. Whenever you have 10 minutes this week, I would really value your feedback on my resume. Thanks!",
        nudge: "One honest bullet and one short email beats waiting for a perfect Sunday.",
      },
      "mr-IN": {
        step: "पूर्ण रिझ्युमे आत्ता पुन्हा लिहू नका. फक्त 1 नवीन प्रोजेक्ट ओळ जोडा आणि हा छोटा ईमेल पाठवा.",
        why: "मोठ्या कामाचा ताण एका छोट्या ओळीने कमी होतो.",
        draft:
          "नमस्कार [मेंटॉरचे नाव], माझ्या नवीन प्रोजेक्टचे एक छोटे अपडेट पाठवत आहे. वेळ मिळाल्यावर रिझ्युमेवर तुमचे मत नक्की कळवा. धन्यवाद!",
        nudge: "परिपूर्णतेची वाट पाहू नका. एक ओळ जोडा आणि मेल पाठवा.",
      },
      "ta-IN": {
        step: "Full resume ippo rewrite panna vendam. Oru latest project bullet mattum add pannittu, indha short mail anuppunga.",
        why: "Rendu task-ai split pannina udane lazy feeling pogum.",
        draft:
          "Hi [Mentor Name], nalla irukeenga nu namburen! En latest project update share panren. Free-aa irukkum pothu resume-ku 10 min feedback kudunga. Thanks!",
        nudge: "Perfect-aa irukkanum nu wait panna vendam. Oru bullet pottu start pannunga.",
      },
    },
  },
];

function truncateAtWord(text: string, maxLen: number): string {
  const codePoints = Array.from(text);
  if (codePoints.length <= maxLen) return text;
  const sliced = codePoints.slice(0, maxLen).join("");
  const lastSpace = sliced.lastIndexOf(" ");
  const base = lastSpace > maxLen * 0.4 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trimEnd().replace(/[,.;:!?]+$/, "")}…`;
}

export function buildSampleCustomPayload(rawText: string): ActionPayload {
  const clean = rawText.trim();
  const short = truncateAtWord(clean, 72);
  const draftShort = truncateAtWord(clean, 90);
  return {
    id: "custom-sample",
    source: "sample",
    title: "Custom task (sample mode)",
    langTag: "Sample fallback",
    input: clean,
    transcript: clean,
    keyterms: ["custom input", "sample triage", "no live key"],
    shouldDoNowPct: 80,
    blockerType: "overwhelm",
    prismRoutes: [
      { label: "Start 2-min step", pct: 72 },
      { label: "Draft reply first", pct: 18 },
      { label: "Schedule later", pct: 10 },
    ],
    frictionBefore: 8,
    frictionAfter: 2,
    prismSummary: "No Sarvam key configured; using safe sample fallback template.",
    routeBadge: "Quick Win",
    draftLabel: "Accountability ping (sample template)",
    translations: {
      "en-HI": {
        step: `Poora task mat karo. Sirf 2 minute ke liye "${short}" ka sabse chhota first step kholo.`,
        why: "Add a SARVAM_API_KEY (env or Judge BYO Key) to run live sarvam-prism + sarvam-105b-conversations.",
        draft: `Hey, main abhi bas 2-min timer laga ke ye start kar raha hoon: "${draftShort}".`,
        nudge: "Shuru karna sabse mushkil hota hai. 2 minute do, phir decide karo rukna hai ya continue.",
      },
      "hi-IN": {
        step: `पूरा काम नहीं। बस 2 मिनट के लिए "${short}" का पहला छोटा कदम खोलो।`,
        why: "असली sarvam-prism और sarvam-105b-conversations चलाने के लिए SARVAM_API_KEY जोड़ें।",
        draft: `अरे, मैं अभी 2 मिनट का टाइमर लगाकर यह शुरू कर रहा हूँ: "${draftShort}"।`,
        nudge: "शुरुआत ही सबसे कठिन है। बस 2 मिनट देकर देखो।",
      },
      "en-IN": {
        step: `Skip the full task for now. Just open the smallest first piece of "${short}" for 2 minutes.`,
        why: "Add a SARVAM_API_KEY (env or Judge BYO Key) to run live sarvam-prism + sarvam-105b-conversations.",
        draft: `Quick check-in: starting a 2-min timer on "${draftShort}" right now.`,
        nudge: "Starting is the hardest part. Give it 2 honest minutes.",
      },
      "mr-IN": {
        step: `पूर्ण काम नको. "${short}" ची पहिली छोटी पायरी फक्त 2 मिनिटं उघडा.`,
        why: "लाइव्ह कॉलसाठी SARVAM_API_KEY जोडा.",
        draft: `मी आत्ता "${draftShort}" साठी 2 मिनिटांचा टायमर लावून सुरू करत आहे.`,
        nudge: "सुरुवात करणे सर्वात कठीण आहे. फक्त 2 मिनिटं द्या.",
      },
      "ta-IN": {
        step: `Full task vendam. "${short}" oda first chinna step-ai 2 nimisham open pannunga.`,
        why: "Live API call run panna SARVAM_API_KEY add pannunga.",
        draft: `Naan ippo "${draftShort}"-ku 2-min timer pottu start panren.`,
        nudge: "Start panrathu dhaan kashtam. 2 nimisham try pannunga.",
      },
    },
  };
}
