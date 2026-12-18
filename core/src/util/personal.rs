//! Spotting sensitive personal data that a CV should not contain.

/// Check characters of a Finnish personal identity code, indexed by the
/// nine-digit number modulo 31.
const FINNISH_ID_CHECKS: &[u8; 31] = b"0123456789ABCDEFHJKLMNPRSTUVWXY";
/// Century signs that may follow the date part.
const FINNISH_ID_CENTURY_SIGNS: &str = "+-ABCDEFYXWVU";

/// Whether the text contains a valid Finnish personal identity code
/// (henkilötunnus, "DDMMYYCZZZQ"): a real date, a century sign, an
/// individual number and a matching check character. The check character
/// makes random numbers very unlikely to match.
pub(crate) fn has_finnish_personal_id(text: &str) -> bool {
    let chars: Vec<char> = text.chars().collect();
    chars.windows(11).enumerate().any(|(start, window)| {
        let before = start.checked_sub(1).and_then(|i| chars.get(i));
        let after = chars.get(start + 11);
        let separate = |c: Option<&char>| !c.is_some_and(|c| c.is_alphanumeric());
        separate(before) && separate(after) && is_finnish_personal_id(window)
    })
}

fn is_finnish_personal_id(code: &[char]) -> bool {
    let [d1, d2, m1, m2, y1, y2, century, n1, n2, n3, check] = code else {
        return false;
    };
    let digits = [d1, d2, m1, m2, y1, y2, n1, n2, n3];
    let Some(values) = digits
        .iter()
        .map(|c| c.to_digit(10))
        .collect::<Option<Vec<u32>>>()
    else {
        return false;
    };
    let day = values[0] * 10 + values[1];
    let month = values[2] * 10 + values[3];
    let number = values.iter().fold(0u32, |acc, d| acc * 10 + d);
    (1..=31).contains(&day)
        && (1..=12).contains(&month)
        && FINNISH_ID_CENTURY_SIGNS.contains(century.to_ascii_uppercase())
        && FINNISH_ID_CHECKS
            .get((number % 31) as usize)
            .is_some_and(|expected| char::from(*expected) == check.to_ascii_uppercase())
}

#[cfg(test)]
mod tests {
    use super::*;

    // 131052-308T is the well-known example code from public documentation,
    // not a real person's.
    #[test]
    fn finds_a_valid_identity_code() {
        assert!(has_finnish_personal_id("131052-308T"));
        assert!(has_finnish_personal_id("Henkilötunnus: 131052-308t."));
        assert!(has_finnish_personal_id("hetu 131052A308T"));
    }

    #[test]
    fn rejects_lookalikes() {
        // Wrong check character.
        assert!(!has_finnish_personal_id("131052-308A"));
        // Impossible date.
        assert!(!has_finnish_personal_id("331352-308T"));
        // Part of a longer code or number.
        assert!(!has_finnish_personal_id("X131052-308T"));
        assert!(!has_finnish_personal_id("131052-308T9"));
        assert!(!has_finnish_personal_id(
            "Order 2022-2024 | +358 40 123 4567"
        ));
        assert!(!has_finnish_personal_id(""));
    }
}
