# Standard library coverage for Blood 0.0.30

CLI-built Wasm matched 100/100 examples. Browser-built Wasm matched 100/100.

Each row compares one [example](https://github.com/jakiestfu/run-blood/blob/main/test/stdlib.ts) with its native Blood result.
The suite covers selected inputs. It does not measure the entire upstream library.

| Symbol | CLI-built Wasm | Browser-built Wasm |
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
| `text.find` | Match | Match |
| `text.find (missing)` | Match | Match |
| `text.find (UTF-8 offset)` | Match | Match |
| `text.find_from` | Match | Match |
| `text.rfind` | Match | Match |
| `text.strip_prefix` | Match | Match |
| `text.strip_suffix` | Match | Match |
| `text.splitn` | Match | Match |
| `bytes.count_byte` | Match | Match |
| `bytes.is_ascii` | Match | Match |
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
| `Vec.sort` | Match | Match |
| `Vec.sort (strings)` | Match | Match |
| `Vec.sort (descending input)` | Match | Match |
| `Vec.sort (empty)` | Match | Match |
| `Vec.contains` | Match | Match |
| `Vec.index_of` | Match | Match |
| `Vec.binary_search` | Match | Match |
| `Vec.dedup` | Match | Match |
| `Vec.retain` | Match | Match |
| `json.encode` | Match | Match |
| `json.decode` | Match | Match |
| `json.decode (invalid)` | Match | Match |
| `json.decode (strings)` | Match | Match |
| `json.decode (nested)` | Match | Match |
| `json.decode (map)` | Match | Match |
| `json.Value.get` | Match | Match |
| `Map.insert` | Match | Match |
| `Map.get` | Match | Match |
| `Map.insert (overwrite)` | Match | Match |
| `Map.remove` | Match | Match |
| `Map.clear` | Match | Match |
| `Map.contains` | Match | Match |
| `Map.insert (growth)` | Match | Match |
| `Map.keys_view` | Match | Match |
| `Set.insert` | Match | Match |
| `Set.contains` | Match | Match |
| `Set.remove` | Match | Match |
| `Set.len` | Match | Match |
| `Set.insert (growth)` | Match | Match |
| `Option.unwrap_or` | Match | Match |
| `Result.is_ok` | Match | Match |
| `num.parse_i64` | Match | Match |
| `num.parse_bool` | Match | Match |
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
