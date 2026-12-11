fn main() {
    // The built-in emulator core (mGBA), when scripts/build-mgba-core.sh has
    // put it in cores/: the release build embeds it. Developer builds
    // without it still build; they just have no built-in emulator.
    println!("cargo:rustc-check-cfg=cfg(builtin_core)");
    println!("cargo:rerun-if-changed=cores");
    println!("cargo:rerun-if-env-changed=KAKUSEI_REQUIRE_CORE");
    if std::path::Path::new("cores/mgba_libretro.dll").is_file() {
        println!("cargo:rustc-cfg=builtin_core");
    } else if std::env::var_os("KAKUSEI_REQUIRE_CORE").is_some() {
        // CI's installers must have the built-in emulator.
        panic!("src-tauri/cores/mgba_libretro.dll is missing: run scripts/build-mgba-core.sh first");
    }
    tauri_build::build()
}
