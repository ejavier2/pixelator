/* Pixelator · Sprite Studio
 * Generate consistent 2D game sprites with an image AI, then clean them up on-device:
 * background removal, frame detection, true pixel grid, locked palette, feet alignment,
 * and export (PNG sheet, Aseprite/Phaser JSON, Godot SpriteFrames, GIF).
 * The API key stays in this browser and is sent only to the chosen provider.
 */
(() => {
  "use strict";

  // ---------- Static data ----------
  const PROVIDERS = {
    local: {
      label: "My PC (free, local AI)",
      models: ["flux2-klein-4b"],
      local: true,
    },
    gemini: {
      label: "Google Gemini",
      models: ["gemini-nano-banana-2.1", "gemini-3.1-flash-image", "gemini-3.1-flash-lite-image", "gemini-3-pro-image", "gemini-2.5-flash-image"],
      keyUrl: "https://aistudio.google.com/apikey",
    },
    openai: {
      label: "OpenAI",
      models: ["gpt-image-2", "gpt-image-1.5", "gpt-image-1", "gpt-image-1-mini"],
      keyUrl: "https://platform.openai.com/api-keys",
    },
  };
  // Rough USD per image at ~1K. Only for the estimate shown before you generate.
  const PRICE = {
    "flux2-klein-4b": 0,
    "gemini-nano-banana-2.1": 0.034, "gemini-nano-banana-3": 0.034, "gemini-3.1-flash-image": 0.067,
    "gemini-3.1-flash-lite-image": 0.034, "gemini-3-pro-image": 0.134, "gemini-2.5-flash-image": 0.039,
    "gpt-image-2": 0.04, "gpt-image-1.5": 0.04, "gpt-image-1": 0.04, "gpt-image-1-mini": 0.015,
  };

  const STYLES = {
    pixel16: { label: "Pixel art · 16-bit", mode: "pixel", text: "16-bit era pixel art game sprite, crisp square pixels, limited palette, clean dark outline, simple cel shading" },
    pixel8: { label: "Pixel art · 8-bit", mode: "pixel", text: "8-bit retro pixel art game sprite, very limited palette, chunky square pixels, bold outline" },
    pixelhd: { label: "Pixel art · modern detailed", mode: "pixel", text: "modern detailed indie-game pixel art sprite, crisp square pixels, soft pixel shading, selective outline" },
    chibi: { label: "Pixel art · chibi", mode: "pixel", text: "cute chibi pixel art game sprite with a big head and small body, crisp square pixels, clean outline" },
    hd: { label: "HD hand-painted", mode: "smooth", text: "hand-painted HD 2D game character art, clean lineart, cel shading, game-ready sprite" },
    cartoon: { label: "Flat cartoon", mode: "smooth", text: "flat vector cartoon game sprite, bold clean outlines, flat colors, simple shading" },
  };

  const DIR_TEXT = {
    S: "facing down toward the viewer (front view)",
    N: "facing up, away from the viewer (back view, we see their back)",
    E: "facing right (right-facing profile)",
    W: "facing left (left-facing profile)",
    SE: "facing diagonally down-right (front three-quarter view, turned to the right)",
    SW: "facing diagonally down-left (front three-quarter view, turned to the left)",
    NE: "facing diagonally up-right (back three-quarter view, turned to the right)",
    NW: "facing diagonally up-left (back three-quarter view, turned to the left)",
  };
  const MIRROR = { W: "E", SW: "SE", NW: "NE" };

  const VIEWS = {
    side: { label: "Side view (platformer)", cam: "side-on 2D platformer camera, character seen in full profile, ground is a horizontal line", base: "E",
      dirs: { "1": ["E"], "2": ["E", "W"] } },
    rpg: { label: "3/4 top-down (RPG)", cam: "classic three-quarter top-down RPG camera tilted about 45 degrees, full body visible", base: "S",
      dirs: { "4": ["S", "W", "E", "N"], "8": ["S", "SW", "W", "NW", "N", "NE", "E", "SE"] } },
    topdown: { label: "Top-down (overhead)", cam: "steep overhead top-down camera looking almost straight down, as in top-down shooters", base: "S",
      dirs: { "4": ["S", "W", "E", "N"], "8": ["S", "SW", "W", "NW", "N", "NE", "E", "SE"] } },
    iso: { label: "Isometric", cam: "isometric 2:1 game camera, full body visible", base: "SE",
      dirs: { "4": ["SE", "SW", "NE", "NW"], "8": ["S", "SW", "W", "NW", "N", "NE", "E", "SE"] } },
  };

  const ANIMS = {
    idle: { label: "Idle", frames: 4, text: "idle breathing loop: subtle up-and-down body motion, feet stay planted, tiny secondary motion in hair or clothes" },
    walk: { label: "Walk", frames: 6, text: "walk cycle loop: contact, down, passing and up poses for each leg, arms swing opposite to the legs, character walks in place" },
    run: { label: "Run", frames: 6, text: "run cycle loop: long strides, body leaning forward, both feet off the ground in some frames, runs in place" },
    attack: { label: "Attack", frames: 5, text: "melee attack: anticipation wind-up, fast strike, follow-through, return to the ready stance" },
    cast: { label: "Cast spell", frames: 6, text: "spell cast: raise hands, a magic glow builds up, release, recover" },
    hurt: { label: "Hurt", frames: 3, text: "hit reaction: recoil backwards, flinch, recover" },
    death: { label: "Death", frames: 6, text: "death: stagger, collapse, fall to the ground, lie still in the last frame" },
    jump: { label: "Jump", frames: 5, text: "jump: crouch, take off, airborne peak, falling, landing" },
    custom: { label: "Custom", frames: 4, text: "" },
  };

  const PALETTES = {
    pico8: ["000000", "1D2B53", "7E2553", "008751", "AB5236", "5F574F", "C2C3C7", "FFF1E8", "FF004D", "FFA300", "FFEC27", "00E436", "29ADFF", "83769C", "FF77A8", "FFCCAA"],
    sweetie16: ["1a1c2c", "5d275d", "b13e53", "ef7d57", "ffcd75", "a7f070", "38b764", "257179", "29366f", "3b5dc9", "41a6f6", "73eff7", "f4f4f4", "94b0c2", "566c86", "333c57"],
    endesga32: ["be4a2f", "d77643", "ead4aa", "e4a672", "b86f50", "733e39", "3e2731", "a22633", "e43b44", "f77622", "feae34", "fee761", "63c74d", "3e8948", "265c42", "193c3e", "124e89", "0099db", "2ce8f5", "ffffff", "c0cbdc", "8b9bb4", "5a6988", "3a4466", "262b44", "181425", "ff0044", "68386c", "b55088", "f6757a", "e8b796", "c28569"],
    gameboy: ["0f380f", "306230", "8bac0f", "9bbc0f"],
  };
  const hexRgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

  // ---------- State ----------
  const LS = "pixelator.sprites.";
  const S = {
    provider: PROVIDERS[localStorage.getItem(LS + "provider")] ? localStorage.getItem(LS + "provider") : "local",
    localUrl: localStorage.getItem(LS + "localUrl") || "http://127.0.0.1:1234",
    localOk: false,
    keys: JSON.parse(localStorage.getItem(LS + "keys") || "{}"),
    models: JSON.parse(localStorage.getItem(LS + "models") || "{}"),
    char: newChar(),
    curAnim: -1,
    curDir: 0,
    busy: 0,
    playing: true,
    onion: false,
    zoom: 0, // 0 = fit
  };

  function newChar() {
    return {
      id: "c" + Date.now().toString(36),
      name: "New character",
      desc: "",
      style: "pixel16",
      view: "rpg",
      mode: "pixel",
      size: 48,
      palette: "base",
      colors: 16,
      outline: false,
      baseCandidates: [], // data URLs straight from the AI
      baseIdx: -1,
      basePalette: null,
      anims: [], // {key, name, frames, fps, notes, dirs:[{dir, raw, mirror, frames:[], qa}]}
    };
  }

  // ---------- Markup ----------
  const $ = (id) => document.getElementById(id);
  const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${v.label || v}</option>`).join("");

  const topbar = document.querySelector(".topbar");
  const brand = topbar.querySelector(".brand");
  const tabs = document.createElement("nav");
  tabs.className = "tabs";
  tabs.innerHTML = `<button class="tab active" data-tab="image">Image</button><button class="tab" data-tab="sprites">Sprites</button>`;
  brand.after(tabs);

  const spActions = document.createElement("div");
  spActions.className = "actions sp-actions";
  spActions.innerHTML = `
    <button id="spSaveBtn" class="btn" title="Save this character in your library">Save</button>
    <select id="spExportSel" class="btn" title="Export format">
      <option value="png">PNG sheet</option>
      <option value="json">Sheet + JSON (Aseprite/Phaser)</option>
      <option value="godot">Sheet + Godot SpriteFrames</option>
      <option value="gif">GIF (current direction)</option>
      <option value="frames">Frames (PNGs)</option>
    </select>
    <button id="spExportBtn" class="btn accent" disabled>Export</button>`;
  topbar.appendChild(spActions);

  const app = document.createElement("main");
  app.id = "spriteApp";
  app.className = "layout sp";
  app.hidden = true;
  app.innerHTML = `
  <section class="stage sp-stage">
    <div id="spEmpty" class="sp-empty">
      <h3>Sprite Studio</h3>
      <ol>
        <li>In <strong>AI provider</strong>, use <strong>My PC</strong> (free, after a one-time install) or paste a cloud key.</li>
        <li>Describe a character, monster or animal and pick a view.</li>
        <li><strong>Generate base</strong>, then pick the best one.</li>
        <li>Pick an animation, directions and frames, then <strong>Generate animation</strong>.</li>
      </ol>
      <p>No key? Use <strong>Upload base</strong> and <strong>Import sheet</strong> to clean up sprites made anywhere else.</p>
    </div>
    <div id="spView" class="sp-view" hidden>
      <div class="sp-preview-wrap"><canvas id="spPreview" class="sp-preview"></canvas></div>
      <div class="sp-player">
        <div id="spDirBtns" class="sp-dirs"></div>
        <button id="spPlayBtn" class="btn small" title="Play / pause">Pause</button>
        <label class="sp-inline">FPS <input id="spFps" type="number" min="1" max="30" value="8"></label>
        <label class="sp-inline"><input id="spOnion" type="checkbox"> Onion skin</label>
        <select id="spZoom" class="btn small" title="Zoom"><option value="0">Fit</option><option value="2">2×</option><option value="4">4×</option><option value="6">6×</option><option value="8">8×</option></select>
        <span id="spFrameNo" class="sp-muted"></span>
      </div>
      <div id="spRows" class="sp-rows"></div>
    </div>
    <div id="spBusy" class="sp-busy" hidden><span class="spin"></span><span id="spBusyText">Working…</span><span id="spElapsed" class="sp-muted"></span></div>
  </section>

  <aside class="panel sp-panel">
    <details class="group" id="spProviderGroup">
      <summary><h2>AI provider</h2><span id="spKeyState" class="sp-pill"></span></summary>
      <label class="sp-field">Provider<select id="spProvider" class="btn">${opt(PROVIDERS, S.provider)}</select></label>
      <div class="sp-local-only">
        <label class="sp-field">Local server<input id="spUrl" spellcheck="false"></label>
        <div class="sp-btnrow"><button id="spTestBtn" class="btn small">Check connection</button><span id="spLocalState" class="sp-muted"></span></div>
        <p class="hint">Runs FLUX.2 klein on your own computer: free, private, no key. First install it once with <strong>local-ai/Install.bat</strong> from the Pixelator repo, then open <strong>Start Sprite AI</strong> on your desktop before generating. Slower than the cloud: roughly 1–2 minutes per image on a laptop or handheld GPU.</p>
      </div>
      <div class="sp-cloud-only">
        <label class="sp-field">API key<input id="spKey" type="password" autocomplete="off" placeholder="Paste your key"></label>
        <label class="sp-field">Model<input id="spModel" list="spModelList"><datalist id="spModelList"></datalist></label>
        <p class="hint">Paid per image by the provider. The key is saved only in this browser and sent only to the provider. <a id="spKeyLink" target="_blank" rel="noopener">Get a key</a></p>
      </div>
    </details>

    <div class="group">
      <h2>Character</h2>
      <div class="sp-lib">
        <select id="spLibrary" class="btn" title="Saved characters"><option value="">Library…</option></select>
        <button id="spNewBtn" class="btn small" title="Start a new character">New</button>
        <button id="spDelBtn" class="btn small" title="Delete the saved character">Delete</button>
      </div>
      <label class="sp-field">Name<input id="spName"></label>
      <label class="sp-field">Description<textarea id="spDesc" rows="3" placeholder="e.g. a goblin archer with a green hood, leather armor and a short bow"></textarea></label>
      <label class="sp-field">Style<select id="spStyle" class="btn">${opt(STYLES)}</select></label>
      <label class="sp-field">View<select id="spViewSel" class="btn">${opt(VIEWS)}</select></label>
      <div class="sp-row2">
        <label class="sp-field">Output<select id="spMode" class="btn"><option value="pixel">Pixel art (true grid)</option><option value="smooth">Smooth (HD)</option></select></label>
        <label class="sp-field">Sprite size<select id="spSize" class="btn">${[16, 24, 32, 48, 64, 96, 128, 192, 256].map((v) => `<option value="${v}">${v} px</option>`).join("")}</select></label>
      </div>
      <div class="sp-row2 sp-pixel-only">
        <label class="sp-field">Palette<select id="spPalette" class="btn">
          <option value="base">Locked to base sprite</option><option value="anim">Auto per animation</option>
          <option value="pico8">PICO-8</option><option value="sweetie16">Sweetie 16</option><option value="endesga32">Endesga 32</option><option value="gameboy">Game Boy</option>
        </select></label>
        <label class="sp-field">Colors<input id="spColors" type="number" min="2" max="64"></label>
      </div>
      <label class="sp-inline sp-pixel-only"><input id="spOutline" type="checkbox"> Add 1 px outline</label>
    </div>

    <div class="group">
      <h2>1 · Base sprite</h2>
      <div class="sp-btnrow">
        <button id="spGenBase" class="btn primary">Generate base</button>
        <select id="spVariants" class="btn small" title="How many options">${[1, 2, 3, 4].map((n) => `<option value="${n}"${n === 2 ? " selected" : ""}>×${n}</option>`).join("")}</select>
        <button id="spUploadBase" class="btn small">Upload base</button>
      </div>
      <p id="spBaseCost" class="hint"></p>
      <div id="spBaseGrid" class="sp-basegrid"></div>
    </div>

    <div class="group">
      <h2>2 · Animation</h2>
      <label class="sp-field">Animation<select id="spAnim" class="btn">${opt(ANIMS, "walk")}</select></label>
      <div class="sp-row2">
        <label class="sp-field">Frames<input id="spFrames" type="number" min="2" max="16" value="6"></label>
        <label class="sp-field">Directions<select id="spDirs" class="btn"></select></label>
      </div>
      <label class="sp-inline"><input id="spMirror" type="checkbox" checked> Mirror left-facing from right-facing</label>
      <label class="sp-field">Extra notes<input id="spNotes" placeholder="e.g. holds the bow in the left hand"></label>
      <div class="sp-btnrow">
        <button id="spGenAnim" class="btn primary" disabled>Generate animation</button>
        <button id="spImportSheet" class="btn small" title="Clean up a sprite sheet image made anywhere">Import sheet</button>
      </div>
      <p id="spAnimCost" class="hint"></p>
      <div id="spAnimList" class="sp-animlist"></div>
    </div>
    <p class="hint">Tip: every direction is generated from the same base sprite, poses are laid out as one sheet per direction, and the palette is locked so colors don't flicker between frames.</p>
  </aside>
  <input id="spFile" type="file" accept="image/*" hidden>`;
  document.querySelector("main.layout").after(app);

  const toastEl = $("toast");
  let toastTimer;
  function toast(msg, ms = 2600) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  // ---------- Tabs ----------
  const imageMain = document.querySelector("main.layout:not(.sp)");
  const imageActions = topbar.querySelector(".actions:not(.sp-actions)");
  function setTab(t) {
    const sp = t === "sprites";
    document.body.classList.toggle("sprites-mode", sp);
    imageMain.hidden = sp;
    app.hidden = !sp;
    if (imageActions) imageActions.hidden = sp;
    spActions.hidden = !sp;
    tabs.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === t));
    localStorage.setItem(LS + "tab", t);
    if (sp) drawPreview();
  }
  tabs.addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) setTab(b.dataset.tab); });
  spActions.hidden = true;

  // Keep the image editor's global shortcuts (Space, C, paste, drop) out of the sprite tab.
  ["keydown", "keyup", "paste", "dragenter", "dragleave", "dragover", "drop"].forEach((ev) =>
    window.addEventListener(ev, (e) => {
      if (!document.body.classList.contains("sprites-mode")) return;
      e.stopImmediatePropagation();
      if (ev === "dragover" || ev === "drop") e.preventDefault();
      if (ev === "drop") {
        const f = e.dataTransfer && e.dataTransfer.files[0];
        if (f && f.type.startsWith("image/")) fileAsDataURL(f).then(setUploadedBase);
      }
    }, true));

  // ---------- Provider UI ----------
  const els = {
    provider: $("spProvider"), key: $("spKey"), model: $("spModel"), modelList: $("spModelList"), keyLink: $("spKeyLink"), keyState: $("spKeyState"),
    name: $("spName"), desc: $("spDesc"), style: $("spStyle"), view: $("spViewSel"), mode: $("spMode"), size: $("spSize"),
    palette: $("spPalette"), colors: $("spColors"), outline: $("spOutline"),
    anim: $("spAnim"), frames: $("spFrames"), dirs: $("spDirs"), mirror: $("spMirror"), notes: $("spNotes"),
    fps: $("spFps"), onion: $("spOnion"), zoom: $("spZoom"),
  };

  function curModel() { return S.models[S.provider] || PROVIDERS[S.provider].models[0]; }
  function syncProvider() {
    const p = PROVIDERS[S.provider];
    els.provider.value = S.provider;
    app.classList.toggle("local", !!p.local);
    $("spUrl").value = S.localUrl;
    if (p.local) {
      els.keyState.textContent = S.localOk ? "Connected" : "Not running";
      els.keyState.classList.toggle("ok", S.localOk);
      if (!S.localOk && $("spLocalState").textContent) $("spProviderGroup").open = true;
      updateCosts();
      return;
    }
    els.key.value = S.keys[S.provider] || "";
    els.model.value = curModel();
    els.modelList.innerHTML = p.models.map((m) => `<option value="${m}">`).join("");
    els.keyLink.href = p.keyUrl || "#";
    const has = !!S.keys[S.provider];
    els.keyState.textContent = has ? "Ready" : "No key";
    els.keyState.classList.toggle("ok", has);
    if (!has) $("spProviderGroup").open = true;
    updateCosts();
  }
  els.provider.addEventListener("change", () => { S.provider = els.provider.value; localStorage.setItem(LS + "provider", S.provider); syncProvider(); });
  els.key.addEventListener("change", () => { S.keys[S.provider] = els.key.value.trim(); localStorage.setItem(LS + "keys", JSON.stringify(S.keys)); syncProvider(); });
  $("spUrl").addEventListener("change", () => { S.localUrl = $("spUrl").value.trim().replace(/\/+$/, "") || "http://127.0.0.1:1234"; localStorage.setItem(LS + "localUrl", S.localUrl); checkLocal(); });
  $("spTestBtn").addEventListener("click", () => checkLocal(true));
  async function checkLocal(verbose) {
    const st = $("spLocalState");
    st.textContent = "Checking…";
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(S.localUrl + "/v1/models", { signal: ctl.signal, cache: "no-store" });
      clearTimeout(t);
      S.localOk = r.ok;
      st.textContent = r.ok ? "Connected ✓" : "Server answered " + r.status;
    } catch (e) {
      S.localOk = false;
      st.textContent = "Not running. Open Start Sprite AI first.";
    }
    if (verbose && !S.localOk) toast("Local AI isn't running. Open \"Start Sprite AI\" on your PC, wait for it to load, then try again.", 6000);
    syncProvider();
    return S.localOk;
  }
  els.model.addEventListener("change", () => { S.models[S.provider] = els.model.value.trim(); localStorage.setItem(LS + "models", JSON.stringify(S.models)); syncProvider(); });

  // ---------- Character UI ----------
  function syncCharUI() {
    const c = S.char;
    els.name.value = c.name; els.desc.value = c.desc; els.style.value = c.style; els.view.value = c.view;
    els.mode.value = c.mode; els.size.value = c.size; els.palette.value = c.palette; els.colors.value = c.colors; els.outline.checked = c.outline;
    app.classList.toggle("smooth", c.mode === "smooth");
    els.colors.disabled = PALETTES[c.palette] !== undefined;
    syncDirOptions();
    renderBaseGrid();
    renderAnimList();
    updateCosts();
  }
  function syncDirOptions() {
    const v = VIEWS[S.char.view];
    const prev = els.dirs.value;
    els.dirs.innerHTML = Object.keys(v.dirs).map((k) => `<option value="${k}">${k} (${v.dirs[k].join(", ")})</option>`).join("");
    if (v.dirs[prev]) els.dirs.value = prev;
    else els.dirs.value = Object.keys(v.dirs).pop();
  }
  const reprocessSoon = debounce(() => reprocessAll(), 250);
  els.name.addEventListener("input", () => { S.char.name = els.name.value; });
  els.desc.addEventListener("input", () => { S.char.desc = els.desc.value; });
  els.style.addEventListener("change", () => {
    S.char.style = els.style.value;
    const m = STYLES[S.char.style].mode;
    if (m !== S.char.mode) { S.char.mode = m; if (m === "smooth" && S.char.size < 128) S.char.size = 128; if (m === "pixel" && S.char.size > 128) S.char.size = 48; syncCharUI(); reprocessSoon(); }
  });
  els.view.addEventListener("change", () => { S.char.view = els.view.value; syncDirOptions(); updateCosts(); });
  els.mode.addEventListener("change", () => { S.char.mode = els.mode.value; syncCharUI(); reprocessSoon(); });
  els.size.addEventListener("change", () => { S.char.size = +els.size.value; reprocessSoon(); });
  els.palette.addEventListener("change", () => { S.char.palette = els.palette.value; els.colors.disabled = PALETTES[S.char.palette] !== undefined; reprocessSoon(); });
  els.colors.addEventListener("change", () => { S.char.colors = clamp(+els.colors.value || 16, 2, 64); els.colors.value = S.char.colors; reprocessSoon(); });
  els.outline.addEventListener("change", () => { S.char.outline = els.outline.checked; reprocessSoon(); });
  els.anim.addEventListener("change", () => { els.frames.value = ANIMS[els.anim.value].frames; updateCosts(); });
  [els.frames, els.dirs, els.mirror].forEach((e) => e.addEventListener("change", updateCosts));
  $("spVariants").addEventListener("change", updateCosts);

  function plannedDirs() {
    const list = VIEWS[S.char.view].dirs[els.dirs.value] || ["S"];
    return list.map((d) => ({ dir: d, mirror: els.mirror.checked && MIRROR[d] && list.includes(MIRROR[d]) ? MIRROR[d] : null }));
  }
  function updateCosts() {
    const price = PRICE[curModel()];
    const local = PROVIDERS[S.provider].local;
    const fmt = (n) => (local ? `free · about ${n}–${n * 2} min on your PC` : price ? `≈ $${(n * price).toFixed(2)}` : "price unknown for this model");
    const nb = +$("spVariants").value;
    $("spBaseCost").textContent = `${nb} image call${nb > 1 ? "s" : ""} · ${fmt(nb)}`;
    const calls = plannedDirs().filter((d) => !d.mirror).length;
    $("spAnimCost").textContent = `${calls} image call${calls > 1 ? "s" : ""} (one sheet per direction) · ${fmt(calls)}`;
    $("spGenAnim").disabled = !baseReady() || S.busy > 0;
  }
  const baseReady = () => S.char.baseIdx >= 0 && !!S.char.baseCandidates[S.char.baseIdx];

  // ---------- Prompts ----------
  function charText() {
    const d = S.char.desc.trim() || S.char.name;
    return d;
  }
  function styleText() {
    const st = STYLES[S.char.style].text;
    if (S.char.mode === "pixel") return `${st}. Low-resolution pixel art that would fit inside a ${S.char.size}x${S.char.size} pixel sprite, shown upscaled with large crisp square pixels, no anti-aliasing, no blur`;
    return st;
  }
  const BG = "Flat, solid, pure magenta background (#FF00FF) filling the whole image, no ground shadow, no scenery, no gradient, no text, no labels, no grid lines, no borders";

  function basePrompt() {
    const v = VIEWS[S.char.view];
    return `A single full-body game sprite of ${charText()}. Style: ${styleText()}. Camera: ${v.cam}. The character is ${DIR_TEXT[v.base]}, standing in a neutral ready pose. Centered, the entire body visible with margin around it, nothing cropped. Readable silhouette. Do not use magenta or pink on the character. ${BG}.`;
  }
  function layoutFor(n) {
    // Choose rows x cols and an aspect ratio so each cell is roughly portrait (0.8 w/h).
    const ratios = S.provider === "openai" ? [[1, 1], [3, 2], [2, 3]] : [[1, 1], [3, 2], [2, 3], [4, 3], [3, 4], [5, 4], [4, 5], [16, 9], [9, 16], [21, 9]];
    let best = null;
    for (let r = 1; r <= 4; r++) {
      const c = Math.ceil(n / r);
      if (c * r - n >= c) continue;
      for (const [a, b] of ratios) {
        const cell = (a / b) * r / c;
        const score = Math.abs(Math.log(cell / 0.8)) + (c * r - n) * 0.35;
        if (!best || score < best.score) best = { rows: r, cols: c, ar: `${a}:${b}`, score };
      }
    }
    return best;
  }
  function animPrompt(animKey, n, dir, notes, layout) {
    const v = VIEWS[S.char.view];
    const a = ANIMS[animKey];
    const motion = [a.text, notes].filter(Boolean).join(". ");
    const grid = layout.rows === 1 ? `a single horizontal row of exactly ${n} frames` : `a grid of exactly ${n} frames: ${layout.rows} rows by ${layout.cols} columns, read left to right, top to bottom${layout.rows * layout.cols > n ? ", leave the extra cells empty" : ""}`;
    return `Sprite sheet for a 2D game. Use the character from the reference image and keep it identical in every frame: same design, colors, proportions, outfit, equipment and which hand holds what. Draw ${grid}, evenly spaced, with clear empty space between frames so they never touch or overlap. Animation: ${motion || a.label}. Camera: ${v.cam}. In every frame the character is ${DIR_TEXT[dir]}. Same scale in every frame, feet on the same baseline, full body visible in each frame. The frames form a smooth sequence${animKey === "death" || animKey === "attack" || animKey === "jump" || animKey === "hurt" ? "" : " that loops seamlessly"}. Style: ${styleText()}. ${BG}.`;
  }

  // ---------- AI calls ----------
  async function generateImage(prompt, refDataURL, aspect) {
    if (PROVIDERS[S.provider].local) return localImage(prompt, refDataURL, aspect);
    const key = S.keys[S.provider];
    if (!key) { $("spProviderGroup").open = true; throw new Error("Add your API key in AI provider first."); }
    const model = curModel();
    if (S.provider === "gemini") return geminiImage(key, model, prompt, refDataURL, aspect);
    return openaiImage(key, model, prompt, refDataURL, aspect);
  }

  async function geminiImage(key, model, prompt, ref, aspect) {
    const parts = [{ text: prompt }];
    if (ref) { const { mime, data } = splitDataURL(ref); parts.push({ inline_data: { mime_type: mime, data } }); }
    const body = { contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: aspect || "1:1" } } };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    let res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) });
    if (res.status === 404) {
      // Newer models may only be served by the Interactions API.
      const input = [{ type: "text", text: prompt }];
      if (ref) { const { mime, data } = splitDataURL(ref); input.push({ type: "image", mime_type: mime, data }); }
      res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ model, input, response_format: { type: "image", aspect_ratio: aspect || "1:1", image_size: "1K" } }),
      });
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(apiError(json, res));
    const img = findImage(json);
    if (!img) {
      const reason = (json.candidates && json.candidates[0] && json.candidates[0].finishReason) || "no image returned";
      throw new Error("Gemini returned no image (" + reason + "). Try rephrasing the description.");
    }
    return `data:${img.mime || "image/png"};base64,${img.data}`;
  }
  function findImage(o, depth = 0) {
    if (!o || typeof o !== "object" || depth > 8) return null;
    const inl = o.inlineData || o.inline_data;
    if (inl && inl.data) return { data: inl.data, mime: inl.mimeType || inl.mime_type };
    if ((o.type === "image" || o.mime_type || o.mimeType) && typeof o.data === "string" && o.data.length > 200) return { data: o.data, mime: o.mime_type || o.mimeType };
    if (typeof o.b64_json === "string") return { data: o.b64_json, mime: "image/png" };
    for (const k in o) { const r = findImage(o[k], depth + 1); if (r) return r; }
    return null;
  }

  // Local stable-diffusion.cpp server (sd-server), OpenAI-compatible endpoints.
  function localSize(aspect) {
    const [a, b] = (aspect || "1:1").split(":").map(Number);
    const area = 1024 * 768; // smaller than 1 MP keeps a handheld GPU at about a minute per image
    let w = Math.sqrt(area * a / b), h = w * b / a;
    const r64 = (v) => Math.max(256, Math.round(v / 64) * 64);
    return `${r64(w)}x${r64(h)}`;
  }
  async function localImage(prompt, ref, aspect) {
    const base = S.localUrl;
    const size = localSize(aspect);
    let res;
    try {
      if (ref) {
        const fd = new FormData();
        fd.append("prompt", prompt);
        fd.append("size", size);
        fd.append("n", "1");
        fd.append("output_format", "png");
        fd.append("image[]", await shrinkRef(ref, 768), "reference.png");
        res = await fetch(base + "/v1/images/edits", { method: "POST", body: fd });
      } else {
        res = await fetch(base + "/v1/images/generations", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, size, n: 1, output_format: "png" }),
        });
      }
    } catch (e) {
      S.localOk = false; syncProvider();
      throw new Error("Can't reach the local AI at " + base + ". Open \"Start Sprite AI\" on your PC and wait until it says it is listening.");
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Local AI error ${res.status}: ${(json.error && (json.error.message || json.error)) || res.statusText}`);
    const img = findImage(json);
    if (!img) throw new Error("The local AI returned no image.");
    if (!S.localOk) { S.localOk = true; syncProvider(); }
    return `data:image/png;base64,${img.data}`;
  }
  // References are sent at most ~768 px so the local model stays fast.
  async function shrinkRef(url, max) {
    const img = await loadImg(url);
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = makeCanvas(img.width * k, img.height * k);
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, c.width, c.height);
    return canvasBlob(c);
  }

  async function openaiImage(key, model, prompt, ref, aspect) {
    const [a, b] = (aspect || "1:1").split(":").map(Number);
    const size = a > b ? "1536x1024" : a < b ? "1024x1536" : "1024x1024";
    let res;
    if (ref) {
      const fd = new FormData();
      fd.append("model", model);
      fd.append("prompt", prompt);
      fd.append("size", size);
      fd.append("n", "1");
      fd.append("image[]", dataURLtoBlob(ref), "reference.png");
      res = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: "Bearer " + key }, body: fd });
    } else {
      res = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt, size, n: 1 }),
      });
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(apiError(json, res));
    const img = findImage(json);
    if (!img) throw new Error("OpenAI returned no image.");
    return `data:image/png;base64,${img.data}`;
  }
  function apiError(json, res) {
    const m = (json && json.error && (json.error.message || json.error.status)) || res.statusText || "request failed";
    return `${PROVIDERS[S.provider].label} error ${res.status}: ${m}`;
  }

  // ---------- Busy indicator ----------
  let busyStart = 0, busyTimer = null;
  function busy(on, text) {
    S.busy = Math.max(0, S.busy + (on ? 1 : -1));
    $("spBusy").hidden = S.busy === 0;
    if (S.busy && !busyTimer) {
      busyStart = Date.now();
      busyTimer = setInterval(() => { const s = Math.round((Date.now() - busyStart) / 1000); $("spElapsed").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 1000);
      $("spElapsed").textContent = "0:00";
    } else if (!S.busy && busyTimer) { clearInterval(busyTimer); busyTimer = null; }
    if (text) $("spBusyText").textContent = text;
    ["spGenBase", "spUploadBase", "spImportSheet"].forEach((id) => ($(id).disabled = S.busy > 0));
    updateCosts();
  }

  // ---------- Base sprite ----------
  const processedBase = { canvas: null, key: "" };

  $("spGenBase").addEventListener("click", async () => {
    if (!S.char.desc.trim()) { toast("Describe the character first."); els.desc.focus(); return; }
    const n = +$("spVariants").value;
    busy(true, `Generating ${n} base option${n > 1 ? "s" : ""}…`);
    try {
      const prompt = basePrompt();
      const results = [];
      if (PROVIDERS[S.provider].local) {
        // One at a time on a local GPU.
        for (let i = 0; i < n; i++) {
          $("spBusyText").textContent = `Generating base ${i + 1} / ${n} on your PC…`;
          try { results.push({ status: "fulfilled", value: await generateImage(prompt, null, "1:1") }); }
          catch (e) { results.push({ status: "rejected", reason: e }); if (/reach/.test(e.message)) break; }
        }
      } else results.push(...(await Promise.allSettled(Array.from({ length: n }, () => generateImage(prompt, null, "1:1")))));
      const ok = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
      if (!ok.length) throw results[0].reason;
      const start = S.char.baseCandidates.length;
      S.char.baseCandidates.push(...ok);
      if (S.char.baseIdx < 0) S.char.baseIdx = start;
      else S.char.baseIdx = start;
      S.char.basePalette = null;
      await reprocessAll();
      renderBaseGrid();
      const failed = results.length - ok.length;
      toast(failed ? `${ok.length} made, ${failed} failed: ${results.find((r) => r.status === "rejected").reason.message}` : "Pick the base you like best, then generate an animation.", 4000);
    } catch (e) { toast(e.message, 6000); }
    finally { busy(false); }
  });

  let fileMode = "base";
  $("spUploadBase").addEventListener("click", () => { fileMode = "base"; $("spFile").click(); });
  $("spImportSheet").addEventListener("click", () => { fileMode = "sheet"; $("spFile").click(); });
  $("spFile").addEventListener("change", async () => {
    const f = $("spFile").files[0];
    $("spFile").value = "";
    if (!f) return;
    const url = await fileAsDataURL(f);
    if (fileMode === "base") setUploadedBase(url);
    else importSheet(url);
  });

  async function setUploadedBase(url) {
    // Small sprites are upscaled with hard edges and put on magenta, like an AI output.
    const img = await loadImg(url);
    const scale = Math.max(1, Math.floor(768 / Math.max(img.width, img.height)));
    const c = makeCanvas(img.width * scale + 64, img.height * scale + 64);
    const g = c.getContext("2d");
    g.fillStyle = "#ff00ff";
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, (c.width - img.width * scale) / 2, (c.height - img.height * scale) / 2, img.width * scale, img.height * scale);
    S.char.baseCandidates.push(c.toDataURL("image/png"));
    S.char.baseIdx = S.char.baseCandidates.length - 1;
    S.char.basePalette = null;
    await reprocessAll();
    renderBaseGrid();
    toast("Base set. Now generate or import an animation.");
  }

  function renderBaseGrid() {
    const grid = $("spBaseGrid");
    grid.innerHTML = "";
    S.char.baseCandidates.forEach((url, i) => {
      const d = document.createElement("div");
      d.className = "sp-cand" + (i === S.char.baseIdx ? " sel" : "");
      d.innerHTML = `<img src="${url}" alt="Base option ${i + 1}"><button class="sp-x" title="Remove">×</button>`;
      d.addEventListener("click", async (e) => {
        if (e.target.classList.contains("sp-x")) {
          S.char.baseCandidates.splice(i, 1);
          if (S.char.baseIdx === i) S.char.baseIdx = S.char.baseCandidates.length ? 0 : -1;
          else if (S.char.baseIdx > i) S.char.baseIdx--;
        } else S.char.baseIdx = i;
        S.char.basePalette = null;
        await reprocessAll();
        renderBaseGrid();
      });
      grid.appendChild(d);
    });
    updateCosts();
  }

  // ---------- Animations ----------
  $("spGenAnim").addEventListener("click", async () => {
    if (!baseReady()) return;
    const key = els.anim.value;
    const n = clamp(+els.frames.value || 4, 2, 16);
    const notes = els.notes.value.trim();
    const dirs = plannedDirs();
    const name = uniqueAnimName(key === "custom" ? (notes.split(/\s+/)[0] || "custom").toLowerCase() : key);
    const anim = { key, name, frames: n, fps: +els.fps.value || 8, notes, view: S.char.view, dirs: dirs.map((d) => ({ dir: d.dir, raw: null, mirror: d.mirror, frames: [], qa: null })) };
    S.char.anims.push(anim);
    S.curAnim = S.char.anims.length - 1;
    S.curDir = 0;
    renderAnimList();
    await generateDirs(anim, anim.dirs.filter((d) => !d.mirror));
  });

  async function generateDirs(anim, targets) {
    const layout = layoutFor(anim.frames);
    const ref = S.char.baseCandidates[S.char.baseIdx];
    let done = 0;
    busy(true, `Generating ${anim.name}: 0 / ${targets.length} directions…`);
    const errors = [];
    await pool(targets, PROVIDERS[S.provider].local ? 1 : 3, async (d) => {
      try {
        d.raw = await generateImage(animPrompt(anim.key, anim.frames, d.dir, anim.notes, layout), ref, layout.ar);
        d.layout = layout;
      } catch (e) { errors.push(e.message); }
      done++;
      $("spBusyText").textContent = `Generating ${anim.name}: ${done} / ${targets.length} directions…`;
    });
    await processAnim(anim);
    busy(false);
    renderAll();
    if (errors.length) toast(`${errors.length} direction(s) failed: ${errors[0]}`, 6000);
    else toast(`${anim.name} ready. Rows marked ⚠ may need a regenerate.`);
  }

  async function importSheet(url) {
    if (!baseReady()) {
      // A sheet alone is fine: the first frame becomes the base for palette and scale.
      S.char.baseCandidates.push(url);
      S.char.baseIdx = S.char.baseCandidates.length - 1;
    }
    const key = els.anim.value;
    const n = clamp(+els.frames.value || 4, 1, 64);
    let anim = S.char.anims[S.curAnim];
    const dirName = (anim && anim.dirs[S.curDir] && anim.dirs[S.curDir].dir) || VIEWS[S.char.view].base;
    if (!anim || anim.frames !== n || anim.key !== key) {
      anim = { key, name: uniqueAnimName(key + "_import"), frames: n, fps: +els.fps.value || 8, notes: "", view: S.char.view, dirs: [{ dir: dirName, raw: null, mirror: null, frames: [], qa: null }] };
      S.char.anims.push(anim);
      S.curAnim = S.char.anims.length - 1;
      S.curDir = 0;
    }
    const d = anim.dirs[S.curDir] || anim.dirs[0];
    d.raw = url;
    d.layout = null;
    busy(true, "Processing sheet…");
    try { await reprocessAll(); } finally { busy(false); }
    renderAll();
    toast(`Imported ${d.frames.length} of ${n} frames into ${anim.name} (${d.dir}).`);
  }

  function uniqueAnimName(base) {
    let name = base, i = 2;
    while (S.char.anims.some((a) => a.name === name)) name = base + "_" + i++;
    return name;
  }

  function renderAnimList() {
    const list = $("spAnimList");
    list.innerHTML = "";
    S.char.anims.forEach((a, i) => {
      const row = document.createElement("div");
      row.className = "sp-animitem" + (i === S.curAnim ? " sel" : "");
      const warn = a.dirs.some((d) => d.qa && !d.qa.ok);
      row.innerHTML = `<span>${esc(a.name)} <small>${a.frames}f · ${a.dirs.length} dir</small>${warn ? ' <b class="warn">⚠</b>' : ""}</span><button class="sp-x" title="Delete animation">×</button>`;
      row.addEventListener("click", (e) => {
        if (e.target.classList.contains("sp-x")) {
          S.char.anims.splice(i, 1);
          S.curAnim = Math.min(S.curAnim, S.char.anims.length - 1);
        } else { S.curAnim = i; S.curDir = 0; }
        renderAll();
      });
      list.appendChild(row);
    });
  }

  // ---------- Processing (all on-device) ----------
  const imgCache = new Map();
  async function rawImageData(url) {
    if (imgCache.has(url)) return imgCache.get(url);
    const img = await loadImg(url);
    // Work at most ~1100 px wide; enough detail, fast to process.
    const k = Math.min(1, 1100 / Math.max(img.width, img.height));
    const c = makeCanvas(Math.round(img.width * k), Math.round(img.height * k));
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingEnabled = k < 1;
    g.drawImage(img, 0, 0, c.width, c.height);
    const id = g.getImageData(0, 0, c.width, c.height);
    const keyed = removeBackground(id);
    imgCache.set(url, keyed);
    if (imgCache.size > 60) imgCache.delete(imgCache.keys().next().value);
    return keyed;
  }

  // Background: detect the dominant border color (usually the requested magenta),
  // flood-fill it from the edges, drop leftover pure-key pixels, and clean pink fringes.
  function removeBackground(id) {
    const { width: w, height: h, data } = id;
    const out = new ImageData(new Uint8ClampedArray(data), w, h);
    const d = out.data;
    // Already transparent?
    let transparentBorder = 0, borderCount = 0;
    const counts = new Map();
    const border = [];
    for (let x = 0; x < w; x++) { border.push(x, x + (h - 1) * w); }
    for (let y = 0; y < h; y++) { border.push(y * w, y * w + w - 1); }
    for (const p of border) {
      borderCount++;
      if (d[p * 4 + 3] < 20) { transparentBorder++; continue; }
      const k = ((d[p * 4] >> 4) << 8) | ((d[p * 4 + 1] >> 4) << 4) | (d[p * 4 + 2] >> 4);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    if (transparentBorder > borderCount * 0.5) { hardenAlpha(d); return out; }
    let bestK = 0, bestN = -1;
    counts.forEach((n, k) => { if (n > bestN) { bestN = n; bestK = k; } });
    // Average real color of that bucket
    let r = 0, g = 0, b = 0, n = 0;
    for (const p of border) {
      const i = p * 4;
      const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
      if (k === bestK) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    }
    const key = [r / n, g / n, b / n];
    const tol = 70 * 70;
    const dist = (i) => { const dr = d[i] - key[0], dg = d[i + 1] - key[1], db = d[i + 2] - key[2]; return dr * dr + dg * dg + db * db; };
    const bg = new Uint8Array(w * h);
    const stack = [];
    for (const p of border) if (dist(p * 4) < tol) { bg[p] = 1; stack.push(p); }
    while (stack.length) {
      const p = stack.pop();
      const x = p % w, y = (p / w) | 0;
      if (x > 0) tryPush(p - 1);
      if (x < w - 1) tryPush(p + 1);
      if (y > 0) tryPush(p - w);
      if (y < h - 1) tryPush(p + w);
    }
    function tryPush(q) { if (!bg[q] && dist(q * 4) < tol) { bg[q] = 1; stack.push(q); } }
    const isMagenta = key[0] > 150 && key[2] > 150 && key[1] < 110;
    for (let p = 0; p < w * h; p++) {
      const i = p * 4;
      if (bg[p] || dist(i) < 40 * 40) { d[i + 3] = 0; continue; }
      if (isMagenta) {
        // Pink/magenta anti-aliased fringe next to the background
        const rr = d[i], gg = d[i + 1], bb = d[i + 2];
        const pinkness = Math.min(rr, bb) - gg;
        if (pinkness > 60 && nearBg(p)) d[i + 3] = 0;
        else if (pinkness > 25 && nearBg(p)) { const m = (rr + bb) / 2; d[i] = Math.min(rr, gg + (m - gg) * 0.4 + 10); d[i + 2] = Math.min(bb, gg + (m - gg) * 0.4 + 10); }
      }
    }
    function nearBg(p) {
      const x = p % w, y = (p / w) | 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && bg[yy * w + xx]) return true;
      }
      return false;
    }
    hardenAlpha(d);
    return out;
  }
  function hardenAlpha(d) { for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 128 ? 255 : 0; }

  // Find sprite blobs: connected components on a coarse grid, dilated so a sword or hair strand
  // stays attached to its body.
  function findBlobs(id) {
    const { width: w, height: h, data } = id;
    const cs = Math.max(2, Math.round(Math.max(w, h) / 256));
    const gw = Math.ceil(w / cs), gh = Math.ceil(h / cs);
    const occ = new Uint8Array(gw * gh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) occ[((y / cs) | 0) * gw + ((x / cs) | 0)]++;
    const minFill = Math.max(1, (cs * cs) / 6);
    const solid = new Uint8Array(gw * gh);
    for (let i = 0; i < occ.length; i++) solid[i] = occ[i] >= minFill ? 1 : 0;
    // dilate by 1 cell
    const dil = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      if (!solid[y * gw + x]) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < gw && yy < gh) dil[yy * gw + xx] = 1;
      }
    }
    const label = new Int32Array(gw * gh).fill(-1);
    const blobs = [];
    for (let i = 0; i < dil.length; i++) {
      if (!dil[i] || label[i] >= 0) continue;
      const b = { id: blobs.length, x0: 1e9, y0: 1e9, x1: -1, y1: -1, area: 0 };
      const st = [i];
      label[i] = b.id;
      while (st.length) {
        const p = st.pop();
        const x = p % gw, y = (p / gw) | 0;
        if (solid[p]) b.area += occ[p];
        if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const q = yy * gw + xx;
          if (dil[q] && label[q] < 0) { label[q] = b.id; st.push(q); }
        }
      }
      blobs.push(b);
    }
    const maxA = Math.max(0, ...blobs.map((b) => b.area));
    const keep = blobs.filter((b) => b.area >= maxA * 0.04);
    return { blobs: keep, label, gw, gh, cs };
  }

  // Turn a sheet into N frame crops (full-res RGBA canvases, each holding only its own blob).
  function extractFrames(id, n, layout) {
    const { blobs, label, gw, cs } = findBlobs(id);
    let list = blobs.slice();
    // Merge small blobs into the nearest big one when there are more blobs than frames.
    list.sort((a, b) => b.area - a.area);
    const groups = list.slice(0, n).map((b) => ({ ids: [b.id], x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, area: b.area }));
    for (const b of list.slice(n)) {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      let best = null, bd = 1e18;
      for (const g of groups) {
        const dx = Math.max(g.x0 - cx, 0, cx - g.x1), dy = Math.max(g.y0 - cy, 0, cy - g.y1);
        const dd = dx * dx + dy * dy;
        if (dd < bd) { bd = dd; best = g; }
      }
      const limit = ((best.y1 - best.y0) * 0.6) ** 2;
      if (best && bd <= limit) { best.ids.push(b.id); best.x0 = Math.min(best.x0, b.x0); best.y0 = Math.min(best.y0, b.y0); best.x1 = Math.max(best.x1, b.x1); best.y1 = Math.max(best.y1, b.y1); }
    }
    let fallback = false;
    let crops;
    if (groups.length < n && layout && groups.length < n * 0.75) fallback = true;
    if (!fallback) {
      // Reading order: cluster by rows, then left to right.
      groups.forEach((g) => { g.cy = (g.y0 + g.y1) / 2; g.cx = (g.x0 + g.x1) / 2; g.h = g.y1 - g.y0 + 1; });
      groups.sort((a, b) => a.cy - b.cy);
      const rows = [];
      for (const g of groups) {
        const r = rows[rows.length - 1];
        if (r && Math.abs(g.cy - r.cy) < Math.max(r.h, g.h) * 0.5) { r.items.push(g); r.cy = (r.cy * (r.items.length - 1) + g.cy) / r.items.length; }
        else rows.push({ cy: g.cy, h: g.h, items: [g] });
      }
      const ordered = rows.flatMap((r) => r.items.sort((a, b) => a.cx - b.cx));
      crops = ordered.map((g) => cropMasked(id, g, label, gw, cs));
    } else {
      // Equal grid fallback
      crops = [];
      const cw = id.width / layout.cols, ch = id.height / layout.rows;
      for (let i = 0; i < n; i++) {
        const r = (i / layout.cols) | 0, c = i % layout.cols;
        const c2 = cropRect(id, Math.round(c * cw), Math.round(r * ch), Math.round(cw), Math.round(ch));
        if (c2) crops.push(c2);
      }
    }
    return { crops: crops.filter(Boolean), fallback, found: groups.length };
  }

  function cropMasked(id, g, label, gw, cs) {
    const set = new Set(g.ids);
    const x0 = g.x0 * cs, y0 = g.y0 * cs, x1 = Math.min(id.width, (g.x1 + 1) * cs), y1 = Math.min(id.height, (g.y1 + 1) * cs);
    const w = x1 - x0, h = y1 - y0;
    const out = new ImageData(w, h);
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = x0 + x, sy = y0 + y;
      if (!set.has(label[((sy / cs) | 0) * gw + ((sx / cs) | 0)])) continue;
      const si = (sy * id.width + sx) * 4, di = (y * w + x) * 4;
      if (!id.data[si + 3]) continue;
      out.data[di] = id.data[si]; out.data[di + 1] = id.data[si + 1]; out.data[di + 2] = id.data[si + 2]; out.data[di + 3] = 255;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (maxX < 0) return null;
    return trimTo(out, minX, minY, maxX, maxY);
  }
  function cropRect(id, x0, y0, w, h) {
    const out = new ImageData(w, h);
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = x0 + x, sy = y0 + y;
      if (sx >= id.width || sy >= id.height) continue;
      const si = (sy * id.width + sx) * 4, di = (y * w + x) * 4;
      if (!id.data[si + 3]) continue;
      out.data.set(id.data.subarray(si, si + 4), di);
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (maxX < 0) return null;
    return trimTo(out, minX, minY, maxX, maxY);
  }
  function trimTo(id, x0, y0, x1, y1) {
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const out = new ImageData(w, h);
    for (let y = 0; y < h; y++) out.data.set(id.data.subarray(((y0 + y) * id.width + x0) * 4, ((y0 + y) * id.width + x1 + 1) * 4), y * w * 4);
    // horizontal center of mass, used to stop left/right jitter
    let sx = 0, cnt = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (out.data[(y * w + x) * 4 + 3]) { sx += x; cnt++; }
    out.cx = cnt ? sx / cnt : w / 2;
    return out;
  }

  // Downscale with one vote per target pixel: majority alpha, dominant color bucket.
  function pixelize(crop, scale) {
    const tw = Math.max(1, Math.round(crop.width / scale)), th = Math.max(1, Math.round(crop.height / scale));
    const out = new ImageData(tw, th);
    const sx = crop.width / tw, sy = crop.height / th;
    const buckets = new Map();
    for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
      const x0 = Math.floor(tx * sx), x1 = Math.max(x0 + 1, Math.floor((tx + 1) * sx));
      const y0 = Math.floor(ty * sy), y1 = Math.max(y0 + 1, Math.floor((ty + 1) * sy));
      // sample the inner part of the cell to avoid edge bleeding
      const ix0 = x0 + ((x1 - x0) >> 2), ix1 = Math.max(ix0 + 1, x1 - ((x1 - x0) >> 2));
      const iy0 = y0 + ((y1 - y0) >> 2), iy1 = Math.max(iy0 + 1, y1 - ((y1 - y0) >> 2));
      let opaque = 0, total = 0;
      buckets.clear();
      for (let y = iy0; y < iy1; y++) for (let x = ix0; x < ix1; x++) {
        total++;
        const i = (y * crop.width + x) * 4;
        if (!crop.data[i + 3]) continue;
        opaque++;
        const k = ((crop.data[i] >> 3) << 10) | ((crop.data[i + 1] >> 3) << 5) | (crop.data[i + 2] >> 3);
        let b = buckets.get(k);
        if (!b) { b = [0, 0, 0, 0]; buckets.set(k, b); }
        b[0]++; b[1] += crop.data[i]; b[2] += crop.data[i + 1]; b[3] += crop.data[i + 2];
      }
      if (opaque * 2 < total) continue;
      let best = null;
      buckets.forEach((b) => { if (!best || b[0] > best[0]) best = b; });
      const o = (ty * tw + tx) * 4;
      out.data[o] = best[1] / best[0]; out.data[o + 1] = best[2] / best[0]; out.data[o + 2] = best[3] / best[0]; out.data[o + 3] = 255;
    }
    out.cx = crop.cx / sx;
    return out;
  }

  function smoothScale(crop, scale) {
    const tw = Math.max(1, Math.round(crop.width / scale)), th = Math.max(1, Math.round(crop.height / scale));
    const src = makeCanvas(crop.width, crop.height);
    src.getContext("2d").putImageData(crop, 0, 0);
    const c = makeCanvas(tw, th);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, tw, th);
    const out = g.getImageData(0, 0, tw, th);
    out.cx = crop.cx / scale;
    return out;
  }

  // Palette helpers
  function colorDist(a, r, g, b) {
    const rm = (a[0] + r) / 2, dr = a[0] - r, dg = a[1] - g, db = a[2] - b;
    return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
  }
  function nearest(pal, r, g, b) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < pal.length; i++) { const d = colorDist(pal[i], r, g, b); if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  function kmeans(images, k) {
    const pts = [];
    for (const im of images) for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3]) pts.push([im.data[i], im.data[i + 1], im.data[i + 2]]);
    if (!pts.length) return [[0, 0, 0]];
    // unique colors with counts keep it fast
    const map = new Map();
    for (const p of pts) { const key = (p[0] << 16) | (p[1] << 8) | p[2]; map.set(key, (map.get(key) || 0) + 1); }
    const uniq = [...map.entries()].map(([key, n]) => [(key >> 16) & 255, (key >> 8) & 255, key & 255, n]);
    if (uniq.length <= k) return uniq.map((u) => [u[0], u[1], u[2]]);
    // k-means++ init (deterministic: start from the most common color)
    uniq.sort((a, b) => b[3] - a[3]);
    const cents = [uniq[0].slice(0, 3)];
    const dmin = uniq.map((u) => colorDist(cents[0], u[0], u[1], u[2]));
    while (cents.length < k) {
      let bi = 0, bv = -1;
      for (let i = 0; i < uniq.length; i++) { const v = dmin[i] * Math.sqrt(uniq[i][3]); if (v > bv) { bv = v; bi = i; } }
      const c = uniq[bi].slice(0, 3);
      cents.push(c);
      for (let i = 0; i < uniq.length; i++) dmin[i] = Math.min(dmin[i], colorDist(c, uniq[i][0], uniq[i][1], uniq[i][2]));
    }
    for (let it = 0; it < 12; it++) {
      const acc = cents.map(() => [0, 0, 0, 0]);
      for (const u of uniq) { const a = acc[nearest(cents, u[0], u[1], u[2])]; a[0] += u[0] * u[3]; a[1] += u[1] * u[3]; a[2] += u[2] * u[3]; a[3] += u[3]; }
      acc.forEach((a, i) => { if (a[3]) cents[i] = [Math.round(a[0] / a[3]), Math.round(a[1] / a[3]), Math.round(a[2] / a[3])]; });
    }
    return cents;
  }
  function applyPalette(im, pal) {
    const cache = new Map();
    for (let i = 0; i < im.data.length; i += 4) {
      if (!im.data[i + 3]) continue;
      const key = (im.data[i] << 16) | (im.data[i + 1] << 8) | im.data[i + 2];
      let c = cache.get(key);
      if (c === undefined) { c = nearest(pal, im.data[i], im.data[i + 1], im.data[i + 2]); cache.set(key, c); }
      im.data[i] = pal[c][0]; im.data[i + 1] = pal[c][1]; im.data[i + 2] = pal[c][2];
    }
  }
  // Remove lone pixels: a transparent island of 1 px, or a pixel whose 4 neighbors share one other color.
  function cleanOrphans(im) {
    const { width: w, height: h, data: d } = im;
    const src = new Uint8ClampedArray(d);
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : src[(y * w + x) * 4 + 3] ? ((src[(y * w + x) * 4] << 16) | (src[(y * w + x) * 4 + 1] << 8) | src[(y * w + x) * 4 + 2]) : -1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
      const me = at(x, y);
      if (me >= 0 && n.every((v) => v < 0)) { d[i + 3] = 0; continue; }
      if (n[0] === n[1] && n[1] === n[2] && n[2] === n[3] && n[0] !== me) {
        if (n[0] < 0) d[i + 3] = 0;
        else { d[i] = (n[0] >> 16) & 255; d[i + 1] = (n[0] >> 8) & 255; d[i + 2] = n[0] & 255; d[i + 3] = 255; }
      }
    }
  }
  function addOutline(cell, color) {
    const { width: w, height: h, data: d } = cell;
    const src = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3]) continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && src[(yy * w + xx) * 4 + 3]) edge = true;
      }
      if (edge) { d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = 255; }
    }
  }

  // Place a scaled sprite in a square cell: feet on the baseline, horizontal center of mass in the middle.
  function placeInCell(im, size, pad) {
    const cell = new ImageData(size, size);
    const ox = Math.round(size / 2 - im.cx);
    const oy = size - pad - im.height;
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
      const tx = x + ox, ty = y + oy;
      if (tx < 0 || ty < 0 || tx >= size || ty >= size) continue;
      const si = (y * im.width + x) * 4;
      if (!im.data[si + 3]) continue;
      const di = (ty * size + tx) * 4;
      cell.data[di] = im.data[si]; cell.data[di + 1] = im.data[si + 1]; cell.data[di + 2] = im.data[si + 2]; cell.data[di + 3] = im.data[si + 3];
    }
    return cell;
  }

  function targetBodyHeight() { return Math.round(S.char.size * 0.82); }
  function padFor() { return S.char.mode === "pixel" ? 1 : Math.round(S.char.size * 0.03); }

  function currentPalette() {
    const c = S.char;
    if (c.mode !== "pixel") return null;
    if (PALETTES[c.palette]) return PALETTES[c.palette].map(hexRgb);
    return null;
  }

  async function processBase() {
    const c = S.char;
    if (!baseReady()) { processedBase.canvas = null; return; }
    const id = await rawImageData(c.baseCandidates[c.baseIdx]);
    const { crops } = extractFrames(id, 1, null);
    if (!crops.length) { processedBase.canvas = null; return; }
    // The base is the largest blob; also treat its size as the body-height reference.
    const crop = crops.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
    const scale = Math.max(crop.height / targetBodyHeight(), crop.width / (c.size * 0.95));
    let im = c.mode === "pixel" ? pixelize(crop, scale) : smoothScale(crop, scale);
    if (c.mode === "pixel") {
      let pal = currentPalette();
      if (!pal) pal = kmeans([im], c.colors);
      c.basePalette = pal;
      applyPalette(im, pal);
      cleanOrphans(im);
    }
    const cell = placeInCell(im, c.size, padFor());
    if (c.mode === "pixel" && c.outline) addOutline(cell, darkest(c.basePalette));
    processedBase.canvas = toCanvas(cell);
  }

  async function processAnim(anim) {
    const c = S.char;
    const results = [];
    for (const d of anim.dirs) {
      if (d.mirror || !d.raw) continue;
      const id = await rawImageData(d.raw);
      const ex = extractFrames(id, anim.frames, d.layout || layoutFor(anim.frames));
      results.push({ d, ex });
    }
    // One scale for the whole animation: median frame height -> target body height.
    const heights = results.flatMap((r) => r.ex.crops.map((cr) => cr.height)).sort((a, b) => a - b);
    const widths = results.flatMap((r) => r.ex.crops.map((cr) => cr.width));
    if (!heights.length) { anim.dirs.forEach((d) => { if (!d.mirror) { d.frames = []; d.qa = d.raw ? { ok: false, msg: "No sprite found in the image" } : null; } }); fillMirrors(anim); return; }
    const med = heights[heights.length >> 1];
    let scale = med / targetBodyHeight();
    scale = Math.max(scale, Math.max(...heights) / (c.size - padFor() - 1), Math.max(...widths) / c.size);
    const scaled = results.map((r) => ({ d: r.d, ex: r.ex, ims: r.ex.crops.map((cr) => (c.mode === "pixel" ? pixelize(cr, scale) : smoothScale(cr, scale))) }));
    let pal = null;
    if (c.mode === "pixel") {
      pal = currentPalette();
      if (!pal && c.palette === "base" && c.basePalette) pal = c.basePalette;
      if (!pal) pal = kmeans(scaled.flatMap((s) => s.ims), c.colors);
    }
    for (const s of scaled) {
      s.d.frames = s.ims.map((im) => {
        if (pal) { applyPalette(im, pal); cleanOrphans(im); }
        const cell = placeInCell(im, c.size, padFor());
        if (pal && c.outline) addOutline(cell, darkest(pal));
        return toCanvas(cell);
      });
      s.d.qa = qaCheck(s.ims, anim.frames, s.ex);
    }
    fillMirrors(anim);
  }

  function fillMirrors(anim) {
    for (const d of anim.dirs) {
      if (!d.mirror) continue;
      const src = anim.dirs.find((x) => x.dir === d.mirror);
      d.frames = src ? src.frames.map(flipCanvas) : [];
      d.qa = src && src.qa ? { ok: src.qa.ok, msg: "Mirrored from " + d.mirror + (src.qa.ok ? "" : " · " + src.qa.msg) } : null;
    }
  }

  // Cheap automatic checks so bad rows are flagged before you use them.
  function qaCheck(ims, expected, ex) {
    const issues = [];
    if (ex.fallback) issues.push(`frames touched or merged, sliced by grid`);
    else if (ims.length !== expected) issues.push(`found ${ims.length} of ${expected} frames`);
    if (ims.length > 1) {
      const hs = ims.map((i) => i.height);
      const mean = hs.reduce((a, b) => a + b, 0) / hs.length;
      const sd = Math.sqrt(hs.reduce((a, b) => a + (b - mean) ** 2, 0) / hs.length);
      if (sd / mean > 0.18) issues.push("size jumps between frames");
      // color drift: compare each frame's average color with the first
      const avg = ims.map(avgColor);
      const drift = Math.max(...avg.map((a) => Math.hypot(a[0] - avg[0][0], a[1] - avg[0][1], a[2] - avg[0][2])));
      if (drift > 45) issues.push("colors change between frames");
    }
    return issues.length ? { ok: false, msg: issues.join(" · ") } : { ok: true, msg: `${ims.length} frames OK` };
  }
  function avgColor(im) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3]) { r += im.data[i]; g += im.data[i + 1]; b += im.data[i + 2]; n++; }
    return n ? [r / n, g / n, b / n] : [0, 0, 0];
  }
  function darkest(pal) { return pal.reduce((a, b) => (a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11 <= b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11 ? a : b)); }

  let reprocessing = Promise.resolve();
  function reprocessAll() {
    reprocessing = reprocessing.then(async () => {
      try {
        await processBase();
        for (const a of S.char.anims) await processAnim(a);
      } catch (e) { console.error(e); toast("Processing failed: " + e.message, 5000); }
      renderAll();
    });
    return reprocessing;
  }

  // ---------- Rendering ----------
  function renderAll() {
    renderAnimList();
    renderRows();
    const hasAny = processedBase.canvas || S.char.anims.length;
    $("spEmpty").hidden = !!hasAny;
    $("spView").hidden = !hasAny;
    $("spExportBtn").disabled = !S.char.anims.some((a) => a.dirs.some((d) => d.frames.length)) && !processedBase.canvas;
    updateCosts();
    drawPreview();
  }

  function currentFrames() {
    const a = S.char.anims[S.curAnim];
    if (a && a.dirs[S.curDir]) return a.dirs[S.curDir].frames;
    return processedBase.canvas ? [processedBase.canvas] : [];
  }

  function renderRows() {
    const rows = $("spRows");
    const dirBtns = $("spDirBtns");
    rows.innerHTML = "";
    dirBtns.innerHTML = "";
    if (processedBase.canvas) {
      const r = document.createElement("div");
      r.className = "sp-rowitem" + (S.curAnim < 0 ? " sel" : "");
      r.innerHTML = `<div class="sp-rowhead"><b>Base</b><span class="sp-muted">${S.char.size}×${S.char.size}${S.char.basePalette ? " · " + S.char.basePalette.length + " colors" : ""}</span></div>`;
      const strip = document.createElement("div");
      strip.className = "sp-strip";
      strip.appendChild(thumb(processedBase.canvas));
      if (S.char.basePalette) {
        const sw = document.createElement("div");
        sw.className = "sp-swatches";
        sw.innerHTML = S.char.basePalette.map((p) => `<i style="background:rgb(${p[0]},${p[1]},${p[2]})"></i>`).join("");
        strip.appendChild(sw);
      }
      r.appendChild(strip);
      r.addEventListener("click", () => { S.curAnim = -1; renderAll(); });
      rows.appendChild(r);
    }
    const a = S.char.anims[S.curAnim];
    if (!a) return;
    els.fps.value = a.fps;
    a.dirs.forEach((d, i) => {
      const b = document.createElement("button");
      b.className = "btn small" + (i === S.curDir ? " primary" : "");
      b.textContent = d.dir;
      b.title = DIR_TEXT[d.dir];
      b.addEventListener("click", () => { S.curDir = i; frameIdx = 0; renderRows(); drawPreview(); });
      dirBtns.appendChild(b);

      const r = document.createElement("div");
      r.className = "sp-rowitem" + (i === S.curDir ? " sel" : "");
      const qa = d.qa ? `<span class="sp-qa ${d.qa.ok ? "ok" : "warn"}">${d.qa.ok ? "✓" : "⚠"} ${esc(d.qa.msg)}</span>` : `<span class="sp-muted">${d.raw ? "" : "not generated"}</span>`;
      r.innerHTML = `<div class="sp-rowhead"><b>${esc(a.name)} · ${d.dir}</b>${qa}<span class="sp-grow"></span>` +
        (d.raw ? `<button class="btn small" data-act="raw">Raw</button>` : "") +
        (!d.mirror ? `<button class="btn small" data-act="regen"${baseReady() && S.busy === 0 ? "" : " disabled"}>Regenerate</button>` : "") + `</div>`;
      const strip = document.createElement("div");
      strip.className = "sp-strip";
      d.frames.forEach((f) => strip.appendChild(thumb(f)));
      r.appendChild(strip);
      r.addEventListener("click", (e) => {
        const act = e.target.dataset && e.target.dataset.act;
        if (act === "regen") { e.stopPropagation(); generateDirs(a, [d]); return; }
        if (act === "raw") { e.stopPropagation(); showRaw(d.raw); return; }
        S.curDir = i; frameIdx = 0; renderRows(); drawPreview();
      });
      rows.appendChild(r);
    });
  }
  function thumb(canvas) {
    const t = document.createElement("canvas");
    const k = Math.max(1, Math.floor(72 / canvas.width));
    t.width = canvas.width * k; t.height = canvas.height * k;
    const g = t.getContext("2d");
    g.imageSmoothingEnabled = S.char.mode !== "pixel";
    g.drawImage(canvas, 0, 0, t.width, t.height);
    t.className = "sp-thumb";
    return t;
  }
  function showRaw(url) {
    const w = document.createElement("div");
    w.className = "sp-modal";
    w.innerHTML = `<div class="sp-modal-box"><img src="${url}" alt="Raw AI output"><button class="btn">Close</button></div>`;
    w.addEventListener("click", (e) => { if (e.target === w || e.target.tagName === "BUTTON") w.remove(); });
    document.body.appendChild(w);
  }

  // Animated preview
  const pv = $("spPreview");
  let frameIdx = 0, lastTick = 0;
  function drawPreview() {
    if (app.hidden) return;
    const frames = currentFrames();
    const wrap = pv.parentElement;
    if (!frames.length) { pv.width = pv.height = 0; $("spFrameNo").textContent = ""; return; }
    const size = frames[0].width;
    let z = S.zoom || Math.max(1, Math.floor(Math.min(wrap.clientWidth - 16, wrap.clientHeight - 16) / size));
    if (S.char.mode !== "pixel" && !S.zoom) z = Math.min(z, Math.max(1, (Math.min(wrap.clientWidth, wrap.clientHeight) - 16) / size));
    pv.width = Math.round(size * z); pv.height = Math.round(size * z);
    const g = pv.getContext("2d");
    g.imageSmoothingEnabled = S.char.mode !== "pixel";
    g.clearRect(0, 0, pv.width, pv.height);
    frameIdx %= frames.length;
    if (S.onion && frames.length > 1) {
      g.globalAlpha = 0.3;
      g.drawImage(frames[(frameIdx - 1 + frames.length) % frames.length], 0, 0, pv.width, pv.height);
      g.globalAlpha = 1;
    }
    g.drawImage(frames[frameIdx], 0, 0, pv.width, pv.height);
    $("spFrameNo").textContent = `Frame ${frameIdx + 1} / ${frames.length}`;
  }
  function tick(t) {
    requestAnimationFrame(tick);
    if (app.hidden || !S.playing) return;
    const a = S.char.anims[S.curAnim];
    const fps = (a && a.fps) || +els.fps.value || 8;
    if (t - lastTick >= 1000 / fps) { lastTick = t; frameIdx++; drawPreview(); }
  }
  requestAnimationFrame(tick);
  $("spPlayBtn").addEventListener("click", () => { S.playing = !S.playing; $("spPlayBtn").textContent = S.playing ? "Pause" : "Play"; });
  els.fps.addEventListener("change", () => { const a = S.char.anims[S.curAnim]; if (a) a.fps = clamp(+els.fps.value || 8, 1, 30); });
  els.onion.addEventListener("change", () => { S.onion = els.onion.checked; drawPreview(); });
  els.zoom.addEventListener("change", () => { S.zoom = +els.zoom.value; drawPreview(); });
  pv.addEventListener("click", () => { if (!S.playing) { frameIdx++; drawPreview(); } });
  window.addEventListener("resize", () => drawPreview());

  // ---------- Export ----------
  function sheetLayout() {
    // Rows = animation × direction, columns = frames. Base sprite gets its own row if there are no animations.
    const rows = [];
    for (const a of S.char.anims) for (const d of a.dirs) if (d.frames.length) rows.push({ anim: a, dir: d.dir, frames: d.frames, name: `${a.name}_${d.dir.toLowerCase()}` });
    if (!rows.length && processedBase.canvas) rows.push({ anim: { fps: 1, key: "idle" }, dir: VIEWS[S.char.view].base, frames: [processedBase.canvas], name: "base" });
    return rows;
  }
  function buildSheet() {
    const rows = sheetLayout();
    const size = S.char.size;
    const cols = Math.max(...rows.map((r) => r.frames.length));
    const c = makeCanvas(cols * size, rows.length * size);
    const g = c.getContext("2d");
    const frames = [];
    const tags = [];
    rows.forEach((r, ri) => {
      const from = frames.length;
      r.frames.forEach((f, fi) => {
        g.drawImage(f, fi * size, ri * size);
        frames.push({ filename: `${r.name}_${fi}`, frame: { x: fi * size, y: ri * size, w: size, h: size }, rotated: false, trimmed: false,
          spriteSourceSize: { x: 0, y: 0, w: size, h: size }, sourceSize: { w: size, h: size }, duration: Math.round(1000 / (r.anim.fps || 8)) });
      });
      tags.push({ name: r.name, from, to: frames.length - 1, direction: "forward", loop: !["death", "attack", "hurt", "jump"].includes(r.anim.key) });
    });
    return { canvas: c, frames, tags, rows, cols };
  }
  const slug = () => (S.char.name || "sprite").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "sprite";

  $("spExportBtn").addEventListener("click", async () => {
    const kind = $("spExportSel").value;
    const name = slug();
    try {
      if (kind === "gif") {
        const frames = currentFrames();
        if (!frames.length) return toast("Nothing to export yet.");
        const a = S.char.anims[S.curAnim];
        const blob = makeGif(frames, (a && a.fps) || 8);
        await save(blob, `${name}${a ? "_" + a.name + "_" + a.dirs[S.curDir].dir.toLowerCase() : ""}.gif`);
        return;
      }
      if (kind === "frames") {
        const rows = sheetLayout();
        for (const r of rows) for (let i = 0; i < r.frames.length; i++) await save(await canvasBlob(r.frames[i]), `${name}_${r.name}_${i}.png`, true);
        toast(`Saved ${rows.reduce((n, r) => n + r.frames.length, 0)} PNG frames`);
        return;
      }
      const sh = buildSheet();
      const png = `${name}.png`;
      await save(await canvasBlob(sh.canvas), png, kind !== "png");
      if (kind === "json") {
        const json = { frames: sh.frames, meta: { app: "Pixelator Sprite Studio", version: "1.0", image: png, format: "RGBA8888", size: { w: sh.canvas.width, h: sh.canvas.height }, scale: "1", frameTags: sh.tags, pivot: { x: 0.5, y: 1 } } };
        await save(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" }), `${name}.json`, true);
        toast(`Saved ${png} and ${name}.json`);
      } else if (kind === "godot") {
        await save(new Blob([godotTres(sh, png)], { type: "text/plain" }), `${name}_frames.tres`, true);
        toast(`Saved ${png} and ${name}_frames.tres (put both in your Godot project folder)`, 4500);
      }
    } catch (e) { toast("Export failed: " + e.message, 5000); }
  });

  function godotTres(sh, png) {
    const size = S.char.size;
    let id = 0;
    const subs = [];
    const anims = sh.rows.map((r, ri) => {
      const frames = r.frames.map((_, fi) => {
        id++;
        subs.push(`[sub_resource type="AtlasTexture" id="AtlasTexture_${id}"]\natlas = ExtResource("1_sheet")\nregion = Rect2(${fi * size}, ${ri * size}, ${size}, ${size})\n`);
        return `{\n"duration": 1.0,\n"texture": SubResource("AtlasTexture_${id}")\n}`;
      });
      const loop = !["death", "attack", "hurt", "jump"].includes(r.anim.key);
      return `{\n"frames": [${frames.join(", ")}],\n"loop": ${loop},\n"name": &"${r.name}",\n"speed": ${(r.anim.fps || 8).toFixed(1)}\n}`;
    });
    return `[gd_resource type="SpriteFrames" load_steps=${id + 2} format=3]\n\n[ext_resource type="Texture2D" path="res://${png}" id="1_sheet"]\n\n${subs.join("\n")}\n[resource]\nanimations = [${anims.join(", ")}]\n`;
  }

  async function save(blob, name, quiet) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (!quiet) toast("Saved " + name);
    await sleep(150); // let the browser start each download
  }

  // ---------- GIF encoder (palette-indexed, 1-bit transparency, loops) ----------
  function makeGif(frames, fps) {
    const size = frames[0].width;
    const k = S.char.mode === "pixel" ? Math.max(1, Math.floor(256 / size)) : 1;
    const w = size * k, h = size * k;
    const datas = frames.map((f) => {
      const c = makeCanvas(w, h);
      const g = c.getContext("2d", { willReadFrequently: true });
      g.imageSmoothingEnabled = false;
      g.drawImage(f, 0, 0, w, h);
      return g.getImageData(0, 0, w, h);
    });
    // Palette: exact colors if few enough, else k-means to 255.
    const set = new Map();
    for (const d of datas) for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] >= 128) set.set((d.data[i] << 16) | (d.data[i + 1] << 8) | d.data[i + 2], 1);
    let pal = set.size <= 255 ? [...set.keys()].map((v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255]) : kmeans(datas, 255);
    pal = [[0, 0, 0], ...pal]; // index 0 = transparent
    const lookup = new Map();
    const indexed = datas.map((d) => {
      const out = new Uint8Array(w * h);
      for (let p = 0; p < w * h; p++) {
        const i = p * 4;
        if (d.data[i + 3] < 128) { out[p] = 0; continue; }
        const key = (d.data[i] << 16) | (d.data[i + 1] << 8) | d.data[i + 2];
        let v = lookup.get(key);
        if (v === undefined) { v = 1 + nearest(pal.slice(1), d.data[i], d.data[i + 1], d.data[i + 2]); lookup.set(key, v); }
        out[p] = v;
      }
      return out;
    });
    let bits = 1;
    while (1 << bits < pal.length) bits++;
    const bytes = [];
    const put = (...b) => { for (const x of b) bytes.push(x); };
    const word = (v) => put(v & 255, (v >> 8) & 255);
    put(71, 73, 70, 56, 57, 97);
    word(w); word(h);
    put(0x80 | (bits - 1), 0, 0);
    for (let i = 0; i < 1 << bits; i++) { const c = pal[i] || [0, 0, 0]; put(c[0], c[1], c[2]); }
    put(0x21, 0xff, 0x0b, ..."NETSCAPE2.0".split("").map((ch) => ch.charCodeAt(0)), 3, 1, 0, 0, 0);
    const delay = Math.max(2, Math.round(100 / fps));
    const minCode = Math.max(2, bits);
    for (const ind of indexed) {
      put(0x21, 0xf9, 4, (2 << 2) | 1); word(delay); put(0, 0);
      put(0x2c); word(0); word(0); word(w); word(h); put(0);
      put(minCode);
      const data = lzw(ind, minCode);
      for (let i = 0; i < data.length; i += 255) { const chunk = data.slice(i, i + 255); put(chunk.length, ...chunk); }
      put(0);
    }
    put(0x3b);
    return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
  }
  function lzw(ind, minCode) {
    const clear = 1 << minCode, eoi = clear + 1;
    let codeSize = minCode + 1, next = eoi + 1;
    const dict = new Map();
    const out = [];
    let cur = 0, curBits = 0;
    const emit = (c) => { cur |= c << curBits; curBits += codeSize; while (curBits >= 8) { out.push(cur & 255); cur >>>= 8; curBits -= 8; } };
    emit(clear);
    let prefix = ind[0];
    for (let i = 1; i < ind.length; i++) {
      const k = ind[i];
      const key = prefix * 256 + k;
      const v = dict.get(key);
      if (v !== undefined) { prefix = v; continue; }
      emit(prefix);
      if (next === 4096) { emit(clear); dict.clear(); codeSize = minCode + 1; next = eoi + 1; }
      else { if (next >= 1 << codeSize) codeSize++; dict.set(key, next++); }
      prefix = k;
    }
    emit(prefix);
    emit(eoi);
    if (curBits > 0) out.push(cur & 255);
    return out;
  }

  // ---------- Library (IndexedDB) ----------
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open("pixelator-sprites", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("chars", { keyPath: "id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction("chars", mode);
      const req = fn(tx.objectStore("chars"));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    });
  }
  function serialize() {
    const c = S.char;
    return { ...c, savedAt: Date.now(), anims: c.anims.map((a) => ({ ...a, dirs: a.dirs.map((d) => ({ dir: d.dir, raw: d.raw, mirror: d.mirror, layout: d.layout || null })) })) };
  }
  async function refreshLibrary() {
    try {
      const all = (await idb("readonly", (s) => s.getAll())) || [];
      all.sort((a, b) => b.savedAt - a.savedAt);
      $("spLibrary").innerHTML = `<option value="">Library (${all.length})…</option>` + all.map((c) => `<option value="${c.id}"${c.id === S.char.id ? " selected" : ""}>${esc(c.name)}</option>`).join("");
    } catch (e) { /* private mode: no library */ }
  }
  $("spSaveBtn").addEventListener("click", async () => {
    try { await idb("readwrite", (s) => s.put(serialize())); await refreshLibrary(); toast(`Saved "${S.char.name}" to your library`); }
    catch (e) { toast("Could not save: " + e.message, 5000); }
  });
  $("spLibrary").addEventListener("change", async () => {
    const id = $("spLibrary").value;
    if (!id) return;
    const c = await idb("readonly", (s) => s.get(id));
    if (!c) return;
    c.anims = (c.anims || []).map((a) => ({ ...a, dirs: a.dirs.map((d) => ({ ...d, frames: [], qa: null })) }));
    S.char = Object.assign(newChar(), c);
    S.curAnim = S.char.anims.length ? 0 : -1;
    S.curDir = 0;
    syncCharUI();
    busy(true, "Loading character…");
    try { await reprocessAll(); } finally { busy(false); }
  });
  $("spNewBtn").addEventListener("click", () => {
    if (S.char.baseCandidates.length && !confirmLoss()) return;
    S.char = newChar(); S.curAnim = -1; S.curDir = 0; processedBase.canvas = null;
    syncCharUI(); renderAll(); refreshLibrary();
  });
  $("spDelBtn").addEventListener("click", async () => {
    const id = $("spLibrary").value || S.char.id;
    await idb("readwrite", (s) => s.delete(id));
    await refreshLibrary();
    toast("Removed from library");
  });
  function confirmLoss() { return true; } // Saved work lives in the library; new starts fresh without a blocking dialog.

  // ---------- Utils ----------
  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function toCanvas(id) { const c = makeCanvas(id.width, id.height); c.getContext("2d").putImageData(id, 0, 0); return c; }
  function flipCanvas(src) { const c = makeCanvas(src.width, src.height); const g = c.getContext("2d"); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0); return c; }
  function canvasBlob(c) { return new Promise((r) => c.toBlob(r, "image/png")); }
  function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Could not read the image")); i.src = src; }); }
  function fileAsDataURL(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
  function splitDataURL(u) { const m = /^data:([^;]+);base64,(.*)$/.exec(u); return { mime: m ? m[1] : "image/png", data: m ? m[2] : "" }; }
  function dataURLtoBlob(u) { const { mime, data } = splitDataURL(u); const bin = atob(data); const arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); return new Blob([arr], { type: mime }); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  async function pool(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); }

  // ---------- Init ----------
  syncProvider();
  if (PROVIDERS[S.provider].local) checkLocal();
  syncCharUI();
  renderAll();
  refreshLibrary();
  if (localStorage.getItem(LS + "tab") === "sprites") setTab("sprites");

  // Hook for automated tests
  window.__spriteStudio = { S, reprocessAll, importSheet, setUploadedBase, makeGif, buildSheet, layoutFor, basePrompt, animPrompt, setTab };
})();
