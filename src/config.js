// ─────────────────────────────────────────────────────────────
//  Swap the portrait and name here.
//
//  portrait: any image. A PNG with a transparent background gives
//            the best silhouette (alpha = where the particles go).
//            A plain JPG also works: it is masked with a soft oval.
//  name:     the text the particles spell under the portrait.
//
//  Both can also be overridden from the URL, e.g.
//    index.html?name=PRIYA&img=assets/priya.png
// ─────────────────────────────────────────────────────────────
const q = new URLSearchParams(location.search);

export const CONFIG = {
  portrait: q.get('img') || 'assets/portrait.png',
  name: (q.get('name') || 'AKSHAY').toUpperCase(),

  // Particle budget (portrait dots). Mobile gets fewer automatically.
  particlesDesktop: 15000,
  particlesMobile: 8500,

  // Typeface used to "print" the name in particles.
  nameFont: '"Avenir Next", "Futura", "Helvetica Neue", "Segoe UI", Arial, sans-serif',
  nameWeight: 500,
  nameTracking: 0.42, // letter spacing, in em
};
