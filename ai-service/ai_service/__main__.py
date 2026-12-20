import logging
import os
import signal
import sys
import threading
from pathlib import Path

from .assistant import create_assistant
from .config import load_config
from .hotel_client import create_hotel_client
from .intent import create_intent_extractor
from .server import create_server


def _load_env_file():
    path = Path(".env")
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        os.environ.setdefault(key, value)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    _load_env_file()
    config = load_config()
    logging.basicConfig(level=logging.ERROR)
    try:
        assistant = create_assistant(config, create_hotel_client(config), create_intent_extractor(config))
        server = create_server(config, assistant)
    except OSError as error:
        print(f"Không thể chạy AI service ({getattr(error, 'errno', 'SERVER_ERROR')}).", flush=True)
        raise SystemExit(1) from None
    print(f"LuxHotel AI service listening on {config.host}:{config.port}", flush=True)
    print(
        "Natural-language chat configured." if config.llm_api_key
        else "LLM chưa cấu hình: /v1/search và /v1/faq vẫn dùng được.",
        flush=True,
    )
    stopped = threading.Event()

    def shutdown(_signum, _frame):
        if stopped.is_set():
            return
        stopped.set()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)
    try:
        server.serve_forever(poll_interval=0.25)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
