import java.io.IOException;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.InputCoercionException;
import tools.jackson.core.exc.StreamConstraintsException;
import tools.jackson.databind.ObjectMapper;

/** Compare the values returned by Jackson's default untyped JSON reader. */
public class Main {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final int MAX_RAW_BYTES = 2 * 1024 * 1024;
    private static final int MAX_PATHS = 256;
    // Allow for JSON escaping of the source and the path selectors.
    private static final int MAX_ENVELOPE_BYTES = 24 * 1024 * 1024;

    private static Object atPath(Object value, List<?> path) {
        for (Object part : path) {
            if (part instanceof String key && value instanceof Map<?, ?> map) {
                value = map.get(key);
            } else if (part instanceof Integer i && value instanceof List<?> list
                    && i >= 0 && i < list.size()) {
                value = list.get(i);
            } else {
                return null;
            }
        }
        return value;
    }

    private static Map<String, String> describe(Object value) {
        if (!(value instanceof String || value instanceof Integer || value instanceof Long
                || value instanceof BigInteger || value instanceof Double)) return null;
        String display = value.toString();
        String stored = display;
        if (value instanceof Double d && Double.isFinite(d)) {
            // The double constructor reads the exact binary value. valueOf uses its printed digits.
            try {
                stored = new BigDecimal(d).toBigIntegerExact().toString();
            } catch (ArithmeticException fractional) {
                return null;
            }
        }
        Map<String, String> result = new LinkedHashMap<>();
        result.put("type", value.getClass().getSimpleName());
        result.put("stored", stored);
        if (!stored.equals(display)) result.put("display", display);
        return result;
    }

    private static Map<String, Object> parseError(JacksonException error) {
        // Keep parser messages local because they can contain the source text.
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof InputCoercionException e && e.getInputType() != null
                    && e.getInputType().isNumeric()) return Map.of("error", "number_out_of_range");
            if (cause instanceof StreamConstraintsException e
                    && e.getOriginalMessage().startsWith("Number value length")) {
                return Map.of("error", "number_out_of_range");
            }
        }
        return Map.of("error", "invalid_json");
    }

    static Map<String, Object> probe(String raw, Object paths) {
        Object doc;
        try {
            if (raw.startsWith("\uFEFF")) raw = raw.substring(1);
            doc = JSON.readValue(raw, Object.class);
        } catch (JacksonException error) {
            return parseError(error);
        }
        if (!(paths instanceof List<?> selections) || selections.isEmpty() || selections.size() > MAX_PATHS) {
            return Map.of("error", "unsupported_value");
        }
        HashSet<Object> keys = new HashSet<>();
        List<Map<String, String>> values = new ArrayList<>();
        for (Object selector : selections) {
            if (!(selector instanceof List<?> path)) return Map.of("error", "unsupported_value");
            Object value = atPath(doc, path);
            Map<String, String> field = describe(value);
            if (field == null) return Map.of("error", "unsupported_value");
            keys.add(value);
            values.add(field);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("keys", keys.size());
        result.put("values", values);
        return result;
    }

    static Map<String, Object> custom(byte[] bytes) {
        if (bytes.length > MAX_ENVELOPE_BYTES) return Map.of("error", "invalid_json");
        try {
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            if (text.startsWith("\uFEFF")) text = text.substring(1);
            if (JSON.readValue(text, Object.class) instanceof Map<?, ?> envelope
                    && envelope.get("raw") instanceof String raw
                    && raw.getBytes(StandardCharsets.UTF_8).length <= MAX_RAW_BYTES) {
                return probe(raw, envelope.get("paths"));
            }
        } catch (JacksonException | CharacterCodingException invalid) {
            // Do not echo the envelope.
        }
        return Map.of("error", "invalid_json");
    }

    static Map<String, Object> fixtures() throws IOException {
        String text = Files.readString(Path.of("compat", "probes.json"));
        if (!(JSON.readValue(text, Object.class) instanceof Map<?, ?> probes)) {
            throw new IOException("Invalid probe list");
        }
        Map<String, Object> cases = new LinkedHashMap<>();
        for (var entry : probes.entrySet()) {
            if (!(entry.getKey() instanceof String slug) || !slug.matches("[a-z0-9-]+")) {
                throw new IOException("Invalid fixture name");
            }
            String raw = Files.readString(Path.of("cases", slug + ".json"));
            cases.put(slug, probe(raw, entry.getValue()));
        }
        return cases;
    }

    public static void main(String[] args) {
        if (args.length > 1 || (args.length == 1 && !"--stdin".equals(args[0]))) {
            System.err.println("Usage: java -cp \"compat/java/.deps/*\" compat/java/Main.java [--stdin]");
            System.exit(2);
        }
        try {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("runtime", "Java " + System.getProperty("java.version") + " \u00b7 Jackson " + JSON.version());
            result.put("cases", args.length == 0 ? fixtures()
                    : Map.of("custom", custom(System.in.readNBytes(MAX_ENVELOPE_BYTES + 1))));
            System.out.write(JSON.writeValueAsBytes(Map.of("java", result)));
            System.out.println();
        } catch (IOException | JacksonException failure) {
            System.err.println("Java adapter failed. Check the inputs and run from the ID Lens root.");
            System.exit(2);
        }
    }
}
