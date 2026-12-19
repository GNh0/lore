# Rust

Read `Cargo.toml` (bin, lib, features) → pub/mod in main.rs and lib.rs → router/commands.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| bin or implicit src/main.rs / lib.rs public export | observed 6 (declared/package name) / 9 | Signature `Type::method` → `Type.method` | Agent |
| Result variants, `?` returns, serde names, constant limits | observed; read From conversion before messages | unwrap/expect panic separate error row | Agent |
| Unresolved dyn, generics, macros, cfg, FFI | inferred; name feature | Unreadable expansion/peer unknown; task order needs_runtime | Agent |
