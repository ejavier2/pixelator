/* Pixelator: pixelate images and adjust color, all on the GPU (WebGL). */
(() => {
  "use strict";

  // ---------- Controls ----------
  const CONTROLS = {
    pixel:      { label: "Pixel size", min: 1, max: 64, value: 1, fmt: (v) => (v <= 1 ? "Off" : v + " px") },
    blur:       { label: "Blur", min: 0, max: 40, value: 0, fmt: (v) => (v === 0 ? "Off" : v + " px") },
    brightness: { label: "Brightness", min: -100, max: 100, value: 0, fmt: signed },
    contrast:   { label: "Contrast", min: -100, max: 100, value: 0, fmt: signed },
    saturation: { label: "Saturation", min: -100, max: 100, value: 0, fmt: signed },
    hue:        { label: "Hue shift", min: -180, max: 180, value: 0, fmt: (v) => signed(v) + "°" },
    warmth:     { label: "Warmth", min: -100, max: 100, value: 0, fmt: signed },
    tint:       { label: "Tint strength", min: 0, max: 100, value: 0, fmt: (v) => v + "%" },
    levels:     { label: "Color levels", min: 0, max: 30, value: 0, fmt: (v) => (v === 0 ? "Off" : (v + 1) + " per channel") },
  };
  function signed(v) { return v > 0 ? "+" + v : String(v); }

  const state = {};
  const inputs = {};
  for (const k in CONTROLS) state[k] = CONTROLS[k].value;
  let tintHex = "#ff7a3d";

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const canvas = $("view");
  const stage = $("stage");
  const dropHint = $("dropHint");
  const fileInput = $("fileInput");
  const openBtn = $("openBtn");
  const compareBtn = $("compareBtn");
  const resetBtn = $("resetBtn");
  const exportBtn = $("exportBtn");
  const formatSel = $("formatSel");
  const tintColor = $("tintColor");
  const badge = $("badge");
  const info = $("info");
  const toastEl = $("toast");

  document.querySelectorAll(".ctrl").forEach((el) => {
    const key = el.dataset.key;
    const c = CONTROLS[key];
    const id = "ctl-" + key;
    el.innerHTML =
      `<div class="row"><label for="${id}" title="Double-click to reset">${c.label}</label><output></output></div>` +
      `<input type="range" id="${id}" min="${c.min}" max="${c.max}" step="1" value="${c.value}">`;
    const input = el.querySelector("input");
    const out = el.querySelector("output");
    inputs[key] = { input, out, el };
    input.addEventListener("input", () => setValue(key, +input.value));
    el.querySelector("label").addEventListener("dblclick", (e) => { e.preventDefault(); setValue(key, c.value); });
    updateLabel(key);
  });

  function updateLabel(key) {
    const { out, el, input } = inputs[key];
    out.textContent = CONTROLS[key].fmt(state[key]);
    input.value = state[key];
    el.classList.toggle("changed", state[key] !== CONTROLS[key].value);
  }
  function setValue(key, v) {
    state[key] = v;
    updateLabel(key);
    requestRender();
  }

  tintColor.addEventListener("input", () => {
    tintHex = tintColor.value;
    if (state.tint === 0) setValue("tint", 40); // make the change visible right away
    else requestRender();
  });

  function resetAll() {
    for (const k in CONTROLS) { state[k] = CONTROLS[k].value; updateLabel(k); }
    requestRender();
    toast("Adjustments reset");
  }

  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  // ---------- WebGL ----------
  const VERT = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() { v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

  const BLUR_FRAG = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform vec2 u_texel;   // 1/size
    uniform vec2 u_dir;     // (1,0) or (0,1)
    uniform float u_radius; // in texels
    varying vec2 v_uv;
    void main() {
      float sigma = max(u_radius * 0.5, 0.0001);
      float spacing = max(u_radius / 24.0, 1.0);
      vec4 sum = vec4(0.0);
      float wsum = 0.0;
      for (int i = -24; i <= 24; i++) {
        float off = float(i) * spacing;
        float w = exp(-(off * off) / (2.0 * sigma * sigma));
        sum += texture2D(u_tex, v_uv + u_dir * u_texel * off) * w;
        wsum += w;
      }
      gl_FragColor = sum / wsum;
    }`;

  const FINAL_FRAG = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform float u_cell;
    uniform float u_bright, u_contrast, u_sat, u_hue, u_warmth, u_tintAmt, u_levels;
    uniform vec3 u_tint;
    uniform float u_plain;
    varying vec2 v_uv;
    const vec3 W = vec3(0.2126, 0.7152, 0.0722);

    vec4 samplePixelated() {
      if (u_cell <= 1.0) return texture2D(u_tex, v_uv);
      // Grid anchored at the top-left corner of the image.
      vec2 p = vec2(v_uv.x, 1.0 - v_uv.y) * u_res;
      vec2 c0 = floor(p / u_cell) * u_cell;
      vec2 sz = min(c0 + u_cell, u_res) - c0;
      vec4 acc = vec4(0.0);
      for (int j = 0; j < 6; j++) {
        for (int i = 0; i < 6; i++) {
          vec2 q = c0 + (vec2(float(i), float(j)) + 0.5) / 6.0 * sz;
          acc += texture2D(u_tex, vec2(q.x / u_res.x, 1.0 - q.y / u_res.y));
        }
      }
      return acc / 36.0;
    }

    vec3 hueShift(vec3 c, float a) {
      const mat3 toYIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
      const mat3 toRGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
      vec3 yiq = toYIQ * c;
      float cs = cos(a), sn = sin(a);
      yiq.yz = vec2(yiq.y * cs - yiq.z * sn, yiq.y * sn + yiq.z * cs);
      return toRGB * yiq;
    }

    void main() {
      if (u_plain > 0.5) { gl_FragColor = texture2D(u_tex, v_uv); return; }
      vec4 col = samplePixelated();
      vec3 c = col.rgb;
      c += u_bright;
      c = (c - 0.5) * u_contrast + 0.5;
      c = mix(vec3(dot(c, W)), c, u_sat);
      if (u_hue != 0.0) c = hueShift(c, u_hue);
      c += vec3(u_warmth, u_warmth * 0.15, -u_warmth);
      if (u_tintAmt > 0.0) {
        float l = dot(clamp(c, 0.0, 1.0), W);
        vec3 t = u_tint * (l / max(dot(u_tint, W), 0.05));
        c = mix(c, t, u_tintAmt);
      }
      c = clamp(c, 0.0, 1.0);
      if (u_levels >= 2.0) c = floor(c * (u_levels - 1.0) + 0.5) / (u_levels - 1.0);
      gl_FragColor = vec4(c, col.a);
    }`;

  let gl, blurProg, finalProg, quad, maxTex = 4096;
  let preview = null;   // { tex, w, h, fboA, fboB }
  let fullCanvas = null; // 2D canvas with the working image (cropped, full size)
  let originalCanvas = null; // the image as loaded, before cropping
  let crop = { x: 0, y: 0, w: 1, h: 1 }; // applied crop, as fractions of the original
  let fileName = "image";
  let showOriginal = false;

  function initGL() {
    gl = canvas.getContext("webgl", { premultipliedAlpha: false, alpha: true, antialias: false })
      || canvas.getContext("experimental-webgl", { premultipliedAlpha: false });
    if (!gl) { toast("Your device does not support WebGL, so Pixelator can't run here."); return false; }
    maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192);
    blurProg = program(VERT, BLUR_FRAG);
    finalProg = program(VERT, FINAL_FRAG);
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    return true;
  }

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    p.loc = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      p.loc[name] = gl.getUniformLocation(p, name);
    }
    p.aPos = gl.getAttribLocation(p, "a_pos");
    return p;
  }

  function makeTexture(source, w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (source) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return t;
  }

  function makeTarget(source, w, h) {
    const fbo = () => {
      const tex = makeTexture(null, w, h);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fb };
    };
    return { tex: makeTexture(source, w, h), w, h, fboA: fbo(), fboB: fbo() };
  }

  function freeTarget(t) {
    if (!t) return;
    gl.deleteTexture(t.tex);
    for (const f of [t.fboA, t.fboB]) { gl.deleteTexture(f.tex); gl.deleteFramebuffer(f.fb); }
  }

  function draw(prog, tex, fb, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.loc.u_tex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(prog.aPos);
    gl.vertexAttribPointer(prog.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // Render a target to the canvas. `scale` maps full-image pixels to this target's pixels.
  function renderTarget(t, scale, plain) {
    let input = t.tex;
    const radius = state.blur * scale;
    if (!plain && radius > 0.05) {
      gl.useProgram(blurProg);
      gl.uniform2f(blurProg.loc.u_texel, 1 / t.w, 1 / t.h);
      gl.uniform1f(blurProg.loc.u_radius, radius);
      gl.uniform2f(blurProg.loc.u_dir, 1, 0);
      draw(blurProg, t.tex, t.fboA.fb, t.w, t.h);
      gl.useProgram(blurProg);
      gl.uniform2f(blurProg.loc.u_dir, 0, 1);
      draw(blurProg, t.fboA.tex, t.fboB.fb, t.w, t.h);
      input = t.fboB.tex;
    }
    const L = finalProg.loc;
    gl.useProgram(finalProg);
    gl.uniform1f(L.u_plain, plain ? 1 : 0);
    gl.uniform2f(L.u_res, t.w, t.h);
    gl.uniform1f(L.u_cell, Math.max(1, state.pixel * scale));
    gl.uniform1f(L.u_bright, state.brightness / 100 * 0.4);
    const ct = state.contrast;
    gl.uniform1f(L.u_contrast, ct >= 0 ? 1 + ct / 100 * 2 : 1 + ct / 100);
    gl.uniform1f(L.u_sat, 1 + state.saturation / 100);
    gl.uniform1f(L.u_hue, state.hue * Math.PI / 180);
    gl.uniform1f(L.u_warmth, state.warmth / 100 * 0.15);
    gl.uniform1f(L.u_tintAmt, state.tint / 100);
    gl.uniform3fv(L.u_tint, hexToRgb(tintHex));
    gl.uniform1f(L.u_levels, state.levels === 0 ? 0 : state.levels + 1);
    if (canvas.width !== t.w || canvas.height !== t.h) { canvas.width = t.w; canvas.height = t.h; }
    draw(finalProg, input, null, t.w, t.h);
  }

  let rafPending = false;
  function requestRender() {
    if (!preview || rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      renderTarget(preview, preview.w / fullCanvas.width, showOriginal);
    });
  }

  // ---------- Loading images ----------
  function fitCanvas(src, maxSide) {
    const w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height;
    const k = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w0 * k));
    c.height = Math.max(1, Math.round(h0 * k));
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  async function loadFile(file) {
    if (!file || !(file.type || "").startsWith("image/")) { toast("That file isn't an image."); return; }
    if (!gl && !initGL()) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (cropping) endCrop(false);
      originalCanvas = fitCanvas(img, maxTex);
      crop = { x: 0, y: 0, w: 1, h: 1 };
      fileName = (file.name || "image").replace(/\.[^.]+$/, "") || "image";
      applyWorkingImage();
      dropHint.hidden = true;
      canvas.hidden = false;
      info.hidden = false;
      [cropBtn, compareBtn, resetBtn, clearBtn, exportBtn].forEach((b) => (b.disabled = false));
    } catch (err) {
      console.error(err);
      toast("Couldn't open that image.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Build the working image from the original + crop, and refresh the preview.
  function applyWorkingImage() {
    const W = originalCanvas.width, H = originalCanvas.height;
    const sx = Math.round(crop.x * W), sy = Math.round(crop.y * H);
    const sw = Math.max(1, Math.min(W - sx, Math.round(crop.w * W)));
    const sh = Math.max(1, Math.min(H - sy, Math.round(crop.h * H)));
    if (sx === 0 && sy === 0 && sw === W && sh === H) {
      fullCanvas = originalCanvas;
    } else {
      fullCanvas = document.createElement("canvas");
      fullCanvas.width = sw; fullCanvas.height = sh;
      fullCanvas.getContext("2d").drawImage(originalCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    }
    const isPhone = matchMedia("(pointer: coarse)").matches;
    const prevCanvas = fitCanvas(fullCanvas, Math.min(isPhone ? 1280 : 1800, maxTex));
    freeTarget(preview);
    preview = makeTarget(prevCanvas, prevCanvas.width, prevCanvas.height);
    // Slider ranges follow the image size.
    const long = Math.max(fullCanvas.width, fullCanvas.height);
    setMax("pixel", Math.max(16, Math.round(long / 6)));
    setMax("blur", Math.max(20, Math.round(long / 25)));
    info.textContent = `${fullCanvas.width} × ${fullCanvas.height}`;
    requestRender();
  }

  // ---------- Crop ----------
  const cropBtn = $("cropBtn"), cropWrap = $("cropWrap"), cropCanvas = $("cropCanvas"), cropBox = $("cropBox");
  const cropBar = $("cropBar"), aspectSel = $("aspectSel"), cropSize = $("cropSize");
  let cropping = false;
  let box = null; // selection being edited, fractions of the original
  let drag = null;

  function aspect() {
    const v = aspectSel.value;
    if (v === "orig") return originalCanvas.width / originalCanvas.height;
    return +v || 0;
  }

  function startCrop() {
    if (!originalCanvas || cropping) return;
    cropping = true;
    const pc = fitCanvas(originalCanvas, 1600);
    cropCanvas.width = pc.width; cropCanvas.height = pc.height;
    cropCanvas.getContext("2d").drawImage(pc, 0, 0);
    box = { ...crop };
    canvas.hidden = true; info.hidden = true;
    cropWrap.hidden = false; cropBar.hidden = false;
    stage.classList.add("cropping");
    [cropBtn, compareBtn, resetBtn, clearBtn, exportBtn].forEach((b) => (b.disabled = true));
    drawBox();
  }

  function endCrop(apply) {
    if (!cropping) return;
    cropping = false;
    cropWrap.hidden = true; cropBar.hidden = true;
    stage.classList.remove("cropping");
    canvas.hidden = false; info.hidden = false;
    [cropBtn, compareBtn, resetBtn, clearBtn, exportBtn].forEach((b) => (b.disabled = false));
    if (apply) {
      crop = { ...box };
      applyWorkingImage();
      toast(crop.w === 1 && crop.h === 1 ? "Showing the full image" : "Cropped");
    }
  }

  const cropShade = $("cropShade");
  function drawBox() {
    for (const el of [cropBox, cropShade]) {
      el.style.left = box.x * 100 + "%";
      el.style.top = box.y * 100 + "%";
      el.style.width = box.w * 100 + "%";
      el.style.height = box.h * 100 + "%";
    }
    const W = originalCanvas.width, H = originalCanvas.height;
    cropSize.textContent = `${Math.max(1, Math.round(box.w * W))} × ${Math.max(1, Math.round(box.h * H))}`;
  }

  // Largest centered box with the chosen ratio (90% of the image).
  function fitAspect() {
    const r = aspect();
    if (!r) return;
    const W = originalCanvas.width, H = originalCanvas.height;
    let w = W * 0.9, h = w / r;
    if (h > H * 0.9) { h = H * 0.9; w = h * r; }
    box = { x: (W - w) / 2 / W, y: (H - h) / 2 / H, w: w / W, h: h / H };
    drawBox();
  }

  // Work in display pixels during a drag; store fractions.
  function pointerPos(e) {
    const r = cropCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, dw: r.width, dh: r.height };
  }

  cropWrap.addEventListener("pointerdown", (e) => {
    if (!cropping) return;
    e.preventDefault();
    const p = pointerPos(e);
    const s = { x: box.x * p.dw, y: box.y * p.dh, w: box.w * p.dw, h: box.h * p.dh };
    const handle = e.target.dataset && e.target.dataset.h;
    let mode = "new";
    if (handle) mode = handle;
    else if (e.target === cropBox || e.target.parentNode === cropBox) mode = "move";
    drag = { mode, s, p0: p, id: e.pointerId };
    cropWrap.setPointerCapture(e.pointerId);
  });

  cropWrap.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = pointerPos(e), { dw, dh } = p, s = drag.s;
    const min = Math.min(20, dw / 4, dh / 4);
    const r = aspect() ? aspect() * (originalCanvas.height / originalCanvas.width) * (dw / dh) : 0; // ratio in display px
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    let L, T, R, B;
    if (drag.mode === "move") {
      L = clamp(s.x + p.x - drag.p0.x, 0, dw - s.w); T = clamp(s.y + p.y - drag.p0.y, 0, dh - s.h);
      R = L + s.w; B = T + s.h;
    } else if (drag.mode === "new") {
      const ax = clamp(drag.p0.x, 0, dw), ay = clamp(drag.p0.y, 0, dh);
      const px = clamp(p.x, 0, dw), py = clamp(p.y, 0, dh);
      let w = Math.abs(px - ax), h = Math.abs(py - ay);
      if (r) h = w / r;
      L = px < ax ? ax - w : ax; R = L + w;
      T = py < ay ? ay - h : ay; B = T + h;
      if (w < 3) return;
    } else {
      const d = drag.mode;
      L = s.x; T = s.y; R = s.x + s.w; B = s.y + s.h;
      if (d.includes("w")) L = clamp(p.x, 0, R - min);
      if (d.includes("e")) R = clamp(p.x, L + min, dw);
      if (d.includes("n")) T = clamp(p.y, 0, B - min);
      if (d.includes("s")) B = clamp(p.y, T + min, dh);
      if (r) {
        let w = R - L, h = B - T;
        if (d === "n" || d === "s") {
          w = h * r; const cx = s.x + s.w / 2; L = cx - w / 2; R = cx + w / 2;
        } else if (d === "e" || d === "w") {
          h = w / r; const cy = s.y + s.h / 2; T = cy - h / 2; B = cy + h / 2;
        } else {
          h = w / r;
          if (d.includes("n")) T = B - h; else B = T + h;
        }
      }
    }
    const eps = 0.5;
    if (L < -eps || T < -eps || R > dw + eps || B > dh + eps) return; // keep the last valid box
    box = {
      x: Math.max(0, L / dw), y: Math.max(0, T / dh),
      w: Math.min(1, (R - L) / dw), h: Math.min(1, (B - T) / dh),
    };
    box.w = Math.min(box.w, 1 - box.x); box.h = Math.min(box.h, 1 - box.y);
    drawBox();
  });

  const endDrag = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  cropWrap.addEventListener("pointerup", endDrag);
  cropWrap.addEventListener("pointercancel", endDrag);

  cropBtn.addEventListener("click", startCrop);
  aspectSel.addEventListener("change", fitAspect);
  $("cropFullBtn").addEventListener("click", () => { aspectSel.value = "0"; box = { x: 0, y: 0, w: 1, h: 1 }; drawBox(); });
  $("cropCancelBtn").addEventListener("click", () => endCrop(false));
  $("cropApplyBtn").addEventListener("click", () => endCrop(true));

  function setMax(key, max) {
    CONTROLS[key].max = max;
    inputs[key].input.max = max;
    if (state[key] > max) setValue(key, max);
  }

  // ---------- Clear ----------
  const clearBtn = $("clearBtn");
  function clearImage() {
    if (!originalCanvas) return;
    if (cropping) endCrop(false);
    freeTarget(preview);
    preview = null;
    fullCanvas = originalCanvas = null;
    crop = { x: 0, y: 0, w: 1, h: 1 };
    for (const k in CONTROLS) { state[k] = CONTROLS[k].value; updateLabel(k); }
    aspectSel.value = "0";
    showOriginal = false;
    badge.hidden = true;
    canvas.width = 1; canvas.height = 1;
    canvas.hidden = true; info.hidden = true;
    dropHint.hidden = false;
    [cropBtn, compareBtn, resetBtn, clearBtn, exportBtn].forEach((b) => (b.disabled = true));
    toast("Cleared");
  }
  clearBtn.addEventListener("click", clearImage);

  // ---------- Export ----------
  async function exportImage() {
    if (!preview || cropping) return;
    exportBtn.disabled = true;
    const fmt = formatSel.value;
    let full = null;
    try {
      full = makeTarget(fullCanvas, fullCanvas.width, fullCanvas.height);
      renderTarget(full, 1, false);
      const out = document.createElement("canvas");
      out.width = full.w; out.height = full.h;
      const ctx = out.getContext("2d");
      if (fmt === "jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, out.width, out.height); }
      ctx.drawImage(canvas, 0, 0); // copy right after drawing, same task
      const blob = await new Promise((res) => out.toBlob(res, "image/" + fmt, 0.92));
      if (!blob) throw new Error("toBlob failed");
      const name = `${fileName}-pixelated.${fmt === "jpeg" ? "jpg" : "png"}`;
      await saveBlob(blob, name);
    } catch (err) {
      console.error(err);
      toast("Export failed. Try a smaller image.");
    } finally {
      freeTarget(full);
      exportBtn.disabled = false;
      requestRender();
    }
  }

  async function saveBlob(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    const mobile = matchMedia("(pointer: coarse)").matches;
    if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Saved " + name);
  }

  // ---------- Compare (hold) ----------
  function setOriginal(on) {
    if (!preview || showOriginal === on) return;
    showOriginal = on;
    badge.hidden = !on;
    requestRender();
  }
  compareBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); setOriginal(true); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => compareBtn.addEventListener(ev, () => setOriginal(false)));
  compareBtn.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", () => setOriginal(true));
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => canvas.addEventListener(ev, () => setOriginal(false)));
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---------- Inputs ----------
  openBtn.addEventListener("click", () => fileInput.click());
  dropHint.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => { loadFile(fileInput.files[0]); fileInput.value = ""; });
  resetBtn.addEventListener("click", resetAll);
  exportBtn.addEventListener("click", exportImage);

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; stage.classList.add("dragging"); });
  window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; stage.classList.remove("dragging"); } });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    stage.classList.remove("dragging");
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f && cropping) endCrop(false);
    if (f) loadFile(f);
  });

  document.addEventListener("paste", (e) => {
    const items = (e.clipboardData && e.clipboardData.items) || [];
    for (const it of items) {
      if (it.type.startsWith("image/")) { loadFile(it.getAsFile()); return; }
    }
  });

  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (cropping) {
      if (e.key === "Enter") { e.preventDefault(); endCrop(true); }
      else if (e.key === "Escape") { e.preventDefault(); endCrop(false); }
      return;
    }
    if (!mod && e.key.toLowerCase() === "c" && e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") { startCrop(); return; }
    if (mod && e.key.toLowerCase() === "o") { e.preventDefault(); fileInput.click(); }
    else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); exportImage(); }
    else if (e.code === "Space" && !e.repeat && e.target.tagName !== "SELECT") { e.preventDefault(); setOriginal(true); }
  });
  document.addEventListener("keyup", (e) => { if (e.code === "Space") setOriginal(false); });

  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); preview = null; });
  canvas.addEventListener("webglcontextrestored", () => {
    initGL();
    if (fullCanvas) {
      const prev = fitCanvas(fullCanvas, 1800);
      preview = makeTarget(prev, prev.width, prev.height);
      requestRender();
    }
  });

  initGL();

  // Offline support / installability (only works over http/https, not file://).
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // Hook for automated tests.
  window.__pixelator = { loadFile, state, setValue, exportImage, startCrop, endCrop, get box() { return box; }, set box(b) { box = b; drawBox(); } };
})();
