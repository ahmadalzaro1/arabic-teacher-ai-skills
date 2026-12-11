import { SpeechSegments } from "./salma-speech-segments.mjs";

const live = document.querySelector("#salma-live");
const record = live.querySelector("#record");
const stop = live.querySelector("#stop");
const example = live.querySelector("#example");
const modelSelect = live.querySelector("#reading-model");
const status = live.querySelector("#recording-status");
const transcript = live.querySelector("#reading-result");
const output = live.querySelector("#reading-text");
const provisional = live.querySelector("#reading-draft");
const audioSource = new URL("./salma-audio-worklet.js", import.meta.url);

let reading = null;

function controls() {
  const available = !!window.AudioContext && !!window.AudioWorkletNode;
  record.disabled = !!reading || !available || !navigator.mediaDevices?.getUserMedia;
  stop.disabled = !reading?.capturing;
  example.disabled = !!reading || !available;
  modelSelect.disabled = !!reading || modelSelect.options.length < 2;
}

function report(current) {
  if (current.failed) {
    status.textContent = "تعذّر تشكيل جزء من القراءة. يمكنك إعادة المحاولة.";
  } else if (current.capturing) {
    status.textContent = "جارٍ الاستماع… تظهر الحركات تلقائيًا أثناء القراءة وبعد الوقفات القصيرة.";
  } else if (current.flushing || current.pumping || current.queue.length) {
    status.textContent = "جارٍ تشكيل الجزء الأخير…";
  } else {
    status.textContent = current.completed
      ? "اكتمل التفريغ. راجع الكلمات والحركات."
      : "لم يُلتقط كلام واضح. جرّب القراءة مرة أخرى.";
  }
}

async function pcmAt16k(samples, sampleRate) {
  if (sampleRate === 16_000) return samples;
  const length = Math.ceil(samples.length * 16_000 / sampleRate);
  const offline = new OfflineAudioContext(1, length, 16_000);
  const source = offline.createBufferSource();
  source.buffer = offline.createBuffer(1, samples.length, sampleRate);
  source.buffer.copyToChannel(samples, 0);
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

async function pump(current) {
  if (current.pumping) return;
  current.pumping = true;
  while (reading === current && (current.queue.length || current.draft)) {
    const { id, final, samples } = current.queue.shift() ?? current.draft;
    if (!final) current.draft = null;
    try {
      const pcm = await pcmAt16k(samples, current.context.sampleRate);
      const response = await fetch("/api/transcribe?model=" + encodeURIComponent(current.model), {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: pcm,
        signal: AbortSignal.any([current.abort.signal, AbortSignal.timeout(90_000)])
      });
      if (!response.ok) throw new Error("Local model request failed");
      const { text } = await response.json();
      if (reading !== current) break;

      if (final) {
        if (text.trim()) {
          output.append(document.createTextNode((current.completed ? " " : "") + text.trim()));
          current.completed = true;
          transcript.hidden = false;
        }
        provisional.textContent = "";
        provisional.hidden = true;
      } else if (text.trim() && !current.queue.some((chunk) => chunk.id === id)) {
        provisional.textContent = text;
        provisional.hidden = false;
        transcript.hidden = false;
      }
    } catch {
      if (reading === current && final) current.failed = true;
    }
    if (reading === current) report(current);
  }
  current.pumping = false;
  if (reading === current && !current.capturing && !current.flushing) {
    report(current);
    reading = null;
    controls();
  }
}

function enqueue(current, chunk) {
  if (chunk.final) {
    current.queue.push(chunk);
    if (current.draft?.id === chunk.id) current.draft = null;
  } else {
    current.draft = chunk;
  }
  void pump(current);
}

function release(current) {
  current.mic?.getTracks().forEach((track) => track.stop());
  current.source?.disconnect();
  current.node?.disconnect();
  if (current.context.state !== "closed") void current.context.close();
}

function finish(current) {
  if (reading !== current || !current.capturing) return;
  current.capturing = false;
  current.flushing = true;
  current.node.port.postMessage("flush");
  controls();
  report(current);
}

async function start(useExample) {
  if (reading) return;
  const current = {
    context: new AudioContext(),
    abort: new AbortController(),
    model: modelSelect.value,
    queue: [],
    draft: null,
    capturing: false,
    flushing: false,
    pumping: false,
    completed: false,
    failed: false
  };
  reading = current;
  controls();
  output.textContent = "";
  provisional.textContent = "";
  provisional.hidden = true;
  transcript.hidden = true;
  status.textContent = useExample ? "جارٍ تحميل قراءة سلمى…" : "بانتظار إذن الميكروفون…";
  try {
    await current.context.resume();
    await current.context.audioWorklet.addModule(audioSource);
    current.node = new AudioWorkletNode(current.context, "salma-capture");
    const segmenter = new SpeechSegments((chunk) => enqueue(current, chunk));
    current.node.port.onmessage = ({ data }) => {
      if (reading !== current) return;
      if (data.finished) {
        segmenter.finish();
        current.flushing = false;
        release(current);
        void pump(current);
      } else {
        segmenter.push(data.frame, data.rms);
      }
    };
    if (useExample) {
      const encoded = document.querySelector("audio source").src.split(",", 2)[1];
      const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      current.source = current.context.createBufferSource();
      current.source.buffer = await current.context.decodeAudioData(bytes.buffer);
      current.source.connect(current.context.destination);
      current.source.onended = () => finish(current);
    } else {
      current.mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      current.source = current.context.createMediaStreamSource(current.mic);
    }
    current.source.connect(current.node);
    current.node.connect(current.context.destination);
    current.capturing = true;
    if (useExample) current.source.start();
    controls();
    report(current);
  } catch {
    release(current);
    reading = null;
    controls();
    status.textContent = useExample
      ? "تعذّر تشغيل القراءة الاصطناعية."
      : "تعذّر فتح الميكروفون. تحقّق من إذن المتصفّح أو جرّب القراءة الاصطناعية.";
  }
}

async function enableLocalDemo() {
  if (location.hostname !== "127.0.0.1") return;
  try {
    const response = await fetch("/api/status");
    if (!response.ok) return;
    const { models } = await response.json();
    if (!models?.length) return;
    for (const { id, label } of models) modelSelect.add(new Option(label, id));
  } catch {
    return;
  }

  document.querySelector("#local-setup").hidden = true;
  live.hidden = false;
  controls();
  record.addEventListener("click", () => void start(false));
  stop.addEventListener("click", () => finish(reading));
  example.addEventListener("click", () => void start(true));
  window.addEventListener("pagehide", () => {
    if (!reading) return;
    const current = reading;
    reading = null;
    current.abort.abort();
    release(current);
  });
}

void enableLocalDemo();
