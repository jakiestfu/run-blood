declare const COUNTER_SOURCE: string;
declare const SCORE_SOURCE: string;

export const examples = [
  {
    id: "hello", name: "Hello Blood",
    source: `namespace hello

pub fn main() -> str {
    let out = "Hello from Blood!\\n"
    for i in 1u64..6 {
        out.push("◆ ".repeat(i))
        out.push("\\n")
    }
    out
}`
  },
  { id: "counter", name: "Web counter", web: true, source: COUNTER_SOURCE },
  { id: "score", name: "Web score", web: true, source: SCORE_SOURCE },
  {
    id: "dice", name: "Dice & JSON",
    source: `namespace dice

pub fn main() -> str {
    let rolls: Vec<u64> = []
    let dice = std.rand.seeded(42)

    for i in 0u64..6 {
        rolls.push(dice.next() % 6 + 1)
    }
    std.json.encode(rolls)
}`
  },
  {
    id: "collections", name: "JSON & collections",
    source: String.raw`namespace orders

pub fn main() -> str {
    let data = "[\"tea\", \"coffee\", \"tea\", \"coffee\", \"tea\"]"
    let orders = std.json.decode<Vec<str>>(data) ?? return "Invalid order list"
    let counts: Map<str, u64> = Map.new()
    let seen: Set<str> = Set.new()
    let menu: Vec<str> = []

    for item in orders {
        if seen.insert(item.clone()) { menu.push(item.clone()) }
        let n = counts.get_cloned(item) ?? 0u64
        counts.insert(item.clone(), n + 1u64)
    }

    menu.sort()
    let lines: Vec<str> = []
    for item in menu {
        let n = counts.get_cloned(item) ?? 0u64
        lines.push("$item × $n")
    }
    std.text.join(lines, "\n")
}`
  },
  {
    id: "strings", name: "Strings",
    source: `namespace colors

pub fn main() -> str {
    let colors = "  red,green,blue  "
    let parts = colors.trim().split(",")
    std.text.join(parts, " + ")
}`
  },
  {
    id: "calendar", name: "Leap years",
    source: `namespace calendar

pub fn main() -> str {
    let days = std.time.days_in_month(2024, 2)
    "$days"
}`
  },
  {
    id: "tests", name: "Unit tests",
    tests: true,
    source: `namespace math

fn double(n: i64) -> i64 { n * 2 }

test "doubles" {
    assert double(21) == 42
}

test "zero" {
    assert double(0) == 0
}`
  },
  {
    id: "error", name: "Type error",
    source: `namespace demo

// Try removing the quotes around 42.
pub fn main() -> i64 {
    "42"
}`
  }
];
