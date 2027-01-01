'use strict';
{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hussel = n => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const husselNiet = n => { let a; do a = hussel(n); while (n > 1 && a.every((x, i) => x === i)); return a; };
const DAG = 864e5, SLEUTEL = 'gouden-ganzenveer-v1';
const STAPPEN = ['Start', 'Woorden', 'Lezen', 'Vragen', 'Schema', 'Schrijven'];
const ALLE_WOORDEN = HOOFDSTUKKEN.flatMap(h => h.woorden);

/* ---------- opslag ---------- */
const leeg = () => ({ v: 1, ts: 0, veren: 0, ch: {}, woorden: {}, proef: [], typ: {}, aan: {}, ses: null });
let S = leeg(), wolk = null, wolkKlaar = false, timer = 0, bezig = false, opnieuw = false;
try { const r = JSON.parse(localStorage.getItem(SLEUTEL)); if (r && r.v === 1) S = { ...leeg(), ...r }; } catch {}
function bewaar() {
  S.ts = Date.now();
  try { localStorage.setItem(SLEUTEL, JSON.stringify(S)); } catch {}
  clearTimeout(timer); timer = setTimeout(naarWolk, 900);
}
async function naarWolk() {
  if (!wolk || !wolkKlaar) return;
  if (bezig) { opnieuw = true; return; }
  bezig = true;
  try { await wolk.set({ json: JSON.stringify(S), ts: S.ts }); } catch {}
  bezig = false;
  if (opnieuw) { opnieuw = false; naarWolk(); }
}
// Twee apparaten samenvoegen: de nieuwste is de basis, maar verdiende voortgang gaat nooit verloren.
function samen(a, b) {
  const [n, o] = a.ts >= b.ts ? [a, b] : [b, a];
  if (n.wisTs && o.ts <= n.wisTs) return n; // bewust gewist
  const r = { ...n, veren: Math.max(n.veren, o.veren), ch: { ...o.ch, ...n.ch }, woorden: { ...o.woorden, ...n.woorden }, typ: { ...o.typ, ...n.typ }, park: { ...o.park, ...n.park }, aan: Object.keys(n.aan).length ? n.aan : o.aan, ses: n.ses || o.ses, proef: n.proef.length >= o.proef.length ? n.proef : o.proef };
  for (const k in o.ch) if (n.ch[k] && o.ch[k].best > n.ch[k].best) r.ch[k] = { ...n.ch[k], best: o.ch[k].best };
  for (const k in o.typ) if (n.typ[k] && o.typ[k][1] > n.typ[k][1]) r.typ[k] = o.typ[k];
  return r;
}
// Op claude.ai staat de voortgang ook in een privé-opslag per persoon; elders alleen in deze browser.
async function startWolk() {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const doc = db.doc('data/users/' + id + '/voortgang');
    const snap = await doc.get();
    if (!snap.exists && snap.metadata?.fromCache) return;
    wolk = doc;
    if (snap.exists) {
      const d = snap.data();
      const r = JSON.parse(d.json), oud = S.ts;
      if (r.v === 1) { S = samen(S, { ...leeg(), ...r }); try { localStorage.setItem(SLEUTEL, JSON.stringify(S)); } catch {} if (d.ts > oud || scherm.n === 'kaart') teken(); }
    }
    wolkKlaar = true;
    if (S.ts) naarWolk();
  } catch {}
}

/* ---------- voorlezen met de stem van het apparaat ---------- */
const stem = () => { try { return speechSynthesis.getVoices().find(v => /^nl/i.test(v.lang)); } catch { return null; } };
function zeg(t) {
  try { const v = stem(); if (!v) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.voice = v; u.lang = v.lang; u.rate = .85; speechSynthesis.speak(u); } catch {}
}
const stil = () => { try { speechSynthesis.cancel(); } catch {} };
try { speechSynthesis.addEventListener('voiceschanged', () => document.body.classList.toggle('stem', !!stem())); } catch {}
const luister = t => stem() ? `<button class="luister" data-a="zeg" data-t="${esc(t)}" aria-label="Luister naar ${esc(t)}">${SPEAKER}</button>` : '';

/* ---------- hulpjes ---------- */
let scherm = { n: 'kaart' };
const ga = (n, x = {}) => { stil(); scherm = { n, ...x }; teken(true); };
const H = id => HOOFDSTUKKEN.find(h => h.id === id);
const meld = t => { $('#meld').textContent = ''; setTimeout(() => $('#meld').textContent = t, 30); };
const pluim = html => `<div class="pluim">${gans(S.aan)}<div class="ballon">${html}</div></div>`;
const kaal = z => z.replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
const tel = (t, goed) => { const r = S.typ[t] ||= [0, 0]; r[1]++; if (goed) r[0]++; };
const geluk = ['Goed gelezen!', 'Ja, dat klopt!', 'Knap gevonden!', 'Precies!', 'Sterk bedacht!'];

function tekstHTML(T, { tik, hint, woorden = true, ses } = {}) {
  const zin = (z, a, i) => {
    let h = esc(z).replace(/\{([^|}]+)\|([^}]+)\}/g, (_, w, k) => woorden && !tik ? `<button class="mw" data-a="uitleg" data-w="${k}">${w}</button>` : w)
      .replace(/\[(\d)\]/g, '<span class="gat">$1</span>');
    // De sierletter is versiering; het hele woord blijft in de tekst staan, zodat het goed leesbaar is.
    const eerste = a === 0 && i === 0 && !T.gedicht ? `<span class="initiaal" aria-hidden="true">${esc(kaal(z)[0])}</span>` : '';
    const kl = ses?.zin?.[a + '-' + i];
    return eerste + `<span class="zin ${tik ? 'tik' : ''} ${kl || ''}" ${tik ? `data-a="zin" data-z="${a}-${i}" role="button" tabindex="0"` : ''}>${h}</span>`;
  };
  return `<article class="tekst ${T.gedicht ? 'gedicht' : ''}" id="tekst" tabindex="0" aria-label="Tekst: ${esc(T.titel)}"><h3>${esc(T.titel)}</h3><p class="soort">${esc(T.soort)}</p>` +
    T.tekst.map((al, a) => `${al.k ? `<h4>${esc(al.k)}</h4>` : ''}<p class="al ${hint === a ? 'hint' : ''}" data-al="${a}">${al.z.map((z, i) => zin(z, a, i)).join(' ')}</p>`).join('') + '</article>';
}

/* ---------- schermen ---------- */
const schermen = {
  kaart() {
    const klaar = HOOFDSTUKKEN.filter(h => S.ch[h.id]?.klaar).length;
    const volg = HOOFDSTUKKEN.find(h => !S.ch[h.id]?.klaar);
    const s = S.ses, sT = s && (s.k === 'ch' ? H(s.id).titel : s.k === 'proef' ? 'de Grote Leesproef' : 'de woordenkist');
    const due = woordenNu().length, nWoord = Object.keys(S.woorden).length;
    const knop = s ? `<button class="knop" data-a="verder">Ga verder met ${esc(sT)}</button>`
      : volg ? `<button class="knop" data-a="open" data-id="${volg.id}">${klaar ? 'Op naar: ' + esc(volg.plek.toLowerCase()) : 'Begin je reis'}</button>`
      : '<button class="knop" data-a="proef">Doe de Grote Leesproef</button>';
    return `<section class="held">${LAND}<div class="zeg"><h1>De Gouden Ganzenveer</h1>
<p>${klaar ? `Je hebt al ${klaar} van de ${HOOFDSTUKKEN.length} plekken bezocht. Pluim is trots op je!` : 'Reis met Pluim de gans naar de middeleeuwen. Lees goed, verdien veren en kleed Pluim aan.'}</p>${knop}</div>
<button class="gans" data-a="kleed" aria-label="Kleed Pluim aan">${gans(S.aan)}</button></section>
<section class="band kaart"><div class="binnen"><h2>Waar reis je naartoe?</h2><div class="plekken">${HOOFDSTUKKEN.map(h => {
      const k = S.ch[h.id]?.klaar;
      return `<button class="plek ${volg === h ? 'volgende' : ''}" data-a="open" data-id="${h.id}">${PLAATJE[h.id]}${k ? '<span class="lint klaar">Gelezen</span>' : volg === h ? '<span class="lint">Hierheen</span>' : ''}<span class="t"><b>${h.plek}</b><i>${esc(h.titel)}</i></span></button>`;
    }).join('')}</div></div></section>
<section class="band extra"><div class="binnen">
<div><h3>De woordenkist</h3><p>${!nWoord ? 'Hier bewaar je de woorden die je onderweg leert.' : due ? `Er ${due === 1 ? 'ligt 1 woord' : `liggen ${due} woorden`} klaar om te oefenen.` : 'Alle woorden zitten goed in je hoofd. Kom morgen terug.'}</p><button class="knop" data-a="kist" ${due ? '' : 'disabled'}>Open de kist</button></div>
<div><h3>De Grote Leesproef</h3><p>Vier teksten, twintig vragen. Net als op school: rustig aan, er is geen klok.</p><button class="knop" data-a="proef">${S.proef.length ? 'Doe de proef nog eens' : 'Start de proef'}</button></div>
<div><h3>De kleedkamer</h3><p>${(() => { const o = OUTFITS.find(o => o.prijs > S.veren); return o ? `Nog ${o.prijs - S.veren} ${o.prijs - S.veren === 1 ? 'veer' : 'veren'} tot: ${esc(o.naam.toLowerCase())}.` : 'Je hebt alles verdiend!'; })()}</p><button class="knop" data-a="kleed">Kleed Pluim aan</button></div>
</div></section><div class="voet"><button data-a="ouders">Voor ouders</button></div>`;
  },

  ch() {
    const s = S.ses, h = H(s.id);
    const kop = `<ol class="stappen" aria-label="Stappen">${STAPPEN.map((n, i) => `<li class="${i < s.stap ? 'ja' : i === s.stap ? 'nu' : ''}" ${i === s.stap ? 'aria-current="step"' : ''}>${n}</li>`).join('')}</ol>`;
    return `<section class="vel">${kop}${[start, woord, lees, vraag, schema, schrijf][s.stap](s, h)}</section>`;
  },

  klaar() {
    const h = H(scherm.id), nieuw = OUTFITS.filter(o => o.prijs <= S.veren && o.prijs > S.veren - scherm.plus);
    return `<section class="feest">${vallend()}<h2>Gelukt!</h2><div class="gans">${gans(S.aan)}</div>
<p class="plus">${scherm.plus ? `+${scherm.plus} ${scherm.plus === 1 ? 'veer' : 'veren'}` : 'Goed geoefend!'}</p>
<p>${scherm.plus ? 'Je las goed, zocht bewijs en schreef zelf.' : 'Je had hier al alle veren verdiend. Nog eens lezen maakt je sterker.'}</p>
${nieuw.length ? `<p><b>Nieuw in de kleedkamer: ${nieuw.map(o => esc(o.naam)).join(' en ')}!</b></p>` : ''}
<div class="praat"><b>Praat er thuis over</b><br>${esc(h.praat)}</div>
<div class="rij">${nieuw.length ? '<button class="knop" data-a="kleed">Naar de kleedkamer</button>' : ''}<button class="knop ${nieuw.length ? 'stil' : ''}" data-a="kaart">Naar de kaart</button></div></section>`;
  },

  kleed() {
    return `<section class="vel"><div class="kleed"><div class="gans">${gans(S.aan)}</div><div><h2>De kleedkamer</h2><p>Je hebt ${S.veren} ${S.veren === 1 ? 'veer' : 'veren'}. Je raakt ze nooit kwijt.</p><div class="spullen">${OUTFITS.map(o => {
      const mag = S.veren >= o.prijs, aan = S.aan[o.slot] === o.id;
      return `<button class="spul ${aan ? 'aan' : ''}" data-a="draag" data-id="${o.id}" ${mag ? `aria-pressed="${aan}"` : 'disabled'}><span>${esc(o.naam)}</span><small>${mag ? (aan ? 'Aan' : 'Trek aan') : `bij ${o.prijs} veren`}</small></button>`;
    }).join('')}</div></div></div></section>`;
  },

  kist() {
    const s = S.ses, w = ALLE_WOORDEN.find(x => x.w === s.lijst[s.i]);
    if (!w) return `<section class="feest">${vallend()}<h2>Kist dicht!</h2><div class="gans">${gans(S.aan)}</div><p class="plus">+${s.plus} ${s.plus === 1 ? 'veer' : 'veren'}</p><p>Je hebt ${s.lijst.length} ${s.lijst.length === 1 ? 'woord' : 'woorden'} geoefend.</p><div class="rij"><button class="knop" data-a="kistklaar">Naar de kaart</button></div></section>`;
    return `<section class="vel"><div class="smal"><div class="vraagkop"><span>De woordenkist</span><span>Woord ${s.i + 1} van ${s.lijst.length}</span></div>${woordVraag(w, s)}</div></section>`;
  },

  proefstart() {
    return `<section class="vel"><div class="smal"><h2>De Grote Leesproef</h2>${pluim('<p>Je leest vier teksten en maakt twintig vragen. Ik geef nu geen hints. Dat doen ze bij een toets ook niet.</p>')}
<ul><li><b>Er is geen klok.</b> Goed lezen is beter dan snel lezen.</li><li>Lees eerst de hele tekst, dan pas de vragen.</li><li>Kijk altijd terug in de tekst. Dat is niet valsspelen, dat is slim.</li><li>Streep antwoorden weg die zeker niet kloppen.</li><li>Moe? Stop maar even. De proef blijft bewaard.</li></ul>
<button class="knop" data-a="proefgo">Ik ben er klaar voor</button></div></section>`;
  },

  proef() {
    const s = S.ses, T = PROEF[s.ti], alle = PROEF.flatMap(t => t.vragen).length;
    if (!s.gelezen) return `<section class="vel"><div class="heel"><div class="smal"><div class="vraagkop"><span>Tekst ${s.ti + 1} van ${PROEF.length}</span></div><p>Lees eerst de hele tekst. Zie je een streepje met een cijfer? Daar is een woord weggelaten.</p></div>${tekstHTML(T, { woorden: false })}<div class="smal"><button class="knop" data-a="proeflees">Ik heb alles gelezen</button></div></div></section>`;
    const nr = PROEF.slice(0, s.ti).reduce((n, t) => n + t.vragen.length, 0) + s.qi, q = T.vragen[s.qi];
    const perm = s.perm[nr], laatst = nr === alle - 1;
    return `<section class="vel"><div class="lees">${tekstHTML(T, { woorden: false })}<div class="vraag"><div class="vraagkop"><span>Vraag ${nr + 1} van ${alle}</span></div><h2>${esc(q.v)}</h2><div class="keuzes">${perm.map((x, i) => `<button class="keuze ${s.ant[nr] === x ? 'kies' : ''}" data-a="proefkies" data-x="${x}" aria-pressed="${s.ant[nr] === x}"><span class="l">${'ABCD'[i]}</span><span>${esc(q.o[x])}</span></button>`).join('')}</div>
<div class="rij">${nr ? '<button class="knop stil" data-a="proefterug">Vorige</button>' : ''}<button class="knop" data-a="proefvolg" ${s.ant[nr] == null ? 'disabled' : ''}>${laatst ? 'Klaar' : 'Volgende'}</button></div></div></div></section>`;
  },

  uitslag() {
    const r = S.proef.at(-1), q = PROEF.flatMap(t => t.vragen.map(v => ({ ...v, T: t.titel })));
    const goed = r.ant.filter(x => x === 0).length;
    return `<section class="feest" style="min-height:0;padding-bottom:36px">${vallend()}<h2>Proef gedaan!</h2><div class="gans" style="width:170px">${gans(S.aan)}</div><p class="plus">${goed} van de ${q.length} goed</p><p>${scherm.plus ? `Je krijgt ${scherm.plus} ${scherm.plus === 1 ? 'veer' : 'veren'}. ` : ''}Het belangrijkste komt nu: kijk wat je ervan kunt leren.</p></section>
<section class="vel" style="min-height:0"><div class="smal"><h2>Kijk je vragen na</h2><p>Tik op een vraag voor de uitleg.</p><div class="uitslag">${q.map((v, i) => { const ok = r.ant[i] === 0; return `<details class="${ok ? 'goed' : ''}" ${ok ? '' : 'open'}><summary>${i + 1}. ${esc(v.v)} ${ok ? '(goed)' : '(nog eens kijken)'}</summary><p><b>${esc(v.T)}</b></p>${ok ? '' : `<p>Jij koos: ${esc(v.o[r.ant[i]])}</p>`}<p>Goed is: <b>${esc(v.o[0])}</b></p><p>${esc(v.u)}</p></details>`; }).join('')}</div><p></p><button class="knop" data-a="kaart">Naar de kaart</button></div></section>`;
  },

  ouders() {
    const rijen = Object.entries(TYPEN).map(([k, t]) => ({ k, ...t, r: S.typ[k] })), met = rijen.filter(x => x.r && x.r[1] >= 3).sort((a, b) => a.r[0] / a.r[1] - b.r[0] / b.r[1]);
    const zwak = met[0] && met[0].r[0] / met[0].r[1] < .8 ? met[0] : null, schr = HOOFDSTUKKEN.filter(h => S.ch[h.id]?.tekst);
    return `<section class="vel"><div class="ouders"><h2>Voor ouders</h2><p>Hier zie je hoe het gaat, hoe je kunt helpen en waarop de app is gebaseerd.</p>
<h3>Hoe gaat het per soort vraag?</h3><p>Alleen de eerste poging telt. Bij weinig vragen zegt dit nog niet veel.</p>
${rijen.map(x => `<div class="maat"><span>${x.ouder}</span><span class="s"><i style="width:${x.r ? Math.round(100 * x.r[0] / x.r[1]) : 0}%"></i></span><span>${x.r ? `${x.r[0]} van ${x.r[1]}` : 'nog niet'}</span></div>`).join('')}
${zwak ? `<div class="voorbeeld"><b>Hier kun je nu het best mee helpen: ${zwak.ouder.toLowerCase()}</b><p>${esc(zwak.tip)}</p></div>` : ''}
${S.proef.length ? `<p><b>Leesproef:</b> ${S.proef.map(p => `${new Date(p.t).toLocaleDateString('nl-NL')}: ${p.ant.filter(x => x === 0).length} van 20`).join(' · ')}. Dit is geen Cito-score en je kunt er geen niveau uit afleiden. Een tweede keer is door herkenning altijd makkelijker.</p>` : ''}
${schr.length ? `<h3>Dit schreef je kind</h3><p>De app controleert alleen hoofdletter en leesteken. De inhoud kun jij het best samen bespreken.</p>${schr.map(h => `<div class="stukje"><b>${esc(h.titel)}</b>${esc(S.ch[h.id].tekst)}</div>`).join('')}` : ''}
<h3>Zo haal je er het meeste uit</h3><ul><li><b>Kort en vaak.</b> Ons voorstel: drie keer per week één plek, ongeveer 20 minuten. Stoppen mag altijd; de app onthoudt waar je bent.</li><li><b>Laat hardop voorlezen</b> bij de stap Lezen. Rustig en nauwkeurig, niet zo snel mogelijk.</li><li><b>Praat erover.</b> Vraag steeds: "Waar staat dat?" Dit gesprek kan de app niet vervangen.</li><li><b>Doe de Leesproef pas na een paar plekken</b>, en het liefst één keer. Kijk samen de fouten na.</li><li><b>Blijf gewone boeken lezen</b> die je kind zelf leuk vindt.</li></ul>
<h3>Hoe sluit dit aan op school?</h3><p>De opbouw volgt wat openbaar bekend is over <b>Wetenswaardig</b>: eerst kennis en woorden, dan een rijke tekst, leesvragen, een schema en zelf schrijven. De teksten passen bij het thema vroege middeleeuwen. Ze zijn nieuw geschreven en niet overgenomen uit de methode of uit een toets.</p><p>De Leesproef volgt de streefverdeling van vraagsoorten uit Cito’s verantwoording van <b>Begrijpend lezen 3.0 voor groep 5</b>: 65% tekstvragen, 25% invulvragen en 10% voorspelvragen. Scholen gebruiken nu Leerling in beeld. Of daarin precies dezelfde verdeling geldt, is niet gecontroleerd. De proef is ook korter: 20 vragen in plaats van ongeveer 50.</p>
<h3>Waar wijkt de app af?</h3><div class="afwijk"><div><b>Alleen achter een scherm</b><br>Wetenswaardig gaat uit van samen lezen en praten met de leraar. De app geeft hints en gespreksvragen, maar een volwassene die meeleest is beter.</div><div><b>Losse toetsvragen oefenen</b><br>De Leesproef is bedoeld om te wennen aan de vorm. De methode zelf kiest voor kennis en woorden in plaats van toetsen oefenen. Daarom is het maar één proef.</div><div><b>Veren en kleren</b><br>Dit speldeel hoort niet bij de methode. Veren zijn er voor nadenken en opnieuw proberen, nooit voor snelheid.</div><div><b>Uitleg per vraagsoort</b><br>De app wijst op signaalwoorden en verwijswoorden, maar altijd binnen een tekst en niet als losse les.</div><div><b>Teksten zijn niet getest</b><br>Het niveau is ingeschat voor groep 5. De teksten zijn niet gemeten op AVI- of Cito-niveau en niet door de school beoordeeld. Vraag de leerkracht gerust om mee te kijken.</div></div>
<h3>Bronnen</h3><p>De bronnen zijn op 1 januari 2027 via een zoekmachine geraadpleegd; de volledige documenten waren tijdens het maken niet allemaal te openen. Controleer een bron dus voordat je erop vertrouwt. Alledaagse details in de teksten komen uit algemene kennis.</p><ul>${BRONNEN.map(([n, u, w]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(n)}</a><br>${esc(w)}</li>`).join('')}</ul>
<p>Het verhaal over Aleid en de teksten in de Leesproef over Noor, Sem en Yara zijn verzonnen.</p>
<h3>Gegevens</h3><p>Voortgang staat in deze browser. Open je de app via claude.ai, dan staat die ook in jouw eigen privé-opslag bij de app. Er is geen reclame en er zijn geen trackers.</p>
${scherm.wis ? '<p><b>Weet je het zeker? Alle veren en teksten verdwijnen.</b></p><div class="rij"><button class="knop" data-a="wisja">Ja, wis alles</button><button class="knop stil" data-a="wisnee">Nee, bewaren</button></div>' : '<button class="knop stil" data-a="wis">Begin helemaal opnieuw</button>'}</div></section>`;
  },
};
const vallend = () => [...Array(12).keys()].map(i => `<span class="valveer" style="left:${(i * 37 + 5) % 97}%;animation-duration:${5 + i % 5}s;animation-delay:-${i * 1.3 % 6}s">${VEER}</span>`).join('');

/* ---------- stappen in een hoofdstuk ---------- */
function start(s, h) {
  const o = h.vooraf, k = s.vooraf;
  return `<div class="smal"><h2>${esc(h.titel)}</h2>${pluim(`<p>${esc(h.doel)}</p>`)}<h3>${esc(o.v)}</h3><div class="keuzes">${o.o.map((x, i) => `<button class="keuze ${k === i ? 'kies' : ''}" data-a="vooraf" data-x="${i}" aria-pressed="${k === i}">${esc(x)}</button>`).join('')}</div>
${k != null ? '<p>Goed om over na te denken! In de tekst ontdek je of het klopt.</p>' : '<p>Dit is geen toets. Kies wat jij denkt.</p>'}<button class="knop" data-a="stap" ${k == null ? 'disabled' : ''}>Naar de woorden</button></div>`;
}
function woord(s, h) {
  if (s.wi < 0) return `<div class="smal"><h2>Eerst vier woorden</h2><p>Als je deze woorden kent, wordt de tekst veel makkelijker.</p><div class="woorden">${h.woorden.map(w => `<div class="woord"><h3>${esc(w.w)}${luister(w.w)}</h3><p>${esc(w.b)}</p></div>`).join('')}</div><button class="knop" data-a="woordgo">Ik ken ze. Test me!</button></div>`;
  return `<div class="smal"><div class="vraagkop"><span>Welk woord past?</span><span>${s.wi + 1} van ${h.woorden.length}</span></div>${woordVraag(h.woorden[s.wp[s.wi]], s, h.woorden)}</div>`;
}
function woordVraag(w, s, uit) {
  const opt = s.opt.map(x => ALLE_WOORDEN.find(y => y.w === x)), af = s.goed;
  return `<h2>${esc(w.z).replace('___', af ? `<u>${esc(w.w)}</u>` : '<span class="gat">?</span>')}</h2><div class="keuzes">${opt.map(o => `<button class="keuze ${af && o === w ? 'goed' : s.fout.includes(o.w) ? 'fout' : ''}" data-a="woordkies" data-w="${esc(o.w)}" ${af || s.fout.includes(o.w) ? 'disabled' : ''}>${esc(o.w)}</button>`).join('')}</div>` +
    (af ? `<div class="terugkoppel"><b>Ja, ${esc(w.w)}!</b><p>Dat is ${esc(w.b)}.</p></div><button class="knop" data-a="woordvolg">Verder</button>` : s.fout.length ? `<div class="terugkoppel nog"><b>Nog niet</b><p>Zoek een woord dat dit betekent: ${esc(w.b)}.</p></div>` : '');
}
function lees(s, h) {
  return `<div class="heel"><div class="smal">${pluim(s.snel ? '<p><b>Hé, dat was snel!</b> Goed lezen is beter dan snel lezen. Lees de tekst nog eens rustig, het liefst hardop.</p>' : '<p>Lees de tekst rustig. Hardop voorlezen aan iemand is het allerbest. Tik op een woord met puntjes voor de uitleg.</p>')}</div>${tekstHTML(h)}<div class="smal"><div class="rij"><button class="knop" data-a="gelezen">Ik heb alles gelezen</button>${stem() ? '<button class="knop stil" data-a="voorlees">Lees een keer met de stem mee</button>' : ''}</div></div></div>`;
}
function vraag(s, h) {
  const q = h.vragen[s.qi], af = s.af, n = h.vragen.length;
  const hint = s.fout.length || af ? q.p : null;
  const na = s.qi === 0 && !s.fout.length && !af && s.vooraf != null ? `<p>Je dacht eerst: "${esc(h.vooraf.o[s.vooraf])}". Weet je het nu? ${esc(h.vooraf.na)}</p>` : '';
  return `<div class="lees">${tekstHTML(h, { tik: q.bewijs && !af, hint: q.bewijs && !s.fout.length && !af ? null : hint, ses: s })}<div class="vraag">${na}<div class="vraagkop"><span>${TYPEN[q.t].kind}</span><span>Vraag ${s.qi + 1} van ${n}</span></div><h2>${esc(q.v)}</h2>` +
    (af ? `<div class="terugkoppel"><b>${s.fout.length > 1 ? 'Zo zit het' : s.fout.length ? 'Goed teruggezocht!' : geluk[s.qi % geluk.length]}</b><p>${esc(q.u)}</p></div><button class="knop" data-a="vraagvolg">${s.qi + 1 < n ? 'Volgende vraag' : 'Naar het schema'}</button>`
      : s.fout.length ? `<div class="terugkoppel nog"><b>Bijna. Kijk nog eens!</b><p>${esc(q.h)}</p><p>Ik heb het stukje geel gemaakt.</p></div>` : '') +
        (q.bewijs ? (af ? '' : '<p>Tik in de tekst op de goede zin.</p>') : `<div class="keuzes">${s.perm.map((x, i) => `<button class="keuze ${af && x === 0 ? 'goed' : s.fout.includes(x) ? 'fout' : ''}" data-a="kies" data-x="${x}" ${af || s.fout.includes(x) ? 'disabled' : ''}><span class="l">${'ABCD'[i]}</span><span>${esc(q.o[x])}</span></button>`).join('')}</div>`) + '</div></div>';
}
function schema(s, h) {
  const d = h.schema, n = d.items.length;
  let w;
  if (d.soort === 'volgorde') {
    const vast = d.items.slice(0, s.gezet), rest = s.sp.filter(i => i >= s.gezet);
    w = `<div class="kaartjes">${vast.map((t, i) => `<div class="keuze goed"><span class="nr">${i + 1}</span>${esc(t)}</div>`).join('')}${rest.map(i => `<button class="keuze ${s.sf === i ? 'fout schud' : ''}" data-a="zet" data-x="${i}"><span class="nr">?</span>${esc(d.items[i])}</button>`).join('')}</div>`;
  } else {
    w = (s.gezet < n ? `<div class="grootkaart ${s.sf != null ? 'schud' : ''}">${esc(d.items[s.sp[s.gezet]][0])}</div><div class="binkies">${d.bakken.map((b, i) => `<button class="knop stil" data-a="bak" data-x="${i}">${esc(b)}</button>`).join('')}</div>` : '') +
      `<div class="bakken">${d.bakken.map((b, i) => `<div class="bak"><h3>${esc(b)}</h3>${s.sp.slice(0, s.gezet).filter(x => d.items[x][1] === i).map(x => `<p>${esc(d.items[x][0])}</p>`).join('')}</div>`).join('')}</div>`;
  }
  return `<div class="smal"><h2>${esc(d.v)}</h2>${w}${s.gezet >= n ? '<div class="terugkoppel"><b>Je schema klopt!</b><p>Zo zie je in één keer hoe de tekst in elkaar zit.</p></div><button class="knop" data-a="stap">Nu zelf schrijven</button>' : s.sf != null ? '<div class="terugkoppel nog"><b>Nog niet</b><p>Denk terug aan de tekst en probeer het nog eens.</p></div>' : ''}<details><summary>Bekijk de tekst nog eens</summary>${tekstHTML(h)}</details></div>`;
}
function schrijf(s, h) {
  const d = h.schrijf;
  return `<div class="smal"><h2>${esc(d.v)}</h2>${pluim(`<p>${esc(d.tip)} Je mag terugkijken in de tekst.</p>`)}<label for="schrijfveld"><b>Jouw tekst</b></label><textarea id="schrijfveld" maxlength="1500" spellcheck="false" ${s.na ? 'readonly' : ''}>${esc(s.tekst)}</textarea>
${s.melding ? `<div class="terugkoppel nog"><b>Kijk je zin nog eens na</b><p>${s.melding}</p></div>` : ''}
${s.na ? `<div class="voorbeeld"><b>Zo kan het ook:</b><p>${esc(d.voorbeeld)}</p></div><h3>Kijk jezelf na</h3>${d.check.map((c, i) => `<label class="check"><input type="checkbox" id="c${i}" data-c="${i}" ${s.vink[i] ? 'checked' : ''}><span>${esc(c)}</span></label>`).join('')}<div class="rij" style="margin-top:14px"><button class="knop" data-a="klaar">Klaar!</button><button class="knop stil" data-a="verbeter">Ik verbeter nog iets</button></div>` : '<p></p><button class="knop" data-a="schrijfna">Ik ben klaar met schrijven</button>'}<p></p><details><summary>Bekijk de tekst nog eens</summary>${tekstHTML(h)}</details></div>`;
}
// Kijkt alleen naar lengte, hoofdletters en leestekens; nooit naar de inhoud.
function keurZin(t, begin) {
  t = t.trim();
  if (t.length < begin.trim().length + 12 || t.split(/\s+/).length < 5) return 'Schrijf nog iets meer. Maak er een hele zin van.';
  const m = [];
  if (!/^["'“‘]?[A-ZÀ-Ý]/.test(t)) m.push('Begin je zin met een hoofdletter.');
  if (/[.!?]["'”’)]?\s+["'“‘]?[a-zà-ÿ]/.test(t.replace(/["”'’]\s+[a-zà-ÿ]/g, '" X').replace(/\.\.\./g, ''))) m.push('Na een punt begint een nieuwe zin met een hoofdletter.');
  if (!/[.!?…]["'”’)]*$/.test(t)) m.push('Zet een punt aan het eind van je zin.');
  return m.join(' ');
}

/* ---------- spelregels ---------- */
function nieuweVraag(s) { const q = H(s.id).vragen[s.qi]; s.fout = []; s.af = false; s.zin = {}; s.perm = q.o ? hussel(q.o.length) : null; }
function nieuwWoord(s, w, uit) {
  const pool = uit || [w, ...hussel(ALLE_WOORDEN.length).map(i => ALLE_WOORDEN[i]).filter(x => x !== w).slice(0, 2)];
  s.opt = hussel(pool.length).map(i => pool[i].w); s.fout = []; s.goed = false;
}
// Van plek wisselen: wat half af is, wordt geparkeerd en later weer opgepakt.
const naamVan = s => s.k === 'ch' ? 'ch-' + s.id : s.k;
function wissel(naam, maak) {
  S.park ||= {};
  if (S.ses) { if (naamVan(S.ses) === naam) return; if (S.ses.k !== 'kist') S.park[naamVan(S.ses)] = S.ses; }
  S.ses = S.park[naam] || maak(); delete S.park[naam];
}
const woordenNu = () => Object.entries(S.woorden).filter(([w, r]) => r.op <= Date.now() && ALLE_WOORDEN.some(x => x.w === w)).sort((a, b) => a[1].op - b[1].op).map(x => x[0]);
const WACHT = [1, 2, 4, 8, 16]; // dagen tussen herhalingen
const klaarVraag = (s, q) => { tel(q.t, !s.fout.length); s.af = true; s.plus += s.fout.length === 0 ? 2 : s.fout.length === 1 ? 1 : 0; meld('Uitleg: ' + q.u); };
const huidigWoord = s => s.k === 'kist' ? ALLE_WOORDEN.find(x => x.w === s.lijst[s.i]) : H(s.id).woorden[s.wp[s.wi]];

const doe = {
  kaart: () => ga('kaart'), ouders: () => ga('ouders'), kleed: () => ga('kleed'),
  zeg: e => zeg(e.dataset.t),
  wis: () => ga('ouders', { wis: 1 }), wisnee: () => ga('ouders'),
  wisja() { S = leeg(); S.wisTs = Date.now(); bewaar(); ga('kaart'); },
  verder() { const k = S.ses?.k; ga(k || 'kaart'); },
  open(e) {
    const id = e.dataset.id;
    wissel('ch-' + id, () => ({ k: 'ch', id, stap: 0, vooraf: null, plus: 0 }));
    bewaar(); ga('ch');
  },
  vooraf(e) { S.ses.vooraf = +e.dataset.x; bewaar(); teken(); },
  stap() {
    const s = S.ses, h = H(s.id); s.stap++;
    if (s.stap === 1) s.wi = -1;
    if (s.stap === 2) { s.leest = Date.now(); s.snel = 0; }
    if (s.stap === 3) { s.qi = 0; nieuweVraag(s); }
    if (s.stap === 4) { s.gezet = 0; s.sm = 0; s.sf = null; s.sp = husselNiet(h.schema.items.length); }
    if (s.stap === 5) { s.tekst = h.schrijf.start; s.na = false; s.melding = ''; s.vink = []; }
    bewaar(); ga('ch');
  },
  woordgo() { const s = S.ses, h = H(s.id); s.wi = 0; s.wp = hussel(h.woorden.length); nieuwWoord(s, h.woorden[s.wp[0]], h.woorden); bewaar(); ga('ch'); },
  woordkies(e) {
    const s = S.ses, w = huidigWoord(s), k = e.dataset.w;
    if (k !== w.w) { s.fout.push(k); meld('Nog niet. Zoek: ' + w.b); }
    else {
      s.goed = true; meld('Goed, ' + w.w);
      if (s.k === 'kist') { const r = S.woorden[w.w]; r.bak = s.fout.length ? 0 : Math.min(r.bak + 1, WACHT.length - 1); r.op = Date.now() + WACHT[r.bak] * DAG - DAG / 4; if (!s.fout.length) { s.plus++; S.veren++; } }
      else S.woorden[w.w] ||= { bak: 0, op: Date.now() + DAG * .75 };
    }
    bewaar(); teken();
  },
  woordvolg() {
    const s = S.ses;
    if (s.k === 'kist') { s.i++; const w = huidigWoord(s); if (w) nieuwWoord(s, w); bewaar(); return ga('kist'); }
    const h = H(s.id);
    if (++s.wi >= h.woorden.length) return doe.stap();
    nieuwWoord(s, h.woorden[s.wp[s.wi]], h.woorden); bewaar(); ga('ch');
  },
  uitleg(e) {
    const w = ALLE_WOORDEN.find(x => x.w === e.dataset.w), oud = e.nextElementSibling;
    if (oud?.classList.contains('uit')) return oud.remove();
    const n = document.createElement('span'); n.className = 'uit'; n.style.cssText = 'background:#ffc933;border-radius:8px;padding:2px 8px;margin:0 4px;font-size:.88em;box-decoration-break:clone;-webkit-box-decoration-break:clone'; n.textContent = w.b; e.after(n); meld(w.b);
  },
  voorlees() { const h = H(S.ses.id); zeg(h.titel + '. ' + h.tekst.map(a => (a.k ? a.k + '. ' : '') + a.z.map(kaal).join(' ')).join(' ')); },
  gelezen() {
    const s = S.ses, n = H(s.id).tekst.flatMap(a => a.z).join(' ').split(' ').length;
    if (!s.snel && Date.now() - s.leest < n / 220 * 6e4) { s.snel = 1; bewaar(); return ga('ch'); } // één vriendelijk zetje, geen blokkade
    doe.stap();
  },
  kies(e) {
    const s = S.ses, q = H(s.id).vragen[s.qi], x = +e.dataset.x;
    if (x === 0) klaarVraag(s, q); else { s.fout.push(x); if (s.fout.length >= 2) klaarVraag(s, q); else meld('Bijna. ' + q.h); }
    bewaar(); teken(); toonHint();
  },
  zin(e) {
    const s = S.ses, q = H(s.id).vragen[s.qi], [a, i] = e.dataset.z.split('-').map(Number), T = H(s.id).tekst;
    if (s.zin[e.dataset.z]) return;
    const ok = (a, i) => q.bewijs.some(b => kaal(T[a].z[i]).startsWith(b));
    if (ok(a, i)) { s.zin[e.dataset.z] = 'goed'; klaarVraag(s, q); }
    else {
      s.zin[e.dataset.z] = 'fout'; s.fout.push(e.dataset.z);
      if (s.fout.length >= 3) { T.forEach((al, a) => al.z.forEach((_, i) => { if (ok(a, i)) s.zin[a + '-' + i] = 'goed'; })); klaarVraag(s, q); } else meld('Nog niet. ' + q.h);
    }
    bewaar(); teken(); toonHint();
  },
  vraagvolg() { const s = S.ses; if (++s.qi >= H(s.id).vragen.length) return doe.stap(); nieuweVraag(s); bewaar(); ga('ch'); },
  zet(e) { const s = S.ses, x = +e.dataset.x; if (x === s.gezet) { s.gezet++; s.sf = null; meld('Goed'); } else { s.sf = x; s.sm++; meld('Nog niet'); } bewaar(); teken(); },
  bak(e) { const s = S.ses, d = H(s.id).schema; if (+e.dataset.x === d.items[s.sp[s.gezet]][1]) { s.gezet++; s.sf = null; meld('Goed'); } else { s.sf = 1; s.sm++; meld('Nog niet'); } bewaar(); teken(); },
  schrijfna() { const s = S.ses; s.melding = keurZin(s.tekst, H(s.id).schrijf.start); s.na = !s.melding; bewaar(); teken(); },
  verbeter() { S.ses.na = false; bewaar(); teken(); $('#schrijfveld').focus(); },
  klaar() {
    const s = S.ses, score = s.plus + (s.sm <= 1 ? 3 : s.sm <= 3 ? 2 : 1) + 3, c = S.ch[s.id] ||= { best: 0, keer: 0 };
    const plus = Math.max(0, score - c.best); // opnieuw spelen mag, maar levert alleen de verbetering op
    c.best = Math.max(c.best, score); c.keer++; c.klaar = true; c.tekst = s.tekst.trim(); S.veren += plus; S.ses = null; bewaar(); ga('klaar', { id: s.id, plus });
  },
  draag(e) { const o = OUTFITS.find(o => o.id === e.dataset.id); if (S.aan[o.slot] === o.id) delete S.aan[o.slot]; else S.aan[o.slot] = o.id; bewaar(); teken(); },
  kist() {
    if (S.ses?.k !== 'kist') { const lijst = woordenNu().slice(0, 8); if (!lijst.length) return; wissel('kist', () => ({ k: 'kist', lijst, i: 0, plus: 0 })); nieuwWoord(S.ses, huidigWoord(S.ses)); bewaar(); }
    ga('kist');
  },
  kistklaar() { S.ses = null; bewaar(); ga('kaart'); },
  proef() { if (S.ses?.k === 'proef' || S.park?.proef) { wissel('proef'); bewaar(); ga('proef'); } else ga('proefstart'); },
  proefgo() { wissel('proef', () => ({ k: 'proef', ti: 0, qi: 0, gelezen: false, ant: [], perm: PROEF.flatMap(t => t.vragen).map(q => hussel(q.o.length)) })); bewaar(); ga('proef'); },
  proeflees() { S.ses.gelezen = true; bewaar(); ga('proef'); },
  proefkies(e) { const s = S.ses; s.ant[nrVan(s)] = +e.dataset.x; bewaar(); teken(); },
  proefterug() { const s = S.ses; if (s.qi) s.qi--; else { s.ti--; s.qi = PROEF[s.ti].vragen.length - 1; s.gelezen = true; } bewaar(); ga('proef'); },
  proefvolg() {
    const s = S.ses, T = PROEF[s.ti];
    if (++s.qi >= T.vragen.length) {
      s.ti++; s.qi = 0; s.gelezen = s.ant[nrVan(s)] != null;
      if (s.ti >= PROEF.length) {
        const eerder = Math.max(0, ...S.proef.map(p => p.ant.filter(x => x === 0).length)), goed = s.ant.filter(x => x === 0).length, plus = Math.max(0, goed - eerder);
        if (!S.proef.length) PROEF.flatMap(t => t.vragen).forEach((q, i) => tel(q.t, s.ant[i] === 0)); // herhaling telt niet mee in het beeld per vraagsoort
        S.proef.push({ t: Date.now(), ant: s.ant }); S.veren += plus; S.ses = null; bewaar(); return ga('uitslag', { plus });
      }
    }
    bewaar(); ga('proef');
  },
};
const nrVan = s => PROEF.slice(0, s.ti).reduce((n, t) => n + t.vragen.length, 0) + s.qi;

/* ---------- tekenen ---------- */
function toonHint() {
  const a = document.querySelector('.lees .al.hint'), t = $('#tekst');
  if (a && t && t.scrollHeight > t.clientHeight) t.scrollTop = a.offsetTop - 40;
  const smal = matchMedia('(max-width:860px)').matches, doel = smal ? t : document.querySelector('.vraag .terugkoppel');
  doel?.scrollIntoView({ block: smal ? 'start' : 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
function teken(boven) {
  const sc = $('#tekst')?.scrollTop, f = document.activeElement?.dataset, sel = f?.a && `[data-a="${f.a}"]` + (f.x != null ? `[data-x="${f.x}"]` : '') + (f.id ? `[data-id="${f.id}"]` : '');
  if (['ch', 'kist', 'proef'].includes(scherm.n) && S.ses?.k !== scherm.n) scherm = { n: 'kaart' };
  $('#balk').innerHTML = (scherm.n === 'kaart' ? '<span class="titel">De Gouden Ganzenveer</span>' : '<button class="terug" data-a="kaart"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" stroke="#ffc933" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>Naar de kaart</button>') + `<span class="veren" aria-label="${S.veren} veren">${VEER}${S.veren}</span>`;
  $('#app').innerHTML = schermen[scherm.n]();
  if (boven) { scrollTo(0, 0); $('#app').focus({ preventScroll: true }); }
  else { if (sc && $('#tekst')) $('#tekst').scrollTop = sc; if (sel) document.querySelector(sel + ':not([disabled])')?.focus({ preventScroll: true }); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) doe[b.dataset.a]?.(b); });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.zin.tik')) { e.preventDefault(); doe.zin(e.target); } });
document.addEventListener('input', e => {
  const s = S.ses; if (!s) return;
  if (e.target.id === 'schrijfveld') { s.tekst = e.target.value; bewaar(); }
  if (e.target.dataset.c) { s.vink[e.target.dataset.c] = e.target.checked; bewaar(); }
});
addEventListener('pagehide', () => { stil(); naarWolk(); });
if (location.hostname === 'localhost') window.__test = { keurZin, get S() { return S; } };
teken();
startWolk();
}
