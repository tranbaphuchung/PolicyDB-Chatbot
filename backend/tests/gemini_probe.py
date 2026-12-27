"""Two-request Gemini timeout probe, confined to the test section.

From policy-db: python backend/tests/gemini_probe.py --live [model]
Reads backend/.env relative to this file, with existing environment taking
precedence. Never prints the API key. No network calls occur on import.
"""
import argparse
import importlib.metadata as md
import os
from pathlib import Path
import re
import sys

DEFAULT_MODEL = "gemini-3.6-flash"  # Supplied probe default; availability is not verified offline.
ENV_PATH = Path(__file__).resolve().parents[1] / ".env"


def _safe_text(value, api_key):
    # Redact before shortening, including provider messages that contain a URL
    # with the key, and prevent control characters from changing terminal output.
    value = str(value).replace(api_key, "[REDACTED]")
    return re.sub(r"[\x00-\x1f\x7f]", " ", value)


def probe(api_key, model, genai_module, types_module):
    """Compare SDK-default timeout with 60s; one request per client, no retries."""
    if not api_key:
        raise ValueError("An API key is required")
    successes = 0
    for label, timeout in (("default timeout", None), ("explicit 60s timeout", 60_000)):
        options = {"retry_options": types_module.HttpRetryOptions(attempts=1)}
        if timeout is not None:
            options["timeout"] = timeout  # SDK expects milliseconds.
        print(f"{label:22} -> calling Gemini...", flush=True)
        try:
            # Both clients have identical settings except the explicit timeout.
            # Cleanup happens on success and on provider/timeout errors.
            with genai_module.Client(api_key=api_key, vertexai=False,
                                     http_options=types_module.HttpOptions(**options)) as client:
                reply = client.models.generate_content(
                    model=model,
                    contents="Reply with the single word OK.",
                    config=types_module.GenerateContentConfig(max_output_tokens=64, candidate_count=1),
                )
                text = _safe_text(reply.text or "", api_key).strip()
            if not text:
                print(f"{label:22} -> FAILED: empty response", flush=True)
                continue
            print(f"{label:22} -> SUCCESS: {text[:40]!r}", flush=True)
            successes += 1
        except Exception as exc:
            print(f"{label:22} -> FAILED: {type(exc).__name__}: {_safe_text(exc, api_key)[:300]}", flush=True)
    return 0 if successes == 2 else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", nargs="?", default=DEFAULT_MODEL)
    parser.add_argument("--live", action="store_true", help="Make at most two small Gemini API requests")
    args = parser.parse_args(argv)
    if not args.live:
        parser.error("Pass --live to make API requests; this probe is disabled by default")

    try:
        from dotenv import load_dotenv
        from google import genai
        from google.genai import types
    except ImportError:
        print("Probe dependencies are missing. Use an environment with google-genai and python-dotenv installed.",
              file=sys.stderr)
        return 2

    load_dotenv(ENV_PATH)
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("GEMINI_API_KEY not found in the environment or backend/.env.", file=sys.stderr)
        return 2
    print(f"python {sys.version.split()[0]} | google-genai {md.version('google-genai')} "
          f"| httpx {md.version('httpx')} | model {_safe_text(args.model, key)}", flush=True)
    return probe(key, args.model, genai, types)


if __name__ == "__main__":
    sys.exit(main())
