import "server-only";
import { generateText } from "ai";

/**
 * Hebrew first name for addressing a buyer (welcome email, Zapier/WhatsApp forward).
 * Apple Pay and other wallets often deliver the cardholder name in English ("Gal Oren"); we always greet in Hebrew.
 *
 * Order: first token → already Hebrew? unchanged → built-in dictionary → LLM (Vercel AI Gateway, 3s) →
 * rule-based transliteration → original first name. Never throws.
 * Not for legal documents: Morning invoices keep the buyer's original full name.
 */

/** Common Israeli first names (Latin spelling → Hebrew). Keys are lowercase, without apostrophes. */
export const HEBREW_NAMES: Readonly<Record<string, string>> = {
  // ── male (and unisex) ──
  aaron: "אהרון", aharon: "אהרון", adam: "אדם", akiva: "עקיבא", alex: "אלכס", almog: "אלמוג", alon: "אלון",
  ami: "עמי", amichai: "עמיחי", amir: "אמיר", amit: "עמית", amnon: "אמנון", amos: "עמוס", ari: "ארי",
  arie: "אריה", arieh: "אריה", aryeh: "אריה", ariel: "אריאל", arik: "אריק", asaf: "אסף", assaf: "אסף",
  asher: "אשר", avi: "אבי", avihu: "אביהו", avishai: "אבישי", avishay: "אבישי", aviv: "אביב", avner: "אבנר",
  avraham: "אברהם", avrahan: "אברהם", barak: "ברק", ben: "בן", beni: "בני", benny: "בני", benjamin: "בנימין",
  binyamin: "בנימין", boaz: "בועז", chaim: "חיים", haim: "חיים", dan: "דן", dani: "דני", danny: "דני",
  daniel: "דניאל", david: "דוד", dov: "דב", dor: "דור", doron: "דורון", dudi: "דודי", ehud: "אהוד",
  eitan: "איתן", etan: "איתן", elad: "אלעד", elazar: "אלעזר", eli: "אלי", elior: "אליאור", eliran: "אלירן",
  elisha: "אלישע", eliyahu: "אליהו", elkana: "אלקנה", emanuel: "עמנואל", immanuel: "עמנואל", eran: "ערן",
  erez: "ארז", eviatar: "אביתר", evyatar: "אביתר", eyal: "אייל", gadi: "גדי", gal: "גל", gideon: "גדעון",
  gidi: "גידי", gil: "גיל", gilad: "גלעד", guy: "גיא", gai: "גיא", hagai: "חגי", haggai: "חגי", harel: "הראל",
  hillel: "הלל", hod: "הוד", idan: "עידן", ido: "עידו", ilai: "עילאי", ilan: "אילן", itai: "איתי", itay: "איתי",
  ittai: "איתי", itamar: "איתמר", jacob: "יעקב", yaakov: "יעקב", yakov: "יעקב", jonathan: "יונתן",
  yonatan: "יונתן", yehonatan: "יהונתן", joseph: "יוסף", josef: "יוסף", yosef: "יוסף", kfir: "כפיר",
  kobi: "קובי", koby: "קובי", lavi: "לביא", lior: "ליאור", liron: "לירון", maor: "מאור", matan: "מתן",
  meir: "מאיר", menachem: "מנחם", michael: "מיכאל", moshe: "משה", moti: "מוטי", motti: "מוטי", nadav: "נדב",
  naor: "נאור", natan: "נתן", nathan: "נתן", nati: "נתי", neria: "נריה", neriya: "נריה", nevo: "נבו",
  nimrod: "נמרוד", nir: "ניר", nitzan: "ניצן", noam: "נועם", oded: "עודד", ofek: "אופק", ofer: "עופר",
  ofir: "אופיר", ohad: "אוהד", omer: "עומר", omri: "עמרי", or: "אור", oren: "אורן", ori: "אורי", uri: "אורי",
  oz: "עוז", rafi: "רפי", raphael: "רפאל", refael: "רפאל", raviv: "רביב", raz: "רז", reuven: "ראובן",
  ruben: "ראובן", roi: "רועי", roy: "רועי", ron: "רון", ronen: "רונן", roni: "רוני", ronny: "רוני",
  rotem: "רותם", saar: "סער", sagi: "שגיא", sagiv: "שגיב", shachar: "שחר", shahar: "שחר", shai: "שי",
  shay: "שי", shalom: "שלום", shaul: "שאול", shimi: "שימי", shimon: "שמעון", shlomo: "שלמה", shmuel: "שמואל",
  shoham: "שוהם", stav: "סתיו", tal: "טל", tamir: "תמיר", tom: "תום", tomer: "תומר", tsahi: "צחי",
  tzachi: "צחי", tsvi: "צבי", tzvi: "צבי", tzur: "צור", uzi: "עוזי", yahav: "יהב", yair: "יאיר", yaniv: "יניב",
  yarden: "ירדן", yaron: "ירון", yedidya: "ידידיה", yehoshua: "יהושע", yehuda: "יהודה", yigal: "יגאל",
  yishai: "ישי", yoav: "יואב", yoel: "יואל", yogev: "יוגב", yoni: "יוני", yosi: "יוסי", yossi: "יוסי",
  yotam: "יותם", yuval: "יובל", zeev: "זאב", ziv: "זיו", zohar: "זוהר", zvika: "צביקה",
  // ── female ──
  abigail: "אביגיל", avigail: "אביגיל", adi: "עדי", adva: "אדווה", agam: "אגם", alma: "עלמה", amalia: "עמליה",
  anat: "ענת", ariela: "אריאלה", ariella: "אריאלה", avital: "אביטל", aviva: "אביבה", avivit: "אביבית",
  ayala: "איילה", ayelet: "איילת", batel: "בתאל", "bat-el": "בת-אל", batya: "בתיה", bracha: "ברכה",
  carmel: "כרמל", carmit: "כרמית", karmit: "כרמית", chana: "חנה", hana: "חנה", hannah: "חנה", chen: "חן",
  hen: "חן", dafna: "דפנה", daphna: "דפנה", dana: "דנה", daria: "דריה", deborah: "דבורה", devora: "דבורה",
  dvora: "דבורה", dina: "דינה", eden: "עדן", edna: "עדנה", efrat: "אפרת", einat: "עינת", einav: "עינב",
  ela: "אלה", ella: "אלה", ester: "אסתר", esther: "אסתר", eti: "אתי", etti: "אתי", gali: "גלי", galia: "גליה",
  galit: "גלית", gila: "גילה", hadar: "הדר", hadas: "הדס", hagit: "חגית", hila: "הילה", hilla: "הילה",
  hodaya: "הודיה", ilana: "אילנה", ilanit: "אילנית", inbal: "ענבל", inbar: "ענבר", irit: "אירית",
  iris: "איריס", jasmine: "יסמין", yasmin: "יסמין", judith: "יהודית", yehudit: "יהודית", karin: "קרין",
  keren: "קרן", keshet: "קשת", lea: "לאה", leah: "לאה", lia: "ליה", liya: "ליה", liat: "ליאת", liel: "ליאל",
  lihi: "ליהי", lilach: "לילך", limor: "לימור", liora: "ליאורה", liraz: "לירז", lital: "ליטל", maayan: "מעיין",
  mayan: "מעיין", mai: "מאי", may: "מאי", malka: "מלכה", margalit: "מרגלית", maya: "מאיה", maia: "מאיה",
  meirav: "מירב", merav: "מירב", meital: "מיטל", mia: "מיה", michal: "מיכל", mika: "מיקה", mira: "מירה",
  miri: "מירי", miriam: "מרים", mor: "מור", moran: "מורן", moria: "מוריה", moriah: "מוריה", naama: "נעמה",
  naomi: "נעמי", natali: "נטלי", natalie: "נטלי", nava: "נאוה", neta: "נטע", netta: "נטע", nili: "נילי",
  nirit: "נירית", noa: "נועה", nofar: "נופר", noga: "נוגה", noy: "נוי", nurit: "נורית", ofra: "עפרה",
  ofri: "עופרי", ora: "אורה", orit: "אורית", orli: "אורלי", orly: "אורלי", orna: "אורנה", ortal: "אורטל",
  osher: "אושר", oshrat: "אושרת", osnat: "אסנת", asnat: "אסנת", pnina: "פנינה", rachel: "רחל", rahel: "רחל",
  racheli: "רחלי", rachely: "רחלי", rakefet: "רקפת", ravit: "רוית", rebecca: "רבקה", rivka: "רבקה",
  reut: "רעות", rina: "רינה", rinat: "רינת", romi: "רומי", rona: "רונה", ronit: "רונית", rut: "רות",
  ruth: "רות", ruti: "רותי", ruthie: "רותי", sapir: "ספיר", sara: "שרה", sarah: "שרה", shani: "שני",
  shany: "שני", sharon: "שרון", shelly: "שלי", shelli: "שלי", shir: "שיר", shira: "שירה", shiran: "שירן",
  shirel: "שיראל", shiri: "שירי", shirli: "שירלי", shirley: "שירלי", shlomit: "שלומית", shoshana: "שושנה",
  sigal: "סיגל", sigalit: "סיגלית", sivan: "סיון", smadar: "סמדר", tali: "טלי", talia: "טליה", tamar: "תמר",
  tehila: "תהילה", tehilla: "תהילה", tova: "טובה", tsipi: "ציפי", tzipi: "ציפי", tslil: "צליל", tzlil: "צליל",
  vered: "ורד", yaara: "יערה", yael: "יעל", yafa: "יפה", yaffa: "יפה", yifat: "יפעת", yifaat: "יפעת",
  yona: "יונה", yonit: "יונית", zehava: "זהבה", ziva: "זיוה",
};

const HEBREW_LETTER = /[א-ת]/;
const VALID_HEBREW = /^(?=.*[א-ת])[א-ת׳-]{1,20}$/;

/** First whitespace-separated token, trimmed of surrounding punctuation. */
export function firstToken(fullName: string | null | undefined): string {
  const t = String(fullName ?? "").trim().split(/\s+/)[0] ?? "";
  return t.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
}

/** Normalizes apostrophes to geresh and checks 1–20 Hebrew letters (plus ׳ and -). Returns null when invalid. */
export function validHebrewName(v: string | null | undefined): string | null {
  const t = String(v ?? "")
    .trim()
    .replace(/^["'“”‘’«»]+|["'“”‘’«».,!]+$/g, "")
    .replace(/['’`]/g, "׳");
  return VALID_HEBREW.test(t) ? t : null;
}

const dictKey = (name: string) => name.toLowerCase().replace(/['’`׳]/g, "");

export function lookupHebrewName(name: string): string | null {
  return HEBREW_NAMES[dictKey(name)] ?? null;
}

// ── rule-based transliteration (last resort; approximate) ─────────────────────
const FINAL: Record<string, string> = { כ: "ך", מ: "ם", נ: "ן", פ: "ף", צ: "ץ" };
const DIGRAPHS: Array<[string, string]> = [
  ["tz", "צ"], ["ts", "צ"], ["sh", "ש"], ["ch", "ח"], ["kh", "ח"], ["th", "ת"], ["ph", "פ"], ["zh", "ז׳"],
];
const CONSONANT: Record<string, string> = {
  b: "ב", c: "ק", d: "ד", f: "פ", g: "ג", h: "ה", j: "ג׳", k: "ק", l: "ל", m: "מ", n: "נ", p: "פ", q: "ק",
  r: "ר", s: "ס", t: "ט", v: "ו", w: "ו", x: "קס", z: "ז",
};
const isVowel = (c: string | undefined) => !!c && "aeiou".includes(c);

function transliterateWord(w: string): string {
  let out = "";
  let i = 0;
  let prevVowel = false;
  while (i < w.length) {
    const c = w[i];
    const atStart = i === 0;
    const di = DIGRAPHS.find(([lat]) => w.startsWith(lat, i));
    if (di) {
      out += di[1];
      i += 2;
      prevVowel = false;
      continue;
    }
    if (c === w[i - 1] && !isVowel(c)) {
      i++; // collapse doubled consonants (tt → ט)
      continue;
    }
    if (c === "y") {
      out += "י";
      i++;
      prevVowel = false;
      continue;
    }
    if (isVowel(c)) {
      const last = i === w.length - 1;
      // Diphthongs/long vowels.
      const two = w.slice(i, i + 2);
      if (two === "ai" || two === "ay" || two === "ei" || two === "ey") {
        out += (atStart ? "א" : "") + "יי";
        if (i + 2 === w.length) out = out.replace(/יי$/, "י");
        i += 2;
        prevVowel = false;
        continue;
      }
      if (two === "oo" || two === "ou") {
        out += (atStart ? "א" : "") + "ו";
        i += 2;
        prevVowel = true;
        continue;
      }
      if (two === "ee" || two === "ie") {
        out += (atStart ? "א" : "") + "י";
        i += 2;
        prevVowel = true;
        continue;
      }
      const aleph = atStart || (prevVowel && !(last && w[i - 1] === "i")) ? "א" : ""; // final -ia → יה (Odelia)
      if (c === "i") out += aleph + "י";
      else if (c === "o" || c === "u") out += aleph + "ו";
      else if (last) out += aleph + "ה"; // final a/e
      else out += aleph; // medial a/e: unwritten
      prevVowel = true;
      i++;
      continue;
    }
    if (c === "c" && (w[i + 1] === "e" || w[i + 1] === "i")) out += "ס";
    else if (c === "v" && !atStart) out += "ב"; // Aviv, Tova, Lavan (initial V stays ו: Vered)
    else out += CONSONANT[c] ?? "";
    prevVowel = false;
    i++;
  }
  const last = out.slice(-1);
  return FINAL[last] ? out.slice(0, -1) + FINAL[last] : out;
}

/** Approximate Latin → Hebrew transliteration. Returns null when the input is not plain Latin letters. */
export function transliterateToHebrew(name: string): string | null {
  const n = name.toLowerCase();
  if (!/^[a-z]+(?:[-'][a-z]+)*$/.test(n)) return null;
  const out = n
    .replace(/'/g, "")
    .split("-")
    .map(transliterateWord)
    .join("-");
  return validHebrewName(out);
}

// ── LLM via Vercel AI Gateway ─────────────────────────────────────────────────
export type Transliterator = (firstName: string, signal: AbortSignal) => Promise<string>;

const TIMEOUT_MS = 3000;

/** Gateway auth: AI_GATEWAY_API_KEY, or Vercel OIDC (env var locally, request header on Vercel). */
function gatewayConfigured(): boolean {
  return !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
}

export const gatewayTransliterator: Transliterator = async (firstName, signal) => {
  const { text } = await generateText({
    model: process.env.HEBREW_NAME_MODEL || "openai/gpt-4o-mini",
    system: "You transliterate Israeli first names from Latin script to Hebrew script.",
    prompt: `Return only the Hebrew spelling of this Israeli first name, nothing else: ${firstName}`,
    temperature: 0,
    maxOutputTokens: 20,
    maxRetries: 0,
    timeout: TIMEOUT_MS,
    abortSignal: signal,
  });
  return text;
};

const llmCache = new Map<string, string>();

async function viaLlm(name: string, llm: Transliterator, timeoutMs: number): Promise<string | null> {
  const key = dictKey(name);
  const hit = llmCache.get(key);
  if (hit) return hit;
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      llm(name, ctrl.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          ctrl.abort();
          reject(new Error("timeout"));
        }, timeoutMs);
      }),
    ]);
    const he = validHebrewName(String(raw ?? "").split(/\r?\n/)[0]);
    if (he) {
      if (llmCache.size > 500) llmCache.clear();
      llmCache.set(key, he);
    }
    return he;
  } catch (e) {
    console.warn(`[hebrew-name] LLM transliteration failed: ${e instanceof Error ? e.name : "error"}`);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type HebrewNameOptions = {
  /** LLM transliterator; `null` disables the LLM step. Default: AI Gateway when credentials are available. */
  llm?: Transliterator | null;
  timeoutMs?: number;
};

/** The buyer's first name in Hebrew script, for greetings. Falls back to the original first name; never throws. */
export async function hebrewFirstName(fullName: string | null | undefined, opts: HebrewNameOptions = {}): Promise<string> {
  let first = "";
  try {
    first = firstToken(fullName);
    if (!first) return "";
    if (HEBREW_LETTER.test(first)) return first;
    if (!/^[A-Za-z'’-]+$/.test(first)) return first; // neither Hebrew nor Latin: leave as is
    const dict = lookupHebrewName(first);
    if (dict) return dict;
    const llm = opts.llm === undefined ? (gatewayConfigured() ? gatewayTransliterator : null) : opts.llm;
    if (llm) {
      const he = await viaLlm(first, llm, opts.timeoutMs ?? TIMEOUT_MS);
      if (he) return he;
    }
    return transliterateToHebrew(first.replace(/’/g, "'")) ?? first;
  } catch {
    return first;
  }
}
