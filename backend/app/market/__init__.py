"""Market data subsystem for FinAlly.

Public API:
    PriceUpdate         - Immutable price snapshot dataclass
    PriceCache          - Thread-safe in-memory price store
    CacheSnapshot       - Immutable consistent view of the cache
    MarketDataSource    - Abstract interface for data providers
    MarketData          - The one object routes and the stream read the market through
    create_market_data_source - Factory that selects simulator or Massive
    create_stream_router - FastAPI router factory for the SSE endpoint
    quote_status        - The single freshness predicate
    Clock, system_clock, iso_ms, iso_from_ms - Clock type and timestamp helpers
"""

from .cache import CacheSnapshot, PriceCache
from .clock import Clock, iso_from_ms, iso_ms, system_clock
from .factory import create_market_data_source
from .freshness import quote_status
from .interface import MarketDataSource
from .models import PriceUpdate
from .service import MarketData
from .stream import create_stream_router

__all__ = [
    "PriceUpdate",
    "PriceCache",
    "CacheSnapshot",
    "MarketDataSource",
    "MarketData",
    "create_market_data_source",
    "create_stream_router",
    "quote_status",
    "Clock",
    "system_clock",
    "iso_ms",
    "iso_from_ms",
]
