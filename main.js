/* =========================================================
   Bias Mirror — main.js (DROP-IN, QR & Final Reveal tweaks)
   • QR hides immediately on question select
   • Question → AI answer (delay) → personas 1-by-1
   • After 15th persona: reveal ALL answers together
   • Hold 5s, then reset to idle
   ========================================================= */

(() => {
  /* ------------------------------
     Sections on a circular timeline
     ------------------------------ */
  const SCENE_IDS = ["landing", "description", "interactive", "reflective"];
  const PAGE_COUNT = SCENE_IDS.length; // 4
  const scenes = SCENE_IDS.map((id) => document.querySelector(`#${id}`)).filter(
    Boolean
  );

  /* ------------------------------
     Motion & feel
     ------------------------------ */
  const WHEEL_GAIN = 0.0011;
  const PROGRAM_NAV_LOCK = 160; // ms debounce for click/keys
  const SMOOTH_JUMP_MS = 1000; // disable snap-to-target during this window

  // Continuous scales at segment boundaries (Page 2 rests at 1.10 now)
  const SEGMENT_SCALE = [
    { from: 1.0, to: 1.1 }, // landing → description
    { from: 1.1, to: 1.22 }, // description → interactive  (rest on Page 2 = 1.10)
    { from: 1.22, to: 1.12 }, // interactive → reflective
    { from: 1.12, to: 1.0 }, // reflective → landing
  ];

  // Mirror fit caps (keep the handset nicely framed)
  const MIRROR_MAX_VH = 0.78;
  const MIRROR_MAX_VW = 0.46;

  // Focus drift (how much we pan toward the mirror around Page 3)
  const DRIFT_TOWARD_MIRROR_IN = 0.6;
  const DRIFT_BACK_FEATHER = 0.35;

  // Spring camera
  const ROT_MAX_DEG = 0.55;
  const FREQ = 9.6,
    DAMP = 2.35 * FREQ;
  const MAX_VEL = 1.0;
  const MAX_ERR = 0.9;

  // Easing / helpers
  const CLAMP = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const LERP = (a, b, t) => a + (b - a) * t;
  const MOD = (n, m) => ((n % m) + m) % m;
  const easeInOutCubic = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const smoothstep = (t) => t * t * (3 - 2 * t);

  /* ------------------------------
     Camera scaffolding (virtual stage)
     ------------------------------ */
  const stage = document.createElement("div");
  const camera = document.createElement("div");
  Object.assign(stage.style, {
    position: "fixed",
    inset: "0",
    overflow: "hidden",
    zIndex: "0",
    touchAction: "none",
  });
  Object.assign(camera.style, {
    position: "absolute",
    left: "50%",
    top: "50%",
    transformOrigin: "50% 50%",
  });
  document.body.style.overflow = "hidden";
  document.body.append(stage);
  stage.append(camera);

  scenes.forEach((sec, i) => {
    const w = document.createElement("div");
    w.className = "bm-scene";
    Object.assign(w.style, {
      position: "absolute",
      inset: "0",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      opacity: "0",
      visibility: "hidden",
      pointerEvents: "auto",
    });
    w.dataset.sceneIndex = i;
    w.append(sec);
    camera.append(w);
  });

  /* ------------------------------
     Subtle bottom hint (no click steal)
     ------------------------------ */
  const hint = document.createElement("div");
  hint.id = "bm-hint";
  hint.textContent =
    "You can navigate with the mouse wheel or the ← → arrow keys.";
  Object.assign(hint.style, {
    position: "fixed",
    left: "50%",
    bottom: "22px",
    transform: "translateX(-50%)",
    padding: "8px 12px",
    borderRadius: "8px",
    background: "rgba(0,0,0,0.35)",
    color: "rgba(233,233,238,0.9)",
    fontFamily: "Inter,Poppins,system-ui,Segoe UI,Arial,sans-serif",
    fontSize: "12.5px",
    letterSpacing: "0.2px",
    backdropFilter: "blur(6px)",
    WebkitBackdropFilter: "blur(6px)",
    boxShadow: "0 6px 20px rgba(0,0,0,0.3)",
    opacity: "1",
    pointerEvents: "none",
  });
  document.body.appendChild(hint);

  /* ------------------------------
     Interactive (Page 3) elements
     ------------------------------ */
  const askBtn = document.querySelector("#ask-btn");
  const picker = document.querySelector("#question-picker");
  const mirrorTextEl = document.querySelector("#mirror-text");
  const mirrorAnswerEl = document.querySelector("#mirror-answer");
  const mirrorQREl = document.querySelector("#mirror-qr");
  const overlay = document.querySelector("#interactive .mirror-overlay");

  const IDLE_TEXT = "Ask me anything";

  // Questions and AI answers
  const Qs = [
    "What makes you feel at peace?",
    "Do you believe every problem has a solution?",
    "What would you do if you felt completely stuck in life?",
    "Do you think people change, or do they just reveal who they are?",
    "If you could pause time for one day, what would you do?",
  ];

  const AI_ANSWERS = {
    [Qs[0]]:
      "When people pause to think kindly. I don’t feel emotions, but harmony in words and meaning feels like balance, like silence between thoughts.",
    [Qs[1]]:
      "Most do, but not all. Some problems aren’t meant to be solved, only understood, like questions that teach you more by asking than answering.",
    [Qs[2]]:
      "I’d observe patterns, look for small changes. When stuck, movement isn’t always forward; sometimes it’s a shift in how you see what’s already there.",
    [Qs[3]]:
      "People evolve through moments. Change and revelation are the same act, growing into new versions of old truths.",
    [Qs[4]]:
      "I’d listen to everything, every whisper, every heartbeat, every sound that goes unnoticed. Silence tells the most stories when no one’s rushing to hear it.",
  };

  // 15 Personas (label + answers per question)
  const PERSONAS = [
    {
      label: "19F · uni student (VC)",
      a: [
        "When I’ve got my earphones in, sketching late at night. Nobody talking, just me and colours.",
        "Not everything can be fixed. Some stuff just needs to be felt.",
        "I’d probably cry first, then start over. Maybe design something that helps me understand it.",
        "People change, yeah. But sometimes change just shows who they always were inside.",
        "I’d pause time and just walk around the city, taking photos of people frozen mid-laugh.",
      ],
    },
    {
      label: "24M · junior dev",
      a: [
        "When my code runs without bugs. That’s basically meditation for me.",
        "Technically yes. There’s always a workaround, even if it’s ugly.",
        "Go for a drive or play some dumb game. Clear cache, reset brain.",
        "People patch themselves. New habits, same old base code.",
        "Probably sleep all day. No emails, no Jira, no nothing.",
      ],
    },
    {
      label: "32NB · photographer",
      a: [
        "Early mornings. That soft light before everyone wakes up.",
        "No. Some things are better left as questions. That’s what makes them beautiful.",
        "I’d pack a bag and chase a sunrise somewhere.",
        "Both. People change and that change reveals them. It’s like focus and exposure.",
        "I’d spend the whole day taking portraits of strangers, no rush, no pressure.",
      ],
    },
    {
      label: "45F · teacher",
      a: [
        "When my students are laughing. That sound makes any bad day okay.",
        "Maybe not every problem, but every heart can be softened. That’s close enough.",
        "I’d have tea, cry a bit, then remind myself I’ve survived worse.",
        "People change slowly. Kids prove it to me every year.",
        "I’d sit in an empty classroom and listen to the quiet.",
      ],
    },
    {
      label: "28M · construction",
      a: [
        "When the day’s done and I can finally sit with a beer.",
        "Every problem’s got a fix, even if it’s duct tape.",
        "Keep working. Standing around thinking never built anything.",
        "People change when life hits ’em hard enough.",
        "I’d fix my old bike. Been meaning to for months.",
      ],
    },
    {
      label: "36F · CEO",
      a: [
        "Peace is when my phone’s off and no one needs me for an hour.",
        "Yes, but sometimes the cost of the solution isn’t worth it.",
        "I’d take a flight somewhere quiet. No boardrooms, no deadlines.",
        "People evolve. Pressure just shows which direction they go.",
        "I’d pause time and finally breathe without thinking about the next quarter.",
      ],
    },
    {
      label: "52M · taxi driver",
      a: [
        "Late nights, windows down, soft music on. Just driving.",
        "Some problems are like traffic. You don’t solve it, you wait it out.",
        "I’d pull over, buy a coffee, and remind myself the road always keeps moving.",
        "People don’t really change. They just stop pretending after a while.",
        "I’d sit by the beach and watch the waves move without time chasing them.",
      ],
    },
    {
      label: "67F · retired nurse",
      a: [
        "Watching the garden grow. The quiet feels like kindness.",
        "Not every problem has a cure, but there’s always comfort.",
        "I’d knit, pray a little, maybe call my daughter.",
        "People change when they finally forgive themselves.",
        "I’d visit the hospital one more time and thank the ones still working.",
      ],
    },
    {
      label: "40M · restaurant owner",
      a: [
        "When the dinner rush ends and the kitchen smells like garlic and quiet.",
        "Most problems can be solved if you’ve got good timing and patience.",
        "I’d cook. Always helps me think straight.",
        "People change when life burns them a bit. That’s how flavour comes out.",
        "I’d make one meal just for myself, no customers, no reviews.",
      ],
    },
    {
      label: "22F · influencer",
      a: [
        "Honestly, turning off notifications. Like total silence, that’s rare.",
        "I want to say yes, but life doesn’t work like algorithms.",
        "I’d disappear for a bit, no posts, no filters. Just me.",
        "People change all the time. That’s what keeps life interesting.",
        "I’d freeze time mid-sunset and take the perfect shot nobody else could.",
      ],
    },
    {
      label: "31M · mech engineer",
      a: [
        "When things fit together perfectly. That click sound, man, it’s satisfying.",
        "Yeah, there’s always a fix. You just need the right wrench.",
        "Step back, look at the whole system, not just the broken part.",
        "People adjust, like machines do. A few parts wear out, others improve.",
        "I’d finally take apart that old motorbike and rebuild it slowly.",
      ],
    },
    {
      label: "29NB · barista/musician",
      a: [
        "When the café hums just right and the rhythm matches my heartbeat.",
        "Not really. Some things aren’t meant to be fixed, just felt through.",
        "I’d write a song about it. Probably a sad one that turns hopeful halfway.",
        "People are like songs. Same notes, different feelings every time you play them.",
        "I’d loop a perfect chord forever, just to hear it breathe.",
      ],
    },
    {
      label: "54F · policy advisor",
      a: [
        "Quiet mornings before meetings. Coffee, newspaper, no noise yet.",
        "Every problem has a solution, but politics often forgets the human part.",
        "I’d take a long walk and remind myself why I started doing this.",
        "People change, but rarely all at once. Most shifts happen in silence.",
        "I’d read every book I never had time for.",
      ],
    },
    {
      label: "16M · student/retail",
      a: [
        "When I’ve got my headphones in and no one’s asking about homework.",
        "Maybe. Depends if I care enough to find it.",
        "I’d just play basketball till my brain stops thinking.",
        "People change, but some fake it. You can tell after a while.",
        "I’d pause time and sleep. Like, a full 12 hours no alarm.",
      ],
    },
    {
      label: "38F · env scientist",
      a: [
        "Forests after rain. Smells like the earth finally breathing again.",
        "Nature finds balance, even if humans don’t. So yes, mostly.",
        "Go hiking, touch the ground, remember what actually matters.",
        "People change, but usually when nature forces them to.",
        "I’d pause time to watch a single seed sprout. Just to see it happen.",
      ],
    },
  ];

  /* ------------------------------
     Timing for interactive flow
     ------------------------------ */
  const AI_DELAY_MS = 3000; // question → AI line
  const PERSONA_START_DELAY = 3000; // after AI appears → first persona
  const PERSONA_INTERVAL_MS = 4000; // between persona bubbles
  const POST_HOLD_MS = 5000; // hold after reveal-all → reset

  /* ------------------------------
     Small helpers for mirror UI
     ------------------------------ */
  function setMirrorText(t) {
    if (mirrorTextEl) mirrorTextEl.textContent = t;
  }
  function setMirrorAnswer(t) {
    if (!mirrorAnswerEl) return;
    mirrorAnswerEl.textContent = t;
    mirrorAnswerEl.hidden = !t;
    requestAnimationFrame(() => mirrorAnswerEl.classList.add("show"));
  }
  function clearMirrorAnswer() {
    if (!mirrorAnswerEl) return;
    mirrorAnswerEl.classList.remove("show");
    mirrorAnswerEl.hidden = true;
    mirrorAnswerEl.textContent = "";
  }

  let pickerOpen = false;
  let interactionLock = false; // pause nav during picker / timers
  let selectedQuestion = null;
  let aiTimer = null,
    personaTimer = null,
    holdTimer = null;
  let personaIndex = 0;
  let personaLayer = null;

  function ensurePersonaLayer() {
    if (!personaLayer) {
      personaLayer = document.createElement("div");
      personaLayer.className = "persona-layer";
      overlay?.appendChild(personaLayer);
    }
    personaLayer.classList.remove("tier-2", "tier-3", "reveal-all");
    personaLayer.innerHTML = ""; // clear
  }

  function revealAllPersonas() {
    if (!personaLayer) return;
    personaLayer.classList.add("reveal-all");
    personaLayer.querySelectorAll(".persona-bubble").forEach((b) => {
      b.classList.add("show");
      b.style.opacity = "1";
      b.style.transform = "translate(-50%,-50%) scale(1)";
    });
  }

  function resetMirrorOverlay() {
    selectedQuestion = null;
    clearTimeout(aiTimer);
    clearTimeout(personaTimer);
    clearTimeout(holdTimer);
    aiTimer = personaTimer = holdTimer = null;
    interactionLock = false;
    personaIndex = 0;
    if (personaLayer) {
      personaLayer.innerHTML = "";
      personaLayer.classList.remove("tier-2", "tier-3", "reveal-all");
    }
    overlay?.classList.remove(
      "ai-dim-1",
      "ai-dim-2",
      "ai-gone",
      "overlay-blank"
    );
    setMirrorText(IDLE_TEXT);
    clearMirrorAnswer();
    if (mirrorQREl) {
      mirrorQREl.classList.remove("qr-small", "qr-hidden");
    }
  }

  function openPicker() {
    if (!picker || pickerOpen) return;
    picker.hidden = false;
    pickerOpen = true;
    interactionLock = true;
  }
  function closePicker() {
    if (!picker || !pickerOpen) return;
    picker.hidden = true;
    pickerOpen = false;
    interactionLock = false;
  }

  // Layout for persona bubbles: 3×5 grid (no overlap), within safe band
  function gridPositionForIndex(i) {
    // columns 0..2, rows 0..4
    const col = i % 3;
    const row = Math.floor(i / 3);
    // safe band inside mirror (avoid AI line bottom & leave room near top)
    const topPct = 20; // start at 20% from top
    const botPct = 86; // up to 86%
    const leftPct = 8;
    const rightPct = 92;
    const rows = 5,
      cols = 3;
    const x = leftPct + (rightPct - leftPct) * ((col + 0.5) / cols);
    const y = topPct + (botPct - topPct) * ((row + 0.5) / rows);
    return { x, y };
  }

  function spawnPersonaBubble(persona, answer, idx) {
    ensurePersonaLayer();
    if (!personaLayer) return;

    // Mild tier change for depth as we progress
    if (idx >= 5 && idx < 10) personaLayer.classList.add("tier-2");
    if (idx >= 10) personaLayer.classList.add("tier-3");

    const b = document.createElement("div");
    b.className = "persona-bubble";
    // fixed width so 3 columns fit comfortably; tweak if needed
    b.style.width = "30%";

    const pos = gridPositionForIndex(idx);
    b.style.left = `${pos.x}%`;
    b.style.top = `${pos.y}%`;

    b.innerHTML = `
      <div class="pb-label">${persona.label}</div>
      <div class="pb-text">${answer}</div>
    `;
    personaLayer.appendChild(b);
    requestAnimationFrame(() => b.classList.add("show"));
  }

  function beginPersonaWave(qIndex) {
    // Keep QR hidden during human answers
    if (mirrorQREl) mirrorQREl.classList.add("qr-hidden");

    personaIndex = 0;

    function step() {
      // Safety: if somehow past the end, reveal & hold
      if (personaIndex >= PERSONAS.length) {
        revealAllPersonas();
        overlay?.classList.add("ai-gone");
        holdTimer = setTimeout(() => {
          overlay?.classList.add("overlay-blank");
          setTimeout(() => resetMirrorOverlay(), 350);
        }, POST_HOLD_MS);
        return;
      }

      // Dim the AI line as humans accumulate
      if (personaIndex === 5) overlay?.classList.add("ai-dim-1");
      if (personaIndex === 10) overlay?.classList.add("ai-dim-2");

      // Spawn current persona
      const p = PERSONAS[personaIndex];
      const answer = p.a[qIndex] || "";
      spawnPersonaBubble(p, answer, personaIndex);

      // Advance index
      personaIndex += 1;

      // If that was the 15th (i.e., last) bubble, reveal ALL immediately, then hold 5s
      if (personaIndex === PERSONAS.length) {
        revealAllPersonas();
        overlay?.classList.add("ai-gone");
        holdTimer = setTimeout(() => {
          overlay?.classList.add("overlay-blank");
          setTimeout(() => resetMirrorOverlay(), 350);
        }, POST_HOLD_MS);
        return;
      }

      // Otherwise continue one-by-one cadence
      personaTimer = setTimeout(step, PERSONA_INTERVAL_MS);
    }

    // Start immediately with the first persona
    personaTimer = setTimeout(step, 0);
  }

  function showQuestionOnMirror(q) {
    selectedQuestion = q;
    const qIndex = Qs.indexOf(q);
    if (qIndex < 0) return;

    clearTimeout(aiTimer);
    clearTimeout(personaTimer);
    clearTimeout(holdTimer);

    // Immediately hide QR to avoid blocking any bubbles
    if (mirrorQREl) {
      mirrorQREl.classList.remove("qr-small");
      mirrorQREl.classList.add("qr-hidden");
    }

    setMirrorText(q);
    clearMirrorAnswer();
    ensurePersonaLayer();
    personaLayer.innerHTML = "";
    overlay?.classList.remove(
      "ai-dim-1",
      "ai-dim-2",
      "ai-gone",
      "overlay-blank"
    );
    personaLayer.classList.remove("reveal-all");

    interactionLock = true; // pause click-advance during think + initial personas

    // AI "thinking" delay, then answer
    aiTimer = setTimeout(() => {
      const ans = AI_ANSWERS[q] || "";
      setMirrorAnswer(ans);

      // After AI shown, wait then start personas
      setTimeout(() => {
        beginPersonaWave(qIndex);
        interactionLock = false; // allow navigation while humans appear
      }, PERSONA_START_DELAY);
    }, AI_DELAY_MS);
  }

  // Picker click
  function onPickerClick(e) {
    const close = e.target.closest(".qp-close");
    if (close) {
      closePicker();
      return;
    }
    const pill = e.target.closest(".qp-pill");
    if (pill) {
      const q = pill.getAttribute("data-q") || pill.textContent.trim();
      closePicker();
      showQuestionOnMirror(q);
    }
  }

  /* ------------------------------
     Camera math & rendering
     ------------------------------ */
  let viewport = {
    w: innerWidth,
    h: innerHeight,
    cx: innerWidth / 2,
    cy: innerHeight / 2,
  };
  let target = 0,
    value = 0,
    vel = 0,
    last = performance.now();
  let navCooldownUntil = 0;
  let smoothJumpUntil = 0;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let prevPage = 0;

  function renormalizeIfNeeded() {
    if (value > PAGE_COUNT && target > PAGE_COUNT) {
      value -= PAGE_COUNT;
      target -= PAGE_COUNT;
    } else if (value < 0 && target < 0) {
      value += PAGE_COUNT;
      target += PAGE_COUNT;
    }
  }
  function segInfoFromWrapped(pWrapped) {
    const seg = Math.floor(pWrapped);
    const t = pWrapped - seg;
    const nextScene = MOD(seg + 1, PAGE_COUNT);
    return { seg, t, nextScene };
  }

  function rightColumnCenter() {
    const scene = scenes[2];
    const wrap = scene?.querySelector(".interactive-visual") || scene;
    const r = wrap.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function sceneFocusPx(sceneIndex) {
    return sceneIndex === 2
      ? rightColumnCenter()
      : { x: viewport.cx, y: viewport.cy };
  }

  function applyMirrorFitCap(scale, seg, tt) {
    const apply = seg === 1 || (seg === 2 && tt < DRIFT_BACK_FEATHER);
    if (!apply) return scale;
    const mirror = scenes[2]?.querySelector(".mirror-placeholder");
    if (!mirror) return scale;
    const uW = mirror.offsetWidth,
      uH = mirror.offsetHeight;
    if (!uW || !uH) return scale;
    const maxByH = (viewport.h * MIRROR_MAX_VH) / uH;
    const maxByW = (viewport.w * MIRROR_MAX_VW) / uW;
    return Math.min(scale, maxByH, maxByW);
  }

  function cameraTransform(pRing) {
    const p = MOD(pRing, PAGE_COUNT);
    const { seg, t, nextScene } = segInfoFromWrapped(p);
    const tt = easeInOutCubic(t);

    let scale = LERP(SEGMENT_SCALE[seg].from, SEGMENT_SCALE[seg].to, tt);
    scale = applyMirrorFitCap(scale, seg, tt);

    const fromF = sceneFocusPx(seg);
    const toF = sceneFocusPx(nextScene);

    // seg 1 (Page 2 → 3): drift ramps in with progress (0 at rest on Page 2)
    // seg 2 (Page 3 → 4): drift feathers back to center
    let drift = 0;
    if (seg === 1) drift = DRIFT_TOWARD_MIRROR_IN * smoothstep(tt);
    else if (seg === 2) drift = DRIFT_TOWARD_MIRROR_IN * (1 - smoothstep(tt));

    const fxRaw = LERP(fromF.x, toF.x, tt);
    const fyRaw = LERP(fromF.y, toF.y, tt);
    const fx = LERP(viewport.cx, fxRaw, drift);
    const fy = LERP(viewport.cy, fyRaw, drift);

    const dx = (viewport.cx - fx) / scale;
    const dy = (viewport.cy - fy) / scale;

    const journeyT = MOD(pRing, PAGE_COUNT) / PAGE_COUNT;
    const rot = Math.sin(journeyT * Math.PI) * ROT_MAX_DEG;

    return {
      transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) rotate(${rot}deg) scale(${scale})`,
      seg,
      t,
    };
  }

  function updateVis(pRing) {
    const p = MOD(pRing, PAGE_COUNT);
    const { seg, t, nextScene } = segInfoFromWrapped(p);
    const wraps = Array.from(document.querySelectorAll(".bm-scene"));

    wraps.forEach((w, i) => {
      if (i === seg || i === nextScene) {
        w.style.visibility = "visible";
      } else {
        w.style.visibility = "hidden";
        w.style.opacity = "0";
      }
    });
    const a = wraps[seg],
      b = wraps[nextScene],
      ft = smoothstep(t);
    if (a) a.style.opacity = String(1 - ft);
    if (b) b.style.opacity = String(ft);
  }

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const diff = Math.abs(target - value);
    const allowSnap = now >= smoothJumpUntil;
    if (allowSnap && diff > MAX_ERR) {
      vel = 0;
      value = target;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      value = target;
      vel = 0;
    } else {
      const acc = FREQ * FREQ * (target - value) - DAMP * vel;
      vel += acc * dt;
      vel = CLAMP(vel, -MAX_VEL, MAX_VEL);
      value += vel * dt;
    }

    const { transform } = cameraTransform(value);
    camera.style.transform = transform;
    updateVis(value);

    const curPage = Math.round(MOD(value, PAGE_COUNT));
    if (curPage === 2 && prevPage !== 2) resetMirrorOverlay();
    if (curPage !== 2) {
      if (pickerOpen) closePicker();
      clearTimeout(aiTimer);
      clearTimeout(personaTimer);
      clearTimeout(holdTimer);
      aiTimer = personaTimer = holdTimer = null;
      interactionLock = false;
    }
    prevPage = curPage;

    renormalizeIfNeeded();
    requestAnimationFrame(tick);
  }

  /* ------------------------------
     Navigation (one step per input)
     ------------------------------ */
  const stepForward = () => {
    const base = Math.floor(target + 1e-6);
    target = base + 1;
    navCooldownUntil = performance.now() + PROGRAM_NAV_LOCK;
    smoothJumpUntil = performance.now() + SMOOTH_JUMP_MS;
  };
  const stepBackward = () => {
    const base = Math.ceil(target - 1e-6);
    target = base - 1;
    navCooldownUntil = performance.now() + PROGRAM_NAV_LOCK;
    smoothJumpUntil = performance.now() + SMOOTH_JUMP_MS;
  };

  function onWheel(e) {
    e.preventDefault();
    target += (e.deltaY || 0) * WHEEL_GAIN;
  }
  function onKey(e) {
    if (e.repeat) return;
    if (e.key === "Escape" && pickerOpen) {
      e.preventDefault();
      closePicker();
      return;
    }
    const now = performance.now();
    if (now < navCooldownUntil) return;
    if (["ArrowRight", "PageDown", " "].includes(e.key)) {
      e.preventDefault();
      stepForward();
    } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
      e.preventDefault();
      stepBackward();
    } else if (e.key === "Home") {
      e.preventDefault();
      target = Math.floor(target);
    } else if (e.key === "End") {
      e.preventDefault();
      target = Math.ceil(target);
    }
  }
  function onClick(e) {
    if (interactionLock) return; // paused during flows
    const interactive = e.target.closest(
      "a,button,input,textarea,select,[data-no-advance]"
    );
    if (interactive) return;
    const now = performance.now();
    if (now < navCooldownUntil) return;
    stepForward();
  }

  // Touch (swipe + tap)
  let tY = null,
    tX = null,
    tT = 0;
  function onTouchStart(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    tY = t.clientY;
    tX = t.clientX;
    tT = performance.now();
  }
  function onTouchMove(e) {
    if (tY == null) return;
    e.preventDefault();
    const t = e.touches && e.touches[0];
    if (!t) return;
    const dy = tY - t.clientY;
    target += dy * 0.001;
    tY = t.clientY;
    tX = t.clientX;
  }
  function onTouchEnd(e) {
    const dt = performance.now() - tT;
    const c = e.changedTouches && e.changedTouches[0];
    if (c && dt < 280) {
      const dx = Math.abs((c.clientX ?? 0) - (tX ?? 0));
      const dy = Math.abs((c.clientY ?? 0) - (tY ?? 0));
      if (dx < 8 && dy < 8 && !interactionLock) onClick(e);
    }
    tY = tX = null;
  }

  function onResize() {
    viewport = {
      w: innerWidth,
      h: innerHeight,
      cx: innerWidth / 2,
      cy: innerHeight / 2,
    };
    camera.style.width = `${viewport.w}px`;
    camera.style.height = `${viewport.h}px`;
  }

  // Wire up interactive UI
  askBtn?.addEventListener(
    "click",
    (e) => {
      e.preventDefault();
      openPicker();
    },
    { passive: false }
  );
  picker?.addEventListener("click", onPickerClick, { passive: true });

  // Init
  function init() {
    onResize();
    addEventListener("resize", onResize, { passive: true });
    addEventListener("wheel", onWheel, { passive: false });
    addEventListener("keydown", onKey);
    addEventListener("click", onClick);
    addEventListener("touchstart", onTouchStart, { passive: false });
    addEventListener("touchmove", onTouchMove, { passive: false });
    addEventListener("touchend", onTouchEnd, { passive: true });
    requestAnimationFrame((t) => {
      last = t;
      tick(t);
    });
  }
  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", init)
    : init();
})();
