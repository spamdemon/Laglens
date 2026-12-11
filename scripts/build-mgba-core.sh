#!/usr/bin/env bash
# Builds Kakusei's built-in emulator core: mGBA's libretro core for 64-bit
# Windows, from mGBA's official source at a pinned release, cross-compiled
# with MinGW-w64 on Linux. Writes src-tauri/cores/mgba_libretro.dll; the app
# embeds it when it's there (src-tauri/build.rs).
#
# Needs: git, cmake, make, and MinGW-w64's gcc and g++ (Ubuntu: sudo apt-get
# install cmake gcc-mingw-w64-x86-64-win32 g++-mingw-w64-x86-64-win32).
#
# --linux builds the same core for Linux instead (target/mgba-core/linux/), for
# the test that runs it through Kakusei's player:
#   KAKUSEI_TEST_MGBA_CORE=$PWD/target/mgba-core/linux/mgba_libretro.so \
#     cargo test -p kakusei-core -- --ignored mgba
#
# mGBA is © Jeffrey Pfau and others, under the Mozilla Public License 2.0.
# The core also holds blip_buf (LGPL 2.1) and inih (BSD 3-clause). Their
# license texts are in src-tauri/cores/licenses/ and go into
# THIRD-PARTY-NOTICES.md; the source is at the tag below.
set -euo pipefail

# Keep in step with MGBA_VERSION in crates/kakusei-core/src/retro/builtin.rs
# (a test checks).
MGBA_TAG=0.10.5
MGBA_COMMIT=26b7884bc25a5933960f3cdcd98bac1ae14d42e2
MGBA_REPO=https://github.com/mgba-emu/mgba

root=$(cd "$(dirname "$0")/.." && pwd)
work=${MGBA_WORK:-"$root/target/mgba-core"}
out="$root/src-tauri/cores"

mkdir -p "$work" "$out"
if [ ! -d "$work/src/.git" ] || [ "$(git -C "$work/src" rev-parse HEAD)" != "$MGBA_COMMIT" ]; then
  rm -rf "$work/src"
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$MGBA_TAG" "$MGBA_REPO" "$work/src"
fi
got=$(git -C "$work/src" rev-parse HEAD)
if [ "$got" != "$MGBA_COMMIT" ]; then
  echo "mGBA $MGBA_TAG is commit $got, not the expected $MGBA_COMMIT. Stopping." >&2
  exit 1
fi

# Only the libretro core, with no outside libraries: no frontends, debuggers,
# scripting, OpenGL, archives or Discord.
options=(-DCMAKE_BUILD_TYPE=Release -DBUILD_LIBRETRO=ON -DSKIP_LIBRARY=ON -DBUILD_QT=OFF -DBUILD_SDL=OFF -DDISABLE_DEPS=ON
  -DUSE_DEBUGGERS=OFF -DUSE_GDB_STUB=OFF -DUSE_EDITLINE=OFF -DUSE_LZMA=OFF -DENABLE_SCRIPTING=OFF
  -DBUILD_GL=OFF -DBUILD_GLES2=OFF -DBUILD_GLES3=OFF -DUSE_EPOXY=OFF -DUSE_DISCORD_RPC=OFF
  # mGBA 0.10.5 asks for CMake 3.1; CMake 4 refuses that unless told to
  # configure with 3.5's rules (CMake's own suggestion). Older CMake ignores it.
  -DCMAKE_POLICY_VERSION_MINIMUM=3.5)

# Runs a build step quietly; shows its output if it fails.
quiet() {
  local log="$work/build.log"
  if ! "$@" >"$log" 2>&1; then
    tail -40 "$log" >&2
    exit 1
  fi
}

if [ "${1:-}" = "--linux" ]; then
  quiet cmake -S "$work/src" -B "$work/linux" "${options[@]}"
  quiet cmake --build "$work/linux" --target mgba_libretro -j"$(nproc)"
  echo "Built mGBA $MGBA_TAG core for Linux: $work/linux/mgba_libretro.so"
  exit 0
fi

cat > "$work/mingw64.cmake" <<'EOF'
set(CMAKE_SYSTEM_NAME Windows)
set(CMAKE_SYSTEM_PROCESSOR x86_64)
set(CMAKE_C_COMPILER x86_64-w64-mingw32-gcc)
set(CMAKE_CXX_COMPILER x86_64-w64-mingw32-g++)
set(CMAKE_RC_COMPILER x86_64-w64-mingw32-windres)
set(CMAKE_FIND_ROOT_PATH /usr/x86_64-w64-mingw32)
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
EOF

# libgcc is linked in, so the DLL needs nothing but Windows' own KERNEL32 and
# msvcrt.
quiet cmake -S "$work/src" -B "$work/build" -DCMAKE_TOOLCHAIN_FILE="$work/mingw64.cmake" "${options[@]}" \
  -DCMAKE_SHARED_LINKER_FLAGS="-static-libgcc -static -s"
quiet cmake --build "$work/build" --target mgba_libretro -j"$(nproc)"

dll="$work/build/mgba_libretro.dll"
imports=$(x86_64-w64-mingw32-objdump -p "$dll" | sed -n 's/.*DLL Name: //p' | sort | tr '\n' ' ')
if [ "$imports" != "KERNEL32.dll msvcrt.dll " ]; then
  echo "The core needs other DLLs ($imports). Stopping." >&2
  exit 1
fi
cp "$dll" "$out/mgba_libretro.dll"
echo "Built mGBA $MGBA_TAG core: $out/mgba_libretro.dll ($(stat -c %s "$out/mgba_libretro.dll") bytes, sha256 $(sha256sum "$out/mgba_libretro.dll" | cut -c1-16)…)"
