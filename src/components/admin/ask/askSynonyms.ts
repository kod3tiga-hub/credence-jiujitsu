/**
 * Ask's one synonym list: Guides stay English, questions may be
 * Indonesian. Each key is an Indonesian word or phrase (lower-case, its root form) and maps to the
 * English words a Guide uses for it; a Guide matches the key when it contains any of them. Every
 * English word here must appear in some Guide, so a synonym never points at
 * nothing. Add a word here, never in a page's help text.
 *
 * Matching is by substring, so an English word that sits inside another ("paid" in "unpaid") is
 * written with a leading space (" paid").
 */
export const ASK_SYNONYMS: Record<string, string[]> = {
  // Attendance and bookings
  absen: ["attend", "check in", "check-in", "absent"],
  absensi: ["attend", "check in", "check-in"],
  hadir: ["attend", "check in", "check-in"],
  datang: ["attend", "check in", "check-in"],
  "cek in": ["check in", "check-in"],
  "check in": ["check in", "check-in"],
  booking: ["book"],
  pesan: ["book", "message"],
  pesanan: ["order"],
  batal: ["cancel"],
  tandai: ["mark"],
  // Payments and packages
  bayar: ["pay"],
  pembayaran: ["pay"],
  nunggak: ["unpaid"],
  tunggakan: ["unpaid"],
  lunas: [" paid"],
  tagihan: ["invoice"],
  bukti: ["proof"],
  verifikasi: ["verif"],
  konfirmasi: ["verif", "confirm", "approve"],
  terima: ["approve", "accept", "verif"],
  tunai: ["cash"],
  perpanjang: ["renew", "extend"],
  paket: ["package", "plan", "membership"],
  harga: ["price"],
  diskon: ["sale"],
  // People
  anggota: ["member"],
  pelatih: ["coach"],
  anak: ["child", "kid"],
  ortu: ["guardian", "parent"],
  "orang tua": ["guardian", "parent"],
  wali: ["guardian"],
  keluarga: ["family"],
  sabuk: ["belt"],
  naik: ["promot"],
  // Schedule and classes
  jadwal: ["schedule"],
  kelas: ["class"],
  sesi: ["session"],
  libur: ["cancel", "holiday"],
  // Doing things
  hapus: ["delete", "remove"],
  tambah: ["add", "new"],
  buat: ["create", "add", "new"],
  ubah: ["edit", "change"],
  ganti: ["change", "replace"],
  cari: ["search", "find"],
  cek: ["check"],
  kirim: ["send"],
  unduh: ["download", "export"],
  daftar: ["register", "sign up", "list"],
  pendaftaran: ["register", "registration", "sign-up"],
  baru: ["new"],
  // Pages and things
  laporan: ["report"],
  notifikasi: ["notif"],
  pengumuman: ["announcement"],
  foto: ["photo"],
  pengaturan: ["setting"],
  "kata sandi": ["password"],
  sandi: ["password"],
};

/**
 * A word read differently after "not" (`gak`, `belum`, `tidak` …): "belum bayar" is unpaid and
 * "gak hadir" absent, never "paid" or "attended". A negation before any other word is dropped.
 */
const NEGATED: Record<string, string[]> = {
  bayar: ["unpaid"],
  lunas: ["unpaid"],
  hadir: ["absent", "no-show"],
  datang: ["absent", "no-show"],
};
const NEGATIONS = new Set(["tidak", "tak", "gak", "ga", "nggak", "enggak", "belum", "blm"]);

/**
 * Words that carry no subject, so a question may be typed as a sentence ("gimana cara hapus
 * jadwal ya?"). English ones are here too: "how do I add a coach" is "add coach". Question words
 * (siapa, kapan, berapa) are here until Quick answers read them.
 */
export const ASK_FILLER_WORDS = new Set([
  // Indonesian
  "cara", "caranya", "gimana", "gmn", "bagaimana", "bgmn", "mau", "ingin", "pengen", "pingin", "bisa", "tolong",
  "yang", "yg", "di", "ke", "dari", "dan", "atau", "saya", "aku", "sy", "kita", "kami", "untuk", "utk", "apa",
  "apakah", "dong", "ya", "kah", "sih", "deh", "aja", "saja", "mana", "dimana", "ini", "itu", "nya", "si",
  "harus", "perlu", "agar", "supaya", "biar", "siapa", "kapan", "berapa", "lihat", "liat", "sudah", "udah",
  "sdh", "semua", ...NEGATIONS,
  // English
  "how", "do", "does", "i", "a", "an", "the", "to", "can", "what", "where", "is", "my", "we", "please",
]);

/**
 * Indonesian affixes, tried only to reach a key of ASK_SYNONYMS ("menghapus" → "hapus"). A
 * nasal prefix swallows the root's first letter ("menambah" → "tambah", "pemesanan" → "pesan"),
 * so each prefix also lists the letters it may have taken.
 */
const PREFIXES: [string, string[]][] = [
  ["memper", [""]],
  ["menge", [""]],
  ["meng", ["", "k"]],
  ["meny", ["s"]],
  ["mem", ["", "p"]],
  ["men", ["", "t"]],
  ["me", [""]],
  ["peng", ["", "k"]],
  ["peny", ["s"]],
  ["pem", ["", "p"]],
  ["pen", ["", "t"]],
  ["pe", [""]],
  ["di", [""]],
  ["ter", [""]],
  ["ber", [""]],
  // Spoken: "ngirim", "nambah".
  ["ng", ["", "k"]],
  ["n", ["t"]],
];
const SUFFIXES = ["nya", "kan", "in", "an"];

/** The ASK_SYNONYMS key a typed word is a form of, or null. */
function rootOf(word: string): string | null {
  if (ASK_SYNONYMS[word]) return word;
  const bare = [word, ...SUFFIXES.filter((s) => word.endsWith(s)).map((s) => word.slice(0, -s.length))];
  for (const w of bare) {
    if (ASK_SYNONYMS[w]) return w;
    for (const [prefix, restored] of PREFIXES) {
      if (!w.startsWith(prefix)) continue;
      for (const letter of restored) {
        const root = letter + w.slice(prefix.length);
        if (ASK_SYNONYMS[root]) return root;
      }
    }
  }
  return null;
}

/**
 * The question read for matching. `groups`: a Guide answers it when, for every group, it contains
 * at least one word of that group - a known Indonesian word or phrase becomes its English words
 * (plus itself), filler words are dropped, any other word must appear as typed. `phrase`: the
 * typed words without the filler words at either end ("how do I add a coach" → "add a coach"),
 * for ranking a Guide whose question holds it.
 */
export function readQuestion(words: string[]): { groups: string[][]; phrase: string } {
  const groups: string[][] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = words[i + 1];
    if (next !== undefined && ASK_SYNONYMS[`${word} ${next}`]) {
      groups.push(ASK_SYNONYMS[`${word} ${next}`]);
      i++;
    } else if (next !== undefined && NEGATIONS.has(word) && NEGATED[rootOf(next) ?? ""]) {
      groups.push(NEGATED[rootOf(next)!]);
      i++;
    } else if (!ASK_FILLER_WORDS.has(word)) {
      const root = rootOf(word);
      groups.push(root ? [root, ...ASK_SYNONYMS[root]] : [word]);
    }
  }
  const kept = words.map((w) => !ASK_FILLER_WORDS.has(w));
  const phrase = words.slice(kept.indexOf(true), kept.lastIndexOf(true) + 1).join(" ");
  return { groups, phrase };
}
