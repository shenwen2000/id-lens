use serde_json::{json, Value};
use std::io::Write;
use std::process::{Command, Stdio};

fn invoke(stdin: Option<&str>) -> Value {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_id-lens-rust"));
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    if stdin.is_some() {
        cmd.arg("--stdin").stdin(Stdio::piped());
    }
    let mut child = cmd.spawn().unwrap();
    if let Some(text) = stdin {
        child
            .stdin
            .take()
            .unwrap()
            .write_all(text.as_bytes())
            .unwrap();
    }
    let output = child.wait_with_output().unwrap();
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    let reply: Value = serde_json::from_slice(&output.stdout).unwrap();
    let rust = &reply["rust"];
    assert_eq!(rust["runtime"], env!("ID_LENS_RUNTIME"));
    let version = rust["runtime"].as_str().unwrap();
    assert!(version.starts_with("Rust "));
    assert!(version.contains(" · serde_json 1."));
    rust["cases"].clone()
}

fn custom(raw: &str, paths: Value) -> Value {
    let request = json!({"raw": raw, "paths": paths}).to_string();
    let cases = invoke(Some(&request));
    assert_eq!(cases.as_object().unwrap().len(), 1);
    cases["custom"].clone()
}

#[test]
fn reads_repository_fixtures_directly() {
    let cases = invoke(None);
    assert_eq!(cases["orders"]["keys"], 2);
    assert_eq!(cases["orders"]["values"][1]["stored"], "9007199254740993");
    assert_eq!(cases["strings"]["values"][0]["type"], "String");
    assert_eq!(cases["uint64"]["keys"], 2);
    assert_eq!(
        cases["uint64"]["values"][1]["stored"],
        "18446744073709551615"
    );
    assert_eq!(cases["scientific"], json!({"error": "number_out_of_range"}));
    assert_eq!(cases["forms"]["keys"], 2);
    assert_eq!(cases["repeat"]["keys"], 3);
    assert_eq!(
        cases["repeat"]["values"],
        json!([
            {"type":"u64","stored":"9007199254740993"},
            {"type":"f64","stored":"9007199254740994","display":"9007199254740994.0"},
            {"type":"f64","stored":"9007199254740992","display":"9007199254740992.0"}
        ])
    );
}

#[test]
fn hash_set_uses_value_equality_and_paths_keep_selection_order() {
    let result = custom(
        r#"{"rows":[1,1.0,1e0,"1",-1,1],"unselected":"private"}"#,
        json!([["rows", 4], ["rows", 0], ["rows", 2], ["rows", 1], ["rows", 3], ["rows", 5]]),
    );
    assert_eq!(
        result,
        json!({"keys":4, "values":[
            {"type":"i64","stored":"-1"},
            {"type":"u64","stored":"1"},
            {"type":"f64","stored":"1","display":"1.0"},
            {"type":"f64","stored":"1","display":"1.0"},
            {"type":"String","stored":"1"},
            {"type":"u64","stored":"1"}
        ]})
    );
}

#[test]
fn exact_storage_is_distinct_from_shortest_float_display() {
    let result = custom("1e100", json!([[]]));
    assert_eq!(result["values"][0]["type"], "f64");
    assert_eq!(
        result["values"][0]["stored"],
        "10000000000000000159028911097599180468360808563945281389781327557747838772170381060813469985856815104"
    );
    let display = result["values"][0]["display"].as_str().unwrap();
    assert!(display.contains('e'));
}

#[test]
fn integral_source_can_decode_to_a_fractional_number() {
    let result = custom("900719925474090.00", json!([[]]));
    assert_eq!(
        result,
        json!({"keys":1, "values":[{
            "type":"f64",
            "stored":"900719925474089.875",
            "display":"900719925474089.9"
        }]})
    );
}

#[test]
fn fractional_storage_is_exact_through_the_smallest_subnormal() {
    let result = custom("[0.1,-0.125,5e-324]", json!([[0], [1], [2]]));
    let values = &result["values"];
    assert_eq!(
        values[0]["stored"],
        "0.1000000000000000055511151231257827021181583404541015625"
    );
    assert_eq!(values[0]["display"], "0.1");
    assert_eq!(values[1], json!({"type":"f64","stored":"-0.125"}));
    let tiny = values[2]["stored"].as_str().unwrap();
    assert_eq!(tiny.len(), 1076);
    assert!(tiny.starts_with(&format!("0.{}4940656", "0".repeat(323))));
    assert!(tiny.ends_with("265533447265625"));
    assert_eq!(tiny.parse::<f64>().unwrap().to_bits(), 1);
}

#[test]
fn zero_has_distinct_integer_and_float_keys() {
    let result = custom("[0,-0,0.0,-0.0]", json!([[0], [1], [2], [3]]));
    assert_eq!(result["keys"], 2);
    assert_eq!(
        result["values"][1],
        json!({"type":"f64","stored":"0","display":"-0.0"})
    );
}

#[test]
fn past_u64_max_the_parser_falls_back_to_float_then_rejects_overflow() {
    let result = custom(
        "[18446744073709551615,18446744073709551616,18446744073709551617]",
        json!([[0], [1], [2]]),
    );
    assert_eq!(result["keys"], 2);
    assert_eq!(result["values"][0]["type"], "u64");
    assert_eq!(result["values"][1]["type"], "f64");
    assert_eq!(result["values"][1]["stored"], "18446744073709551616");
    assert_eq!(result["values"][1], result["values"][2]);
    assert_eq!(
        custom(&"9".repeat(1024), json!([[]])),
        json!({"error":"number_out_of_range"})
    );
}

#[test]
fn reads_unicode_keys_and_preserves_quoted_digits() {
    let result = custom(r#"{"订单":{"0":"00\u0037"}}"#, json!([["订单", "0"]]));
    assert_eq!(
        result,
        json!({"keys":1,"values":[{"type":"String","stored":"007"}]})
    );
}

#[test]
fn errors_are_document_wide_and_never_echo_input() {
    let paths = json!([["id"]]);
    assert_eq!(
        custom(r#"{"id":1,"private":1e400}"#, paths.clone()),
        json!({"error":"number_out_of_range"})
    );
    assert_eq!(
        custom(r#"{"private": "truncated"#, paths.clone()),
        json!({"error":"invalid_json"})
    );
    for raw in [
        r#"{"id":false}"#,
        r#"{"id":{"secret":"private"}}"#,
    ] {
        assert_eq!(
            custom(raw, paths.clone()),
            json!({"error":"unsupported_value"})
        );
    }
    assert_eq!(
        invoke(Some("invalid envelope")),
        json!({"custom":{"error":"invalid_json"}})
    );
}

#[test]
fn missing_paths_never_read_an_unrelated_key() {
    for (raw, paths) in [
        (r#"{"secret":"private"}"#, json!([["id"]])),
        (r#"{"0":"private"}"#, json!([[0]])),
        (r#"["private"]"#, json!([["0"]])),
        (r#"["private"]"#, json!([[-1]])),
        (r#"["private"]"#, json!([[0.0]])),
    ] {
        assert_eq!(custom(raw, paths), json!({"error":"missing_path"}));
    }
}

#[test]
fn custom_input_observes_cli_limits_and_utf8_bom() {
    let selections = vec![Vec::<u8>::new(); 256];
    let accepted = custom("\u{feff}7", json!(selections));
    assert_eq!(accepted["values"].as_array().unwrap().len(), 256);
    let too_many = vec![Vec::<u8>::new(); 257];
    assert_eq!(
        custom("7", json!(too_many)),
        json!({"error":"unsupported_value"})
    );
    let large = " ".repeat(2 * 1024 * 1024) + "7";
    assert_eq!(
        custom(&large, json!([[]])),
        json!({"error":"unsupported_value"})
    );
}
