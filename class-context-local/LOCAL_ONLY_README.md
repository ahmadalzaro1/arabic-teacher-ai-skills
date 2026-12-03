# تنبيه الخصوصية الصارم: للاستخدام المحلي فقط (LOCAL ONLY — NEVER UPLOAD)

> **قاعدة ذهبية:** محتويات مجلد `class-context-local/` مخصّصة **حصريًا** للتشغيل عبر **نموذج محلي مفتوح الأوزان يعمل دون إنترنت** على جهاز المعلّم (مثل Inkling-2-Mini أو Qwen أو Gemma عبر Ollama أو llama.cpp).

## ما الممنوع؟
- **يُمنع منعًا باتًا** نسخ أو رفع أي ملفات صفّية حقيقية، أو أسماء طلبة، أو ملاحظات تشخيصية، أو درجات، أو ملفات صعوبات تعلّم إلى أي أداة ذكاء اصطناعي سحابية.
- **يُمنع** استخدام بيانات طلبة حقيقية أثناء خطوة تقطير المهارة (`Skill Distillation`) مع أي نموذج متقدّم؛ يجب استخدام نصوص المنهاج العامة أو ملفات افتراضية (Synthetic) مثل `class-profile-sample.md` فقط.

## كيف يعمل هذا المجلد بأمان؟
1. يقرأ النموذج المحلي الملفات داخل هذا المجلد مباشرةً من القرص الصلب دون اتصال بالشبكة.
2. لا تغادر أي معلومة عن الصف جهاز المعلّم.
3. عند مشاركة المستودع أو المهارة (`SKILL.md`) مع زملاء آخرين، يُستثنى هذا المجلد (أو يُستبدل بملفات افتراضية خالية من أي بيانات حقيقية).

---

*English note: This directory demonstrates local-first Context Engineering. Treat `class-context-local/` as air-gapped local context for offline models only. Never commit or upload real student records to cloud services or shared repositories.*
