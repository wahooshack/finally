"""Portfolio value snapshots (PLAN 7): at startup, every 30 s, and on the first fully priced valuation."""

from __future__ import annotations

import asyncio
import logging
import uuid
from pathlib import Path

from app.db.core import connect, read_portfolio
from app.market.clock import iso_ms
from app.market.service import MarketData
from app.portfolio.valuation import value_portfolio

INTERVAL_S = 30
log = logging.getLogger(__name__)


class Snapshots:
    """Records portfolio snapshots for one backend session."""

    def __init__(self, db_path: Path, market: MarketData) -> None:
        self.db_path = db_path
        self.market = market
        self.next_due: float | None = None
        self.priced = False

    def record(self) -> dict:
        """Value one consistent read against one quote snapshot and insert the row."""
        version, cash, positions = read_portfolio(self.db_path)
        snap = self.market.snapshot()
        valued = value_portfolio(cash, positions, snap)
        row = {
            "id": str(uuid.uuid4()),
            "session_id": snap.session_id,
            "market_mode": self.market.market_mode,
            "state_version": version,
            "total_value": valued["total_value"],
            "valuation_status": valued["valuation_status"],
            "recorded_at": iso_ms(snap.now),
        }
        con = connect(self.db_path)
        try:
            con.execute(
                "INSERT INTO portfolio_snapshots (id, session_id, market_mode, state_version, "
                "total_value, valuation_status, recorded_at) VALUES (:id, :session_id, :market_mode, "
                ":state_version, :total_value, :valuation_status, :recorded_at)",
                row,
            )
        finally:
            con.close()
        self.priced = self.priced or row["valuation_status"] == "fresh"
        return row

    def _first_priced(self) -> bool:
        if self.priced:
            return False
        _, cash, positions = read_portfolio(self.db_path)
        return value_portfolio(cash, positions, self.market.snapshot())["valuation_status"] == "fresh"

    def tick(self) -> bool:
        """Record if this is the first call, the interval has passed, or the portfolio is first fully priced."""
        now = self.market.now()
        if self.next_due is None or now >= self.next_due:
            self.next_due = now + INTERVAL_S
            self.record()
            return True
        if self._first_priced():
            self.record()
            return True
        return False

    async def run(self) -> None:
        """Check once a second until cancelled; a failing check is logged and the loop goes on."""
        while True:
            try:
                await asyncio.to_thread(self.tick)
            except Exception:
                log.exception("portfolio snapshot failed")
            await asyncio.sleep(1)
