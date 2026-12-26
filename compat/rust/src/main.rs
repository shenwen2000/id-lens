use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::io::{self, Read};
use std::path::Path;
use std::{env, fs, process};

type Probe<T> = Result<T, &'static str>;
const MAX_RAW_BYTES: usize = 2 * 1024 * 1024;
const MAX_PATHS: usize = 256;

fn at_path<'a>(document: &'a Value, path: &Value) -> Probe<&'a Value> {
    let mut current = document;
    for part in path.as_array().ok_or("missing_path")? {
        current = match part {
            Value::String(key) => current.get(key.as_str()),
            _ => part
                .as_u64()
                .and_then(|index| usize::try_from(index).ok())
                .and_then(|index| current.get(index)),
        }
        .ok_or("missing_path")?;
    }
    Ok(current)
}

fn describe(value: &Value) -> Probe<Value> {
    let number = match value {
        Value::String(s) => return Ok(json!({"type": "String", "stored": s})),
        Value::Number(n) => n,
        _ => return Err("unsupported_value"),
    };
    // Small positive integers fit both accessors. serde_json stores them as PosInt.
    if let Some(n) = number.as_u64() {
        return Ok(json!({"type": "u64", "stored": n.to_string()}));
    }
    if let Some(n) = number.as_i64() {
        return Ok(json!({"type": "i64", "stored": n.to_string()}));
    }
    let n = number.as_f64().ok_or("unsupported_value")?;
    // A mathematically integral token can decode to a fractional f64. Every
    // finite f64 is a multiple of 2^-1074, so 1074 decimal places are enough
    // for exact fixed-point output, independent of the source exponent.
    let stored = if n == 0.0 {
        String::from("0")
    } else if n.fract() == 0.0 {
        format!("{n:.0}")
    } else {
        format!("{n:.1074}").trim_end_matches('0').to_owned()
    };
    let display = number.to_string();
    let mut result = json!({"type": "f64", "stored": stored});
    if display != stored {
        result["display"] = Value::String(display);
    }
    Ok(result)
}

fn probe(raw: &str, paths: &Value) -> Probe<Value> {
    // Parse the entire document first. Even an unselected number can cause
    // serde_json to reject it. Do not echo input or native diagnostics.
    let document: Value = serde_json::from_str(raw).map_err(|error| {
        // serde_json's public Error::classify groups overflow with syntax errors.
        if error.to_string().starts_with("number out of range") {
            "number_out_of_range"
        } else {
            "invalid_json"
        }
    })?;
    let mut keys = HashSet::<&Value>::new();
    let mut values = Vec::new();
    for path in paths.as_array().ok_or("unsupported_value")? {
        let value = at_path(&document, path)?;
        keys.insert(value);
        values.push(describe(value)?);
    }
    Ok(json!({"keys": keys.len(), "values": values}))
}

fn error(code: &'static str) -> Value {
    json!({"error": code})
}

fn custom() -> Probe<Value> {
    let mut envelope = String::new();
    io::stdin()
        .read_to_string(&mut envelope)
        .map_err(|_| "invalid_json")?;
    let envelope = envelope.strip_prefix('\u{feff}').unwrap_or(&envelope);
    let request: Value = serde_json::from_str(envelope).map_err(|_| "invalid_json")?;
    let raw = request["raw"].as_str().ok_or("invalid_json")?;
    let raw = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let paths = request["paths"].as_array().ok_or("unsupported_value")?;
    if raw.len() > MAX_RAW_BYTES || paths.is_empty() || paths.len() > MAX_PATHS {
        return Err("unsupported_value");
    }
    probe(raw, &request["paths"])
}

fn fixtures() -> Probe<Value> {
    let here = Path::new(env!("CARGO_MANIFEST_DIR"));
    let probes = fs::read(here.join("../probes.json")).map_err(|_| "cannot read probes")?;
    let probes: Map<String, Value> =
        serde_json::from_slice(&probes).map_err(|_| "invalid probes")?;
    let mut cases = Map::new();
    for (slug, paths) in probes {
        if slug.is_empty()
            || !slug
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        {
            return Err("invalid fixture name");
        }
        let raw = fs::read_to_string(here.join("../../cases").join(format!("{slug}.json")))
            .map_err(|_| "cannot read fixture")?;
        cases.insert(slug, probe(&raw, &paths).unwrap_or_else(error));
    }
    Ok(Value::Object(cases))
}

fn run() -> Probe<Value> {
    let mut args = env::args_os().skip(1);
    let cases = match (args.next(), args.next()) {
        (None, None) => fixtures()?,
        (Some(flag), None) if flag == "--stdin" => {
            json!({"custom": custom().unwrap_or_else(error)})
        }
        _ => return Err("usage: id-lens-rust [--stdin]"),
    };
    Ok(json!({"rust": {"runtime": env!("ID_LENS_RUNTIME"), "cases": cases}}))
}

fn main() {
    match run() {
        Ok(result) => println!("{result}"),
        Err(reason) => {
            eprintln!("{reason}");
            process::exit(2);
        }
    }
}
