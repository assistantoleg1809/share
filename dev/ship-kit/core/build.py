#!/usr/bin/env python3
"""Сборка поставки ship-kit.

Встраивает канон общих инвариантов (dev/ship-kit/core/invariants.md)
байт-в-байт в блок между маркерами <!-- core:begin --> / <!-- core:end -->
в reference.md каждого каталога скиллов (skills/ship-kit/ и
skills/ship-kit-setup/).

Режимы:
  python3 dev/ship-kit/core/build.py         — пересобрать (запись)
  python3 dev/ship-kit/core/build.py --check — проверка: пересборка = 0 diff
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CORE_FILE = HERE / "invariants.md"
SKILLS_DIR = HERE.parent.parent.parent / "skills"
BEGIN = "<!-- core:begin -->"
END = "<!-- core:end -->"


def core_text() -> str:
    return CORE_FILE.read_text(encoding="utf-8").rstrip("\n")


def targets() -> list:
    return sorted(SKILLS_DIR.glob("ship-kit*/reference.md"))


def embed(text: str, core: str) -> str:
    if BEGIN not in text or END not in text:
        raise ValueError("маркеры core:begin/core:end не найдены")
    pre, rest = text.split(BEGIN, 1)
    _, post = rest.split(END, 1)
    return pre + BEGIN + "\n" + core + "\n" + END + post


def main() -> int:
    check = "--check" in sys.argv[1:]
    core = core_text()
    changed, errors = [], []
    for ref in targets():
        text = ref.read_text(encoding="utf-8")
        try:
            new = embed(text, core)
        except ValueError as exc:
            errors.append(f"{ref}: {exc}")
            continue
        if new != text:
            changed.append(str(ref.relative_to(SKILLS_DIR.parent)))
            if not check:
                ref.write_text(new, encoding="utf-8")
    for line in errors:
        print(f"ERROR {line}")
    for path in changed:
        print(f"{'DRIFT' if check else 'REBUILT'} {path}")
    if errors:
        return 2
    if check and changed:
        return 1
    print(f"OK: {len(targets())} каталогов, ядро "
          f"{'идентично' if not changed else 'встроено'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
