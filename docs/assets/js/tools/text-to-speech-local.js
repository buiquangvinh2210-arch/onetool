/**
 * Giọng đọc chạy trên máy người dùng: VieNeu-TTS v3 Turbo (Apache-2.0).
 * Không cần khóa, không hạn mức. Mô hình ~272 MB chỉ tải khi người dùng bấm tạo giọng.
 */
window.OTLocalTTS = (function () {
  "use strict";

  const SIZE_MB = 272;
  /* id phải trùng tên giọng trong thư viện. */
  const VOICES = [
    { id: "Mai Anh", name: "Mai Anh", gender: "female", hint: "Nữ miền Bắc · tin tức" },
    { id: "Trúc Ly", name: "Trúc Ly", gender: "female", hint: "Nữ miền Bắc · tự nhiên" },
    { id: "Quỳnh Anh", name: "Quỳnh Anh", gender: "female", hint: "Nữ miền Bắc · đọc truyện" },
    { id: "Thùy Dung", name: "Thùy Dung", gender: "female", hint: "Nữ miền Nam · tin tức" },
    { id: "Kim Thanh", name: "Kim Thanh", gender: "female", hint: "Nữ miền Nam · đọc truyện" },
    { id: "Ngọc Trân", name: "Ngọc Trân", gender: "female", hint: "Nữ miền Trung · tự nhiên" },
    { id: "Hải Đăng", name: "Hải Đăng", gender: "male", hint: "Nam miền Bắc · tự nhiên" },
    { id: "Minh Đức", name: "Minh Đức", gender: "male", hint: "Nam miền Bắc · tin tức" },
    { id: "Thiện Minh", name: "Thiện Minh", gender: "male", hint: "Nam miền Bắc · kể chuyện" },
    { id: "Minh Triết", name: "Minh Triết", gender: "male", hint: "Nam miền Nam · tin tức" },
    { id: "Đức Trí", name: "Đức Trí", gender: "male", hint: "Nam miền Nam · đọc truyện" },
    { id: "Quang Sơn", name: "Quang Sơn", gender: "male", hint: "Nam miền Trung · tự nhiên" }
  ];

  let libPromise = null;
  let tts = null;
  let ready = false;
  let onDownload = null;

  function lib() {
    if (!libPromise) {
      const url = new URL((window.OT_BASE || "..") + "/assets/vendor/vieneu-0.5.0/index.js", location.href).href;
      libPromise = import(url).catch((e) => {
        libPromise = null;
        throw e;
      });
    }
    return libPromise;
  }

  /** "ready": dùng ngay; "download": cần tải mô hình; "unsupported": trình duyệt/máy không chạy được. */
  async function state() {
    const L = await lib();
    if (!L.isSupported()) return "unsupported";
    if (ready) return "ready";
    try {
      const cache = await caches.open(L.CACHE_NAME);
      const hits = await Promise.all(Object.values(L.MODEL_FILES).map((f) => cache.match(f.url)));
      return hits.every(Boolean) ? "ready" : "download";
    } catch (_) {
      return "download";
    }
  }

  /**
   * opts: { voice, signal, onProgress({ phase: "download" | "speak", pct }) }
   */
  async function synthesize(text, opts) {
    const L = await lib();
    if (!L.isSupported()) throw new Error("Trình duyệt hoặc máy này không chạy được giọng trên máy. Hãy dùng giọng trực tuyến.");
    if (!tts) tts = new L.VieneuTTS({ onProgress: (p) => onDownload && onDownload(p) });
    const report = opts.onProgress || (() => {});
    if (!ready) {
      onDownload = (p) => {
        if (!(opts.signal && opts.signal.aborted)) report({ phase: "download", pct: Math.floor((p.loaded / p.total) * 100) });
      };
      /* Bấm Dừng khi đang tải → ngắt tải luôn, không để tải ngầm. */
      const engine = tts;
      const stopLoad = () => engine.dispose();
      if (opts.signal) opts.signal.addEventListener("abort", stopLoad, { once: true });
      try {
        await engine.load();
        ready = true;
      } catch (e) {
        engine.dispose();
        tts = null;
        if (opts.signal && opts.signal.aborted) throw e;
        console.warn("[tts-local]", e);
        throw new Error("Không tải được giọng trên máy. Kiểm tra mạng và dung lượng trống rồi thử lại, hoặc dùng giọng trực tuyến.");
      } finally {
        if (opts.signal) opts.signal.removeEventListener("abort", stopLoad);
        onDownload = null;
      }
    }
    let expected = 0;
    let got = 0;
    report({ phase: "speak", pct: 0 });
    try {
      const out = await tts.synthesize(text, {
        voice: opts.voice,
        signal: opts.signal,
        onEstimate: (e) => (expected = e.seconds),
        onAudio: (piece) => {
          got += piece.length / 48000;
          if (expected) report({ phase: "speak", pct: Math.min(99, Math.floor((got / expected) * 100)) });
        }
      });
      if (!out.audio.length) throw new Error("empty audio");
      const blob = L.toWav(out.audio, out.sampleRate);
      return { blob, mime: "audio/wav", meta: { provider: "local", voice: opts.voice } };
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      console.warn("[tts-local]", e);
      /* Worker có thể đã chết (hết bộ nhớ) — lần sau khởi động lại từ bộ nhớ đệm. */
      tts.dispose();
      tts = null;
      ready = false;
      throw new Error("Máy không tạo được giọng (có thể thiếu bộ nhớ). Thử đoạn ngắn hơn hoặc dùng giọng trực tuyến.");
    }
  }

  return { VOICES, SIZE_MB, state, synthesize };
})();
