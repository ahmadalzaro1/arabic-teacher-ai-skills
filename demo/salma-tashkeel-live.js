"use strict";

const live = document.querySelector("#salma-live");
const record = live.querySelector("#record");
const stop = live.querySelector("#stop");
const example = live.querySelector("#example");
const status = live.querySelector("#recording-status");
const transcript = live.querySelector("#reading-result");
const output = live.querySelector("#reading-text");
let recorder;
let sendOnStop = false;
let busy = false;

function controls() {
  const capturing = recorder?.state === "recording";
  record.disabled = busy || capturing || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder;
  stop.disabled = busy || !capturing;
  example.disabled = busy || capturing;
}

async function startRecording() {
  busy = true;
  controls();
  sendOnStop = false;
  transcript.hidden = true;
  status.textContent = "بانتظار إذن الميكروفون…";
  let release;
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    let timer;
    const leave = () => {
      sendOnStop = false;
      release();
    };
    release = () => {
      clearTimeout(timer);
      mic.getTracks().forEach((track) => track.stop());
      window.removeEventListener("pagehide", leave);
    };
    const chunks = [];
    recorder = new MediaRecorder(mic);
    timer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 30_000);
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener("error", () => { sendOnStop = false; });
    recorder.addEventListener("stop", () => {
      release();
      recorder = null;
      busy = false;
      if (sendOnStop && chunks.length) {
        void transcribe(new Blob(chunks, { type: chunks[0].type }));
      } else {
        status.textContent = "انتهى التسجيل. اقرأ جملة أقصر واضغط «أوقف التسجيل وفرّغه» قبل مرور ٣٠ ثانية.";
        controls();
      }
    }, { once: true });
    window.addEventListener("pagehide", leave, { once: true });
    recorder.start();
    status.textContent = "جارٍ التسجيل… اقرأ جملة أو القصة كاملة، ثم أوقف التسجيل.";
  } catch {
    release?.();
    recorder = null;
    status.textContent = "تعذّر فتح الميكروفون. تحقّق من إذن المتصفّح أو جرّب القراءة الاصطناعية.";
  } finally {
    busy = false;
    controls();
  }
}

async function transcribe(clip) {
  busy = true;
  controls();
  transcript.hidden = true;
  status.textContent = "جارٍ التشكيل على هذا الجهاز…";
  const started = performance.now();
  try {
    const audio = new OfflineAudioContext(1, 1, 16_000);
    const decoded = await audio.decodeAudioData(await clip.arrayBuffer());
    const samples = decoded.getChannelData(0);
    const response = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: samples,
      signal: AbortSignal.timeout(90_000)
    });
    if (!response.ok) throw new Error("Local model request failed");
    const { text } = await response.json();
    output.textContent = text;
    transcript.hidden = false;
    const seconds = new Intl.NumberFormat("ar-JO", { maximumFractionDigits: 1 })
      .format((performance.now() - started) / 1000);
    status.textContent = "اكتمل التفريغ خلال " + seconds + " ثانية. راجع الكلمات والحركات.";
  } catch {
    status.textContent = "تعذّر التفريغ. جرّب تسجيلًا أقصر أو تحقّق من تشغيل الخادم المحلي.";
  } finally {
    busy = false;
    controls();
  }
}

async function enableLocalDemo() {
  if (location.hostname !== "127.0.0.1") return;
  try {
    const response = await fetch("/api/status");
    if (!response.ok) return;
    const { ready, model } = await response.json();
    if (!ready) return;
    live.querySelector("#reading-model").textContent = model;
  } catch {
    return;
  }

  document.querySelector("#local-setup").hidden = true;
  live.hidden = false;
  controls();
  record.addEventListener("click", startRecording);
  stop.addEventListener("click", () => {
    sendOnStop = true;
    busy = true;
    recorder.stop();
    controls();
  });
  example.addEventListener("click", async () => {
    busy = true;
    controls();
    try {
      const encoded = document.querySelector("audio source").src.split(",", 2)[1];
      const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      await transcribe(new Blob([bytes], { type: "audio/mpeg" }));
    } catch {
      busy = false;
      status.textContent = "تعذّر تحميل القراءة الاصطناعية.";
      controls();
    }
  });
}

void enableLocalDemo();
