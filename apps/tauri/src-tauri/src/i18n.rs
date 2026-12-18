//! The few native strings, in English, German and Slovak (system language,
//! English otherwise). Plain text: no emoji, no em-dashes.

#[allow(dead_code)]
pub struct Strings {
    pub update_ready: &'static str,
    pub restart_now: &'static str,
    pub later: &'static str,
    pub too_large: &'static str,
    pub cannot_open: &'static str,
}

const EN: Strings = Strings {
    update_ready: "A new version of JezoDrive is ready. Restart now?",
    restart_now: "Restart now",
    later: "Later",
    too_large: "This file is too large to open in JezoDrive (limit 200 MB):",
    cannot_open: "JezoDrive could not open this file:",
};

const DE: Strings = Strings {
    update_ready: "Eine neue Version von JezoDrive ist bereit. Jetzt neu starten?",
    restart_now: "Jetzt neu starten",
    later: "Später",
    too_large: "Diese Datei ist zu groß für JezoDrive (Grenze 200 MB):",
    cannot_open: "JezoDrive konnte diese Datei nicht öffnen:",
};

const SK: Strings = Strings {
    update_ready: "Nová verzia JezoDrive je pripravená. Reštartovať teraz?",
    restart_now: "Reštartovať teraz",
    later: "Neskôr",
    too_large: "Tento súbor je pre JezoDrive príliš veľký (limit 200 MB):",
    cannot_open: "JezoDrive nedokázal otvoriť tento súbor:",
};

/// Language code from a locale like "de-AT" or "sk_SK".
pub fn pick(locales: impl IntoIterator<Item = String>) -> &'static str {
    for locale in locales {
        let code = locale.to_ascii_lowercase();
        let code = code.get(..2).unwrap_or("");
        if matches!(code, "en" | "de" | "sk") {
            return match code {
                "de" => "de",
                "sk" => "sk",
                _ => "en",
            };
        }
    }
    "en"
}

#[allow(dead_code)]
pub fn strings() -> &'static Strings {
    match pick(sys_locale::get_locales()) {
        "de" => &DE,
        "sk" => &SK,
        _ => &EN,
    }
}

#[cfg(test)]
mod tests {
    use super::pick;

    #[test]
    fn picks_the_first_supported_language() {
        assert_eq!(pick(vec!["de-AT".into(), "en-US".into()]), "de");
        assert_eq!(pick(vec!["fr-FR".into(), "sk-SK".into()]), "sk");
        assert_eq!(pick(vec!["cs-CZ".into()]), "en");
        assert_eq!(pick(Vec::<String>::new()), "en");
    }
}
