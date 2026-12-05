"""Field validation shared by every route."""

from __future__ import annotations

import re
from typing import Annotated

from pydantic import AfterValidator

TICKER = re.compile(r"(?=.*[A-Z])[A-Z.]{1,10}")


def normalize_ticker(value: str) -> str:
    """Upper-case the ticker and require 1 to 10 letters or dots with at least one letter; the error never echoes the input."""
    ticker = value.upper()
    if TICKER.fullmatch(ticker) is None:
        raise ValueError("must be 1 to 10 letters or dots, with at least one letter")
    return ticker


Ticker = Annotated[str, AfterValidator(normalize_ticker)]
