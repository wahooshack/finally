"""The fixture app uses only its own temporary database, whatever DB_PATH says."""

import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

from app.db.core import DEFAULT_TICKERS, connect, init_db

BACKEND = Path(__file__).resolve().parents[2]

CHILD = textwrap.dedent(
    """
    import json, tempfile, uuid
    from pathlib import Path
    from app.db.core import read_watchlist
    from tests.client import local_client
    from tests.e2e_support import app as fixture

    assert Path(fixture.DB_FILE).resolve().is_relative_to(Path(tempfile.gettempdir()).resolve())

    def listed(client):
        return [item["ticker"] for item in client.get("/api/watchlist").json()["items"]]

    def stored():
        return [ticker for ticker, _ in read_watchlist(fixture.DB_FILE)[1]]

    out = {}
    with local_client(fixture.app) as client:
        out["before"] = listed(client)
        client.post("/api/watchlist", json={"request_id": str(uuid.uuid4()), "ticker": "DIS"})
        out["added"] = stored()
        assert client.post("/api/__test__/reset").status_code == 200
        out["after"] = listed(client)
        out["reset"] = stored()
    print(json.dumps(out))
    """
)


def files_with_bytes(directory: Path) -> dict[str, bytes]:
    return {p.name: p.read_bytes() for p in sorted(directory.iterdir())}


def test_fixture_ignores_db_path_and_leaves_that_database_untouched(tmp_path):
    operator_db = tmp_path / "operator.db"
    init_db(operator_db, 1_763_305_200_000)
    con = connect(operator_db)
    con.execute("DELETE FROM watchlist WHERE ticker = 'AAPL'")
    con.execute(
        "INSERT INTO watchlist (ticker, added_at) VALUES ('ZZZZ', '2026-11-16T15:00:00.000Z')"
    )
    con.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    con.close()
    before = files_with_bytes(tmp_path)

    done = subprocess.run(
        [sys.executable, "-c", CHILD],
        cwd=BACKEND,
        env={**os.environ, "DB_PATH": str(operator_db)},
        capture_output=True,
        text=True,
        timeout=120,
    )

    assert done.returncode == 0, done.stderr
    out = json.loads(done.stdout.strip().splitlines()[-1])
    seeds = list(DEFAULT_TICKERS)
    assert out["before"] == seeds
    assert out["added"] == [*seeds, "DIS"]
    assert out["after"] == seeds
    assert out["reset"] == seeds
    assert files_with_bytes(tmp_path) == before
