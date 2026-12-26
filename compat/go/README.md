# Go JSON comparison

Run from the repository root with Go 1.18 or newer. The adapter uses only the standard library.

```sh
go run ./compat/go/main.go
go test ./compat/go/main.go ./compat/go/main_test.go
```

The first command reads [probes.json](../probes.json) and the [original fixtures](../../cases/). For a custom document, pipe one UTF-8 envelope to `go run ./compat/go/main.go --stdin`.

```json
{"raw":"{\"ids\":[42,42.0,4.2e1]}","paths":[["ids",0],["ids",1],["ids",2]]}
```

Both modes count distinct keys with `map[any]struct{}`. In this example, [Unmarshal](https://pkg.go.dev/encoding/json#Unmarshal) into `any` produces one `float64` key. [UseNumber](https://pkg.go.dev/encoding/json#Decoder.UseNumber) preserves each spelling as a `json.Number`, producing three keys.

`stored` shows the exact integer held by an integral float. `display` gives the Go `fmt.Sprint` output when it differs. Fractions use the printed form. A number such as `1e400` anywhere in the document makes the default decoder reject the entire case with `number_out_of_range`.

The custom input accepts up to 2 MiB of raw JSON and 256 paths. An empty path selects the root. Only selected strings and numbers appear in the report. Use synthetic data when sharing results.
