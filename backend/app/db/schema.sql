CREATE TABLE IF NOT EXISTS users_profile (
    user_id TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    cash_balance REAL NOT NULL DEFAULT 10000.0 CHECK (cash_balance >= 0),
    state_version INTEGER NOT NULL DEFAULT 0,
    chat_revision INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS watchlist (
    user_id TEXT NOT NULL DEFAULT 'default' REFERENCES users_profile (user_id),
    ticker TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (user_id, ticker)
);

CREATE TABLE IF NOT EXISTS positions (
    user_id TEXT NOT NULL DEFAULT 'default' REFERENCES users_profile (user_id),
    ticker TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    avg_cost REAL NOT NULL CHECK (avg_cost > 0),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, ticker)
);

CREATE TABLE IF NOT EXISTS trades (
    id TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT 'default' REFERENCES users_profile (user_id),
    ticker TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
    quantity REAL NOT NULL,
    price REAL NOT NULL,
    quoted_at TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    request_id TEXT NOT NULL,
    action_id TEXT NOT NULL,
    executed_at TEXT NOT NULL,
    UNIQUE (user_id, request_id, action_id)
);

CREATE INDEX IF NOT EXISTS idx_trades_user_executed
    ON trades (user_id, executed_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT 'default' REFERENCES users_profile (user_id),
    session_id TEXT NOT NULL,
    market_mode TEXT NOT NULL CHECK (market_mode IN ('simulator', 'massive')),
    state_version INTEGER NOT NULL,
    total_value REAL,
    valuation_status TEXT NOT NULL CHECK (valuation_status IN ('fresh', 'stale', 'unavailable')),
    recorded_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snapshots_user_recorded
    ON portfolio_snapshots (user_id, recorded_at, id);

CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT 'default' REFERENCES users_profile (user_id),
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    sequence INTEGER NOT NULL,
    content TEXT NOT NULL,
    request_id TEXT NOT NULL,
    status TEXT CHECK (status IN ('running', 'completed', 'partial', 'failed')),
    actions TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (user_id, sequence),
    UNIQUE (user_id, request_id, role)
);

CREATE TABLE IF NOT EXISTS operation_requests (
    user_id TEXT NOT NULL REFERENCES users_profile (user_id),
    request_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    response_status INTEGER,
    response_body TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, request_id)
);
