// C-108: what a password must have. The website shows these rules while the person types,
// and the backend checks them again.
export const PASSWORD_MIN = 8;

export type PasswordProblem = 'password_too_short' | 'password_needs_mix' | 'password_too_easy';

// The words people choose first, in Egypt and everywhere. Digits and signs around them do not help.
const EASY_WORDS = new Set(
  `password passwort passw pass parola secret admin administrator root user login welcome letmein master access hello
  iloveyou love qwerty qwertyuiop qwert asdfghjkl asdfgh asdf zxcvbnm zxcvbn zxcv azerty qazwsx qazwsxedc qweasd qweasdzxc
  monkey dragon football baseball sunshine princess shadow superman batman michael jordan charlie computer samsung iphone
  google facebook whatsapp internet test testing default changeme guest abc abcd abcde abcdef
  cosmo pharma pharmacy pharmacist saydalia saidalia saydaleya doctor medicine clinic store shop company wholesale warehouse
  egypt cairo alexandria giza masr misr ahly alahly zamalek
  ahmed ahmad mohamed mohammed muhammad mohammad mahmoud mostafa mustafa ali omar amr khaled ibrahim hassan hussein hossam
  youssef yousef yusuf karim kareem tarek tamer sayed elsayed abdallah abdullah abdelrahman abdo islam eslam ramy sherif
  walid waleed mina george peter fatma fatima mona sara sarah nour noor aya mariam maryam heba esraa dina yasmin salma menna
  allah habibi hamada
  باسورد باسوورد كلمة السر مرور سر احمد أحمد محمد محمود مصطفى علي عمر خالد حسن حسين ابراهيم إبراهيم يوسف فاطمة منى سارة
  مريم نور مصر القاهرة الاهلي الأهلي الزمالك صيدلية دكتور حبيبي الله مدير مخزن`.split(/\s+/),
);
// Walks over the keyboard with letters and digits mixed
const EASY_WHOLE = new Set(['1q2w3e4r', '1q2w3e4r5t', '1qaz2wsx', '1qaz2wsx3edc', 'q1w2e3r4', 'q1w2e3r4t5', 'a1b2c3d4', 'a1s2d3f4', 'zaq12wsx', 'zaq1xsw2', '123qweasd', '123qweasdzxc']);

const LOOKALIKES: Record<string, string> = { '@': 'a', '4': 'a', '0': 'o', '3': 'e', '1': 'i', '!': 'i', $: 's', '5': 's', '7': 't' };

// Letters only, after "P@ssw0rd" is read as "password"
const core = (text: string) =>
  text
    .replace(/^[^\p{L}@$]+|[^\p{L}]+$/gu, '')
    .replace(/[@$!013457]/g, (c) => LOOKALIKES[c]!)
    .replace(/[^\p{L}]/gu, '')
    .replace(/^(.+?)\1+$/u, '$1');

// Takes out 1234, 4321, aaaa, and abcd: four or more that follow each other
function withoutRuns(text: string): string {
  const c = [...text];
  let out = '';
  for (let i = 0; i < c.length; ) {
    let end = i + 1;
    const step = end < c.length ? c[end]!.codePointAt(0)! - c[i]!.codePointAt(0)! : 9;
    if (Math.abs(step) <= 1) while (end < c.length && c[end]!.codePointAt(0)! - c[end - 1]!.codePointAt(0)! === step) end++;
    if (end - i >= 4) i = end;
    else out += c[i++];
  }
  return out;
}

// own: words that belong to the person, such as the phone number and the wholesaler code.
// The website does not know all of them, so the backend can refuse a password that looked right on the page.
export function passwordProblem(password: string, own: string[] = []): PasswordProblem | null {
  if ([...password].length < PASSWORD_MIN) return 'password_too_short';
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) return 'password_needs_mix';

  const text = password.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).toLowerCase();
  const word = core(text);
  if (EASY_WORDS.has(word) || EASY_WHOLE.has(text)) return 'password_too_easy';
  if (new Set(text).size < 5 || withoutRuns(text).length < 5) return 'password_too_easy';
  for (const o of own) {
    const digits = o.replace(/\D/g, '');
    // 01012345678 and +201012345678 are the same number
    if (digits.length >= 10 && text.replace(/\D/g, '').includes(digits.slice(-10))) return 'password_too_easy';
    const ownWord = core(o.toLowerCase());
    if (ownWord.length >= 3 && word === ownWord) return 'password_too_easy';
  }
  return null;
}
