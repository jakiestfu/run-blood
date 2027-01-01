# Standard library coverage for Blood 0.0.29

Browser WASI matched 63/63 examples. The source evaluator matched 58/63.

Each row compares one [example](https://github.com/jakiestfu/run-blood/blob/main/test/stdlib.ts) with its native Blood result.
A match covers the tested input only. Missing means the evaluator could not resolve the name or method.

| Symbol | Browser WASI | Source evaluator |
| --- | --- | --- |
| `text.is_empty` | Match | Match |
| `text.trim` | Match | Match |
| `text.trim_start_view` | Match | Match |
| `text.trim_end_view` | Match | Match |
| `text.starts_with` | Match | Match |
| `text.ends_with` | Match | Match |
| `text.contains` | Match | Match |
| `text.split` | Match | Match |
| `text.join` | Match | Match |
| `text.replace` | Match | Match |
| `text.repeat` | Match | Match |
| `text.push_scalar` | Match | Match |
| `text.skip_bytes` | Match | Match |
| `text.rskip_bytes` | Match | Match |
| `text.find_byte_from` | Match | Match |
| `text.scalar_len` | Match | Match |
| `text.is_char_boundary` | Match | Match |
| `text.floor_char_boundary` | Match | Match |
| `text.get_view` | Match | Match |
| `text.find` | Match | Missing |
| `Vec.get_cloned` | Match | Match |
| `Vec.try_pop` | Match | Match |
| `Vec.swap_remove` | Match | Match |
| `Vec.filled` | Match | Match |
| `Vec.from_fn` | Match | Match |
| `Vec.reverse` | Match | Match |
| `Vec.insert` | Match | Match |
| `Vec.remove` | Match | Match |
| `Vec.try_remove` | Match | Match |
| `Vec.fold` | Match | Match |
| `Vec.map` | Match | Match |
| `Vec.filter` | Match | Match |
| `Vec.find_index` | Match | Match |
| `Vec.slice` | Match | Match |
| `Vec.reserve` | Match | Match |
| `Vec.append_cloned` | Match | Match |
| `Vec.sort` | Match | Missing |
| `json.encode` | Match | Match |
| `json.decode` | Match | Missing |
| `Map.insert` | Match | Missing |
| `Set.insert` | Match | Missing |
| `i64.div_floor` | Match | Match |
| `i64.rem_floor` | Match | Match |
| `u64.popcount` | Match | Match |
| `u64.leading_zeros` | Match | Match |
| `u64.trailing_zeros` | Match | Match |
| `u64.swap_bytes` | Match | Match |
| `u64.rotate_left` | Match | Match |
| `u64.rotate_right` | Match | Match |
| `u64.wrapping_add` | Match | Match |
| `time.is_leap` | Match | Match |
| `time.days_in_month` | Match | Match |
| `time.date` | Match | Match |
| `time.days_from_civil` | Match | Match |
| `time.civil_from_days` | Match | Match |
| `time.add_days` | Match | Match |
| `time.add_months` | Match | Match |
| `time.weekday` | Match | Match |
| `time.month_short` | Match | Match |
| `time.month_long` | Match | Match |
| `time.weekday_short` | Match | Match |
| `time.millis` | Match | Match |
| `rand.seeded` | Match | Match |
