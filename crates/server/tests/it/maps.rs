use std::{
    collections::{BTreeMap, BTreeSet},
    ffi::OsStr,
    fs,
    os::unix::ffi::OsStrExt as _,
    path::Path,
    process::Command,
};

use api::maps::{MapDifference, UNTRUE_MAP};
use server::maps::{self, MapError, Tree};

/// A shop where the crate `pay` uses the crate `price`, and the page `web` uses `button`.
const SHOP: &[(&str, &str)] = &[
    (
        "architecture.toml",
        r#"
unmapped = ["docs", "tools"]
safeguards = ["check.sh"]

[systems.bank]
purpose = "Moves the money"

[parts.price]
purpose = "Knows <what> it costs"
owner = "noor"
folders = ["crates/price"]
uses = []

[parts.price.promises.one-currency]
text = "Every price has one currency"
check = "price::it one_currency"

[parts.pay]
purpose = "Takes money"
owner = "noor"
folders = ["crates/pay"]
uses = ["price"]
calls = ["bank"]

[parts.pay.promises.once]
text = "Nobody pays twice"

[parts.button]
purpose = "Can be pressed"
owner = "sam"
group = "The <shop>"
folders = ["web/button"]
uses = []

[parts.web]
purpose = "Shows the shop"
owner = "sam"
group = "The <shop>"
folders = ["web/page"]
uses = ["button"]
calls = ["pay"]
"#,
    ),
    ("check.sh", "cargo test"),
    ("docs/page.md", "See ../crates/pay/src/lib.rs"),
    ("Cargo.toml", "[workspace]\nmembers = [\"crates/*\"]"),
    ("crates/price/Cargo.toml", "[package]\nname = \"price\""),
    ("crates/price/src/lib.rs", ""),
    (
        "crates/pay/Cargo.toml",
        "[package]\nname = \"pay\"\n[dependencies]\nprice = { path = \"../price\" }\nserde = \"1\"",
    ),
    ("crates/pay/src/lib.rs", ""),
    ("tools/lint/package.json", r#"{"name": "lint"}"#),
    ("web/button/package.json", r#"{"name": "button"}"#),
    ("web/button/src/index.ts", ""),
    (
        "web/page/package.json",
        r#"{"name": "page", "dependencies": {"button": "workspace:*"}, "devDependencies": {"lint": "workspace:*"}}"#,
    ),
    ("web/page/src/page.ts", r#"import "../src/other";"#),
];

pub(crate) struct Shop(BTreeMap<String, String>);

impl Shop {
    pub(crate) fn new() -> Self {
        let own = |(path, text): &(&str, &str)| ((*path).to_owned(), (*text).to_owned());
        Self(SHOP.iter().map(own).collect())
    }

    fn with(mut self, path: &str, text: &str) -> Self {
        self.0.insert(path.to_owned(), text.to_owned());
        self
    }

    /// Changes a text that must be in the file.
    pub(crate) fn replace(mut self, path: &str, old: &str, new: &str) -> Self {
        let text = self.0.get_mut(path).unwrap();
        assert!(text.contains(old), "{path} does not hold {old}");
        *text = text.replace(old, new);
        self
    }

    fn map(self, old: &str, new: &str) -> Self {
        self.replace("architecture.toml", old, new)
    }

    pub(crate) fn tree(&self) -> Tree {
        let bytes = |(path, text): (&String, &String)| (path.clone(), text.clone().into_bytes());
        self.0.iter().map(bytes).collect()
    }

    fn check(&self) -> Result<maps::Map, MapError> {
        let tests = BTreeSet::from(["price::it one_currency".to_owned()]);
        maps::check(&self.tree(), &tests)
    }

    #[track_caller]
    fn is_refused(&self, reasons: &[&str]) {
        assert_eq!(self.check().unwrap_err().to_string(), reasons.join("\n"));
    }

    #[track_caller]
    fn changes(&self, expected: &[MapDifference]) {
        let found = maps::differences(&Self::new().tree(), &self.tree()).unwrap();
        assert_eq!(found, expected);
    }
}

#[test]
fn a_map_that_is_true_is_accepted() {
    Shop::new().check().unwrap();
}

#[test]
fn a_hidden_link_between_crates_is_found() {
    let link = "the code links `price` to `pay`, which `uses` does not allow";
    let manifest = "crates/price/Cargo.toml";
    let package = "[package]\nname = \"price\"\n";
    for hidden in [
        "[dependencies]\npay = \"1\"",
        "[dependencies]\nserde = { package = \"pay\", path = \"../pay\" }",
        "[dependencies.serde]\npackage = \"pay\"",
        "[build-dependencies]\npay = { path = \"../pay\" }",
        "[dev-dependencies]\npay = { path = \"../pay\" }",
        "[dev_dependencies]\npay = { path = \"../pay\" }",
        "[target.'cfg(windows)'.dependencies]\npay = { path = \"../pay\" }",
        "[target.x86_64-unknown-linux-gnu.build-dependencies]\npay = { path = \"../pay\" }",
    ] {
        let shop = Shop::new().with(manifest, &format!("{package}{hidden}"));
        shop.is_refused(&[link]);
    }

    let inherited = "[dependencies]\nserde.workspace = true";
    let shared = "[workspace]\n[workspace.dependencies]\n\
                  serde = { package = \"pay\", path = \"crates/pay\" }";
    Shop::new()
        .with(manifest, &format!("{package}{inherited}"))
        .with("Cargo.toml", shared)
        .is_refused(&[link]);
}

#[test]
fn a_hidden_link_between_npm_packages_is_found() {
    for hidden in [
        r#""dependencies": {"page": "workspace:*"}"#,
        r#""devDependencies": {"page": "workspace:*"}"#,
        r#""peerDependencies": {"page": "1"}"#,
        r#""optionalDependencies": {"page": "1"}"#,
        r#""dependencies": {"react": "workspace:page@*"}"#,
        r#""dependencies": {"react": "npm:page@1"}"#,
        r#""dependencies": {"react": "npm:page"}"#,
    ] {
        Shop::new()
            .with(
                "web/button/package.json",
                &format!(r#"{{"name": "button", {hidden}}}"#),
            )
            .is_refused(&["the code links `button` to `web`, which `uses` does not allow"]);
    }
}

/// The path would hide which package it is.
#[test]
fn an_npm_package_of_another_part_is_needed_by_name() {
    for path in ["link:../page", "file:../page", "workspace:../page"] {
        Shop::new()
            .with(
                "web/button/package.json",
                &format!(r#"{{"name": "button", "dependencies": {{"react": "{path}"}}}}"#),
            )
            .is_refused(&[
                "`button` needs `react` by its path, which hides the package behind it",
                "`web/button/package.json` reads `web/page/package.json`, \
                     but the map does not link `button` to `web`",
            ]);
    }
    Shop::new()
        .with(
            "package.json",
            r#"{"name": "shop", "dependencies": {"react": "link:./web/page"}}"#,
        )
        .is_refused(&["`shop` needs `react` by its path, which hides the package behind it"]);
}

#[test]
fn a_manifest_that_the_check_cannot_read_is_refused() {
    Shop::new()
        .with("web/button/package.yaml", "name: button")
        .is_refused(&["`web/button/package.yaml` hides what it needs: use `package.json`"]);
    Shop::new()
        .with(
            "crates/price/Cargo.toml",
            "[project]\nname = \"price\"\n[dependencies]\npay = \"1\"",
        )
        .is_refused(&["the code links `price` to `pay`, which `uses` does not allow"]);
}

#[test]
fn a_link_that_the_root_would_hide_is_found() {
    Shop::new()
        .with(
            "package.json",
            r#"{"name": "shop", "devDependencies": {"button": "workspace:*"}}"#,
        )
        .is_refused(&["`shop` belongs to no part, but it needs `button` of part `button`"]);
}

#[test]
fn a_product_cannot_need_code_without_a_part() {
    Shop::new()
        .replace(
            "web/page/package.json",
            "devDependencies",
            "peerDependencies",
        )
        .is_refused(&["`page` needs `lint`, which belongs to no part, for more than development"]);
}

#[test]
fn a_file_of_another_part_cannot_be_read_by_its_path() {
    let rust = "`crates/price/src/lib.rs` reads `crates/pay/src/lib.rs`, but the map does not link `price` to `pay`";
    let script = "`web/button/src/index.ts` reads `web/page/src/page.ts`, but the map does not link `button` to `web`";
    for (path, code, reason) in [
        (
            "crates/price/src/lib.rs",
            r#"#[path = "../../pay/src/lib.rs"] mod stolen;"#,
            rust,
        ),
        (
            "crates/price/src/lib.rs",
            r#"include!(concat!(env!("CARGO_MANIFEST_DIR"), "/../pay/src/lib.rs"));"#,
            rust,
        ),
        (
            "crates/price/src/lib.rs",
            r#"sqlx::migrate!("../pay/src/lib.rs")"#,
            rust,
        ),
        (
            "web/button/src/index.ts",
            "import { page } from '../../page/src/page';",
            script,
        ),
        (
            "web/button/src/index.ts",
            "const page = await import(`../../page/src/page.ts`);",
            script,
        ),
    ] {
        Shop::new().with(path, code).is_refused(&[reason]);
    }
    Shop::new()
        .with(
            "crates/price/Cargo.toml",
            "[package]\nname = \"price\"\n[lib]\npath = \"../pay/src/lib.rs\"",
        )
        .is_refused(&[
            "`crates/price/Cargo.toml` reads `crates/pay/src/lib.rs`, but the map does not link `price` to `pay`",
        ]);
}

#[test]
fn a_file_of_a_linked_part_can_be_read() {
    Shop::new()
        .with(
            "crates/pay/src/lib.rs",
            r#"include_str!("../../price/src/lib.rs")"#,
        )
        .check()
        .unwrap();
}

#[test]
fn code_without_a_part_is_found() {
    Shop::new()
        .with("extra/page.ts", "")
        .is_refused(&["`extra/page.ts` belongs to no part"]);
    Shop::new()
        .with("extra/package.json", r#"{"name": "extra"}"#)
        .is_refused(&["`extra/package.json` belongs to no part"]);
    Shop::new()
        .with("docs/hidden.rs", "")
        .with("loose.rs", "")
        .is_refused(&[
            "`docs/hidden.rs` belongs to no part",
            "`loose.rs` belongs to no part",
        ]);
    Shop::new()
        .with("tools/extra/Cargo.toml", "[package]\nname = \"extra\"")
        .is_refused(&["crate `extra` belongs to no part"]);
}

#[test]
fn two_packages_cannot_share_a_name() {
    Shop::new()
        .with("crates/price/again/Cargo.toml", "[package]\nname = \"pay\"")
        .is_refused(&["two packages have the name `pay`"]);
}

#[test]
fn a_map_that_says_too_much_is_refused() {
    for (old, new, reason) in [
        (
            "uses = [\"price\"]",
            "uses = [\"button\", \"price\"]",
            "`uses` of `pay` names `button`, but the code has no such link",
        ),
        (
            "uses = [\"price\"]",
            "uses = [\"gone\", \"price\"]",
            "`uses` of `pay` names `gone`, which is not a part",
        ),
        (
            "calls = [\"bank\"]",
            "calls = [\"gone\"]",
            "`calls` of `pay` names `gone`, which is not another part or a system",
        ),
        (
            "calls = [\"bank\"]",
            "calls = [\"price\"]",
            "`price` is in both `uses` and `calls` of `pay`",
        ),
        (
            "systems.bank",
            "systems.price",
            "`price` is both a part and a system\n\
             `calls` of `pay` names `bank`, which is not another part or a system",
        ),
        (
            "price::it one_currency",
            "price::it gone",
            "promise `price/one-currency` of architecture.toml names the test `price::it gone`, \
             which does not run",
        ),
        (
            "[\"check.sh\"]",
            "[\"gone.sh\"]",
            "`safeguards` names `gone.sh`, which does not exist",
        ),
        (
            "\"docs\", ",
            "\"docs\", \"gone\", ",
            "`unmapped` names `gone`, which holds no file",
        ),
        (
            "\"docs\", ",
            "\"docs\", \"web/page/src\", ",
            "`web/page` of part `web` and `web/page/src` of `unmapped` overlap",
        ),
    ] {
        Shop::new().map(old, new).is_refused(&[reason]);
    }
}

#[test]
fn a_part_cannot_start_inside_a_package() {
    let error = Shop::new()
        .map("[\"crates/pay\"]", "[\"crates/pay/src\"]")
        .check()
        .unwrap_err()
        .to_string();
    let reason = "part `pay` starts inside `pay`, where links are not checked";
    assert!(error.contains(reason), "{error}");
}

#[test]
fn a_map_with_a_wrong_field_is_refused() {
    for (old, new, reason) in [
        ("parts.pay", "parts.Pay", "`Pay` is not an id"),
        ("Takes money", " ", "write one line of text here"),
        (
            "Takes money",
            "Takes\u{202E}money",
            "without hidden characters",
        ),
        ("owner", "boss", "unknown field `boss`"),
    ] {
        let error = Shop::new().map(old, new).check().unwrap_err().to_string();
        assert!(error.contains(reason), "{error}");
    }
}

#[test]
fn the_page_shows_everything_that_the_map_says() {
    let page = maps::page(&Shop::new().check().unwrap());
    let expected = r#"<!-- Written by `geonosis map write`. Do not edit. -->

# The map

```mermaid
flowchart TD
  part-pay["<b>pay</b><br/>Takes money<br/>⚠ unguarded promises: 1"]
  part-price["<b>price</b><br/>Knows #lt;what#gt; it costs"]
  subgraph group-1["The #lt;shop#gt;"]
  part-button["<b>button</b><br/>Can be pressed"]
  part-web["<b>web</b><br/>Shows the shop"]
  end
  subgraph outside["Outside the code"]
  part-bank(["<b>bank</b><br/>Moves the money"])
  style part-bank stroke-dasharray:5 5
  end
  part-pay --> part-price
  part-pay -.-> part-bank
  part-web --> part-button
  part-web -.-> part-pay
```

## Legend

```mermaid
flowchart LR
  a["A part"] -- "uses, and the code shows it" --> b["Another part"]
  a -. "calls, and a person declared it" .-> c(["Outside the code"])
  style c stroke-dasharray:5 5
```

## button

Can be pressed. Owner: sam.

## pay

Takes money. Owner: noor.

- Nobody pays twice. **Unguarded.**

## price

Knows &lt;what> it costs. Owner: noor.

- Every price has one currency. Guarded by `price::it one_currency`.

## web

Shows the shop. Owner: sam.
"#;
    assert_eq!(page, expected);
}

#[test]
fn code_inside_a_part_can_change_without_a_yes() {
    Shop::new()
        .with("crates/pay/src/lib.rs", "pub fn pay() {}")
        .with("crates/pay/src/new.rs", "")
        .changes(&[]);
}

#[test]
fn a_changed_part_or_link_is_named() {
    let link = |from: &str, to: &str| (from.to_owned(), to.to_owned());
    let library = |part: &str, library: &str| (part.to_owned(), library.to_owned());

    Shop::new()
        .replace(
            "web/page/package.json",
            r#""button": "workspace:*""#,
            r#""react": "1""#,
        )
        .map(
            "uses = [\"button\"]\ncalls = [\"pay\"]",
            "uses = []\ncalls = [\"mail\"]",
        )
        .map(
            "[systems.bank]",
            "[systems.mail]\npurpose = \"Sends\"\n[systems.bank]",
        )
        .changes(&{
            let (from, to) = link("web", "mail");
            let (part, react) = library("web", "react");
            [
                MapDifference::PartAdded {
                    part: "mail".to_owned(),
                },
                MapDifference::LinkAdded { from, to },
                MapDifference::LinkRemoved {
                    from: "web".to_owned(),
                    to: "button".to_owned(),
                },
                MapDifference::LinkRemoved {
                    from: "web".to_owned(),
                    to: "pay".to_owned(),
                },
                MapDifference::LibraryAdded {
                    part,
                    library: react,
                },
            ]
        });
    Shop::new()
        .map("calls = [\"bank\"]", "")
        .map("[systems.bank]\npurpose = \"Moves the money\"", "")
        .changes(&[
            MapDifference::PartRemoved {
                part: "bank".to_owned(),
            },
            MapDifference::LinkRemoved {
                from: "pay".to_owned(),
                to: "bank".to_owned(),
            },
        ]);
}

#[test]
fn a_changed_library_is_named() {
    Shop::new()
        .replace("crates/pay/Cargo.toml", "serde = \"1\"", "")
        .changes(&[MapDifference::LibraryRemoved {
            part: "pay".to_owned(),
            library: "serde".to_owned(),
        }]);
    let from = |source: &str| format!("serde from {source}");
    let evil = "https://example.com/evil";
    Shop::new()
        .replace(
            "crates/pay/Cargo.toml",
            "serde = \"1\"",
            &format!("serde = {{ git = \"{evil}\" }}"),
        )
        .changes(&[
            MapDifference::LibraryAdded {
                part: "pay".to_owned(),
                library: from(evil),
            },
            MapDifference::LibraryRemoved {
                part: "pay".to_owned(),
                library: "serde".to_owned(),
            },
        ]);
    for (version, name) in [
        ("npm:@evil/react", "@evil/react"),
        ("npm:evil", "evil"),
        ("npm:evil@1", "evil"),
        ("github:evil/react", "react from github:evil/react"),
    ] {
        Shop::new()
            .with(
                "web/button/package.json",
                &format!(r#"{{"name": "button", "dependencies": {{"react": "{version}"}}}}"#),
            )
            .changes(&[MapDifference::LibraryAdded {
                part: "button".to_owned(),
                library: name.to_owned(),
            }]);
    }
}

#[test]
fn a_changed_promise_is_named() {
    let promise = |promise: &str, text: Option<&str>| MapDifference::PromiseChanged {
        promise: promise.to_owned(),
        text: text.map(str::to_owned),
    };
    Shop::new()
        .map("Nobody pays twice", "Nobody pays")
        .changes(&[promise("pay/once", Some("Nobody pays"))]);
    // The test that guards a promise is part of it.
    Shop::new()
        .map("check = \"price::it one_currency\"", "")
        .changes(&[promise(
            "price/one-currency",
            Some("Every price has one currency"),
        )]);
    Shop::new()
        .map(
            "[parts.pay.promises.once]\ntext = \"Nobody pays twice\"",
            "",
        )
        .changes(&[promise("pay/once", None)]);
}

#[test]
fn a_changed_safeguard_is_named() {
    let safeguard = |file: &str| MapDifference::SafeguardChanged {
        file: file.to_owned(),
    };
    Shop::new()
        .with("check.sh", "true")
        .changes(&[safeguard("check.sh")]);
    // Off the list and changed at once.
    Shop::new()
        .map("[\"check.sh\"]", "[]")
        .with("check.sh", "true")
        .changes(&[safeguard("architecture.toml"), safeguard("check.sh")]);
    // The call becomes code, so the link stays but it is not the same one.
    Shop::new()
        .replace(
            "web/page/package.json",
            r#""dependencies": {"button": "workspace:*"}, "#,
            "",
        )
        .map(
            "uses = [\"button\"]\ncalls = [\"pay\"]",
            "uses = []\ncalls = [\"button\", \"pay\"]",
        )
        .changes(&[safeguard("architecture.toml")]);
    Shop::new()
        .with("package.json", r#"{"dependencies": {"left-pad": "1"}}"#)
        .changes(&[safeguard("package.json")]);
    Shop::new()
        .map("owner = \"sam\"", "owner = \"eve\"")
        .changes(&[safeguard("architecture.toml")]);
}

#[test]
fn the_first_map_adds_everything_and_the_last_one_cannot_go() {
    let full = Shop::new().tree();
    let mut without = Shop::new();
    without.0.remove("architecture.toml");
    let found = maps::differences(&without.tree(), &full).unwrap();
    for part in ["bank", "button", "pay", "price", "web"] {
        let part = part.to_owned();
        assert!(found.contains(&MapDifference::PartAdded { part }));
    }
    let gone = maps::differences(&full, &without.tree());
    assert!(matches!(gone, Err(MapError::Missing)));
}

#[test]
fn a_change_with_a_hidden_link_has_no_answer() {
    let shop = Shop::new().map("uses = [\"price\"]", "uses = []");
    let answer = maps::differences(&Shop::new().tree(), &shop.tree());
    assert_eq!(
        answer.unwrap_err().to_string(),
        "the code links `pay` to `price`, which `uses` does not allow"
    );
}

/// The exit code of `geonosis map diff`, and what it printed.
fn diff(folder: &Path, before: &str, after: &str) -> (Option<i32>, String) {
    let output = Command::new(env!("CARGO_BIN_EXE_geonosis"))
        .args(["map", "diff", before, after])
        .current_dir(folder)
        .output()
        .unwrap();
    let printed = [output.stdout, output.stderr].concat();
    (output.status.code(), String::from_utf8(printed).unwrap())
}

#[test]
fn a_later_map_that_is_not_true_has_its_own_exit_code() {
    let folder = Path::new(env!("CARGO_TARGET_TMPDIR")).join("maps-diff");
    if folder.exists() {
        fs::remove_dir_all(&folder).unwrap();
    }
    fs::create_dir(&folder).unwrap();
    git(&folder, &["init", "--quiet"]);
    for (tag, map) in [
        ("none", None),
        ("wrong", Some("unmapped = 1")),
        ("right", Some("unmapped = []\nsafeguards = []\n[parts]")),
    ] {
        if let Some(map) = map {
            fs::write(folder.join("architecture.toml"), map).unwrap();
        }
        git(&folder, &["add", "."]);
        git(
            &folder,
            &["commit", "--quiet", "--allow-empty", "--message", tag],
        );
        git(&folder, &["tag", tag]);
    }
    fs::write(folder.join(OsStr::from_bytes(b"\xff")), "").unwrap();
    git(&folder, &["add", "."]);
    git(&folder, &["commit", "--quiet", "--message", "no text"]);
    git(&folder, &["tag", "no_text"]);
    let untrue = i32::from(UNTRUE_MAP);
    for (before, after, expected) in [
        ("none", "right", 0),
        ("right", "none", untrue),
        ("right", "wrong", untrue),
        ("right", "no_text", untrue),
        // Neither says anything about the later map.
        ("wrong", "right", 1),
        ("right", "unknown", 1),
    ] {
        let (code, printed) = diff(&folder, before, after);
        assert_eq!(code, Some(expected), "{before} to {after}: {printed}");
    }
}

/// Runs git without the variables that would send it to the repo of these tests.
fn git(folder: &Path, arguments: &[&str]) {
    let mut command = Command::new("git");
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"] {
        command.env_remove(name);
    }
    let settings = [
        "-c",
        "user.name=Shop",
        "-c",
        "user.email=shop@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
    ];
    let done = command
        .current_dir(folder)
        .args(settings)
        .args(arguments)
        .status();
    assert!(done.unwrap().success());
}

#[test]
fn a_commit_and_a_folder_give_the_same_files() {
    let folder = Path::new(env!("CARGO_TARGET_TMPDIR")).join("maps-git");
    if folder.exists() {
        fs::remove_dir_all(&folder).unwrap();
    }
    fs::create_dir_all(folder.join("a folder")).unwrap();
    fs::write(folder.join(".gitignore"), "ignored\n").unwrap();
    fs::write(folder.join("ignored"), "").unwrap();
    fs::write(folder.join("empty"), "").unwrap();
    fs::write(folder.join("a folder/é.bin"), b"\0 blob 3\n\xff\n").unwrap();
    git(&folder, &["init", "--quiet"]);
    git(&folder, &["add", "--all"]);
    let empty = Tree::head(&folder);
    assert!(matches!(empty, Err(MapError::Git(_))));
    git(&folder, &["commit", "--quiet", "--message=shop"]);
    let head = Tree::head(&folder).unwrap();
    assert_eq!(
        Tree::of_commit(&folder, head.as_str()).unwrap(),
        Tree::of_commit(&folder, "HEAD").unwrap()
    );

    let committed = Tree::of_commit(&folder, "HEAD").unwrap();
    assert_eq!(committed, Tree::of_folder(&folder).unwrap());
    assert_eq!(committed.text("empty").unwrap().as_deref(), Some(""));
    assert_eq!(committed.text("ignored").unwrap(), None);

    fs::remove_file(folder.join("empty")).unwrap();
    let now = Tree::of_folder(&folder).unwrap();
    assert_eq!(now.text("empty").unwrap(), None);
    assert!(matches!(
        Tree::of_commit(&folder, "--all"),
        Err(MapError::Git(_))
    ));

    git(&folder, &["init", "--quiet", "inner"]);
    git(
        &folder.join("inner"),
        &["commit", "--quiet", "--allow-empty", "--message=inner"],
    );
    let reason = "`inner/` is another git repo, so its files cannot be checked";
    assert_eq!(Tree::of_folder(&folder).unwrap_err().to_string(), reason);
    git(&folder, &["add", "--all"]);
    git(&folder, &["commit", "--quiet", "--message=inner"]);
    let refused = Tree::of_commit(&folder, "HEAD").unwrap_err();
    assert_eq!(refused.to_string(), reason.replace("inner/", "inner"));
}
