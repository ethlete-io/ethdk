use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const DEFAULT_PORT: u16 = 4402;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub port: u16,
    /// The themes each design project names, keyed by the project, the first segment of a slug.
    pub themes: BTreeMap<String, Themes>,
}

/// The surface and colour themes a design project draws in. The first name of each is the default.
#[derive(Debug, Default, Serialize, PartialEq)]
pub struct Themes {
    pub surface: Vec<String>,
    pub color: Vec<String>,
}

/// Where a checkout keeps its design work. Every repository holds its own, so a call argues in
/// the repository it is about.
pub const DESIGN_DIR: &str = ".ethlete/design";

fn config_path(checkout: &str) -> PathBuf {
    Path::new(checkout).join(DESIGN_DIR).join("config.json")
}

pub fn read_config(checkout: &str) -> Result<serde_json::Value, String> {
    let path = config_path(checkout);
    let text = std::fs::read_to_string(&path)
        .map_err(|error| format!("Unable to read {}: {error}", path.to_string_lossy()))?;

    serde_json::from_str(&text).map_err(|error| format!("{} is not valid JSON: {error}", path.to_string_lossy()))
}

fn names_of(list: Option<&serde_json::Value>) -> Vec<String> {
    list.and_then(serde_json::Value::as_array)
        .map(|names| {
            names
                .iter()
                .filter_map(|name| name.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

/// The themes of every design project that names at least one.
pub fn themes_of(config: &serde_json::Value) -> BTreeMap<String, Themes> {
    let Some(projects) = config.get("projects").and_then(serde_json::Value::as_object) else {
        return BTreeMap::new();
    };

    projects
        .iter()
        .filter_map(|(name, project)| {
            let themes = project.get("themes")?;
            let themes = Themes {
                surface: names_of(themes.get("surface")),
                color: names_of(themes.get("color")),
            };

            (themes != Themes::default()).then(|| (name.clone(), themes))
        })
        .collect()
}

/// The port the checkout's design server draws at.
pub fn port_of(config: &serde_json::Value) -> u16 {
    config
        .get("port")
        .and_then(serde_json::Value::as_u64)
        .and_then(|value| u16::try_from(value).ok())
        .unwrap_or(DEFAULT_PORT)
}

pub fn project(checkout: &str) -> Result<Project, String> {
    let config = read_config(checkout)?;

    Ok(Project {
        port: port_of(&config),
        themes: themes_of(&config),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_reads_the_themes_it_names() {
        let config = serde_json::json!({
            "projects": {
                "components": { "themes": { "surface": ["light", "dark"], "color": ["brand", "danger", 3] } },
                "shop": { "themes": { "color": ["brand"] } },
                "plain": { "styles": [] },
                "empty": { "themes": {} }
            }
        });
        let themes = themes_of(&config);

        assert_eq!(themes.keys().collect::<Vec<_>>(), ["components", "shop"]);
        assert_eq!(themes["components"].surface, ["light", "dark"]);
        assert_eq!(themes["components"].color, ["brand", "danger"]);
        assert!(themes["shop"].surface.is_empty());
    }

    #[test]
    fn a_config_without_projects_reads_no_themes() {
        assert!(themes_of(&serde_json::json!({ "port": 4402 })).is_empty());
    }

    #[test]
    fn a_checkout_reports_its_port() {
        let checkout = std::env::temp_dir().join(format!("ethlete-studio-{}-read", std::process::id()));

        std::fs::create_dir_all(checkout.join(DESIGN_DIR)).unwrap();
        std::fs::write(config_path(&checkout.to_string_lossy()), r#"{ "port": 4405 }"#).unwrap();

        assert_eq!(project(&checkout.to_string_lossy()).unwrap().port, 4405);

        std::fs::remove_dir_all(checkout).unwrap();
    }

    #[test]
    fn a_checkout_without_a_config_says_so() {
        let missing = std::env::temp_dir().join("ethlete-studio-no-such-checkout");

        assert!(project(&missing.to_string_lossy()).is_err());
    }
}
