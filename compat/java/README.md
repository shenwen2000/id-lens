# Java probe

From the repository root, use JDK 17+ and Node.js 22.2+. Run the setup command once.
It downloads only the missing Jackson JARs from Maven Central to `compat/java/.deps/`
and verifies the [pinned SHA-256 digests](setup.cjs). The [Jackson 3.3.1 BOM](https://repo.maven.apache.org/maven2/tools/jackson/jackson-bom/3.3.1/jackson-bom-3.3.1.pom)
pairs Core and Databind 3.3.1 with Annotations 2.23.

```sh
node compat/java/setup.cjs
```

These commands work offline. Run the probe after the checks pass.

```sh
node compat/java/setup.cjs --check
java -cp "compat/java/.deps/*" compat/java/Main.java
```

The probe reads [the fixtures](../../cases/) and [selected paths](../probes.json).
Append `--stdin` to read one UTF-8 envelope with up to 2 MiB of raw JSON and 256 paths.
Strings select object keys, integers select array indexes, and `[]` selects the root.

```json
{"raw":"{\"ids\":[42,42.0,4.2e1]}","paths":[["ids",0],["ids",1],["ids",2]]}
```

This produces **two keys** in `java.cases.custom`. Jackson's default
`ObjectMapper.readValue(raw, Object.class)` returns one `Integer` and two `Double` values.
A Java `HashSet<Object>` distinguishes the two types even though all three values equal
42 numerically. Integer literals can also become `Long` or `BigInteger`.

`stored` shows the exact integer held in memory or the selected string.
`display` shows Java's printed form when it differs. Jackson reads `1e400` as
`Infinity`, while a 1,001-digit integer exceeds its default number length limit
and rejects the entire document. Only select values you intend to share.

## Native tests

```sh
javac -proc:none -cp "compat/java/.deps/*" -d compat/java compat/java/Main.java compat/java/MainTest.java
java -cp "compat/java/.deps/*:compat/java" MainTest
```

On Windows, use `java -cp "compat/java/.deps/*;compat/java" MainTest` for the last command.
