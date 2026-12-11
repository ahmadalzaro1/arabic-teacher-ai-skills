"""Run the Salma microphone demo on this computer with downloaded model weights."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from mimetypes import guess_type
from pathlib import Path
import traceback
from urllib.parse import parse_qs, urlsplit

import numpy as np
import torch
from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

ROOT = Path(__file__).resolve().parents[1]
SAMPLE_RATE = 16_000
MAX_BYTES = 31 * SAMPLE_RATE * 4


def load_model(path, device):
    print(f"Loading {path} on {device}…", flush=True)
    processor = AutoProcessor.from_pretrained(path, local_files_only=True)
    model = AutoModelForSpeechSeq2Seq.from_pretrained(
        path, local_files_only=True, dtype=torch.float32, attn_implementation="eager"
    ).to(device).eval()
    label = "Tashkeel-3 Nano" if model.num_parameters() < 1_000_000_000 else "Tashkeel-3"
    return model, processor, label


def make_handler(models, origin):
    class Handler(BaseHTTPRequestHandler):
        def send(self, code, body, content_type):
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' data:; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body)

        def reply(self, code, **data):
            self.send(code, json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def do_GET(self):
            if self.headers.get("Host") != urlsplit(origin).netloc:
                return self.reply(403, error="Use the local demo address.")
            route = urlsplit(self.path).path
            if route == "/":
                self.send_response(302)
                self.send_header("Location", "/demo/salma-tashkeel.html")
                self.end_headers()
                return
            if route == "/api/status":
                return self.reply(200, models=[{"id": key, "label": entry[2]} for key, entry in models.items()])
            file = ROOT / route.lstrip("/")
            if (
                (route != "/index.html" and not route.startswith(("/demo/", "/fonts/")))
                or not file.resolve().is_relative_to(ROOT)
                or not file.is_file()
            ):
                return self.reply(404, error="Page not found.")
            self.send(200, file.read_bytes(), guess_type(file.name)[0] or "application/octet-stream")

        def do_POST(self):
            route = urlsplit(self.path)
            if route.path != "/api/transcribe":
                return self.reply(404, error="Route not found.")
            if self.headers.get("Host") != urlsplit(origin).netloc or self.headers.get("Origin") != origin:
                return self.reply(403, error="Recording requests must come from the local demo.")
            if self.headers.get_content_type() != "application/octet-stream":
                return self.reply(415, error="Expected 16 kHz audio samples.")
            name = parse_qs(route.query).get("model", [next(iter(models))])[0]
            if name not in models:
                return self.reply(400, error="The requested model is not loaded.")
            model, processor, _ = models[name]
            length = self.headers.get("Content-Length", "")
            if not length.isascii() or not length.isdecimal() or len(length) > 8:
                return self.reply(400, error="Invalid audio length.")
            size = int(length)
            if not 0 < size <= MAX_BYTES or size % 4:
                return self.reply(400, error="Read a clip of up to 30 seconds.")
            self.connection.settimeout(10)
            try:
                samples = np.frombuffer(self.rfile.read(size), dtype="<f4").copy()
                if samples.size * 4 != size or not np.isfinite(samples).all():
                    return self.reply(400, error="Invalid audio samples.")
                inputs = processor.apply_transcription_request([samples], language="ar")
                inputs = inputs.to(model.device, dtype=model.dtype)
                ids = inputs["decoder_input_ids"]
                tashkeel_token = processor.tokenizer.convert_tokens_to_ids("<|spltoken2|>")
                inputs["decoder_input_ids"] = torch.cat(
                    [ids, torch.full_like(ids[:, :1], tashkeel_token)], dim=1
                )
                with torch.inference_mode():
                    tokens = model.generate(
                        **inputs, max_new_tokens=int(30 * samples.size / SAMPLE_RATE) + 16
                    )
                text = processor.decode(
                    tokens, skip_special_tokens=True, audio_chunk_index=inputs["audio_chunk_index"]
                )[0]
            except Exception:
                traceback.print_exc()
                return self.reply(500, error="Local transcription failed.")
            self.reply(200, text=text)

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", required=True, type=Path)
    parser.add_argument("--nano-model-dir", type=Path, help="Optional second checkpoint for the model picker.")
    parser.add_argument("--port", type=int, default=8767)
    parser.add_argument("--device", choices=["cpu", "mps"])
    args = parser.parse_args()
    device = args.device or ("mps" if torch.backends.mps.is_available() else "cpu")
    models = {"primary": load_model(args.model_dir, device)}
    if args.nano_model_dir:
        models["nano"] = load_model(args.nano_model_dir, device)
    origin = f"http://127.0.0.1:{args.port}"
    with HTTPServer(("127.0.0.1", args.port), make_handler(models, origin)) as http:
        print(f"Ready at {origin}/demo/salma-tashkeel.html", flush=True)
        http.serve_forever()


if __name__ == "__main__":
    main()
