from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
count = 0
for folder in ("ai_service", "scripts", "test"):
    for path in (ROOT / folder).rglob("*.py"):
        compile(path.read_text(encoding="utf-8"), str(path), "exec")
        count += 1
print(f"Syntax checked {count} Python files.")
