import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Runs without JUnit. See README.md for commands. */
public class MainTest {
    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }

    private static List<?> values(Map<String, Object> result) {
        return (List<?>) result.get("values");
    }

    private static Map<?, ?> field(Map<String, Object> result, int index) {
        return (Map<?, ?>) values(result).get(index);
    }

    private static void fixtures() throws Exception {
        var cases = Main.fixtures();
        equal(2, ((Map<?, ?>) cases.get("orders")).get("keys"));
        equal(2, ((Map<?, ?>) cases.get("repeat")).get("keys"));
        equal(2, ((Map<?, ?>) cases.get("uint64")).get("keys"));
        equal(3, ((Map<?, ?>) cases.get("boundary")).get("keys"));
        equal(2, ((Map<?, ?>) cases.get("forms")).get("keys"));
    }

    private static void nativeKeys() {
        var result = Main.probe("[42,42.0,4.2e1,\"42\",0.0,-0.0]",
                List.of(List.of(0), List.of(1), List.of(2), List.of(3), List.of(4), List.of(5)));
        // Integer and Double differ. Double.equals also distinguishes signed zeros.
        equal(5, result.get("keys"));
        equal(Map.of("type", "Integer", "stored", "42"), field(result, 0));
        equal(Map.of("type", "Double", "stored", "42", "display", "42.0"), field(result, 1));
        equal(field(result, 1), field(result, 2));
        equal(Map.of("type", "String", "stored", "42"), field(result, 3));
        equal("0", field(result, 5).get("stored"));
        equal("-0.0", field(result, 5).get("display"));
    }

    private static void exactDigits() {
        String raw = "[9007199254740993,9007199254740993.00,18446744073709551615,"
                + "1000000000000000128.0,1.0e100,1e400,-1e400]";
        var result = Main.probe(raw, List.of(List.of(0), List.of(1), List.of(2), List.of(3),
                List.of(4), List.of(5), List.of(6)));
        equal(7, result.get("keys"));
        equal(Map.of("type", "Long", "stored", "9007199254740993"), field(result, 0));
        equal("Double", field(result, 1).get("type"));
        equal("9007199254740992", field(result, 1).get("stored"));
        equal(Map.of("type", "BigInteger", "stored", "18446744073709551615"), field(result, 2));
        equal("1000000000000000128", field(result, 3).get("stored"));
        equal(Double.toString(1000000000000000128.0), field(result, 3).get("display"));
        // Independently reconstruct 1e100 using the significand and exponent.
        long bits = Double.doubleToRawLongBits(1e100);
        long significand = (bits & ((1L << 52) - 1)) | (1L << 52);
        var exact = BigInteger.valueOf(significand).shiftLeft(Math.getExponent(1e100) - 52);
        equal(exact.toString(), field(result, 4).get("stored"));
        equal(Map.of("type", "Double", "stored", "Infinity"), field(result, 5));
        equal(Map.of("type", "Double", "stored", "-Infinity"), field(result, 6));
    }

    private static void customInput() {
        String envelope = """
                {"raw":"{\\"\\u96ea\\":[13,\\"0042\\"],\\"@class\\":\\"PRIVATE\\"}",
                 "paths":[["\u96ea",1],["\u96ea",0]]}
                """;
        var result = Main.custom(envelope.getBytes(StandardCharsets.UTF_8));
        equal(Map.of("keys", 2, "values", List.of(
                Map.of("type", "String", "stored", "0042"),
                Map.of("type", "Integer", "stored", "13"))), result);
        equal(1, Main.probe("\uFEFF123", List.of(List.of())).get("keys"));
        equal(Map.of("error", "invalid_json"), Main.custom(new byte[] { (byte) 0xff }));
        equal(Map.of("error", "invalid_json"), Main.custom("{}".getBytes(StandardCharsets.UTF_8)));
        String padded = "{\"raw\":\"42" + " ".repeat(2 * 1024 * 1024 - 2);
        String suffix = "\",\"paths\":[[]]}";
        equal(1, Main.custom((padded + suffix).getBytes(StandardCharsets.UTF_8)).get("keys"));
        equal(Map.of("error", "invalid_json"),
                Main.custom((padded + " " + suffix).getBytes(StandardCharsets.UTF_8)));
        equal(Map.of("error", "unsupported_value"),
                Main.probe("42", java.util.Collections.nCopies(257, List.of())));
    }

    private static void errors() {
        var root = List.of(List.of());
        equal(Map.of("error", "invalid_json"), Main.probe("{\"PRIVATE\":}", root));
        equal(Map.of("error", "invalid_json"), Main.probe("1 2", root));
        equal(Map.of("error", "number_out_of_range"), Main.probe(
                "[42," + "9".repeat(1001) + "]", List.of(List.of(0))));
        for (String raw : List.of("false", "null", "{}", "[]", "0.5")) {
            equal(Map.of("error", "unsupported_value"), Main.probe(raw, root));
        }
        for (Object part : List.of(-1, 1, "0", false)) {
            equal(Map.of("error", "unsupported_value"), Main.probe("[42]", List.of(List.of(part))));
        }
        equal(Map.of("error", "unsupported_value"), Main.probe(
                "[\"PRIVATE\",{}]", List.of(List.of(0), List.of(1))));
    }

    public static void main(String[] args) throws Exception {
        fixtures();
        nativeKeys();
        exactDigits();
        customInput();
        errors();
        System.out.println("Java adapter tests passed.");
    }
}
