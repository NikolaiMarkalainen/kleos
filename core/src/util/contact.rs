//! Spotting contact details in a line of text.
//!
//! Plain pattern checks, no AI. They answer "is there one?", never return
//! the value, so callers can't leak contact details by accident.

/// Common top-level domains, for telling a bare web address ("site.fi/me")
/// from other dotted words.
const COMMON_TLDS: &[&str] = &[
    "com", "net", "org", "io", "dev", "app", "me", "fi", "se", "no", "dk", "ee", "de", "eu", "uk",
    "co", "info", "tech", "page", "site",
];

/// Whether the text contains an email address ("name@example.com").
pub(crate) fn has_email(text: &str) -> bool {
    tokens(text).any(|token| {
        let Some((local, domain)) = token.split_once('@') else {
            return false;
        };
        !local.is_empty()
            && !domain.contains('@')
            && domain.split('.').count() >= 2
            && domain.split('.').all(|part| !part.is_empty())
            && token
                .chars()
                .all(|c| c.is_alphanumeric() || "@.-_+".contains(c))
    })
}

/// Whether the text contains a phone number: 7 to 15 digits written
/// together with spaces, dashes or brackets ("+358 40 123 4567",
/// "(555) 123-4567"). A run with a year in it ("2019 - 2022") is a date,
/// not a phone number, unless it starts with `+`.
pub(crate) fn has_phone(text: &str) -> bool {
    let is_part = |c: char| c.is_ascii_digit() || " -()+".contains(c);
    let mut rest = text;
    while let Some(start) = rest.find(|c: char| c.is_ascii_digit() || c == '+' || c == '(') {
        let run_len = rest[start..]
            .find(|c: char| !is_part(c))
            .unwrap_or(rest.len() - start);
        let run = rest[start..start + run_len].trim();
        if looks_like_phone(run) {
            return true;
        }
        rest = &rest[start + run_len.max(1)..];
    }
    false
}

fn looks_like_phone(run: &str) -> bool {
    let digits = run.chars().filter(char::is_ascii_digit).count();
    if !(7..=15).contains(&digits) {
        return false;
    }
    if run.starts_with('+') {
        return true;
    }
    let has_year = run
        .split(|c: char| !c.is_ascii_digit())
        .any(|group| group.len() == 4 && (group.starts_with("19") || group.starts_with("20")));
    !has_year
}

/// Whether the text contains a LinkedIn profile address.
pub(crate) fn has_linkedin(text: &str) -> bool {
    text.to_lowercase().contains("linkedin.com/")
}

/// Whether the text contains a web address other than LinkedIn or an email
/// address: one starting with `http` or `www.`, or a bare address with a
/// path ("github.com/jane").
pub(crate) fn has_website(text: &str) -> bool {
    tokens(text).any(|token| {
        let lower = token.to_lowercase();
        if lower.contains('@') || lower.contains("linkedin.com") {
            return false;
        }
        if lower.starts_with("http://") || lower.starts_with("https://") {
            return true;
        }
        let address = lower.strip_prefix("www.");
        let (host, path) = match address.unwrap_or(&lower).split_once('/') {
            Some((host, path)) => (host, Some(path)),
            None => (address.unwrap_or(&lower), None),
        };
        let Some((name, tld)) = host.rsplit_once('.') else {
            return false;
        };
        let has_tld = !name.is_empty() && COMMON_TLDS.contains(&tld);
        has_tld && (address.is_some() || path.is_some_and(|p| !p.is_empty()))
    })
}

/// Words of the text with surrounding punctuation and brackets removed.
fn tokens(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| c.is_whitespace() || "|,;<>()[]".contains(c))
        .map(|t| t.trim_matches(|c: char| ".:!?\"'".contains(c)))
        .filter(|t| !t.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_email_addresses() {
        assert!(has_email("jane.doe+cv@example.co.uk"));
        assert!(has_email("Email: jane@example.com | +358 40 123 4567"));
        assert!(has_email("(jane@example.fi)."));
        assert!(!has_email("Rust @ scale"));
        assert!(!has_email("jane@localhost"));
        assert!(!has_email("@handle"));
    }

    #[test]
    fn finds_phone_numbers() {
        assert!(has_phone("+358 40 123 4567"));
        assert!(has_phone("Puh. 040 123 4567"));
        assert!(has_phone("(555) 123-4567"));
        assert!(has_phone("0401234567"));
        assert!(has_phone("+358 40 2019 222"));
    }

    #[test]
    fn dates_and_short_numbers_are_not_phone_numbers() {
        assert!(!has_phone("2019 - 2022"));
        assert!(!has_phone("Senior Engineer | Acme Oy | 2022 - 2024"));
        assert!(!has_phone("06/2019 - 03/2022"));
        assert!(!has_phone("00100 Helsinki"));
        assert!(!has_phone("Grew revenue 25% in 12 months"));
        assert!(!has_phone(""));
    }

    #[test]
    fn finds_linkedin_profiles() {
        assert!(has_linkedin("linkedin.com/in/jane-example"));
        assert!(has_linkedin("https://www.LinkedIn.com/in/jane"));
        assert!(!has_linkedin("LinkedIn"));
    }

    #[test]
    fn finds_websites_but_not_tech_names() {
        assert!(has_website("https://jane.example"));
        assert!(has_website("www.jane.fi"));
        assert!(has_website("github.com/jane"));
        assert!(has_website("Portfolio: jane.dev/work."));
        assert!(!has_website("jane@example.com"));
        assert!(!has_website("linkedin.com/in/jane"));
        assert!(!has_website("Node.js, ASP.NET, Vue.js"));
        assert!(!has_website("React/Node.js"));
        assert!(!has_website("example.com"));
    }
}
