// The demo is this same app under /demo, reading a saved copy of sample data.
export const isDemo = /^\/demo(\/|$)/.test(window.location.pathname);

// The month data.json was made for (TODAY in backend/tests/test_demo_snapshot.py)
export const DEMO_PERIOD = { month: 12, year: 2026 };
