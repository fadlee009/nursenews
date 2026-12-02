(() => {
  "use strict";

  // ---------- ข้อมูลคำศัพท์ ----------
  const DECKS = window.TOEIC_DECKS;
  const WORDS = [];
  const BY_ID = {};
  for (const d of DECKS) {
    for (const [w, pos, th, ex, exTh] of d.words) {
      const item = { id: w, w, pos, th, ex, exTh, deck: d.id };
      WORDS.push(item);
      BY_ID[w] = item;
    }
  }
  const DECK_BY_ID = Object.fromEntries(DECKS.map(d => [d.id, d]));

  // ---------- เก็บข้อมูลในเครื่อง ----------
  const KEY = "toeic-vocab-v1";
  const defaults = () => ({
    progress: {},           // id -> {due, iv, ef, reps, lapses}
    days: {},               // "YYYY-MM-DD" -> จำนวนบัตรที่ทวน
    newToday: { date: "", n: 0 },
    settings: { newPerDay: 10, front: "en", deck: "all", autoSpeak: 1 }
  });
  let S = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      S = { ...S, ...saved, settings: { ...S.settings, ...(saved.settings || {}) } };
    }
  } catch (e) { /* ใช้ค่าเริ่มต้น */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };

  // ---------- วันที่ ----------
  const pad = n => String(n).padStart(2, "0");
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayNum = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  const today = () => dayNum();

  function newDoneToday() {
    return S.newToday.date === dateKey() ? S.newToday.n : 0;
  }
  function streak() {
    let n = 0;
    const d = new Date();
    if (!S.days[dateKey(d)]) d.setDate(d.getDate() - 1); // ยังไม่ทวนวันนี้ก็ยังนับต่อได้
    while (S.days[dateKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---------- ระบบทวนซ้ำ (SM-2 แบบย่อ) ----------
  const status = id => {
    const p = S.progress[id];
    if (!p) return "new";
    return p.iv >= 21 ? "known" : "learning";
  };
  function dueIds() {
    const t = today();
    return Object.entries(S.progress)
      .filter(([id, p]) => BY_ID[id] && p.due <= t)
      .sort((a, b) => a[1].due - b[1].due)
      .map(([id]) => id);
  }
  function newIds(limit) {
    if (limit <= 0) return [];
    const pool = WORDS.filter(x => !S.progress[x.id] && (S.settings.deck === "all" || x.deck === S.settings.deck));
    if (S.settings.deck === "all") {
      // สลับหมวดไปเรื่อยๆ ให้ได้คำหลากหลาย
      const byDeck = DECKS.map(d => pool.filter(x => x.deck === d.id));
      const out = [];
      let i = 0;
      while (out.length < limit && byDeck.some(a => a.length)) {
        const a = byDeck[i++ % byDeck.length];
        if (a.length) out.push(a.shift().id);
      }
      return out;
    }
    return pool.slice(0, limit).map(x => x.id);
  }
  function preview(id, grade) {
    const p = S.progress[id] || { iv: 0, ef: 2.5, reps: 0 };
    if (grade === 0) return 0;
    if (grade === 1) return p.reps === 0 ? 1 : Math.max(1, Math.round(p.iv * 1.2));
    if (grade === 2) return p.reps === 0 ? 1 : p.reps === 1 ? 3 : Math.max(p.iv + 1, Math.round(p.iv * p.ef));
    return p.reps === 0 ? 4 : Math.max(p.iv + 2, Math.round(p.iv * p.ef * 1.3));
  }
  function grade(id, g) {
    const p = S.progress[id] || { due: today(), iv: 0, ef: 2.5, reps: 0, lapses: 0 };
    const iv = preview(id, g);
    if (g === 0) { p.ef = Math.max(1.3, p.ef - 0.2); p.lapses++; p.iv = 0; p.reps = 0; p.due = today(); }
    else {
      if (g === 1) p.ef = Math.max(1.3, p.ef - 0.15);
      if (g === 3) p.ef = Math.min(3, p.ef + 0.15);
      p.iv = iv; p.reps++; p.due = today() + iv;
    }
    S.progress[id] = p;
  }
  const ivLabel = d => d === 0 ? "อีกรอบ" : d === 1 ? "1 วัน" : d < 30 ? `${d} วัน` : `${Math.round(d / 30)} เดือน`;

  // ---------- เสียงอ่าน ----------
  let voice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const vs = speechSynthesis.getVoices().filter(v => /^en[-_]/i.test(v.lang));
    voice = vs.find(v => /en[-_]US/i.test(v.lang) && /Samantha|Google|Natural|Aria|Jenny/i.test(v.name))
      || vs.find(v => /en[-_]US/i.test(v.lang)) || vs[0] || null;
  }
  if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function speak(text) {
    if (!("speechSynthesis" in window)) { toast("เครื่องนี้ไม่รองรับการอ่านออกเสียง"); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice ? voice.lang : "en-US";
    if (voice) u.voice = voice;
    u.rate = 0.9;
    speechSynthesis.speak(u);
  }
  const SPEAKER = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 10v4a1 1 0 0 0 1 1h3l4 4V5L7 9H4a1 1 0 0 0-1 1Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.47 4.47 0 0 0 2.5-4ZM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06A9 9 0 0 0 14 3.23Z"/></svg>';

  // ---------- เครื่องมือเล็กๆ ----------
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wordRe = w => new RegExp("\\b(" + w.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&") + ")\\b", "i");
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("is-on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("is-on"), 2200);
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-say]");
    if (b) { e.stopPropagation(); speak(b.dataset.say); }
  });

  // ---------- หน้า "วันนี้" ----------
  function renderHome() {
    const d = new Date();
    $("#today-label").textContent = d.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long" });
    const due = dueIds().length;
    const nw = newIds(S.settings.newPerDay - newDoneToday()).length;
    $("#due-total").textContent = due + nw;
    $("#due-detail").textContent = due + nw === 0
      ? "ครบแล้วสำหรับวันนี้ กลับมาใหม่พรุ่งนี้"
      : `ทบทวน ${due} คำ และคำใหม่ ${nw} คำ`;
    $("#start-review").disabled = due + nw === 0;
    $("#start-review").textContent = due + nw === 0 ? "วันนี้ครบแล้ว" : "เริ่มทบทวน";
    $("#streak").textContent = streak();

    const chips = [{ id: "all", name: "ทุกหมวด", emoji: "✨" }, ...DECKS];
    $("#deck-chips").innerHTML = chips.map(c =>
      `<button class="chip" role="radio" aria-checked="${S.settings.deck === c.id}" data-deck="${c.id}">${c.emoji} ${esc(c.name)}</button>`
    ).join("");

    let learning = 0, known = 0;
    for (const w of WORDS) { const s = status(w.id); if (s === "learning") learning++; if (s === "known") known++; }
    $("#totals").innerHTML = `
      <div class="total"><b>${learning + known}</b><span>เริ่มเรียนแล้ว</span></div>
      <div class="total"><b>${known}</b><span>จำได้แม่น</span></div>
      <div class="total"><b>${WORDS.length - learning - known}</b><span>ยังไม่เปิด</span></div>`;

    $("#deck-progress").innerHTML = DECKS.map(dk => {
      const started = dk.words.filter(w => S.progress[w[0]]).length;
      return `<li class="deck-row">
        <span class="deck-emoji" aria-hidden="true">${dk.emoji}</span>
        <span class="deck-name">${esc(dk.name)}</span>
        <span class="deck-num">${started}/${dk.words.length}</span>
        <span class="meter" aria-label="เรียนแล้ว ${started} จาก ${dk.words.length} คำ"><span style="width:${started / dk.words.length * 100}%"></span></span>
      </li>`;
    }).join("");
  }
  $("#deck-chips").addEventListener("click", e => {
    const b = e.target.closest("[data-deck]");
    if (!b) return;
    S.settings.deck = b.dataset.deck; save(); renderHome();
  });

  // ---------- การทบทวนบัตรคำ ----------
  let R = null; // {queue, total, done, isNew:Set}
  function startReview() {
    const due = dueIds();
    const nw = newIds(S.settings.newPerDay - newDoneToday());
    const queue = [...due, ...nw];
    if (!queue.length) return;
    // แทรกคำใหม่ระหว่างคำทบทวน
    const mixed = [];
    const a = [...due], b = [...nw];
    while (a.length || b.length) {
      if (a.length) mixed.push(a.shift());
      if (a.length) mixed.push(a.shift());
      if (b.length) mixed.push(b.shift());
    }
    R = { queue: mixed, total: mixed.length, done: 0, isNew: new Set(nw), first: new Set() };
    $("#review").hidden = false;
    document.body.style.overflow = "hidden";
    showCard();
  }
  function closeReview() {
    $("#review").hidden = true;
    document.body.style.overflow = "";
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    R = null; renderHome();
  }
  function showCard() {
    $("#review-bar").style.width = `${R.done / R.total * 100}%`;
    $("#review-count").textContent = `${R.done}/${R.total}`;
    if (!R.queue.length) return showDone();
    const w = BY_ID[R.queue[0]];
    const isNew = R.isNew.has(w.id) && !S.progress[w.id];
    const enFront = S.settings.front === "en";
    const exHtml = esc(w.ex).replace(wordRe(w.w), "<mark>$1</mark>");
    const front = enFront
      ? `<p class="word"><span class="hl">${esc(w.w)}</span></p>
         <span class="pos">${esc(w.pos)}</span>
         <button class="speak" data-say="${esc(w.w)}">${SPEAKER} ฟังเสียง</button>`
      : `<p class="word word-th"><span class="hl">${esc(w.th)}</span></p>
         <span class="pos">${esc(w.pos)}</span>`;
    const meaning = enFront
      ? `<p class="meaning">${esc(w.th)}</p>`
      : `<p class="meaning meaning-en">${esc(w.w)} <button class="speak speak-sm" data-say="${esc(w.w)}" aria-label="ฟังเสียง">${SPEAKER}</button></p>`;
    $("#review-body").innerHTML = `
      <article class="card" id="card">
        <span class="card-tag ${isNew ? "is-new" : ""}">${isNew ? "คำใหม่" : esc(DECK_BY_ID[w.deck].name)}</span>
        <div class="card-front">${front}</div>
        <div class="card-back">
          ${meaning}
          <div class="example">
            <p class="example-en" lang="en">${exHtml}</p>
            <button class="speak speak-sm" data-say="${esc(w.ex)}" aria-label="ฟังประโยค">${SPEAKER}</button>
            <p class="example-th">${esc(w.exTh)}</p>
          </div>
        </div>
      </article>
      <div class="actions" id="actions">
        <button class="btn btn-primary btn-block" id="reveal">ดูความหมาย</button>
      </div>`;
    $("#reveal").addEventListener("click", reveal);
    $("#card").addEventListener("click", e => { if (!e.target.closest("button")) reveal(); });
    if (enFront && S.settings.autoSpeak) speak(w.w);
  }
  function reveal() {
    const card = $("#card");
    if (!card || card.classList.contains("is-open")) return;
    card.classList.add("is-open");
    const id = R.queue[0];
    if (S.settings.front === "th" && S.settings.autoSpeak) speak(BY_ID[id].w);
    const labels = [["ไม่ได้", "--again"], ["ยาก", "--hard"], ["จำได้", "--good"], ["ง่ายมาก", "--easy"]];
    $("#actions").innerHTML = `<div class="rate">${labels.map(([t, c], g) =>
      `<button data-g="${g}" style="--c:var(${c})">${t}<small>${ivLabel(preview(id, g))}</small></button>`).join("")}</div>`;
    $("#actions").querySelectorAll("[data-g]").forEach(b => b.addEventListener("click", () => rate(+b.dataset.g)));
  }
  function rate(g) {
    const id = R.queue.shift();
    const wasNew = !S.progress[id];
    grade(id, g);
    if (wasNew) {
      const k = dateKey();
      S.newToday = { date: k, n: (S.newToday.date === k ? S.newToday.n : 0) + 1 };
    }
    const k = dateKey();
    S.days[k] = (S.days[k] || 0) + 1;
    save();
    if (g === 0) R.queue.splice(Math.min(3, R.queue.length), 0, id); // กลับมาอีกครั้งในอีกไม่กี่ใบ
    else R.done++;
    showCard();
  }
  function showDone() {
    $("#review-body").innerHTML = `
      <div class="done">
        <p class="done-big">${R.total}</p>
        <h2>ทบทวนครบแล้ว</h2>
        <p>ทำต่อเนื่องมา ${streak()} วัน ลองไปฝึกใช้คำเหล่านี้ในประโยคต่อได้เลย</p>
        <button class="btn btn-primary btn-block" id="go-sentence">ฝึกประโยค</button>
        <button class="btn btn-block" id="go-home" style="background:transparent;margin-top:8px">กลับหน้าแรก</button>
      </div>`;
    $("#go-home").addEventListener("click", closeReview);
    $("#go-sentence").addEventListener("click", () => { closeReview(); switchView("sentence"); });
  }
  $("#start-review").addEventListener("click", startReview);
  $("#close-review").addEventListener("click", closeReview);
  document.addEventListener("keydown", e => {
    if (!R || $("#review").hidden) return;
    if (e.key === "Escape") return closeReview();
    if (e.key === " " || e.key === "Enter") { if (!$("#card")?.classList.contains("is-open")) { e.preventDefault(); reveal(); } }
    if (["1", "2", "3", "4"].includes(e.key) && $("#card")?.classList.contains("is-open")) rate(+e.key - 1);
  });

  // ---------- ฝึกประโยค ----------
  let Q = null; // {items, i, score, answered}
  const QUIZ_LEN = 10;
  function quizIntro() {
    const learned = WORDS.filter(w => S.progress[w.id]).length;
    $("#quiz").innerHTML = `
      <div class="quiz-start">
        <p>อ่านประโยคแล้วเลือกคำที่เหมาะสมมาเติมในช่องว่าง ${QUIZ_LEN} ข้อ ตอบเสร็จกดฟังประโยคเพื่อฝึกออกเสียงตามได้</p>
        <p class="demo" lang="en">The <span class="blank">?</span> for the report is Friday.</p>
        <button class="btn btn-primary btn-block" data-src="learned" ${learned < 4 ? "disabled" : ""}>ฝึกจากคำที่เรียนแล้ว (${learned} คำ)</button>
        <button class="btn btn-ghost btn-block" data-src="deck" style="margin-top:10px">ฝึกจาก${S.settings.deck === "all" ? "ทุกหมวด" : "หมวด" + esc(DECK_BY_ID[S.settings.deck].name)}</button>
        ${learned < 4 ? '<p style="margin:12px 0 0;font-size:.88rem">ทบทวนบัตรคำให้ได้อย่างน้อย 4 คำ เพื่อฝึกจากคำของตัวเอง</p>' : ""}
      </div>`;
    $("#quiz").querySelectorAll("[data-src]").forEach(b => b.addEventListener("click", () => startQuiz(b.dataset.src)));
  }
  function startQuiz(src) {
    let pool = src === "learned"
      ? WORDS.filter(w => S.progress[w.id])
      : WORDS.filter(w => S.settings.deck === "all" || w.deck === S.settings.deck);
    // เน้นคำที่ใกล้ลืม
    pool = shuffle([...pool]).sort((a, b) => (S.progress[b.id]?.lapses || 0) - (S.progress[a.id]?.lapses || 0));
    const items = shuffle(pool.slice(0, Math.min(QUIZ_LEN, pool.length)));
    Q = { items, i: 0, score: 0, answered: false, hint: false };
    showQuestion();
  }
  function options(w) {
    const same = WORDS.filter(x => x.id !== w.id && x.pos === w.pos);
    const sameDeck = shuffle(same.filter(x => x.deck === w.deck)).slice(0, 2);
    const rest = shuffle(same.filter(x => !sameDeck.includes(x))).slice(0, 3 - sameDeck.length);
    return shuffle([w, ...sameDeck, ...rest]);
  }
  function showQuestion() {
    if (Q.i >= Q.items.length) return quizDone();
    const w = Q.items[Q.i];
    const opts = options(w);
    Q.answered = false;
    const q = esc(w.ex).replace(wordRe(w.w), '<span class="blank" id="blank">&nbsp;</span>');
    $("#quiz").innerHTML = `
      <div class="quiz-card">
        <div class="quiz-meta"><span>ข้อ <b>${Q.i + 1}</b> จาก ${Q.items.length}</span><span>ถูก <b>${Q.score}</b></span></div>
        <p class="quiz-q" lang="en">${q}</p>
        ${Q.hint ? `<p class="quiz-th">${esc(w.exTh)}</p>` : `<button class="hint-btn" id="hint">ดูคำแปลประโยค</button>`}
        <div class="options">${opts.map(o => `<button class="opt" data-id="${esc(o.id)}">${esc(o.w)}<small hidden>${esc(o.th)}</small></button>`).join("")}</div>
        <div class="quiz-foot" id="quiz-foot"></div>
      </div>`;
    $("#hint")?.addEventListener("click", () => { Q.hint = true; $("#hint").outerHTML = `<p class="quiz-th">${esc(w.exTh)}</p>`; });
    $("#quiz").querySelectorAll(".opt").forEach(b => b.addEventListener("click", () => answer(b, w)));
  }
  function answer(btn, w) {
    if (Q.answered) return;
    Q.answered = true;
    const right = btn.dataset.id === w.id;
    if (right) Q.score++;
    else if (S.progress[w.id]) { S.progress[w.id].due = today(); save(); } // ตอบผิด ให้กลับมาทวนวันนี้
    $("#quiz").querySelectorAll(".opt").forEach(b => {
      b.disabled = true;
      b.querySelector("small").hidden = false;
      if (b.dataset.id === w.id) b.classList.add("is-right");
      else if (b === btn) b.classList.add("is-wrong");
    });
    const blank = $("#blank");
    const m = w.ex.match(wordRe(w.w));
    blank.textContent = m ? m[1] : w.w;
    blank.classList.add(right ? "is-right" : "is-wrong");
    if (!Q.hint) { Q.hint = true; $("#hint").outerHTML = `<p class="quiz-th">${esc(w.exTh)}</p>`; }
    Q.hint = false;
    $("#quiz-foot").innerHTML = `
      <button class="btn btn-ghost" data-say="${esc(w.ex)}">${SPEAKER} ฟังประโยค</button>
      <button class="btn btn-primary" id="next-q">${Q.i + 1 < Q.items.length ? "ข้อต่อไป" : "ดูผลคะแนน"}</button>`;
    $("#next-q").addEventListener("click", () => { Q.i++; showQuestion(); });
    $("#next-q").focus();
  }
  function quizDone() {
    const pct = Math.round(Q.score / Q.items.length * 100);
    const msg = pct >= 90 ? "ยอดเยี่ยม พร้อมสอบแล้ว" : pct >= 70 ? "ดีมาก อีกนิดเดียว" : "ข้อที่ผิดถูกส่งกลับไปให้ทบทวนวันนี้แล้ว";
    $("#quiz").innerHTML = `
      <div class="quiz-card done">
        <p class="done-big">${Q.score}/${Q.items.length}</p>
        <h2>${msg}</h2>
        <p>ตอบถูก ${pct}%</p>
        <button class="btn btn-primary btn-block" id="again-q">ฝึกอีกชุด</button>
      </div>`;
    $("#again-q").addEventListener("click", quizIntro);
    const k = dateKey(); S.days[k] = (S.days[k] || 0) + 1; save();
  }

  // ---------- คลังคำ ----------
  function renderWords() {
    const q = $("#search").value.trim().toLowerCase();
    const groups = DECKS.map(d => {
      const list = WORDS.filter(w => w.deck === d.id && (!q || w.w.includes(q) || w.th.includes(q)));
      if (!list.length) return "";
      return `<section class="wl-group">
        <h2 class="wl-head">${d.emoji} ${esc(d.name)} <span>${list.length} คำ</span></h2>
        <ul class="wl">${list.map(w => `<li>
          <span class="dot ${status(w.id)}" aria-label="${{ new: "ยังไม่เรียน", learning: "กำลังจำ", known: "จำได้แม่น" }[status(w.id)]}"></span>
          <div class="wl-text"><div class="wl-word" lang="en">${esc(w.w)}<i>${esc(w.pos)}</i></div><div class="wl-th">${esc(w.th)}</div></div>
          <button class="speak speak-sm" data-say="${esc(w.w)}" aria-label="ฟังเสียง ${esc(w.w)}">${SPEAKER}</button>
        </li>`).join("")}</ul></section>`;
    }).join("");
    $("#word-list").innerHTML = `<div class="legend"><span><i class="dot"></i>ยังไม่เรียน</span><span><i class="dot learning"></i>กำลังจำ</span><span><i class="dot known"></i>จำได้แม่น</span></div>`
      + (groups || `<p class="empty">ไม่พบคำว่า "${esc(q)}" ลองพิมพ์คำอื่น</p>`);
  }
  $("#search").addEventListener("input", renderWords);

  // ---------- สลับหน้า ----------
  function switchView(v) {
    document.querySelectorAll(".view").forEach(s => s.classList.toggle("is-active", s.id === "view-" + v));
    document.querySelectorAll(".tab").forEach(t => {
      const on = t.dataset.view === v;
      t.classList.toggle("is-active", on);
      if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    if (v === "home") renderHome();
    if (v === "sentence" && (!Q || Q.i >= Q.items.length)) quizIntro();
    if (v === "words") renderWords();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => switchView(t.dataset.view)));

  // ---------- ตั้งค่า ----------
  function syncSeg(sel, val) {
    document.querySelectorAll(sel + " button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === String(val))));
  }
  function openSettings() {
    syncSeg("#seg-new", S.settings.newPerDay);
    syncSeg("#seg-front", S.settings.front);
    syncSeg("#seg-auto", S.settings.autoSpeak);
    $("#settings").hidden = false;
  }
  function bindSeg(sel, key, num) {
    $(sel).addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      S.settings[key] = num ? +b.dataset.v : b.dataset.v; save(); syncSeg(sel, S.settings[key]);
    });
  }
  bindSeg("#seg-new", "newPerDay", true);
  bindSeg("#seg-front", "front", false);
  bindSeg("#seg-auto", "autoSpeak", true);
  $("#open-settings").addEventListener("click", openSettings);
  const closeSettings = () => { $("#settings").hidden = true; renderHome(); };
  $("#close-settings").addEventListener("click", closeSettings);
  $("#settings").addEventListener("click", e => { if (e.target.id === "settings") closeSettings(); });
  $("#reset").addEventListener("click", () => {
    if (!confirm("ล้างความคืบหน้าและสถิติทั้งหมด? ย้อนกลับไม่ได้")) return;
    const keep = S.settings; S = defaults(); S.settings = keep; save(); closeSettings(); toast("ล้างความคืบหน้าแล้ว");
  });

  // ---------- ติดตั้งแอป (PWA) ----------
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let deferred = null;
  if (!standalone) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios) {
      $("#install-box").hidden = false;
      $("#install-text").textContent = "ใน Safari กดปุ่มแชร์ แล้วเลือก \"เพิ่มไปยังหน้าจอโฮม\"";
    }
    window.addEventListener("beforeinstallprompt", e => {
      e.preventDefault(); deferred = e;
      $("#install-box").hidden = false; $("#install-btn").hidden = false;
    });
    $("#install-btn").addEventListener("click", async () => {
      if (!deferred) return;
      deferred.prompt();
      const r = await deferred.userChoice;
      deferred = null;
      if (r.outcome === "accepted") { $("#install-box").hidden = true; toast("ติดตั้งแล้ว เปิดได้จากหน้าจอหลัก"); }
    });
    window.addEventListener("appinstalled", () => { $("#install-box").hidden = true; });
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  renderHome();
})();
