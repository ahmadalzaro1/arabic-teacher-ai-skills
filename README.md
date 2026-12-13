# مستودع مهارات المعلّم المحليّة (Teacher Skills Repository — Grades 1–3)

**تَشْكِيل | تدريب القراءة الجهرية** · [جرّب الاستماع وإعادة القراءة](https://ahmadalzaro1.github.io/arabic-teacher-ai-skills/demo/replay/replay.html) · [شغّل التشكيل وتوقيت الكلمات محليًا](reading/README.md) · [تجربة الحركات](reading/PILOT.md)


- **المستودع المفتوح على GitHub:** `https://github.com/ahmadalzaro1/arabic-teacher-ai-skills`
- **العرض التفاعلي المباشر (GitHub Pages):** `https://ahmadalzaro1.github.io/arabic-teacher-ai-skills/demo/salma-sequencing-offline.html`
- **مكتبة Tawjihi Progress (نموذج الصفوف العليا Three.js/GLSL):** `https://thesyntaxlabs.com/tawjihi/classroom/library/`

مستودع عمليّ مفتوح المصدر ومصمَّم ليعمل **دون إنترنت وبخصوصية محلية كاملة (Local-First)** لمعلمي الصفوف الثلاثة الأولى (الصفوف 1–3).

يُظهر هذا المستودع كيف ينتقل المعلّم من أمر عامّ من كلمة واحدة (ينتج سؤالًا خاطئًا لا يقيس الهدف) إلى **مهارة قابلة لإعادة الاستخدام (`SKILL.md`)** مع معيار تحقّق موحّد من 7 نقاط، ونشاط تفاعلي عربي (`RTL`) يعمل في ملف HTML واحد دون إنترنت ويُطبع ورقيًّا بسلاسة.

---

## مسار العمل ذو الخطوات الخمس (5-Step Local-First Workflow)

1. **النصّ والهدف من المنهاج (Material & Goal):** اختيار نصّ قرائي صفّي (مثالنا: قصة الصف الثاني «ورقة خضراء») وهدف واحد محدّد من المنهاج الأردني (المركز الوطني لتطوير المناهج NCCD، الصف الثاني، اللغة العربية، ص 103: *أن يرتّب الطالب ثلاثة أحداث بحسب تسلسلها الزمني في القصة*).
2. **مجلد سياق الصف المحلي (Local Context Folder):** حفظ ملفات السياق الصفّي (`class-context-local/`) على جهاز المعلّم فقط — **لا تُرفع أبدًا إلى أي أداة سحابية** — ليقرأها النموذج المحلي دون إنترنت.
3. **الأمر المحسَّن + معيار النقاط السبع (Optimized Prompt + 7-Point Rubric):** كتابة أمر منضبط يجمع الدور التربوي، والنصّ، والسياق المحلي، وقاعدة التلميح السقراطي، ومعيار الجودة الموحّد من 7 نقاط (`rubric/unified-rubric.md`).
4. **المراجعة والتقطير إلى مهارة (Review & Skill Distillation):** فحص المخرجات وإصلاحها، ثم تقطير النمط المُتحقَّق منه مرة واحدة (باستخدام مادة منهاجية عامة أو بيانات افتراضية فقط، دون أي بيانات طلبة) في ملف `skills/grade2-arabic-sequencing/SKILL.md` مع معايير قبول (`acceptance.md`) وفحص تلقائي (`checks.sh`).
5. **إعادة الاستخدام عبر نموذج محلي مجاني (Reuse with Free Local Model):** تشغيل `SKILL.md` مع نموذج مفتوح الأوزان محليًا دون إنترنت (مثل Inkling-2-Mini أو Qwen أو Gemma عبر Ollama أو llama.cpp) لتوليد أنشطة جديدة موثوقة لأي قصة من الصفوف 1–3.

---

## البنية التقنية المفتوحة المصدر (100% Free & Offline-Capable Stack)

| الطبقة | الأدوات المفتوحة المصدر | الدور في سير العمل |
| :--- | :--- | :--- |
| **المخرجات والوسائط البصرية** | HTML5، CSS3، Vanilla JS، SVG (لبطاقات الصفوف 1–3 التفاعلية)، Canvas 2D / Three.js + GLSL shaders (لمحاكاة الصفوف العليا مثل آليات التوجيهي)، خطوط عربية مفتوحة الرخصة OFL محليًا (Zain / بديل Arial)، Print CSS | بناء أنشطة تفاعلية بملف واحد تعمل دون إنترنت وببديل ورقي جاهز للطباعة |
| **منصة التشغيل والتحقّق (Harness)** | OpenCode / Pi / مجلد محلي بسيط + فحوصات Playwright وPython (`checks.sh`) | ربط ملفات المهارة بالسياق المحلي والتحقّق الآلي من RTL وعدم وجود روابط خارجية وصحة العناصر |
| **النماذج (Models)** | نموذج معلّم متقدّم (Frontier) يُستخدم **مرة واحدة فقط** على مادة منهاجية عامة أو افتراضية لتقطير `SKILL.md` ← ثم نموذج محلي مجاني مفتوح الأوزان (Inkling-2-Mini / Qwen / Gemma عبر Ollama أو llama.cpp) | نقل جودة التصميم التربوي إلى نموذج خفيف يعمل مجانًا ودون إنترنت على جهاز المعلّم |

---

## محتويات المستودع

- `class-context-local/` — مجلد سياق الصف المحلي (للاستخدام المحلي دون إنترنت فقط):
  - `LOCAL_ONLY_README.md` — قاعدة الخصوصية المحلية الصارمة.
  - `material-salma.md` — نص قصة «ورقة خضراء» والهدف من المنهاج الأردني (NCCD ص 103).
  - `class-profile-sample.md` — ملف افتراضي (Synthetic) لمستويات دعم القراءة في الصف الثاني.
- `rubric/unified-rubric.md` — المعيار الموحّد من 7 نقاط بصيغة تحقق (نجاح / إخفاق).
- `prompts/` — الأوامر الأربعة المتدرجة:
  - `01-one-word-raw.md` — الأمر الخام من كلمة واحدة ولماذا يفشل.
  - `02-optimized-prompt-with-rubric.md` — الأمر المحسَّن المدمج بالمعيار السبعـي والتلميح السقراطي.
  - `03-review-and-revise.md` — أمر المراجعة التشخيصية وإصلاح المخرج المختلّ.
  - `04-distill-into-skill.md` — أمر ومسار تقطير النمط الناجح إلى `SKILL.md`.
- `skills/grade2-arabic-sequencing/SKILL.md` — المهارة المقطَّرة القابلة لإعادة الاستخدام مع أي قصة للصفوف 1–3.
- `distillation-example/` — مثال التقطير والتحقّق الآلي:
  - `acceptance.md` — معايير القبول القابلة للقياس (7 نقاط).
  - `checks.sh` — نص فحص تلقائي (Bash + Python) يتحقق من RTL، وانعدام الروابط الخارجية، ووجود الأحداث الثلاثة، ومفتاح المعلّم المنفصل، والتلميح السقراطي.
- `demo/salma-sequencing-offline.html` — نشاط تفاعلي عربي (`RTL`) كامل في ملف واحد يعمل دون إنترنت مع رسومات SVG، وتلميحات سقراطية، ومفتاح المعلّم، ودعم الطباعة.

---

## التحقّق السريع (Quick Verification — English Technical Note)

This repository implements an offline-first, zero-CDN teacher workflow built on open standards. All student-adjacent context lives strictly inside `class-context-local/` and is consumed only by a local open-weight model (Ollama / llama.cpp). Skill Distillation runs once on public curriculum texts or synthetic profiles to produce `skills/grade2-arabic-sequencing/SKILL.md`.

To run the automated verification checks against the included single-file offline demo:

```bash
bash distillation-example/checks.sh demo/salma-sequencing-offline.html
```

To open the interactive activity offline, double-click `demo/salma-sequencing-offline.html` in any modern browser (no server or internet connection required). Print directly from the browser (`Ctrl+P` / `Cmd+P`) for a clean classroom worksheet.

---

## خارطة الطريق والتجريب الصفي (Roadmap & Pilot Validation)

- **الإصدار الحالي (`v1.0.0`):** نموذج أوّلي عملي لمهارة القراءة في الصف الثاني الأساسي (ترتيب الأحداث الزمني — قصة «ورقة خضراء»، المنهاج الأردني NCCD ص 103) مع المعيار الموحّد من 7 نقاط والنشاط التفاعلي والورقي الذي يعمل دون إنترنت.
- **حدود التحقّق الآلي بشفافية:** يتحقّق النصّ البرمجي `distillation-example/checks.sh` تلقائيًا من الثوابت البنيوية والتقنية (اتجاه `RTL`، انعدام الروابط الخارجية، وجود الجمل الثلاث بالتشكيل، فصل مفتاح المعلّم، منطق التلميح السقراطي، وجود `@media print`، وعدم جمع بيانات شخصية)، بينما تبقى **مراجعة المعلّم وتجربته المباشرة** هي الحكم الأساسي على جودة الصياغة التربوية وملاءمتها لطلبته.
- **المراحل القادمة:**
  1. توسيع مكتبة المهارات (`skills/`) لتغطية مهارات القراءة والكتابة والحساب للصفوف الثلاثة الأولى (1–3).
  2. إجراء جولات تجريب صفيّ (Classroom Pilot Feedback) مع معلمي الصفوف 1–3 لفحص سهولة القراءة والتشكيل وتوقيت النشاط داخل الحصة.
  3. توثيق ملاحظات المعلمين وتحسين قوالب التمايز والطباعة الورقية بناءً على التغذية الراجعة الميدانية.

## أنشطة قصة سلمى للصفّ الثاني

[افتح الأنشطة الأربعة](./demo/salma-classroom.html) للتدرّب على القراءة الجهرية والإملاء والحركات وفهم القصة. تعمل الأنشطة بالمقاطع الصوتية المرفقة، ويحتفظ المتصفّح بتسجيل القراءة في تبويبه. يمكن فتح نشاط ترتيب الأحداث وحده من صفحة الدرس.

## تجربة التشكيل بالصوت على جهازك

[عرض قصة سلمى](https://ahmadalzaro1.github.io/arabic-teacher-ai-skills/demo/salma-tashkeel.html) يضمّ قراءة اصطناعية ونتيجة اختبارها. لتجربة صوتك، شغّل الخادم المحلي بعد تنزيل أوزان [NAMAA Tashkeel-3 Nano](https://huggingface.co/NAMAA-Space/Cohere-Speech-Tashkeel-3-Nano). يتطلب الإعداد الأول اتصالًا بالإنترنت ونحو ١ غيغابايت لأوزان النموذج، إضافةً إلى مكتبات Python.

```bash
python -m pip install "transformers>=5.27,<6" torch numpy
hf download NAMAA-Space/Cohere-Speech-Tashkeel-3-Nano --local-dir ./model
python demo/serve_tashkeel.py --model-dir ./model
```

افتح [صفحة التسجيل المحلية](http://127.0.0.1:8767/demo/salma-tashkeel.html) واسمح باستخدام الميكروفون. ابدأ القراءة وسيظهر النصّ المشكول تدريجيًا، مع تحديث المسوّدة حتى يكتمل المقطع. اضغط «أنهِ القراءة» عند الانتهاء من استخدام الميكروفون. يمكن تنزيل NAMAA-Space/Cohere-Speech-Tashkeel-3 بدلًا من Nano لاستخدام النموذج الكامل (نحو ٤٫٣ غيغابايت). يعمل التفريغ على الجهاز بعد تنزيل النموذج، ويعالج مقاطع قصيرة أثناء القراءة. لإظهار خيارَي النموذج، شغّل الخادم بالمجلّد الرئيسي للنموذج الكامل وأضف الخيار --nano-model-dir مع مجلّد Nano. الصوت يبقى في ذاكرة الجهاز ولا يُرفع إلى خدمة خارجية. يمكن إيقاف الخادم باستخدام `Ctrl+C`.

## الترخيص (License)

هذا المستودع مفتوح المصدر بموجب **رخصة MIT** — انظر ملف [`LICENSE`](./LICENSE) (الخط العربي `Zain` مرفق بموجب رخصة الخطوط المفتوحة `OFL.txt` داخل `fonts/zain/`).

