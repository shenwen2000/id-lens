// Compare the two standard encoding/json representations of numbers in any.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"math"
	"math/big"
	"os"
	"regexp"
	"runtime"
	"strings"
	"unicode/utf8"
)

type value struct {
	Type    string `json:"type"`
	Stored  string `json:"stored"`
	Display string `json:"display,omitempty"`
}

type observation struct {
	Keys   int     `json:"keys"`
	Values []value `json:"values"`
}

// A failure replaces the entire observation, even if some paths were readable.
type result struct {
	*observation
	Error string `json:"error,omitempty"`
}

type adapter struct {
	Runtime string            `json:"runtime"`
	Cases   map[string]result `json:"cases"`
}

type report struct {
	Go       adapter `json:"go"`
	GoNumber adapter `json:"goNumber"`
}

const (
	maxRawBytes = 2 * 1024 * 1024
	maxPaths    = 256
)

func atPath(doc any, path []any) (any, bool) {
	if path == nil {
		return nil, false
	}
	for _, part := range path {
		switch current := doc.(type) {
		case map[string]any:
			key, ok := part.(string)
			if !ok {
				return nil, false
			}
			doc, ok = current[key]
			if !ok {
				return nil, false
			}
		case []any:
			index, ok := part.(json.Number)
			if !ok {
				return nil, false
			}
			i, err := index.Int64()
			if err != nil || i < 0 || i >= int64(len(current)) {
				return nil, false
			}
			doc = current[i]
		default:
			return nil, false
		}
	}
	return doc, true
}

func describe(v any) (value, bool) {
	switch n := v.(type) {
	case string:
		return value{Type: "string", Stored: n}, true
	case json.Number:
		return value{Type: "json.Number", Stored: n.String()}, true
	case float64:
		printed := fmt.Sprint(n)
		out := value{Type: "float64", Stored: printed}
		if math.Trunc(n) == n {
			// Converting through int64 would overflow for some uint64 IDs.
			exact, _ := new(big.Float).SetFloat64(n).Int(nil)
			out.Stored = exact.String()
			if out.Stored != printed {
				out.Display = printed
			}
		}
		return out, true
	}
	return value{}, false
}

func measure(doc any, paths [][]any) result {
	keys := make(map[any]struct{})
	values := make([]value, 0, len(paths))
	for _, path := range paths {
		v, ok := atPath(doc, path)
		if !ok {
			return result{Error: "missing_path"}
		}
		row, ok := describe(v)
		if !ok {
			return result{Error: "unsupported_value"}
		}
		keys[v] = struct{}{}
		values = append(values, row)
	}
	return result{observation: &observation{Keys: len(keys), Values: values}}
}

// json.Valid also rejects a second document after the decoder's first value.
// Keep array indexes as json.Number so fractional indexes cannot round to zero.
func decode(raw []byte, target any) bool {
	if !utf8.Valid(raw) || !json.Valid(raw) {
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	return decoder.Decode(target) == nil
}

func (r report) record(name string, raw []byte, paths [][]any) {
	var exact, defaults any
	if !decode(raw, &exact) {
		r.Go.Cases[name] = result{Error: "invalid_json"}
		r.GoNumber.Cases[name] = result{Error: "invalid_json"}
		return
	}
	r.GoNumber.Cases[name] = measure(exact, paths)
	// A valid JSON number outside float64's range invalidates the whole decode.
	if err := json.Unmarshal(raw, &defaults); err != nil {
		r.Go.Cases[name] = result{Error: "number_out_of_range"}
		return
	}
	r.Go.Cases[name] = measure(defaults, paths)
}

func run(args []string, in io.Reader, files fs.FS, out io.Writer) bool {
	version := "Go " + strings.TrimPrefix(runtime.Version(), "go") + " · "
	r := report{
		Go:       adapter{Runtime: version + "encoding/json", Cases: make(map[string]result)},
		GoNumber: adapter{Runtime: version + "UseNumber", Cases: make(map[string]result)},
	}
	switch {
	case len(args) == 1 && args[0] == "--stdin":
		var request struct {
			Raw   string  `json:"raw"`
			Paths [][]any `json:"paths"`
		}
		data, err := io.ReadAll(in)
		if err != nil || !decode(data, &request) || request.Paths == nil ||
			len(request.Raw) > maxRawBytes || len(request.Paths) > maxPaths {
			return false
		}
		r.record("custom", []byte(request.Raw), request.Paths)
	case len(args) == 0:
		data, err := fs.ReadFile(files, "compat/probes.json")
		var probes map[string][][]any
		if err != nil || !decode(data, &probes) || len(probes) == 0 {
			return false
		}
		slug := regexp.MustCompile(`^[a-z0-9-]+$`)
		for name, paths := range probes {
			if !slug.MatchString(name) || len(paths) == 0 {
				return false
			}
			raw, err := fs.ReadFile(files, "cases/"+name+".json")
			if err != nil {
				return false
			}
			r.record(name, raw, paths)
		}
	default:
		return false
	}
	return json.NewEncoder(out).Encode(r) == nil
}

func main() {
	if !run(os.Args[1:], os.Stdin, os.DirFS("."), os.Stdout) {
		fmt.Fprintln(os.Stderr, "adapter_error")
		os.Exit(1)
	}
}
