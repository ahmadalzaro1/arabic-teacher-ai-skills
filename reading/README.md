# تَشْكِيل | Arabic reading practice

[جرّب التمرين في المتصفح](https://ahmadalzaro1.github.io/arabic-teacher-ai-skills/demo/replay/replay.html) للاستماع إلى أمثلة اصطناعية. لتسجيل صوتك ومراجعة الكلمات على جهازك، اتبع خطوات التثبيت أدناه.

بعد فتح الصفحة المحلية، اختر «أبدأ القراءة» ثم «انتهيت». اضغط على كلمة لسماع المقطع، وراجع التسجيل الكامل عند الشكّ. من «خيارات» اختر «تسجيلاتي» لمراجعة التفريغ أو «نصّي» لاستخدام فقرة مشكولة من اختيارك. قد يخطئ النموذج في الحركة أو في تحديد بداية الكلمة ونهايتها. القرار للمعلّم.

## Local setup

Use Python 3.11 or 3.12 and Chrome. From the repository root on macOS or Linux run the following. On Windows activate with `.venv\Scripts\activate` in Command Prompt. The implementation uses Apple MPS when available and CPU otherwise. Windows and Linux remain unverified.

```sh
cd reading
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python download.py
python server.py
```

Open [the local book](http://127.0.0.1:8782/) and allow microphone access. For subsequent offline sessions activate the environment and run `python server.py`. Stop with Ctrl+C. Try **خيارات → قراءة مع تغيير** for a synthetic example. The local app processes a completed reading. For progressive captions see the [separate live demo](../README.md).

The school pilot estimate is 24–32 GB RAM for CPU use and 10 GB free for installation, with extra storage for recordings and package caches. Allow more space for large PyTorch distributions. The two checkpoints together occupy about 5.3 GB. These estimates are planning targets. The full transcription model alone peaked at 12.38 GiB resident memory in one four-thread CPU test. A dedicated GPU is optional.

[NAMAA Tashkeel-3 Full](https://huggingface.co/NAMAA-Space/Cohere-Speech-Tashkeel-3) transcribes speech with vowel marks. [Cohere Transcribe 2 Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) estimates word times. Both model cards list Apache 2.0. The downloads use pinned revisions. Code follows the repository MIT license, Zain follows OFL.txt. Audio examples are synthetic practice prompts.

Microphone takes and transcripts persist under `reading/recordings/` without app encryption. Use a private local folder outside cloud sync. Only record with permission. Keep the recordings and CSV exports private. The server listens on loopback. Review the whole take before acting on an uncertain word, restart or pause. Teachers can edit and exclude uncertain examples. This is a practice tool with no pupil grade.

Run `python tests/test_listening.py` for alignment checks. [Read the exploratory results](PILOT.md).
