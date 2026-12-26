use std::{env, process::Command};

fn main() {
    // Capture the actual compiler at build time. Running the probe later does
    // not need rustc installed or Cargo's working directory on PATH.
    let output = Command::new(env::var_os("RUSTC").expect("Cargo must supply RUSTC"))
        .arg("--version")
        .output()
        .expect("cannot query rustc");
    assert!(output.status.success(), "rustc --version failed");
    let version = std::str::from_utf8(&output.stdout)
        .expect("invalid rustc version")
        .split_whitespace()
        .nth(1)
        .expect("missing rustc version");

    println!("cargo:rerun-if-changed=Cargo.lock");
    let serde_json = include_str!("Cargo.lock")
        .split("[[package]]")
        .find(|s| s.lines().any(|line| line == r#"name = "serde_json""#))
        .and_then(|s| s.lines().find_map(|line| line.strip_prefix("version = ")))
        .expect("missing serde_json version in Cargo.lock")
        .trim_matches('"');
    println!("cargo:rustc-env=ID_LENS_RUNTIME=Rust {version} · serde_json {serde_json}");
}
