/**
 * TTS tiếng Việt UI.
 */
(function () {
  const S = window.OTTextToSpeech;
  if (!S) return;
  const L = window.OTLocalTTS;

  const SAMPLES = {
    chao: "Xin chào, đây là giọng đọc tiếng Việt trên OneTool. Bạn có thể nghe thử ngay hoặc tạo file WAV để tải về máy.",
    hoc: "Hôm nay chúng ta học từ mới: kiên trì. Kiên trì nghĩa là không bỏ cuộc, làm đều đặn mỗi ngày cho đến khi thành thạo.",
    qc: "OneTool giúp bạn xử lý PDF, ảnh và media ngay trên trình duyệt. Nhanh, miễn phí, giao diện tiếng Việt rõ ràng."
  };

  const els = {
    input: document.getElementById("inputText"),
    charMeta: document.getElementById("charMeta"),
    voiceGrid: document.getElementById("voiceGrid"),
    speedRange: document.getElementById("speedRange"),
    speedVal: document.getElementById("speedVal"),
    previewBtn: document.getElementById("previewBtn"),
    runBtn: document.getElementById("runBtn"),
    stopBtn: document.getElementById("stopBtn"),
    downloadBtn: document.getElementById("downloadBtn"),
    status: document.getElementById("status"),
    progress: document.getElementById("progressBar"),
    audio: document.getElementById("audioEl"),
    canvas: document.getElementById("waveCanvas"),
    playerMeta: document.getElementById("playerMeta"),
    fileInput: document.getElementById("fileInput"),
    sources: document.getElementById("sourceGroup"),
    styleRow: document.getElementById("styleRow"),
    noteCloud: document.getElementById("noteCloud"),
    noteLocal: document.getElementById("noteLocal")
  };

  /* "cloud": máy chủ OneTool; "local": VieNeu-TTS chạy trên máy người dùng. */
  let source = "cloud";
  const picked = { cloud: "Kore", local: "Mai Anh" };
  let localState = "";
  let voice = picked.cloud;
  let aborter = null;
  let style = "natural";
  let blob = null;
  let objectUrl = "";
  let busy = false;
  let cloudReady = true;
  let waveTimer = 0;
  /* Tốc độ đã "nướng" vào file (Google Cloud) thì phát ở 1×; nguồn khác chỉnh bằng playbackRate. */
  let bakedRate = false;
  let madeWith = "";
  const ctx = els.canvas.getContext("2d");

  function fmt(n) {
    return Number(n || 0).toLocaleString(document.documentElement.lang === "en" ? "en-US" : "vi-VN");
  }

  function setStatus(msg, kind) {
    els.status.textContent = msg;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-err", kind === "err");
  }

  function speed() {
    return Number(els.speedRange.value || 100) / 100;
  }

  function voices() {
    return source === "local" ? L.VOICES : S.VOICES;
  }

  function synth(text) {
    if (source !== "local") return S.synthesize(text, { voice, style, rate: speed() });
    aborter = new AbortController();
    els.stopBtn.disabled = false;
    return L.synthesize(text, {
      voice,
      signal: aborter.signal,
      onProgress: (p) => {
        if (p.phase === "download") setStatus("Đang tải giọng về máy (chỉ lần đầu): " + p.pct + "%…");
        else setStatus("Đang tạo giọng trên máy bạn: " + p.pct + "%…");
      }
    })
      .then((res) => {
        localState = "ready";
        return res;
      })
      .finally(() => {
        aborter = null;
        renderActions();
      });
  }

  function renderActions() {
    const needDownload = source === "local" && localState === "download";
    els.previewBtn.textContent = needDownload ? "Tải giọng & nghe thử" : "Nghe thử";
    els.runBtn.textContent = needDownload ? "Tải giọng & tạo file" : "Tạo file âm thanh";
  }

  async function setSource(next) {
    if (next === source || busy || previewBusy) return;
    stopAll();
    picked[source] = voice;
    source = next;
    voice = picked[source];
    const local = source === "local";
    els.sources.querySelectorAll("[data-source]").forEach((b) => {
      const on = b.dataset.source === source;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-checked", String(on));
    });
    /* Giọng trên máy đã có sẵn phong cách theo từng giọng. */
    els.styleRow.hidden = local;
    els.noteCloud.hidden = local;
    els.noteLocal.hidden = !local;
    renderVoices();
    renderActions();
    setStatus("Chọn giọng rồi bấm nghe thử hoặc tạo file.");
    if (!local) return;
    try {
      localState = await L.state();
    } catch (_) {
      localState = "download";
    }
    if (source !== "local") return;
    if (localState === "unsupported") {
      await setSource("cloud");
      els.sources.querySelector('[data-source="local"]').disabled = true;
      setStatus("Trình duyệt hoặc máy này không chạy được giọng trên máy. Hãy dùng giọng trực tuyến.", "err");
      return;
    }
    renderActions();
  }

  function currentVoice() {
    return voices().find((v) => v.id === voice) || voices()[0];
  }

  function updateChars() {
    const n = (els.input.value || "").length;
    els.charMeta.textContent = fmt(n) + " / " + fmt(S.MAX_CHARS) + " ký tự";
  }

  function drawWave(playing) {
    const w = els.canvas.width;
    const h = els.canvas.height;
    ctx.clearRect(0, 0, w, h);
    const bars = 42;
    const gap = 4;
    const bw = (w - gap * (bars - 1)) / bars;
    const t = playing ? Date.now() / 220 : 0;
    for (let i = 0; i < bars; i++) {
      const amp = playing
        ? 0.25 + 0.75 * Math.abs(Math.sin(t + i * 0.33))
        : 0.18 + (i % 5) * 0.05;
      const bh = Math.max(8, amp * (h - 16));
      const x = i * (bw + gap);
      const y = (h - bh) / 2;
      ctx.fillStyle = playing ? "rgba(167, 139, 250, 0.95)" : "rgba(255,255,255,0.22)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, 4);
      else ctx.rect(x, y, bw, bh);
      ctx.fill();
    }
  }

  function startWave() {
    stopWave();
    const tick = () => {
      drawWave(true);
      waveTimer = requestAnimationFrame(tick);
    };
    tick();
  }

  function stopWave() {
    if (waveTimer) cancelAnimationFrame(waveTimer);
    waveTimer = 0;
    drawWave(false);
  }

  function setBlob(next, meta) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    blob = next;
    objectUrl = next ? URL.createObjectURL(next) : "";
    els.audio.src = objectUrl;
    bakedRate = !!(meta && meta.provider === "google-cloud");
    applyPlaybackRate();
    els.downloadBtn.disabled = !next;
    const kb = next ? (next.size / 1024).toFixed(0) + " KB" : "";
    const ext = next && ((next.type || "").includes("mpeg") || (next.type || "").includes("mp3")) ? "MP3" : "WAV";
    els.downloadBtn.textContent = "Tải " + ext;
    els.playerMeta.textContent = next
      ? "File " + ext + " · " + kb + (meta && meta.provider === "basic" ? " · giọng dự phòng" : "")
      : "Chưa có file — bấm Tạo file âm thanh.";
  }

  function settingsKey() {
    return source + "|" + voice + "|" + style + "|" + speed();
  }

  function applyPlaybackRate() {
    els.audio.playbackRate = bakedRate ? 1 : speed();
  }

  function hintIfChanged() {
    if (blob && madeWith && madeWith !== settingsKey()) {
      setStatus("Đã đổi giọng/tốc độ. Bấm Tạo file âm thanh lại để áp dụng vào file tải về.", "");
    }
  }

  function renderVoices() {
    els.voiceGrid.innerHTML = voices().map((v) => {
      const on = v.id === voice ? " is-on" : "";
      const initial = v.name.slice(0, 1);
      return (
        '<button type="button" class="tts-voice' +
        on +
        '" data-voice="' +
        v.id +
        '" data-gender="' +
        v.gender +
        '" role="radio" aria-checked="' +
        (v.id === voice) +
        '"><span class="tts-avatar">' +
        initial +
        "</span><span><strong>" +
        v.name +
        "</strong><em>" +
        v.hint +
        "</em></span></button>"
      );
    }).join("");
  }

  function stopAll() {
    if (aborter) aborter.abort();
    S.stopBrowser();
    try {
      previewAudio.pause();
    } catch (_) {}
    try {
      els.audio.pause();
      els.audio.currentTime = 0;
    } catch (_) {}
    stopWave();
    els.stopBtn.disabled = true;
  }

  /* Đoạn đầu văn bản (≤ PREVIEW_MAX ký tự, cắt ở cuối câu) để nghe thử nhanh. */
  const PREVIEW_MAX = 220;
  function previewSnippet(text) {
    if (text.length <= PREVIEW_MAX) return text;
    const head = text.slice(0, PREVIEW_MAX);
    const cut = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "), head.lastIndexOf("\n"));
    if (cut >= 60) return head.slice(0, cut + 1).trim();
    const sp = head.lastIndexOf(" ");
    return (sp > 60 ? head.slice(0, sp) : head).trim() + "…";
  }

  /* Bản nghe thử đã tạo: voice|style|đoạn → object URL, đổi qua lại giọng không phải tạo lại. */
  const previewCache = new Map();
  const previewAudio = new Audio();
  previewAudio.addEventListener("play", () => {
    startWave();
    els.stopBtn.disabled = false;
  });
  previewAudio.addEventListener("pause", stopWave);
  previewAudio.addEventListener("ended", () => {
    stopWave();
    els.stopBtn.disabled = true;
  });
  let previewBusy = false;

  async function previewServer(snippet) {
    const key = source + "|" + voice + "|" + style + "|" + snippet;
    let url = previewCache.get(key);
    if (!url) {
      const res = await synth(snippet);
      if (res.meta && res.meta.provider === "basic") throw new Error("BASIC_VOICE");
      url = URL.createObjectURL(res.blob);
      previewCache.set(key, url);
      if (previewCache.size > 24) {
        const first = previewCache.keys().next().value;
        URL.revokeObjectURL(previewCache.get(first));
        previewCache.delete(first);
      }
    }
    previewAudio.src = url;
    previewAudio.playbackRate = speed();
    await previewAudio.play();
  }

  async function preview() {
    const text = els.input.value.trim();
    if (!text) {
      setStatus("Nhập văn bản trước khi nghe thử.", "err");
      return;
    }
    if (previewBusy || busy) return;
    stopAll();
    const snippet = previewSnippet(text);
    const name = currentVoice().name;
    previewBusy = true;
    els.previewBtn.disabled = true;
    setStatus("Đang tạo bản nghe thử giọng " + name + "…");
    try {
      await previewServer(snippet);
      setStatus(
        "Đang nghe thử giọng " + name + (snippet.length < text.length ? " (đoạn đầu)" : "") + ". Bấm Tạo file âm thanh để có cả bài.",
        "ok"
      );
      return;
    } catch (e) {
      if (e && e.name === "AbortError") {
        setStatus("Đã dừng.", "");
        return;
      }
      if (source === "local") {
        setStatus((e && e.message) || "Không nghe thử được.", "err");
        return;
      }
      if (!("speechSynthesis" in window) || !S.hasBrowserVi()) {
        setStatus(
          e && e.message === "BASIC_VOICE"
            ? "Giọng chính đang quá tải, chưa nghe thử được giọng " + name + ". Muốn nghe ngay, chọn Giọng trên máy ở trên."
            : (e && e.message) || "Không nghe thử được.",
          "err"
        );
        return;
      }
    } finally {
      previewBusy = false;
      els.previewBtn.disabled = false;
    }
    /* Server lỗi/quá tải → đọc tạm bằng giọng tiếng Việt của máy. */
    try {
      S.previewBrowser(text, { gender: currentVoice().gender, rate: speed(), voice });
      els.stopBtn.disabled = false;
      startWave();
      setStatus("Giọng chính đang bận nên tạm đọc bằng giọng tiếng Việt của máy (chỉ 1 giọng). Muốn có nhiều giọng ngay, chọn Giọng trên máy ở trên.", "err");
      const uEnd = () => {
        stopWave();
        els.stopBtn.disabled = true;
      };
      if (window.speechSynthesis) {
        const waitEnd = setInterval(() => {
          if (!speechSynthesis.speaking) {
            clearInterval(waitEnd);
            uEnd();
          }
        }, 300);
      }
    } catch (e) {
      setStatus(e.message || "Không nghe thử được.", "err");
    }
  }

  async function createFile() {
    const text = els.input.value.trim();
    if (!text) {
      setStatus("Nhập văn bản trước khi tạo file.", "err");
      return;
    }
    if (busy || previewBusy) return;
    busy = true;
    els.runBtn.disabled = true;
    els.progress.hidden = false;
    stopAll();
    const long = text.length > 1500;
    setStatus(long ? "Đang tạo giọng đọc cho đoạn dài, có thể mất 20–60 giây…" : "Đang tạo giọng đọc…");
    window.OTToolEvent && window.OTToolEvent("start", { chars: text.length, voice: voice });
    try {
      const res = await synth(text);
      madeWith = settingsKey();
      setBlob(res.blob, res.meta);
      window.OTToolEvent && window.OTToolEvent("success", {
        provider: (res.meta && res.meta.provider) || "",
        /* Dùng chiều "Error message" có sẵn trong GA4 để đếm số lần phải dùng giọng dự phòng. */
        ...(res.meta && res.meta.provider === "basic" ? { error_message: "backup voice" } : {})
      });
      els.audio.play().catch(() => {});
      els.stopBtn.disabled = false;
      startWave();
      if (res.meta && res.meta.provider === "basic") {
        setStatus(
          "Giọng chính đang quá tải nên đã dùng giọng dự phòng (1 giọng, không đổi được giọng). Muốn có nhiều giọng ngay, chọn Giọng trên máy ở trên.",
          "err"
        );
      } else {
        setStatus("Đã tạo file giọng " + currentVoice().name + ". Nghe bên phải hoặc tải về.", "ok");
      }
    } catch (e) {
      if (e && e.name === "AbortError") {
        setStatus("Đã dừng.", "");
        return;
      }
      window.OTToolEvent && window.OTToolEvent("error", { error_message: e.message || String(e) });
      setStatus(e.message || "Không tạo được file.", "err");
    } finally {
      busy = false;
      els.runBtn.disabled = false;
      els.progress.hidden = true;
    }
  }

  renderVoices();
  updateChars();
  drawWave(false);

  els.voiceGrid.addEventListener("click", (e) => {
    const btn = e.target.closest(".tts-voice");
    if (!btn || busy || previewBusy) return;
    const wasPreviewing = !previewAudio.paused;
    voice = btn.dataset.voice;
    renderVoices();
    /* Đang nghe thử mà đổi giọng → nghe luôn giọng mới để so sánh. */
    if (wasPreviewing) preview();
    else hintIfChanged();
  });

  document.querySelectorAll(".tts-style").forEach((btn) => {
    btn.addEventListener("click", () => {
      style = btn.dataset.style;
      document.querySelectorAll(".tts-style").forEach((b) => b.classList.toggle("is-on", b === btn));
      hintIfChanged();
    });
  });

  if (L && els.sources) {
    els.sources.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-source]");
      if (btn) setSource(btn.dataset.source);
    });
  }

  els.speedRange.addEventListener("input", () => {
    const r = speed();
    els.speedVal.textContent = r.toFixed(2).replace(/0$/, "") + "×";
    applyPlaybackRate();
    hintIfChanged();
  });

  els.input.addEventListener("input", updateChars);
  els.previewBtn.addEventListener("click", preview);
  els.runBtn.addEventListener("click", createFile);
  els.stopBtn.addEventListener("click", () => {
    stopAll();
    setStatus("Đã dừng.", "");
  });

  els.downloadBtn.addEventListener("click", () => {
    if (!blob) return;
    const mp3 = (blob.type || "").includes("mpeg") || (blob.type || "").includes("mp3");
    const name = mp3 ? "onetool-giong-doc.mp3" : "onetool-giong-doc.wav";
    if (window.OT && OT.downloadBlob) OT.downloadBlob(blob, name);
    else {
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = name;
      a.click();
    }
    setStatus("Đã tải " + name, "ok");
  });

  document.getElementById("sampleBtn")?.addEventListener("click", () => {
    els.input.value = SAMPLES.chao;
    updateChars();
  });
  document.querySelectorAll("[data-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      els.input.value = SAMPLES[btn.dataset.sample] || SAMPLES.chao;
      updateChars();
    });
  });
  document.getElementById("clearBtn")?.addEventListener("click", () => {
    els.input.value = "";
    updateChars();
    stopAll();
    setBlob(null);
  });
  document.getElementById("fileBtn")?.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", async () => {
    const f = els.fileInput.files && els.fileInput.files[0];
    if (!f) return;
    const txt = await f.text();
    els.input.value = txt.slice(0, S.MAX_CHARS);
    updateChars();
    els.fileInput.value = "";
  });

  els.audio.addEventListener("play", () => {
    startWave();
    els.stopBtn.disabled = false;
  });
  els.audio.addEventListener("pause", stopWave);
  els.audio.addEventListener("ended", () => {
    stopWave();
    els.stopBtn.disabled = true;
  });

  if (window.speechSynthesis) {
    speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
    speechSynthesis.getVoices();
  }

  S.probeHealth().then((h) => {
    cloudReady = !!(h && h.ready);
    if (cloudReady) return;
    setStatus("Tạo file WAV cần cập nhật Worker (POST /tts). Vẫn nghe thử được trên máy.", "err");
  });
})();
