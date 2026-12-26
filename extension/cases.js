// Generated from cases/ by npm run build.
globalThis.IDCases = [
  {
    "slug": "orders",
    "en": "Order ID collision",
    "zh": "订单 ID 碰撞",
    "raw": "{\n  \"orders\": [\n    { \"id\": 9007199254740992, \"status\": \"paid\", \"total\": 48 },\n    { \"id\": 9007199254740993, \"status\": \"pending\", \"total\": 72 }\n  ],\n  \"next_cursor\": 730027840032501799\n}"
  },
  {
    "slug": "timestamp",
    "en": "Nanosecond timestamps",
    "zh": "纳秒时间戳",
    "raw": "{\n  \"events\": [\n    { \"name\": \"queued\", \"time_ns\": 1735689600000000000 },\n    { \"name\": \"sent\", \"time_ns\": 1735689600000000001 }\n  ]\n}"
  },
  {
    "slug": "boundary",
    "en": "Exact but unsafe",
    "zh": "精确但不安全",
    "raw": "{\n  \"power_of_two\": 9007199254740992,\n  \"display_changes\": 1000000000000000128,\n  \"safe\": 9007199254740991\n}"
  },
  {
    "slug": "strings",
    "en": "IDs as strings",
    "zh": "字符串 ID",
    "raw": "{\n  \"orders\": [\n    { \"id\": \"9007199254740992\" },\n    { \"id\": \"9007199254740993\" }\n  ],\n  \"count\": 2\n}"
  },
  {
    "slug": "scientific",
    "en": "Scientific notation",
    "zh": "科学计数法",
    "raw": "{\n  \"measurements\": [9.007199254740992e15, 9007199254740993.00, 1e400],\n  \"fraction\": 0.333\n}"
  },
  {
    "slug": "uint64",
    "en": "Unsigned 64-bit IDs",
    "zh": "64 位无符号 ID",
    "raw": "{\n  \"records\": [\n    { \"id\": 18446744073709551614 },\n    { \"id\": 18446744073709551615 }\n  ]\n}"
  },
  {
    "slug": "repeat",
    "en": "Repeated ID, no collision",
    "zh": "相同 ID 重复出现",
    "raw": "{\n  \"order_id\": 9007199254740993,\n  \"events\": [\n    { \"order_id\": 9007199254740993.00 },\n    { \"order_id\": 9.007199254740993e15 }\n  ]\n}"
  }
];
