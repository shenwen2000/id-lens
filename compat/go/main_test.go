package main

import (
	"bytes"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"testing/fstest"
)

// Decode the public output independently of the adapter's internal types.
type wireResult struct {
	Keys   *int    `json:"keys"`
	Values []value `json:"values"`
	Error  string  `json:"error"`
}

type wireReport map[string]struct {
	Runtime string                `json:"runtime"`
	Cases   map[string]wireResult `json:"cases"`
}

func readReport(t *testing.T, out []byte) wireReport {
	t.Helper()
	var results wireReport
	if json.Unmarshal(out, &results) != nil || len(results) != 2 {
		t.Fatal("expected exactly one document with two adapters")
	}
	for name, suffix := range map[string]string{"go": " · encoding/json", "goNumber": " · UseNumber"} {
		version := results[name].Runtime
		if !strings.HasPrefix(version, "Go ") || !strings.HasSuffix(version, suffix) {
			t.Fatalf("bad runtime label %q", version)
		}
	}
	return results
}

func custom(t *testing.T, raw, paths string) (wireResult, wireResult) {
	t.Helper()
	payload, err := json.Marshal(map[string]any{"raw": raw, "paths": json.RawMessage(paths)})
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if !run([]string{"--stdin"}, bytes.NewReader(payload), nil, &out) {
		t.Fatal("failed to read custom envelope")
	}
	if strings.Contains(out.String(), "do-not-print") {
		t.Fatal("leaked a private field or a partial result")
	}
	results := readReport(t, out.Bytes())
	for name, item := range results {
		if _, ok := item.Cases["custom"]; !ok || len(item.Cases) != 1 {
			t.Fatalf("%s should return only the custom case", name)
		}
	}
	return results["go"].Cases["custom"], results["goNumber"].Cases["custom"]
}

func checkError(t *testing.T, result wireResult, code string) {
	t.Helper()
	if result.Error != code || result.Keys != nil || result.Values != nil {
		t.Fatalf("expected only error %q, got %#v", code, result)
	}
}

func TestFixtures(t *testing.T) {
	var out bytes.Buffer
	if !run(nil, nil, os.DirFS("../.."), &out) {
		t.Fatal("cannot read original fixture bytes")
	}
	results := readReport(t, out.Bytes())
	for name, counts := range map[string][2]int{
		"orders": {1, 2}, "repeat": {1, 3}, "strings": {2, 2}, "timestamp": {1, 2},
		"uint64": {1, 2}, "boundary": {3, 3}, "scientific": {0, 3}, "forms": {1, 3},
	} {
		for i, key := range []string{"go", "goNumber"} {
			got := results[key].Cases[name]
			if counts[i] == 0 {
				checkError(t, got, "number_out_of_range")
			} else if got.Keys == nil || *got.Keys != counts[i] {
				t.Errorf("%s %s expected %d distinct keys", key, name, counts[i])
			}
		}
	}
	rounded := results["go"].Cases["uint64"].Values[1]
	if rounded != (value{"float64", "18446744073709551616", "1.8446744073709552e+19"}) {
		t.Fatalf("lost integer or display form: %+v", rounded)
	}
}

func TestUseNumberPreservesSpellingAndNativeTypes(t *testing.T) {
	raw := `{"a.b":[1,1.00,1e+00,"1"],"雪":"do-not-print"}`
	normal, exact := custom(t, raw, `[["a.b",3],["a.b",1],["a.b",0],["a.b",2],["a.b",2]]`)
	if *normal.Keys != 2 || *exact.Keys != 4 {
		t.Fatal("native Go map keys must distinguish numbers and strings")
	}
	want := []value{
		{"string", "1", ""}, {"json.Number", "1.00", ""}, {"json.Number", "1", ""},
		{"json.Number", "1e+00", ""}, {"json.Number", "1e+00", ""},
	}
	if len(exact.Values) != len(want) || len(normal.Values) != len(want) {
		t.Fatal("lost or added a selected field")
	}
	for i, v := range want {
		if exact.Values[i] != v {
			t.Fatalf("position %d: got %+v, want %+v", i, exact.Values[i], v)
		}
	}
}

func TestRootAndFractions(t *testing.T) {
	normal, exact := custom(t, `-0`, `[[]]`)
	if normal.Values[0] != (value{"float64", "0", "-0"}) || exact.Values[0].Stored != "-0" {
		t.Fatal("negative zero must preserve its printed sign")
	}
	normal, exact = custom(t, `{"雪":0.1250,"other":["do-not-print"]}`, `[["\u96ea"]]`)
	if normal.Values[0].Stored != "0.125" || exact.Values[0].Stored != "0.1250" {
		t.Fatal("fractional text changed unexpectedly")
	}
}

func TestOverflowInvalidatesWholeDefaultDecode(t *testing.T) {
	normal, exact := custom(t, `{"id":42,"other":1e400}`, `[["id"]]`)
	checkError(t, normal, "number_out_of_range")
	if *exact.Keys != 1 || exact.Values[0].Stored != "42" {
		t.Fatal("UseNumber can still select the original ID")
	}
	normal, exact = custom(t, `-1e400`, `[[]]`)
	checkError(t, normal, "number_out_of_range")
	if exact.Values[0].Stored != "-1e400" {
		t.Fatal("lost over-range number token")
	}
}

func TestFailedCasesCannotExposePartialValues(t *testing.T) {
	for _, input := range []struct{ raw, paths, code string }{
		{`["do-not-print",{}]`, `[[0],[1]]`, "unsupported_value"},
		{`[true]`, `[[0]]`, "unsupported_value"},
		{`null`, `[[]]`, "unsupported_value"},
		{`{"0":"do-not-print"}`, `[[0]]`, "missing_path"},
		{`["do-not-print"]`, `[["0"]]`, "missing_path"},
		{`["do-not-print"]`, `[[0],[1]]`, "missing_path"},
		{`["do-not-print"]`, `[[1e-999]]`, "missing_path"},
		{`["do-not-print"]`, `[[-1]]`, "missing_path"},
		{`{"id":"do-not-print"} {"id":1}`, `[["id"]]`, "invalid_json"},
	} {
		normal, exact := custom(t, input.raw, input.paths)
		checkError(t, normal, input.code)
		checkError(t, exact, input.code)
	}
}

func TestInvalidRequestsProduceNoOutput(t *testing.T) {
	var out bytes.Buffer
	for _, request := range []string{
		`{}`, `{"raw":"do-not-print","paths":[]} {}`, "\xff",
		`{"raw":"` + strings.Repeat(" ", maxRawBytes) + `1","paths":[[]]}`,
		`{"raw":"1","paths":[` + strings.Repeat("[],", maxPaths) + `[]]}`,
	} {
		if run([]string{"--stdin"}, strings.NewReader(request), nil, &out) || out.Len() != 0 {
			t.Fatal("accepted invalid input")
		}
	}
	files := fstest.MapFS{"compat/probes.json": {Data: []byte(`{"../other":[[]]}`)}}
	if run(nil, nil, files, &out) || out.Len() != 0 {
		t.Fatal("accepted a path in the case name")
	}
}
