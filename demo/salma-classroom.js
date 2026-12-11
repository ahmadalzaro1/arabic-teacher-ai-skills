"use strict";

const byId = (id) => document.getElementById(id);
const listenAudio = new Audio();
const numbers = new Intl.NumberFormat("ar-JO");
const feedback = (element, text, state = "") => {
  element.textContent = text;
  element.dataset.state = state;
};

async function playClip(filename, message) {
  byId("story-audio").pause();
  byId("reading-playback").pause();
  listenAudio.src = "./audio/" + filename + ".mp3";
  try {
    await listenAudio.play();
  } catch {
    feedback(message, "تعذّر تشغيل المقطع. اطلب من المعلّم أن يقرأه لك.", "retry");
  }
}

const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
function activate(tab, focus = false) {
  for (const candidate of tabs) {
    const active = candidate === tab;
    candidate.setAttribute("aria-selected", String(active));
    candidate.tabIndex = active ? 0 : -1;
    byId(candidate.getAttribute("aria-controls")).hidden = !active;
  }
  listenAudio.pause();
  byId("story-audio").pause();
  byId("reading-playback").pause();
  if (tab.id !== "reading-tab") endRecording();
  if (focus) tab.focus();
}

tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => activate(tab));
  tab.addEventListener("keydown", (event) => {
    const next = {
      ArrowLeft: (index + 1) % tabs.length,
      ArrowRight: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activate(tabs[next], true);
  });
});

const recordButton = byId("record-reading");
const readingFeedback = byId("reading-feedback");
const playback = byId("reading-playback");
let microphone;
let recording;
let recordingUrl;
let recordingTimer;
let opening = false;
let allowReading = false;

function releaseMicrophone() {
  clearTimeout(recordingTimer);
  microphone?.getTracks().forEach((track) => track.stop());
  microphone = null;
}

function endRecording() {
  allowReading = false;
  if (recording?.state === "recording") recording.stop();
  releaseMicrophone();
}

async function startReading() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    feedback(readingFeedback, "التَّسْجِيلُ غَيْرُ مُتَاحٍ هُنَا. اقْرَأِ الْقِصَّةَ لِمُعَلِّمِكَ.", "retry");
    return;
  }
  opening = true;
  allowReading = true;
  recordButton.disabled = true;
  listenAudio.pause();
  byId("story-audio").pause();
  playback.pause();
  feedback(readingFeedback, "اسمح باستخدام الميكروفون.");
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    if (!allowReading) {
      releaseMicrophone();
      feedback(readingFeedback, "");
      return;
    }
    const chunks = [];
    let failed = false;
    recording = new MediaRecorder(microphone);
    recording.addEventListener("dataavailable", (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recording.addEventListener("error", () => {
      failed = true;
      endRecording();
    }, { once: true });
    recording.addEventListener("stop", () => {
      releaseMicrophone();
      recording = null;
      recordButton.textContent = "سَجِّلْ قِرَاءَتَكَ";
      if (failed || !chunks.length) {
        feedback(readingFeedback, "لم يصل تسجيل واضح. جرّب القراءة مرة أخرى.", "retry");
        return;
      }
      if (recordingUrl) URL.revokeObjectURL(recordingUrl);
      recordingUrl = URL.createObjectURL(new Blob(chunks, { type: chunks[0].type }));
      playback.src = recordingUrl;
      playback.hidden = false;
      feedback(readingFeedback, "اِسْتَمِعْ إِلَى تَسْجِيلِكَ. هَلْ قَرَأْتَ «سَقَتْهَا» بِسُكُونِ التَّاءِ؟");
    }, { once: true });
    recording.start();
    recordingTimer = setTimeout(endRecording, 45_000);
    recordButton.textContent = "أَنْهِ التَّسْجِيلَ";
    feedback(readingFeedback, "جارٍ التسجيل. اقرأ القصة بصوتك.");
  } catch {
    releaseMicrophone();
    recording = null;
    feedback(readingFeedback, "تعذّر فتح الميكروفون. تحقّق من الإذن أو اقرأ القصة لمعلّمك.", "retry");
  } finally {
    opening = false;
    recordButton.disabled = false;
  }
}

recordButton.addEventListener("click", () => {
  if (opening) return;
  if (recording?.state === "recording") {
    endRecording();
  } else if (!recording) {
    void startReading();
  }
});
window.addEventListener("pagehide", () => {
  allowReading = false;
  endRecording();
  if (recordingUrl) URL.revokeObjectURL(recordingUrl);
});
byId("story-audio").addEventListener("play", () => {
  listenAudio.pause();
  playback.pause();
});
playback.addEventListener("play", () => {
  listenAudio.pause();
  byId("story-audio").pause();
});

const spellingItems = [
  { word: "بَذْرَة", audio: "spell-seed", confusions: ["بذره", "بذرت"], hint: "انظر إلى آخر الكلمة. نكتبها بتاء مربوطة مثل «وَرْدَة»." },
  { word: "سَلْمَى", audio: "spell-salma", confusions: ["سلما", "سلمي"], hint: "انظر إلى آخر اسم سلمى. نكتب ألفه هكذا «ى»." },
  { word: "التُّرَاب", audio: "spell-soil", confusions: ["تراب", "اتراب"], hint: "هل كتبت الألف واللام في أوّل الكلمة؟ اكتب «الـ» قبل «تُرَاب»." }
];
const marksItems = [
  {
    word: "سَقَتْهَا", partial: "سَقَتهَا", question: "مَا الْحَرَكَةُ عَلَى التَّاءِ؟", audio: "read-water",
    options: ["الْفَتْحَةُ", "السُّكُونُ", "الضَّمَّةُ"], correct: 1,
    hint: "اِسْتَمِعْ مَرَّةً أُخْرَى. هَلْ تَسْمَعُ حَرَكَةً بَعْدَ التَّاءِ؟"
  },
  {
    word: "التُّرَابِ", partial: "الترَابِ", question: "مَاذَا نَضَعُ فَوْقَ التَّاءِ؟", audio: "read-seed",
    options: ["ضَمَّةٌ", "شَدَّةٌ وَفَتْحَةٌ", "شَدَّةٌ وَضَمَّةٌ"], correct: 2,
    hint: "اِسْتَمِعْ إِلَى التَّاءِ الْمُشَدَّدَةِ. هَلْ تَسْمَعُ «تُ» أَمْ «تَ»؟"
  },
  {
    word: "وَرَقَةً", partial: "وَرَقَة", question: "مَا التَّنْوِينُ عَلَى آخِرِ الْكَلِمَةِ؟", audio: "read-leaf",
    options: ["تَنْوِينُ فَتْحٍ", "تَنْوِينُ ضَمٍّ", "تَنْوِينُ كَسْرٍ"], correct: 0,
    hint: "اِسْتَمِعْ إِلَى آخِرِ «وَرَقَة» قَبْلَ كَلِمَةِ «خَضْرَاءَ»."
  }
];

function showStep(id, index, length) {
  byId(id).textContent = "الْكَلِمَةُ " + numbers.format(index + 1) + " مِنْ " + numbers.format(length);
}

function showNext(button, index, length) {
  button.hidden = false;
  button.textContent = index + 1 < length ? "الْكَلِمَةُ التَّالِيَةُ" : "أَعِدِ التَّمْرِينَ";
  button.focus();
}

function spellingKey(text) {
  return text.normalize("NFC").replace(/[\u0640\u064B-\u0652\u0670]/g, "").trim();
}

const spellingAnswer = byId("spelling-answer");
const spellingFeedback = byId("spelling-feedback");
const nextSpelling = byId("next-spelling");
const checkSpelling = byId("check-spelling");
let spellingIndex = 0;

function showSpelling() {
  showStep("spelling-step", spellingIndex, spellingItems.length);
  spellingAnswer.value = "";
  spellingAnswer.disabled = checkSpelling.disabled = false;
  nextSpelling.hidden = true;
  feedback(spellingFeedback, "");
}
showSpelling();
byId("play-spelling").addEventListener("click", () => {
  void playClip(spellingItems[spellingIndex].audio, spellingFeedback);
});
byId("spelling-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (checkSpelling.disabled) return;
  const item = spellingItems[spellingIndex];
  const answer = spellingKey(spellingAnswer.value);
  if (!answer) {
    feedback(spellingFeedback, "اِسْتَمِعْ إِلَى الْكَلِمَةِ ثُمَّ اكْتُبْهَا.", "retry");
  } else if (answer !== spellingKey(item.word)) {
    const hint = item.confusions.includes(answer) ? item.hint : "استمع إلى الكلمة مرّةً أخرى، ثم راجع حروفها.";
    feedback(spellingFeedback, "حاول مرة أخرى. " + hint, "retry");
  } else {
    feedback(spellingFeedback, "أَحْسَنْتَ. كَتَبْتَ «" + item.word + "» كِتَابَةً صَحِيحَةً.");
    spellingAnswer.disabled = checkSpelling.disabled = true;
    showNext(nextSpelling, spellingIndex, spellingItems.length);
  }
});
nextSpelling.addEventListener("click", () => {
  spellingIndex = (spellingIndex + 1) % spellingItems.length;
  showSpelling();
  byId("play-spelling").focus();
});

const marksOptions = byId("marks-options");
const marksFeedback = byId("marks-feedback");
const nextMarks = byId("next-marks");
let marksIndex = 0;

function showMarks() {
  const item = marksItems[marksIndex];
  showStep("marks-step", marksIndex, marksItems.length);
  byId("marks-word").textContent = item.partial;
  byId("marks-question").textContent = item.question;
  nextMarks.hidden = true;
  feedback(marksFeedback, "");
  marksOptions.replaceChildren();
  item.options.forEach((label, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.textContent = label;
    option.addEventListener("click", () => {
      if (index !== item.correct) {
        feedback(marksFeedback, item.hint, "retry");
        return;
      }
      byId("marks-word").textContent = item.word;
      feedback(marksFeedback, "أَحْسَنْتَ. اقْرَأِ الْكَلِمَةَ «" + item.word + "».");
      for (const button of marksOptions.querySelectorAll("button")) button.disabled = true;
      showNext(nextMarks, marksIndex, marksItems.length);
    });
    marksOptions.append(option);
  });
}
showMarks();
byId("play-marks").addEventListener("click", () => {
  void playClip(marksItems[marksIndex].audio, marksFeedback);
});
nextMarks.addEventListener("click", () => {
  marksIndex = (marksIndex + 1) % marksItems.length;
  showMarks();
  byId("play-marks").focus();
});


const sentences = Array.from(byId("reading").querySelectorAll(".passage p"), (line) => line.textContent);
const sequenceCards = byId("sequence-cards");
const sequenceOrder = byId("sequence-order");
const sequenceFeedback = byId("sequence-feedback");
const sequenceCheck = byId("check-sequence");
const sequenceUndo = byId("undo-sequence");
const sequenceReason = byId("sequence-reason");
const reasonFeedback = byId("reason-feedback");
const evidence = Array.from(byId("sequence-evidence").querySelectorAll("button"));
const order = [];

function showSequence() {
  for (const card of sequenceCards.querySelectorAll("button")) {
    card.disabled = order.includes(Number(card.dataset.event));
  }
  sequenceOrder.replaceChildren();
  order.forEach((index) => {
    const row = document.createElement("li");
    row.textContent = sentences[index];
    sequenceOrder.append(row);
  });
  if (!order.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "اِخْتَرْ بِطَاقَةً لِتَبْدَأَ.";
    sequenceOrder.append(empty);
  }
  sequenceUndo.disabled = !order.length;
}

for (const index of [2, 0, 1]) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.event = String(index);
  button.textContent = sentences[index];
  button.addEventListener("click", () => {
    order.push(index);
    feedback(sequenceFeedback, "");
    showSequence();
    (sequenceCards.querySelector("button:enabled") ?? sequenceCheck).focus();
  });
  sequenceCards.append(button);
}
showSequence();
byId("play-sequence").addEventListener("click", () => {
  void playClip("salma-story", sequenceFeedback);
});
sequenceUndo.addEventListener("click", () => {
  const removed = order.pop();
  feedback(sequenceFeedback, "");
  sequenceReason.hidden = true;
  showSequence();
  sequenceCards.querySelector('[data-event="' + removed + '"]')?.focus();
});
byId("reset-sequence").addEventListener("click", () => {
  order.length = 0;
  sequenceReason.hidden = true;
  feedback(sequenceFeedback, "");
  showSequence();
  sequenceCards.querySelector("button")?.focus();
});
sequenceCheck.addEventListener("click", () => {
  if (order.length < sentences.length) {
    feedback(sequenceFeedback, "اِخْتَرِ الْبِطَاقَاتِ الثَّلَاثَ، ثُمَّ تَحَقَّقْ مِنْ تَرْتِيبِكَ.", "retry");
  } else if (order.some((event, index) => event !== index)) {
    const hint = order[0] === 0
      ? "وَضْعُ الْبَذْرَةِ هُوَ الْبِدَايَةُ. مَاذَا حَدَثَ بَعْدَهُ مُبَاشَرَةً؟"
      : "اِبْحَثْ عَمَّا فَعَلَتْهُ سَلْمَى قَبْلَ سَقْيِ الْبَذْرَةِ.";
    feedback(sequenceFeedback, hint, "retry");
  } else {
    feedback(sequenceFeedback, "أَحْسَنْتَ. رَتَّبْتَ الْأَحْدَاثَ تَرْتِيبًا صَحِيحًا.");
    if (sequenceReason.hidden) {
      feedback(reasonFeedback, "");
      evidence.forEach((button) => { button.disabled = false; });
      sequenceReason.hidden = false;
      evidence[0].focus();
    }
  }
});
evidence.forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.correct) {
      feedback(reasonFeedback, "صَحِيحٌ. «ثُمَّ» تَدُلُّ عَلَى مَا حَدَثَ بَعْدَ ذَلِكَ، وَ«بَعْدَ أَيَّامٍ» تُبَيِّنُ مَتَى ظَهَرَتِ الْوَرَقَةُ.");
      evidence.forEach((choice) => { choice.disabled = true; });
      byId("reset-sequence").focus();
    } else {
      feedback(reasonFeedback, "اِبْحَثْ عَنْ عِبَارَتَيْنِ تَدُلَّانِ عَلَى الزَّمَنِ أَوِ التَّرْتِيبِ.", "retry");
    }
  });
});
