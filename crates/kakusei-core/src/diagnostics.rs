//! "Send to the developer": opens a new GitHub issue on Kakusei's own
//! repository, using its diagnostics form, with the title filled in. The UI
//! copies the report to the clipboard and the user pastes it into the form,
//! so they see exactly what they send, and nothing is sent until they press
//! Submit on GitHub.
//!
//! The link is built here, to one fixed address; the UI only supplies the
//! title, so it can't make the app open anything else.

/// Kakusei's new-issue page and the diagnostics form in `.github/ISSUE_TEMPLATE`.
pub const NEW_ISSUE: &str = "https://github.com/spamdemon/Laglens/issues/new";
pub const TEMPLATE: &str = "diagnostics.yml";
const MAX_TITLE: usize = 120;

/// The link to the diagnostics form with `title` filled in.
pub fn issue_url(title: &str) -> Result<String, String> {
    let title: String = title.chars().filter(|c| !c.is_control()).collect();
    let title = title.trim();
    if title.is_empty() {
        return Err("The report needs a title.".into());
    }
    let title: String = title.chars().take(MAX_TITLE).collect();
    Ok(format!("{NEW_ISSUE}?template={TEMPLATE}&title={}", encode(&title)))
}

/// Opens the form in the browser.
pub fn open_issue(title: &str) -> Result<(), String> {
    crate::shortcuts::open_uri(&issue_url(title)?)
}

/// Percent-encodes everything but letters, digits and `-_.~`.
fn encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 3);
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn link_goes_to_the_form_with_the_title_encoded() {
        let url = issue_url("[Diagnostics] Kakusei 0.7.0, score 15, Windows 11 Home 24H2").unwrap();
        assert_eq!(
            url,
            "https://github.com/spamdemon/Laglens/issues/new?template=diagnostics.yml&title=%5BDiagnostics%5D%20Kakusei%200.7.0%2C%20score%2015%2C%20Windows%2011%20Home%2024H2"
        );
    }

    #[test]
    fn the_title_cant_change_the_link() {
        // Anything that would add a parameter or leave the page is encoded.
        let url = issue_url("x&template=evil.yml#y\n\r").unwrap();
        assert!(url.ends_with("&title=x%26template%3Devil.yml%23y"), "{url}");
        assert_eq!(url.matches('&').count(), 1);
        assert!(issue_url("  \n ").is_err());
        let long = issue_url(&"é".repeat(500)).unwrap();
        assert_eq!(long.matches("%C3%A9").count(), MAX_TITLE);
    }
}
