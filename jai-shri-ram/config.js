// ─────────────────────────────────────────────────────────────
//  Everything you might want to change lives here.
//  URL overrides also work:  ?img=assets/other.jpg
// ─────────────────────────────────────────────────────────────
const q = new URLSearchParams(location.search);

export const CONFIG = {
  // The picture the words reveal. Any JPG/PNG; it fills the whole art area.
  image: q.get('img') || 'assets/hanuman.jpg',

  // The phrase written thousands of times, and its variants mixed into the text.
  phrase: 'जय श्री राम',
  variants: ['जय श्री राम', 'जय श्री राम!', 'जय श्री राम! 🙏'],
  heroText: 'जय श्री राम! 🙏',

  // 108 × 100 — a hundred rounds of the mala.
  words: 10800,

  handle: '@akshaytechlab',
  fileName: 'JAI_SHRI_RAM.txt',

  caption: {
    line1: 'POV: I wrote "जय श्री राम" 10,800 times…',
    line2: 'till every word became <em>Hanuman ji</em> 🙏',
  },
  introWhisper: 'हर शब्द, एक प्रार्थना',
  endTitle: 'जय श्री राम! 🙏',
  endLine: 'send this to someone who needs His blessing today',

  // Where the camera starts (the first big word) and the tour stops.
  // x, y are 0..1 across the image (0,0 = top-left). zoom is relative to the full view.
  intro: { x: 0.49, y: 0.68 },
  chapters: [
    { label: 'मुख', x: 0.5, y: 0.35, zoom: 3.4 },
    { label: 'गदा', x: 0.68, y: 0.28, zoom: 3.4 },
    { label: 'हृदय', x: 0.49, y: 0.68, zoom: 3.0 },
  ],

  font: '"Noto Serif Devanagari", "Kohinoor Devanagari", "Nirmala UI", "Mangal", serif',
};
