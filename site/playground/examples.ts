declare const COUNTER_SOURCE: string;
declare const SCORE_SOURCE: string;

export const examples = [
  {
    name: "Hello Blood",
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
  { name: "Web counter", web: "counter", source: COUNTER_SOURCE },
  { name: "Web score", web: "score", source: SCORE_SOURCE },
  {
    name: "Dice & JSON",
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
    name: "Strings",
    source: `namespace colors

pub fn main() -> str {
    let colors = "  red,green,blue  "
    let parts = colors.trim().split(",")
    std.text.join(parts, " + ")
}`
  },
  {
    name: "Leap years",
    source: `namespace calendar

pub fn main() -> u8 {
    std.time.days_in_month(2024, 2)
}`
  },
  {
    name: "Unit tests",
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
    name: "Type error",
    source: `namespace demo

// Try removing the quotes around 42.
pub fn main() -> i64 {
    "42"
}`
  }
];
