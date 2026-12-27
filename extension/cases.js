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
  },
  {
    "slug": "forms",
    "en": "One number, three spellings",
    "zh": "一个数的三种写法",
    "raw": "{\n  \"ids\": [42, 42.0, 4.2e1]\n}"
  }
];
globalThis.IDLineCases = [
  {
    "slug": "orders",
    "en": "Orders six lines apart",
    "zh": "相隔六行的订单",
    "raw": "{\"id\":1201,\"event\":\"queued\"}\n{\"id\":9007199254740992,\"event\":\"created\"}\n{\"id\":1203,\"event\":\"paid\"}\n{\"id\":1204,\"cursor\":730027840032501799}\n{\"id\":1205,\"event\":\"dispatched\"}\n{\"id\":1206,\"event\":\"delivered\"}\n{\"id\":1207,\"event\":\"cancelled\"}\n{\"id\":9007199254740993,\"event\":\"refunded\"}"
  },
  {
    "slug": "mixed",
    "en": "Order ID vs user ID",
    "zh": "订单 ID 与用户 ID",
    "raw": "{\"order_id\":9007199254740992,\"user_id\":52}\n{\"order_id\":304,\"user_id\":9007199254740993}\n{\"order_id\":305,\"user_id\":53}"
  },
  {
    "slug": "batches",
    "en": "IDs in nested arrays",
    "zh": "嵌套数组中的 ID",
    "raw": "{\"items\":[{\"id\":-9007199254740993},{\"id\":617}]}\n{\"items\":[{\"id\":618},{\"id\":619}]}\n{\"items\":[{\"id\":620},{\"id\":-9007199254740992}]}"
  },
  {
    "slug": "repeat",
    "en": "Same ID, three spellings",
    "zh": "同一 ID 的三种写法",
    "raw": "{\"id\":9007199254740993}\n{\"id\":9007199254740993.00}\n{\"id\":9.007199254740993e15}"
  },
  {
    "slug": "strings",
    "en": "Quoted IDs",
    "zh": "引号保护的 ID",
    "raw": "{\"id\":\"9007199254740992\",\"event\":\"created\"}\n{\"id\":\"9007199254740993\",\"event\":\"refunded\"}"
  }
];
globalThis.IDDiffCases = [
  {
    "slug": "orders",
    "en": "Order IDs after JSON.stringify",
    "zh": "订单 ID 重新序列化",
    "before": "{\n  \"orders\": [\n    { \"id\": 9007199254740992, \"status\": \"paid\", \"total\": 48 },\n    { \"id\": 9007199254740993, \"status\": \"pending\", \"total\": 72 }\n  ],\n  \"next_cursor\": 730027840032501799\n}",
    "after": "{\n  \"orders\": [\n    {\n      \"id\": 9007199254740992,\n      \"status\": \"paid\",\n      \"total\": 48\n    },\n    {\n      \"id\": 9007199254740992,\n      \"status\": \"pending\",\n      \"total\": 72\n    }\n  ],\n  \"next_cursor\": 730027840032501800\n}"
  },
  {
    "slug": "migration",
    "en": "API schema migration",
    "zh": "接口字段迁移",
    "before": "{\n  \"account\": {\n    \"id\": 9007199254740993,\n    \"credits\": 8,\n    \"revision\": 4\n  },\n  \"parent_id\": \"000017\",\n  \"region\": \"east\"\n}",
    "after": "{\n  \"account\": {\n    \"id\": \"9007199254740993\",\n    \"credits\": 9,\n    \"sync_id\": \"0719\"\n  },\n  \"parent_id\": \"000017\",\n  \"region\": \"west\"\n}"
  },
  {
    "slug": "overflow",
    "en": "Overflow becomes null",
    "zh": "溢出变成 null",
    "before": "{\n  \"sensor\": {\n    \"sequence\": 1e400,\n    \"attempt\": 1\n  }\n}",
    "after": "{\n  \"sensor\": {\n    \"sequence\": null,\n    \"attempt\": 1\n  }\n}"
  },
  {
    "slug": "strings",
    "en": "String IDs stay distinct",
    "zh": "字符串 ID 保持不变",
    "before": "{\n  \"orders\": [\n    { \"id\": \"9007199254740992\" },\n    { \"id\": \"9007199254740993\" }\n  ],\n  \"count\": 2\n}",
    "after": "{\n  \"count\": 2.0,\n  \"orders\": [\n    { \"id\": \"9007199254740992\" },\n    { \"id\": \"9007199254740993\" }\n  ]\n}"
  }
];
