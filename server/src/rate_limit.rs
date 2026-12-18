//! A per-IP request limit for endpoints that cost money (AI calls).
//!
//! Fixed one-hour windows kept in memory: enough for one server process.
//! Behind a reverse proxy every request comes from the proxy's address, so
//! this needs the client address from the proxy before such a deployment.

use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::extract::{ConnectInfo, Request, State};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::error::ApiError;
use crate::state::AppState;

/// Length of one limit window.
const WINDOW: Duration = Duration::from_secs(60 * 60);
/// Above this many tracked addresses, expired windows are dropped.
const PRUNE_AT: usize = 10_000;

/// Counts requests per IP address in fixed windows.
#[derive(Debug)]
pub struct RateLimiter {
    per_window: u32,
    windows: Mutex<HashMap<IpAddr, (Instant, u32)>>,
}

impl RateLimiter {
    /// Allows `per_hour` requests per IP address per hour.
    pub fn per_hour(per_hour: u32) -> Self {
        Self {
            per_window: per_hour,
            windows: Mutex::new(HashMap::new()),
        }
    }

    /// Counts a request from `ip` at `now`; whether it is allowed.
    fn allow(&self, ip: IpAddr, now: Instant) -> bool {
        let Ok(mut windows) = self.windows.lock() else {
            // A poisoned lock means a panic elsewhere: fail closed.
            return false;
        };
        if windows.len() > PRUNE_AT {
            windows.retain(|_, (start, _)| now.duration_since(*start) < WINDOW);
        }
        let entry = windows.entry(ip).or_insert((now, 0));
        if now.duration_since(entry.0) >= WINDOW {
            *entry = (now, 0);
        }
        if entry.1 >= self.per_window {
            return false;
        }
        entry.1 += 1;
        true
    }
}

/// Middleware: answers `429 rate_limited` once the caller's IP is over the
/// limit. Requests without a known address (tests) share one bucket.
pub(crate) async fn limit(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let ip = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED), |info| info.0.ip());
    if state.ai_limiter.allow(ip, Instant::now()) {
        next.run(request).await
    } else {
        ApiError::RateLimited.into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_up_to_the_limit_per_address_and_window() {
        let limiter = RateLimiter::per_hour(2);
        let start = Instant::now();
        let a = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));
        let b = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 2));

        assert!(limiter.allow(a, start));
        assert!(limiter.allow(a, start));
        assert!(!limiter.allow(a, start));
        // Another address has its own count.
        assert!(limiter.allow(b, start));
        // A new window starts after an hour.
        assert!(limiter.allow(a, start + WINDOW));
    }

    #[test]
    fn zero_allows_nothing() {
        let limiter = RateLimiter::per_hour(0);
        assert!(!limiter.allow(IpAddr::V4(Ipv4Addr::LOCALHOST), Instant::now()));
    }
}
