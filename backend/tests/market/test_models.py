"""Tests for PriceUpdate dataclass."""

import pytest

from app.market.models import PriceUpdate


def make(price: float, previous: float, quoted_at: float = 1234567890.0) -> PriceUpdate:
    return PriceUpdate(
        ticker="AAPL",
        price=price,
        previous_price=previous,
        quoted_at=quoted_at,
        fetched_at=quoted_at + 1.0,
    )


class TestPriceUpdate:
    """Unit tests for the PriceUpdate model."""

    def test_price_update_creation(self):
        """Source and receipt time are separate fields; timestamp aliases the source time."""
        update = make(190.50, 190.00)
        assert update.ticker == "AAPL"
        assert update.price == 190.50
        assert update.previous_price == 190.00
        assert update.quoted_at == 1234567890.0
        assert update.fetched_at == 1234567891.0
        assert update.timestamp == update.quoted_at

    def test_change_calculation(self):
        assert make(190.50, 190.00).change == 0.50

    def test_change_negative(self):
        assert make(189.50, 190.00).change == -0.50

    def test_change_not_rounded(self):
        """Derived values are stored unrounded; only the browser rounds."""
        assert make(190.12345, 190.0).change == 190.12345 - 190.0

    def test_change_percent_up(self):
        assert make(190.00, 100.00).change_percent == 90.0

    def test_change_percent_down(self):
        assert make(100.00, 200.00).change_percent == -50.0

    def test_change_percent_not_rounded(self):
        assert make(190.50, 190.00).change_percent == (190.50 - 190.00) / 190.00 * 100

    def test_change_percent_zero_previous(self):
        assert make(100.00, 0.00).change_percent == 0.0

    def test_direction_up(self):
        assert make(191.00, 190.00).direction == "up"

    def test_direction_down(self):
        assert make(189.00, 190.00).direction == "down"

    def test_direction_flat(self):
        assert make(190.00, 190.00).direction == "flat"

    def test_serialization_lives_in_quotes_module(self):
        """Serializing needs baseline, clock and session, which the model lacks."""
        assert not hasattr(PriceUpdate, "to_dict")

    def test_immutability(self):
        update = make(190.50, 190.00)
        with pytest.raises(AttributeError):
            update.price = 200.00
