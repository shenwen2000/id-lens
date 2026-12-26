# Rust probe

From the repository root, use Cargo with the checked-in lockfile.

```sh
cargo run --quiet --locked --manifest-path compat/rust/Cargo.toml
cargo test --locked --manifest-path compat/rust/Cargo.toml
```

The first command reads [the selected paths](../probes.json) and [raw fixtures](../../cases/).
After the first build, use `--frozen` in place of `--locked` to run offline.
Append `-- --stdin` to read one UTF-8 envelope instead. The raw document
can contain up to 2 MiB after removing an optional BOM. Select 1 to 256 paths.

```json
{"raw":"{\"ids\":[1,1.0,\"1\"]}","paths":[["ids",0],["ids",1],["ids",2]]}
```

This produces three keys in `rust.cases.custom`. The probe parses the entire
document as [serde_json::Value](https://docs.rs/serde_json/1.0.157/serde_json/value/enum.Value.html)
with default features and counts selected values in a Rust `HashSet`.
Object keys are strings, array indexes are integers, and an empty path selects the root.

Nonnegative integer tokens that fit use `u64`, negative ones use `i64`, and
decimal or exponent tokens use `f64`. Negative zero is a float. For a float,
`stored` shows its exact decimal value and `display` gives the JSON serialization
when it differs. A number such as `1e400` rejects the whole document,
even outside the selected fields. Only select identifiers you intend to share.

The [repeated ID](../../cases/repeat.json) produces three keys in this build.
The integer keeps its last digit, 3. The decimal form ends in 4 after parsing,
and the exponent form ends in 2. The default [decoder](https://docs.rs/serde_json/1.0.157/src/serde_json/de.rs.html#638-665)
converts the significand to `f64` before scaling by a power of ten. Other
decoder settings, including `float_roundtrip`, may produce different results.

Even a mathematically integral token can become fractional. For example,
`900719925474090.00` becomes `900719925474089.875` and prints as
`900719925474089.9`. The probe uses at most 1,074 decimal places to show an
exact binary64 value, including the smallest positive subnormal.

[build.rs](build.rs) records the actual compiler version and the resolved
`serde_json` version from [Cargo.lock](Cargo.lock).
