"""Pytest configuration and fixtures."""

import asyncio


def pytest_asyncio_loop_factories(config, item):
    """Run every async test on the stdlib default event loop."""
    return {"default": asyncio.new_event_loop}
