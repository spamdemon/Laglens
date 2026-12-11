# Built-in emulator core

`scripts/build-mgba-core.sh` builds `mgba_libretro.dll` here: mGBA's libretro
core for 64-bit Windows, from mGBA's official source at a pinned release. The
app embeds it when it's here at build time (`src-tauri/build.rs`); CI builds
it for every installer. The DLL isn't kept in git.

`licenses/` has the license texts that ship with it: mGBA (Mozilla Public
License 2.0), and the two libraries inside the core, blip_buf (GNU LGPL 2.1)
and inih (BSD 3-clause). `npm run notices` puts them in
THIRD-PARTY-NOTICES.md with where the source is.
