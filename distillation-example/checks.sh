#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: bash distillation-example/checks.sh <path-to-activity.html>" >&2
  exit 2
fi

TARGET_FILE="$1"

if [[ ! -f "$TARGET_FILE" ]]; then
  echo "[FAIL] File not found: $TARGET_FILE" >&2
  exit 1
fi

python3 - "$TARGET_FILE" <<'PYEOF'
import re
import sys
from pathlib import Path

path = Path(sys.argv[1])
html = path.read_text(encoding="utf-8")

results = []

def check(name: str, passed: bool, detail: str):
    status = "PASS" if passed else "FAIL"
    results.append((status, name, detail))

# 1. RTL & Arabic language attribute
has_rtl = bool(re.search(r'<html[^>]*\bdir=["\']rtl["\']', html, re.IGNORECASE))
has_lang_ar = bool(re.search(r'<html[^>]*\blang=["\']ar["\']', html, re.IGNORECASE))
check(
    "1. Arabic RTL Direction",
    has_rtl and has_lang_ar,
    'Found <html lang="ar" dir="rtl">' if (has_rtl and has_lang_ar) else 'Missing dir="rtl" or lang="ar" on <html>'
)

# 2. Zero external HTTP/HTTPS/CDN links (ignore standard XML SVG namespace if ever present)
urls = re.findall(r'https?://[^\s"\'<>()]+', html, re.IGNORECASE)
external_urls = [u for u in urls if not u.startswith("http://www.w3.org/2000/svg")]
protocol_rel = re.findall(r'(?:src|href)\s*=\s*["\']//[^"\']+', html, re.IGNORECASE)
no_external = (len(external_urls) == 0) and (len(protocol_rel) == 0)
check(
    "2. Zero External HTTP/CDN Links (Offline-First)",
    no_external,
    "0 external URLs or CDN references found" if no_external else f"Found external URLs: {external_urls + protocol_rel}"
)

# 3. Presence of all 3 exact Grade 2 story events ("ورقة خضراء")
def strip_tashkeel(text: str) -> str:
    return re.sub(r'[\u064B-\u065F\u0670]', '', text)

norm_html = strip_tashkeel(html)
events = [
    ("Event 1 (Seed)", "وضعت سلمى بذرة في التراب"),
    ("Event 2 (Watering)", "ثم سقتها بقليل من الماء"),
    ("Event 3 (Green Leaf)", "بعد أيام، رأت سلمى ورقة خضراء صغيرة"),
]
missing_events = [label for label, phrase in events if phrase not in norm_html]
# Also ensure diacritics (tashkeel) exist for Grade 2 readability
tashkeel_count = len(re.findall(r'[\u064B-\u0652]', html))
events_ok = (len(missing_events) == 0) and (tashkeel_count >= 15)
check(
    "3. All 3 Story Events Grounded with Tashkeel",
    events_ok,
    f"All 3 story events present with {tashkeel_count} Arabic diacritic marks" if events_ok else f"Missing: {missing_events}, tashkeel={tashkeel_count}"
)

# 4. Goal Alignment (no color-recall trap as the activity question)
has_sequencing_goal = ("ترتيب" in norm_html or "رتب" in norm_html) and ("أحداث" in norm_html or "الأحداث" in norm_html)
has_color_trap_only = "ما لون الورقة التي رأتها سلمى" in norm_html and not has_sequencing_goal
check(
    "4. Goal Alignment (Sequencing, Not Color Recall)",
    has_sequencing_goal and not has_color_trap_only,
    "Activity targets 3-event temporal sequencing" if (has_sequencing_goal and not has_color_trap_only) else "Missing sequencing goal or fell into color-recall trap"
)

# 5. Separate Teacher Key (hidden by default / toggleable)
has_teacher_key_label = "مفتاح المعلم" in norm_html
has_hidden_key = bool(re.search(r'id=["\']teacher-key["\'][^>]*\bhidden\b', html, re.IGNORECASE)) or \
                 bool(re.search(r'\bhidden\b[^>]*id=["\']teacher-key["\']', html, re.IGNORECASE))
has_toggle = bool(re.search(r'aria-controls=["\']teacher-key["\']', html, re.IGNORECASE))
key_ok = has_teacher_key_label and has_hidden_key and has_toggle
check(
    "5. Separate Teacher Key (Hidden by Default)",
    key_ok,
    "Dedicated #teacher-key panel hidden by default with toggle control" if key_ok else "Teacher key missing, not hidden by default, or missing toggle"
)

# 6. Socratic Hint Behavior + Spaced Review (not instant answer reveal)
has_hint_logic = ("تلميح" in norm_html) and ("socratic" in html.lower() or "hint" in html.lower())
has_spaced_review = "مراجعة متباعدة" in norm_html or "المراجعة المتباعدة" in norm_html
has_inline_svg = "<svg" in html.lower()
socratic_ok = has_hint_logic and has_spaced_review and has_inline_svg
check(
    "6. Socratic Hint Behavior, Spaced Review & Inline SVG",
    socratic_ok,
    "Includes Socratic gentle hints, spaced review card, and inline SVG visuals" if socratic_ok else "Missing Socratic hint logic, spaced review, or inline SVG"
)

# 7. Print CSS & Local-First Privacy (no network calls or student data capture)
has_print_css = "@media print" in html
has_network_js = bool(re.search(r'\b(fetch|XMLHttpRequest|navigator\.sendBeacon)\s*\(', html))
has_student_input = bool(re.search(r'<input[^>]*type=["\'](text|email|tel)["\']', html, re.IGNORECASE))
print_privacy_ok = has_print_css and (not has_network_js) and (not has_student_input)
check(
    "7. Print CSS Fallback & Local-First Privacy",
    print_privacy_ok,
    "@media print present; zero network JS calls; zero student PII inputs" if print_privacy_ok else "Missing @media print, or found network JS / student PII input"
)

print(f"=== Teacher Skills Offline Verification: {path} ===")
failed = 0
for status, name, detail in results:
    print(f"[{status}] {name}: {detail}")
    if status == "FAIL":
        failed += 1

print(f"=== Summary: {len(results) - failed}/{len(results)} checks passed ===")
sys.exit(1 if failed else 0)
PYEOF
