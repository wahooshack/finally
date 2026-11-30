"""Test clock that moves only when told to."""


class ManualClock:
    """Callable returning a fixed Unix time, advanced explicitly."""

    def __init__(self, start: float = 1_763_305_200.0) -> None:
        self.t = float(start)

    def __call__(self) -> float:
        return self.t

    def advance(self, seconds: float) -> None:
        self.t += seconds
