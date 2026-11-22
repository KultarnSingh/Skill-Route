"use strict";
// Browser-side media helpers. Plain image/audio processing only - no AI models run in the browser.
window.SRMedia = (() => {
  // ---------------------------------------------------------------- #26/#30 photo: blur check, auto-crop, downscale
  async function preparePhoto(file) {
    const bmp = await createImageBitmap(file);
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    ctx.drawImage(bmp, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    // grayscale on a small grid for blur + ink bounding box
    const step = Math.max(1, Math.floor(Math.max(w, h) / 500));
    const gw = Math.floor(w / step), gh = Math.floor(h / step);
    const g = new Float32Array(gw * gh);
    let sum = 0;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = ((y * step) * w + x * step) * 4;
      const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      g[y * gw + x] = v; sum += v;
    }
    const mean = sum / g.length;
    // variance of Laplacian = sharpness score
    let lsum = 0, lsq = 0, n = 0;
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
      const k = y * gw + x;
      const lap = g[k - 1] + g[k + 1] + g[k - gw] + g[k + gw] - 4 * g[k];
      lsum += lap; lsq += lap * lap; n++;
    }
    const sharpness = n ? lsq / n - (lsum / n) ** 2 : 0;
    // ink bounding box (pixels clearly darker than the page)
    let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      if (g[y * gw + x] < mean - 45) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    let crop = null, out = c;
    if (x1 > x0 && y1 > y0) {
      const pad = Math.round(0.04 * Math.max(gw, gh));
      const cx0 = Math.max(0, (x0 - pad) * step), cy0 = Math.max(0, (y0 - pad) * step);
      const cx1 = Math.min(w, (x1 + pad) * step), cy1 = Math.min(h, (y1 + pad) * step);
      if ((cx1 - cx0) * (cy1 - cy0) < 0.85 * w * h) {
        crop = { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 };
        out = document.createElement("canvas");
        out.width = crop.w; out.height = crop.h;
        out.getContext("2d").drawImage(c, cx0, cy0, crop.w, crop.h, 0, 0, crop.w, crop.h);
      }
    }
    const blob = await new Promise((r) => out.toBlob(r, "image/jpeg", 0.85));
    return { file: new File([blob], "working.jpg", { type: "image/jpeg" }), sharpness: Math.round(sharpness),
             blurry: sharpness < 40, cropped: !!crop, originalKB: Math.round(file.size / 1024),
             finalKB: Math.round(blob.size / 1024), width: out.width, height: out.height };
  }

  // ---------------------------------------------------------------- #30 audio: trim silence by volume, 16 kHz mono WAV
  async function prepareAudio(blob) {
    const buf = await blob.arrayBuffer();
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await ac.decodeAudioData(buf.slice(0));
    ac.close();
    const rate = 16000;
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
    const src = off.createBufferSource();
    src.buffer = decoded; src.connect(off.destination); src.start();
    const mono = (await off.startRendering()).getChannelData(0);
    const win = Math.round(rate * 0.02);
    let first = -1, last = -1;
    for (let i = 0; i + win <= mono.length; i += win) {
      let s = 0;
      for (let j = i; j < i + win; j++) s += mono[j] * mono[j];
      if (Math.sqrt(s / win) > 0.015) { if (first < 0) first = i; last = i + win; }
    }
    const pad = Math.round(rate * 0.25);
    const start = first < 0 ? 0 : Math.max(0, first - pad);
    const end = last < 0 ? mono.length : Math.min(mono.length, last + pad);
    const pcm = mono.subarray(start, end);
    const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); wav.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
    wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
    wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true);
    str(36, "data"); wav.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return { file: new File([wav.buffer], "speech.wav", { type: "audio/wav" }),
             seconds: +(pcm.length / rate).toFixed(1), trimmedSeconds: +((mono.length - pcm.length) / rate).toFixed(1),
             silent: first < 0 };
  }

  // ---------------------------------------------------------------- recorder helper
  function recorder(onDone) {
    let rec = null, stream = null;
    return {
      get recording() { return rec && rec.state === "recording"; },
      async toggle() {
        if (rec && rec.state === "recording") { rec.stop(); return; }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const raw = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          try { onDone(await prepareAudio(raw)); }
          catch { onDone({ file: new File([raw], "speech.webm", { type: "audio/webm" }), seconds: null, trimmedSeconds: 0 }); }
        };
        rec.start();
      },
    };
  }

  // ---------------------------------------------------------------- #11 bar model + number line (SVG, drawn by code)
  const NS = "http://www.w3.org/2000/svg";
  const el = (name, attrs, text) => {
    const e = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (text != null) e.textContent = text;
    return e;
  };
  function drawVisual(v) {
    if (!v || !v.parts || !v.parts.length) return null;
    const fr = [...v.parts, v.result];
    const labels = v.parts.map((p) => `${p[0]}/${p[1]}`).concat([`= ${v.result[0]}/${v.result[1]}`]);
    const W = 520, barH = 26, gap = 14, left = 90;
    const maxVal = Math.max(1, ...fr.map((p) => p[0] / p[1]));
    const unit = (W - left - 20) / Math.ceil(maxVal);
    const H = fr.length * (barH + gap) + 60;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "vis", role: "img",
      "aria-label": `Bar model: ${labels.join(" ")} (operation ${v.op || "none"})` });
    fr.forEach((p, i) => {
      const y = 10 + i * (barH + gap);
      const den = v.common_denominator && p[1] <= v.common_denominator ? v.common_denominator : p[1];
      const filled = (p[0] / p[1]) * den;
      const wholes = Math.max(1, Math.ceil(p[0] / p[1]));
      svg.appendChild(el("text", { x: 4, y: y + barH * 0.7, class: "vis-label" }, i === fr.length - 1 ? `result ${p[0]}/${p[1]}` : `${p[0]}/${p[1]}`));
      for (let k = 0; k < wholes * den; k++) {
        const cw = unit / den;
        svg.appendChild(el("rect", { x: left + k * cw, y, width: cw, height: barH,
          class: k < filled ? (i === fr.length - 1 ? "vis-res" : "vis-on") : "vis-off" }));
      }
    });
    // number line 0..ceil(max)
    const ly = H - 30;
    svg.appendChild(el("line", { x1: left, y1: ly, x2: left + unit * Math.ceil(maxVal), y2: ly, class: "vis-axis" }));
    for (let t = 0; t <= Math.ceil(maxVal); t++) {
      svg.appendChild(el("line", { x1: left + t * unit, y1: ly - 6, x2: left + t * unit, y2: ly + 6, class: "vis-axis" }));
      svg.appendChild(el("text", { x: left + t * unit - 3, y: ly + 20, class: "vis-label" }, String(t)));
    }
    fr.forEach((p, i) => {
      const x = left + (p[0] / p[1]) * unit;
      svg.appendChild(el("circle", { cx: x, cy: ly, r: 5, class: i === fr.length - 1 ? "vis-res" : "vis-on" }));
    });
    svg.appendChild(el("text", { x: 4, y: ly + 4, class: "vis-label" }, "number line"));
    return svg;
  }

  return { preparePhoto, prepareAudio, recorder, drawVisual };
})();
