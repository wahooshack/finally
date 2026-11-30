"""The env example documents exactly the variables PLAN 5 lists, and the image recipe keeps secrets out."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / ".env.example"
EXPECTED_NAMES = ["OPENROUTER_API_KEY", "MASSIVE_API_KEY", "LLM_MOCK", "DB_PATH"]
PLACEHOLDER = "your-openrouter-api-key-here"
ENV_READ = re.compile(r"""os\.(?:environ\.get|getenv|environ\[)\(?\s*["']([A-Z_]+)["']""")


def variable_lines() -> list[str]:
    """Return the example lines that name a variable, commented out or not."""
    pattern = re.compile(r"^#?\s*([A-Z][A-Z_]*)=")
    return [line for line in EXAMPLE.read_text().splitlines() if pattern.match(line)]


def test_names_in_plan_order_once_each():
    names = [line.lstrip("# ").split("=")[0] for line in variable_lines()]
    assert names == EXPECTED_NAMES


def test_no_quotes_inline_comments_or_carriage_returns():
    assert b"\r" not in EXAMPLE.read_bytes()
    for line in variable_lines():
        value = line.split("=", 1)[1]
        assert '"' not in value and "'" not in value and "#" not in value


def test_values():
    lines = {line.lstrip("# ").split("=")[0]: line for line in variable_lines()}
    assert lines["OPENROUTER_API_KEY"] == f"OPENROUTER_API_KEY={PLACEHOLDER}"
    assert lines["MASSIVE_API_KEY"] == "MASSIVE_API_KEY="
    assert lines["DB_PATH"].startswith("#")


def test_every_variable_the_backend_reads_is_documented():
    read = set()
    for source in (ROOT / "backend" / "app").rglob("*.py"):
        read |= set(ENV_READ.findall(source.read_text(encoding="utf-8")))
    assert read
    assert read <= set(EXPECTED_NAMES)


def test_dockerignore_excludes_env_files():
    lines = (ROOT / ".dockerignore").read_text().splitlines()
    assert "**/.env*" in lines


def test_dockerfile_copies_named_paths_only():
    copies = re.findall(r"^COPY\s+(?:--\S+\s+)*(.+)$", (ROOT / "Dockerfile").read_text(), re.M)
    sources = [token for line in copies for token in line.split()[:-1]]
    assert sources
    assert not {".", "./", "backend", "backend/"} & set(sources)
