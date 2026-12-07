//! Where this PC is, for devices that chose to share their location.
//!
//! Uses Windows' own location service (Wi-Fi positioning on most PCs, GPS
//! where there is one), so it only works while "Location services" and "Let
//! desktop apps access your location" are on in Windows Settings. Windows
//! shows its location icon in the taskbar whenever it's used.

use serde::{Deserialize, Serialize};

/// Where a device was, as reported in its check-in.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Location {
    pub lat: f64,
    pub lon: f64,
    /// Radius in meters it's probably within.
    pub accuracy_m: f64,
    /// When Windows worked it out (can be older than the check-in).
    pub at_unix: i64,
    pub source: LocationSource,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LocationSource {
    Wifi,
    Gps,
    Cellular,
    /// From the internet address: only roughly the right town.
    IpAddress,
    Other,
}

/// What a device chose to share and whether it worked.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum LocationSharing {
    /// Not shared (the default).
    #[default]
    Off,
    /// Shared, and this check-in has a location.
    On,
    /// Shared in Kakusei, but Windows location is turned off for desktop apps.
    Blocked,
    /// Shared, but Windows couldn't work out where it is this time (the
    /// check-in may still carry the last known location).
    Unavailable,
}

impl Location {
    /// Rejects anything that isn't a real place, so it can't end up in a map link.
    pub fn is_valid(&self) -> bool {
        self.lat.is_finite()
            && self.lon.is_finite()
            && (-90.0..=90.0).contains(&self.lat)
            && (-180.0..=180.0).contains(&self.lon)
            && self.accuracy_m.is_finite()
            && self.accuracy_m >= 0.0
            && self.at_unix > 0
    }

    /// An OpenStreetMap link with a pin on this spot.
    pub fn map_url(&self) -> Option<String> {
        self.is_valid().then(|| format!("https://www.openstreetmap.org/?mlat={:.5}&mlon={:.5}&zoom=16", self.lat, self.lon))
    }
}

/// The result of asking Windows.
#[derive(Debug, Clone, PartialEq)]
pub enum Fix {
    Got(Location),
    Blocked,
    Unavailable,
}

/// Asks Windows where this PC is. Takes up to about 15 seconds when it
/// can't tell.
pub fn current() -> Fix {
    #[cfg(windows)]
    {
        // Waiting on a WinRT operation must not happen on a UI thread, so
        // always ask from a fresh thread.
        std::thread::spawn(windows_fix).join().unwrap_or(Fix::Unavailable)
    }
    #[cfg(not(windows))]
    {
        Fix::Unavailable
    }
}

#[cfg(windows)]
fn windows_fix() -> Fix {
    use windows::Devices::Geolocation::{GeolocationAccessStatus, Geolocator, PositionAccuracy, PositionSource};
    use windows::Foundation::TimeSpan;
    use windows::Win32::Foundation::E_ACCESSDENIED;

    // On Windows 11 this is also what shows the "allow location?" prompt.
    if let Ok(status) = Geolocator::RequestAccessAsync().and_then(|op| op.get()) {
        if status == GeolocationAccessStatus::Denied {
            return Fix::Blocked;
        }
    }
    let Ok(locator) = Geolocator::new() else { return Fix::Unavailable };
    let _ = locator.SetDesiredAccuracy(PositionAccuracy::High);
    let secs = |s: i64| TimeSpan { Duration: s * 10_000_000 };
    // A position from the last 5 minutes is good enough; give up after 15 s.
    let pos = match locator.GetGeopositionAsyncWithAgeAndTimeout(secs(300), secs(15)).and_then(|op| op.get()) {
        Ok(p) => p,
        Err(e) if e.code() == E_ACCESSDENIED => return Fix::Blocked,
        Err(_) => return Fix::Unavailable,
    };
    let read = || -> windows::core::Result<Location> {
        let c = pos.Coordinate()?;
        let p = c.Point()?.Position()?;
        // DateTime counts 100 ns ticks since 1601.
        let at_unix = c.Timestamp().map(|t| t.UniversalTime / 10_000_000 - 11_644_473_600).unwrap_or(0);
        let source = match c.PositionSource().unwrap_or(PositionSource::Unknown) {
            PositionSource::WiFi => LocationSource::Wifi,
            PositionSource::Satellite => LocationSource::Gps,
            PositionSource::Cellular => LocationSource::Cellular,
            PositionSource::IPAddress => LocationSource::IpAddress,
            _ => LocationSource::Other,
        };
        Ok(Location {
            lat: p.Latitude,
            lon: p.Longitude,
            accuracy_m: c.Accuracy()?,
            at_unix: if at_unix > 0 { at_unix } else { crate::changes::now_unix() as i64 },
            source,
        })
    };
    match read() {
        Ok(l) if l.is_valid() => Fix::Got(l),
        _ => Fix::Unavailable,
    }
}

/// Decides what a check-in reports, given the setting, what Windows said and
/// the last location this PC knew. Returns the location to report and the
/// new "last known" location to remember.
pub fn resolve(share: bool, fix: impl FnOnce() -> Fix, last: Option<&Location>) -> (Option<Location>, LocationSharing, Option<Location>) {
    if !share {
        return (None, LocationSharing::Off, None);
    }
    match fix() {
        Fix::Got(l) => (Some(l.clone()), LocationSharing::On, Some(l)),
        // Windows location was turned off on purpose: share nothing, forget the old spot.
        Fix::Blocked => (None, LocationSharing::Blocked, None),
        // No fix right now (no Wi-Fi nearby, timeout): keep showing the last one.
        Fix::Unavailable => (last.cloned(), LocationSharing::Unavailable, last.cloned()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spot() -> Location {
        Location { lat: 47.6062, lon: -122.3321, accuracy_m: 35.0, at_unix: 1_700_000_000, source: LocationSource::Wifi }
    }

    #[test]
    fn validates_coordinates() {
        assert!(spot().is_valid());
        for bad in [
            Location { lat: 91.0, ..spot() },
            Location { lon: -181.0, ..spot() },
            Location { lat: f64::NAN, ..spot() },
            Location { accuracy_m: -1.0, ..spot() },
            Location { at_unix: 0, ..spot() },
        ] {
            assert!(!bad.is_valid(), "{bad:?}");
            assert_eq!(bad.map_url(), None);
        }
    }

    #[test]
    fn map_url_has_only_numbers() {
        assert_eq!(spot().map_url().unwrap(), "https://www.openstreetmap.org/?mlat=47.60620&mlon=-122.33210&zoom=16");
    }

    #[test]
    fn not_shared_means_nothing_is_asked_or_kept() {
        let (loc, state, keep) = resolve(false, || panic!("must not ask Windows"), Some(&spot()));
        assert_eq!((loc, state, keep), (None, LocationSharing::Off, None));
    }

    #[test]
    fn new_fix_is_reported_and_remembered() {
        let (loc, state, keep) = resolve(true, || Fix::Got(spot()), None);
        assert_eq!(state, LocationSharing::On);
        assert_eq!(loc, Some(spot()));
        assert_eq!(keep, Some(spot()));
    }

    #[test]
    fn no_fix_keeps_last_known_but_blocked_forgets_it() {
        let (loc, state, keep) = resolve(true, || Fix::Unavailable, Some(&spot()));
        assert_eq!((loc.is_some(), state, keep.is_some()), (true, LocationSharing::Unavailable, true));
        let (loc, state, keep) = resolve(true, || Fix::Blocked, Some(&spot()));
        assert_eq!((loc, state, keep), (None, LocationSharing::Blocked, None));
    }
}
