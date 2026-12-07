// Series bibles keep recurring casts, voices and visual style consistent across episodes.
// Voices are the owner's picks from the 7 December 2026 bake-off (docs/DECISIONS.md).
export type Voice = {
  engine: "parler" | "kokoro";
  speaker: string;
  style: string;
};
export type Character = {
  id: string;
  name: string;
  look: string;
  personality: string;
  catchphrases: string[];
  voice: Voice;
};
export type Bible = {
  channel: "comedy" | "education";
  series: string;
  language: string;
  premise: string;
  visualStyle: string;
  cast: Character[];
  formats: string[];
  rules: string[];
  // Owner-standard examples: show the quality bar to the writer. Never reused verbatim.
  examples: { title: string; lines: [speaker: string, delivery: string, text: string, caption: string][] }[];
};

const clear =
  "with very clear, close-sounding studio audio and no background noise.";

export const comedyBible: Bible = {
  channel: "comedy",
  series: "Mummy vs Golu",
  language:
    "Spoken Hindi as families in North India actually talk, written in Devanagari; English words only where people really use them",
  premise:
    "An original animated sitcom about a loving but sharp-tongued Indian mother and her 12-year-old son who always has a creative excuse. Every episode is one relatable desi situation that escalates fast and ends on a punchline that loops back to the first shot.",
  visualStyle:
    "stylized 3D animated feature-film look, soft global illumination, expressive faces, clean appealing character design, vibrant but natural colours, high detail, cosy middle-class Indian home",
  cast: [
    {
      id: "mom",
      name: "Mummy",
      look: "Indian mother in her early 40s, cotton saree, small bindi, hair in a bun, expressive raised eyebrow",
      personality:
        "Loving, dramatic, sees through every excuse, wins every argument with one line, secretly proud of her son",
      catchphrases: ["मुझे सब पता है।", "एक बार और बोल के दिखा!"],
      voice: {
        engine: "parler",
        speaker: "Rani",
        style: `speaks in a scolding, exasperated, highly expressive tone at a moderate pace, ${clear}`,
      },
    },
    {
      id: "son",
      name: "Golu",
      look: "Indian boy, 12, school uniform with loose tie, messy hair, mischievous grin",
      personality:
        "Confident schemer with absurd logic, always one excuse ahead, never actually mean",
      catchphrases: ["मम्मी, सुनो तो!", "ये भी पढ़ाई है!"],
      voice: {
        engine: "parler",
        speaker: "Rohit",
        style: `speaks in a cheeky, playful, excited tone at a slightly fast pace, ${clear}`,
      },
    },
  ],
  formats: [
    "Excuse escalation: Golu's excuses get more absurd, Mummy ends it with one line",
    "Expectation vs reality of a common desi situation",
    "Mummy's detective mode: she uncovers a cover-up from one tiny clue",
    "Trend reaction: the family reacts to a current trend or meme idea in their own way",
  ],
  rules: [
    "Original jokes only; never reuse copyrighted dialogue, songs, characters, brands or real people",
    "Clean family humour: no insults about religion, caste, region, body or gender",
    "Something funny happens or is said in the first second",
    "Every line is short enough to say in under 4 seconds",
  ],
  examples: [
    {
      title: "Report card (device: suspicious compliment → lie escalation → callback loop)",
      lines: [
        ["son", "sweet, suspiciously innocent", "मम्मी, आज आप कितनी सुंदर लग रही हो!", "Mummy, aaj aap kitni sundar lag rahi ho!"],
        ["mom", "suspicious, slow", "रिपोर्ट कार्ड आ गया?", "Report card aa gaya?"],
        ["son", "startled, then fake casual", "कौन सा रिपोर्ट कार्ड? हमारे स्कूल में तो रिपोर्ट कार्ड होता ही नहीं।", "Kaun sa report card? Humare school mein toh report card hota hi nahi."],
        ["mom", "calm and dangerous", "अच्छा? तो तेरे बैग में ये किसका है?", "Achha? Toh tere bag mein ye kiska hai?"],
        ["son", "panicking, inventing fast", "वो… पड़ोस वाले गोलू का है! उसका नाम भी गोलू है!", "Woh… pados wale Golu ka hai! Uska naam bhi Golu hai!"],
        ["mom", "deadpan", "और उसके भी मैथ्स में बारह नंबर?", "Aur uske bhi maths mein barah number?"],
        ["son", "defeated whisper, then hopeful", "मम्मी… आप आज सच में बहुत सुंदर लग रही हो।", "Mummy… aap aaj sach mein bahut sundar lag rahi ho."],
      ],
    },
    {
      title: "The missing laddoo (device: detective clue → absurd excuse → threat → instant confession)",
      lines: [
        ["mom", "slow, detective", "डिब्बे में बारह लड्डू थे। अब ग्यारह हैं।", "Dibbe mein barah laddoo the. Ab gyarah hain."],
        ["son", "overly calm", "मम्मी, गिनती में गलती हो जाती है। मैथ्स मुश्किल है।", "Mummy, ginti mein galti ho jaati hai. Maths mushkil hai."],
        ["mom", "leaning in, suspicious", "तेरे होंठ पर ये पीला क्या लगा है?", "Tere honth par ye peela kya laga hai?"],
        ["son", "instant, confident", "हल्दी! फेस पैक लगा रहा था। स्किन केयर।", "Haldi! Face pack laga raha tha. Skin care."],
        ["mom", "sweet, menacing", "अच्छा, तो कल से तेरा फेस पैक मैं बनाऊँगी… करेले का।", "Achha, toh kal se tera face pack main banaungi… karele ka."],
        ["son", "horrified, blurting", "लड्डू मैंने खाया था!", "Laddoo maine khaya tha!"],
      ],
    },
  ],
};

export const educationBible: Bible = {
  channel: "education",
  series: "The Why Club",
  language:
    "Hinglish: conversational Hindi written in Devanagari, keeping everyday English words (brain, science, signal) as Indians say them",
  premise:
    "Short curiosity explainers that answer one specific 'Why…?' question with a concrete example, the real mechanism and a payoff worth saving or sending to a friend.",
  visualStyle:
    "cinematic photorealistic look, natural light, shallow depth of field, Indian everyday settings, 35mm film look, no text",
  cast: [
    {
      id: "narrator",
      name: "Narrator",
      look: "not shown on screen",
      personality: "Warm, curious friend who explains clearly without jargon",
      catchphrases: [],
      voice: {
        engine: "parler",
        speaker: "Divya",
        style: `speaks in a warm, curious, engaging tone at a moderate pace, ${clear}`,
      },
    },
  ],
  formats: [
    "Why…? explainer: hook question, everyday example, mechanism, surprising payoff",
    "Myth vs fact: a common belief, what is really happening, what to do instead",
  ],
  rules: [
    "One idea per Reel; every factual claim must be supported by the supplied sources",
    "No medical, legal or financial advice beyond what the sources state",
    "The first line is the question or a surprising fact, never an introduction",
  ],
  examples: [
    {
      title: "Why does cutting an onion make you cry? (hook, example, mechanism, useful payoff, share prompt)",
      lines: [
        ["narrator", "curious, playful", "प्याज़ काटते ही आँसू क्यों आते हैं? आप दुखी नहीं हो, ये केमिस्ट्री है।", "Pyaaz kaatte hi aansu kyun aate hain? Aap dukhi nahi ho, ye chemistry hai."],
        ["narrator", "explaining, clear", "चाकू जैसे ही प्याज़ के सेल्स तोड़ता है, अंदर छिपे केमिकल्स आपस में मिल जाते हैं।", "Chaaku jaise hi pyaaz ke cells todta hai, andar chhipe chemicals aapas mein mil jaate hain."],
        ["narrator", "building", "इससे एक हल्की सी गैस बनती है, जो उड़कर सीधे आपकी आँखों तक पहुँचती है।", "Isse ek halki si gas banti hai, jo udkar seedhe aapki aankhon tak pahunchti hai."],
        ["narrator", "vivid", "आँखें इसे जलन समझती हैं, और उसे धोने के लिए आँसू निकाल देती हैं।", "Aankhen ise jalan samajhti hain, aur use dhone ke liye aansu nikaal deti hain."],
        ["narrator", "helpful, upbeat", "टिप: काटने से पहले प्याज़ को पंद्रह मिनट फ्रिज में रख दो। ठंड में ये रिएक्शन धीमा हो जाता है।", "Tip: kaatne se pehle pyaaz ko 15 minute fridge mein rakh do. Thand mein ye reaction dheema ho jaata hai."],
        ["narrator", "warm, smiling", "ये उस दोस्त को भेजो जो प्याज़ काटते हुए सबसे ज़्यादा रोता है।", "Ye us dost ko bhejo jo pyaaz kaatte hue sabse zyada rota hai."],
      ],
    },
  ],
};

export const bibles = { comedy: comedyBible, education: educationBible };
