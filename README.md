# Kakusei 覚醒

**Awaken your PC's true power.** Find out why your PC lags, in plain English, and fix it.

*Kakusei (覚醒) is Japanese for "awakening": the moment in an anime when the hero unlocks the power they had all along. Most laggy PCs are the same: a 165 Hz monitor running at 60 Hz, a CPU held back by a power setting, a dozen apps starting with Windows. Kakusei finds what's holding yours back. Until v0.2.1 it was called LagLens.*

![Kakusei scan results (sample data)](docs/screenshot.png)

Kakusei scans a Windows PC for the things that actually cause stutter, low FPS and a sluggish desktop, tells you what's wrong and why it matters, and fixes what it safely can with one click. Every fix can be undone. No fake "boost" buttons and no RAM-cleaner snake oil.

Since v0.4 you can also just ask: **Ask Kakusei** answers questions about your PC in plain English and explains code or error messages. There's an **Admin** page with a security check, crashes and errors and installed apps, and **My devices** keeps an eye on all your PCs with your own device key.

Since v0.6 there's **Optimize everything**: one checklist of every fix, cleanup and tweak, run in one click and undone in one click. Cleanups can be undone for 3 days, **Close background apps** frees RAM (and opens them again on undo), and hardware limits like a small amount of RAM no longer cost points, so any PC can reach 100.

Since v0.12 you can play the games in Kakusei's window **with the mouse** (click for A, right-click for B, the wheel to move) or with **on-screen buttons**, and a **right-click menu** holds its settings. Kakusei also fixes a round of annoyances people report about apps like it on forums (a game opened twice, an update closing a game, a window opening off-screen, the screen going dark while playing with a controller), and asks you to agree to its **Terms of Use and Privacy notice** once.

Since v0.14 there's a **Journal**: notes, a diary with your mood for each day, and quick dumps for whatever's on your mind, locked with a password of its own and encrypted on your PC. Nobody gets in without that password or your recovery key: not the admin password, not Ask Kakusei, not us.

Since v0.15 there's a **Dojo**: typing games built from old books of strategy (Musashi, Sun Tzu, Marcus Aurelius, Epictetus, the samurai virtues) or your own notes, and short games that train memory, focus, self-control, speed, logic and awareness, with a status window that levels you up. **Looks** gained three new live wallpapers (Crimson eclipse, Lantern rain, Ensō moon), four themes, glass and blade buttons, glass panels and five fonts. And **admin mode** (the built-in emulator, cheats, mods, creatures, the save editor) now unlocks with one admin password, the owner's, built into the copies they publish: installing Kakusei doesn't make anyone an admin.

Since v0.16 there's **Books**: write a book in chapters, with notes for characters and places, word goals, a streak and saved versions, and save it as a Word manuscript or an e-book. A punctuation and grammar check runs on your PC as you write, in Books and in the Journal, and **Co-write** lets people on the same network write in the same chapter at the same time.

Since v0.5 Kakusei is also a toolkit for **your own Roblox game**: an admin panel (players, bans, saved data, live servers, announcements), the **Kakusei Luau library** installed straight into your Rojo project, and a Roblox lag fixer for players.

## What it does

**Scan** (read-only). Finds the problems below and gives each one a plain-English explanation and a 0–100 score.

**Fix** (one click, always undoable). Where a problem has a safe fix, its card gets a button. Kakusei explains exactly what will change and asks first:

| Fix | What it changes |
|---|---|
| Switch to max refresh rate | Sets the monitor to its highest refresh rate. Shows a 15-second "Keep this?" prompt and switches back on its own if you don't answer, in case the screen goes black |
| Turn on Game Mode | Windows Game Mode setting (current user) |
| Turn off background recording | Xbox Game Bar "Record what happened" |
| Switch to Balanced | Power plan, when it's on Power saver |
| Set Best performance | Windows power mode slider |
| Choose startup apps to turn off | Same switch as Task Manager → Startup apps, with advice per app ("Safe to turn off", "Your call", "Keep on") |
| Run Roblox on the graphics card | On laptops with two graphics chips: Windows' own per-app choice (Settings → Display → Graphics) for Roblox |
| Close background apps | Closes the apps you tick (Discord, Spotify, Steam, launchers, browsers, RGB and sync apps…), biggest RAM users first. Each one is asked to close normally first, like clicking its X, so it can save; anything still open after a few seconds is ended. Windows' own programs are never on the list. Undo opens the app again (Microsoft Store apps excepted: open those yourself) |
| Turn off mouse acceleration | Windows' "Enhance pointer precision", so the same hand movement always moves the cursor the same distance |
| Turn off animations | Window animations (Settings → Accessibility → Visual effects). Only suggested on low-end PCs |
| Turn off transparency | See-through taskbar and Start menu (Settings → Personalization → Colors). Only suggested on low-end PCs |
| Turn on Storage Sense | Windows' own automatic cleanup of temporary files and the Recycle Bin, so the drive doesn't fill up again |
| Turn off the Sticky Keys pop-ups | Only the shortcuts (Shift five times, holding right Shift, holding Num Lock) that pop up a box in the middle of a game. Sticky Keys, Filter Keys and Toggle Keys still work from Settings → Accessibility → Keyboard. Not suggested if you use any of them |
| Turn on End task | Adds **End task** to the right-click menu of apps on the taskbar (Windows 11 23H2 and later), the quickest way to close a frozen game |

Every change is logged on the **Changes** tab with the previous value, and **Undo** puts it back exactly (a closed app is opened again). After a fix, Kakusei rescans and shows the score change (e.g. "▲ +31 since your first scan (15 → 46)"). All fixes are per-user settings: none of them need admin, none touch the registry outside your own user hive, and there is no "registry cleaning". (Family controls, below, are the one feature that needs an administrator, on purpose.)

**Optimize everything.** The button under your score opens one checklist of everything Kakusei can do for this PC, grouped into background apps to close, settings, startup apps and cleanup, with how much RAM and space each frees. The safe ones are ticked (warnings, the refresh rate, startup apps marked "Safe to turn off", caches); things that are your call (closing your browser or Steam, mouse acceleration, the Recycle Bin) are offered but not ticked. Click **Optimize** and it runs them in a safe order: apps close first so their caches can be cleaned, and the refresh rate changes last with its "Keep this?" prompt. Afterwards it shows what changed, the RAM and space freed and your score before and after, and **Undo all of it** reverses the whole run. Below the checklist are the problems you have to fix yourself (with a button to the right settings page or driver site) and the hardware limits.

![Optimize everything (sample data)](docs/optimize.png)

**Why is RAM still at 3 GB after cleaning?** Cleaning up deletes files on your drive; it doesn't touch RAM. RAM holds what's running right now, and Windows itself always uses 2 to 3 GB (more on PCs with lots of RAM, because it keeps things ready in spare memory and hands it back the moment a game needs it). So 3 GB in use with nothing open is normal, and it isn't what's slowing you down. What actually helps, and what Kakusei shows:

- The RAM meter splits what's in use into **Windows** and **your apps**, so you can see how much closing apps can win back.
- **Close background apps** (above) frees what your apps use, and **startup apps** stop them coming back after a restart.
- If RAM is installed but Windows can't use it (for example "16 GB installed, 7.9 GB usable"), the scan says so and how to fix it: a "Maximum memory" setting in msconfig, built-in graphics reserving memory in the BIOS, or a memory stick that isn't seated properly.
- If Windows alone fills your RAM (common with 4 GB), that's a hardware limit: more RAM is the only fix, and it doesn't cost points.

"RAM cleaner" apps force everything out of memory, which only makes Windows load it all again, slower. Kakusei doesn't do that.

**Clean up.** Shows how much each category takes and lets you tick what to remove before anything is deleted:

- Temp files (older than a day), app crash dumps, Windows error reports, Windows' web cache (Temporary Internet Files)
- Browser caches for Chrome, Edge, Brave, Vivaldi, Opera, Opera GX and Firefox (only while that browser is closed; logins, history and passwords aren't touched)
- Discord's picture and video cache, Steam's web and image cache and the Epic Games Launcher's web cache (only while the app is closed; you stay signed in)
- Steam's unfinished downloads and temp files (unticked by default)
- Roblox's old log files and leftover downloads, including Bloxstrap and Fishstrap logs (only while Roblox is closed)
- Recycle Bin (unticked by default)
- Old installers and archives in Downloads: only suggested, you pick files one by one, and they go to the Recycle Bin, not deleted
- Windows Update leftovers: links to Windows' own Storage settings, which can do it safely with admin rights

It never touches shader caches (deleting them causes stutter while they rebuild), Prefetch or the registry. Files in use are skipped.

**Undo a cleanup for 3 days.** With **Keep them for 3 days so I can undo** ticked, cleaned files are moved (not copied) to a hidden folder on the same drive (`%LOCALAPPDATA%\Kakusei\Holding`), and **Undo** on the Changes tab puts them back where they were; a file an app has recreated since is left as it is. After 3 days Kakusei deletes them for good, and the space comes back then. **Free the space now** deletes them straight away (it asks first, since those cleanups can't be undone afterwards). When the Windows drive is nearly full (under 15 GB or 10% free) the box starts unticked, because keeping the files would take the very space you need. Emptying the Recycle Bin, and files on other drives, can't be kept, and the confirmation says so.

![Clean up screen (sample data)](docs/cleanup.png)

**What's using space.** A read-only folder-size breakdown of any drive or your user folder: drill into folders, see the largest files, and open them in Explorer to decide yourself.

**Network lag check.** Pings your router and the internet for about 5 seconds and says where lag comes from: your Wi-Fi (weak signal, 2.4 GHz, a busy router), your PC, or your internet provider. Shows ping, jitter, packet loss and DNS time with a ping chart, and the Wi-Fi band, standard and signal. Read-only.

![Network lag check (sample data)](docs/network.png)

**Where does the lag start?** A route check, like `tracert` but in about 3 seconds. It times each part of the way to a server: **your home** (the router), **your provider** (its first few hops) and **the rest of the way**, then says where the delay comes from and what a VPN would do about it:

- Lag at home or at your provider: a VPN can't help, because your traffic still crosses both to reach the VPN. Fix the Wi-Fi, restart the router, or take the numbers to your provider.
- Most of the time spent on the rest of the way: a gaming VPN *might* help, if your provider takes a long way round. It can't make the server any closer, so try one with a free trial and run the check again with it on.
- A clean route: a VPN would only add a stop.

Leave the box empty to check Cloudflare (1.1.1.1), or type a game server's name or IPv4 address. Routers answer route checks last, so a single hop can look slow while the ones after it are fast; each part is judged by the fastest time from there on, so that doesn't count as lag. Read-only: it only sends pings.

**VPN.** Shows the VPNs on this PC: Windows' own VPN connections (Settings → Network & internet → VPN) and VPN apps such as Proton VPN, NordVPN, Mullvad or WireGuard, which one is on, and whether your traffic goes through one right now. Every connection check remembers its ping, split by whether a VPN was on, so after one check with the VPN and one without, the card says which is faster for you ("The VPN adds 21 ms") and compares Roblox and packet loss too. Windows VPN connections get a **Connect** / **Disconnect** button: it uses Windows' own `rasdial` with the sign-in Windows saved (no admin needed), and each switch is logged on the Changes tab, where **Undo** switches it back. VPN apps are switched on and off in their own app.

![Route check and VPN card (sample data)](docs/route.png)

**PlayStation.** For a PS5 or PS4 controller on this PC, and for playing your PS5 on this PC. All read-only: Kakusei reads what the controller sends anyway, and never installs a driver, pairs anything or changes the controller.

- **Controllers**: every DualSense, DualSense Edge and DualShock 4 connected by USB or Bluetooth, with its battery and whether it's charging. (Over Bluetooth a controller only reports its battery once a game or Steam asks for it; the card says so.) No controller? It shows how to pair one: hold **Create** and **PS** until the light bar flashes twice, then Settings → Bluetooth & devices → Add device.
- **Test the sticks**: put the controller down and Kakusei listens to it for 3 seconds. It shows how far each stick rests from the centre ("Rests 16% to the right of the centre") and whether that's centred, slightly off (game dead zones hide it) or drifting (games move on their own: raise the dead zone in the game, or have the stick repaired), and whether a trigger reads as pressed at rest. If you touch it during the test, it asks you to test again.
- **In Kakusei's game window** (Retro games): DualSense, DualSense Edge and DualShock 4 controllers work in Kakusei's own window over USB or Bluetooth, read directly with no Steam, driver or Xbox emulation. Buttons go by position, like on a Nintendo pad: cross is B, circle is A, square is Y, triangle is X, L1/R1 are L/R, Options is Start and Create (Share on a PS4 controller) is Select; the D-pad or left stick moves.
- **Using it in PC games**: many games support the DualSense directly, and Steam Input makes it work in every Steam game. Kakusei doesn't suggest DS4Windows or its ViGEmBus driver for Xbox emulation: both are no longer maintained.
- **PS Remote Play**: checks this PC against Sony's requirements and advice: PS Remote Play installed, Windows 10 (64-bit) or 11, a 7th generation Intel Core processor or later (Sony lists no others, so other processors show as "Check"), a cable rather than Wi-Fi (2.4 GHz Wi-Fi is flagged), a steady connection (from the last connection check), the controller connected, and Sony's speeds (5 Mbps up and down at least, 15 for the best picture; Kakusei doesn't measure speed). **Open PS Remote Play** opens Sony's app, or **Get PS Remote Play** links to Sony's page. It also lists what to turn on on the PS5.

![PlayStation page (sample data)](docs/playstation.png)

**Game settings.** Pro-style settings for Fortnite and Roblox, each from a named source you can open: Epic's own guide to Fortnite's best settings for competitive play, ProSettings.net's survey of pro players' Fortnite settings, and for Roblox (which has no pro-player standard) its own Maximum Frame Rate setting matched to your screen. The page shows each setting's value now, the pro-style value, why, and the source; tick the ones you want and press **Change**.

- **Fortnite**: VSync off, motion blur off, view distance Near, textures Low, shadows off, and 3D resolution back to 100% if it's lower (Epic recommends at least 100%). Kakusei changes them in Fortnite's own settings file (`%LOCALAPPDATA%\FortniteGame\Saved\Config\WindowsClient\GameUserSettings.ini`). What the file can't safely carry is listed to set in the game: Rendering Mode Performance (most pros use it), meshes Low, Fullscreen, and NVIDIA Reflex On + Boost on NVIDIA cards.
- **Roblox**: Maximum Frame Rate set to your screen's refresh rate (the nearest of Roblox's options: 60, 120, 144, 165 or 240), in Roblox's own settings file (`GlobalBasicSettings_13.xml` in `%LOCALAPPDATA%\Roblox`). If your screen can run faster than it's set to, it tells you to raise the refresh rate first (Scan has a fix for that). Kakusei never uses frame rate unlockers or FastFlags.
- **Safe by design**: Kakusei only changes a file while its game is closed (games write their settings back when they close, which would undo the change), only settings the game already saved (it never adds new ones), keeps the file's encoding and everything else in it as it was, and leaves a read-only file alone. Each change is logged on the Changes tab with the old values; **Undo** puts them back (close the game first).

![Game settings page (sample data)](docs/game-settings.png)

**Retro games.** Play your own game files in emulators you install, and make your own Game Boy games. Kakusei never downloads games, BIOS files or emulators: it's for games you copied from cartridges and discs you own, and homebrew that its makers share.

- **Your games**: choose the folder with your game files and Kakusei lists them by system (Game Boy, Game Boy Color and Advance, NES, SNES, N64, DS, Mega Drive, Master System, Game Gear, PlayStation, PS2, PSP, GameCube and Wii), each with a **Play** button that starts it in the emulator that plays it. Reading the folder is read-only: file names and sizes, the first file name inside a `.zip`, and a few bytes of a disc image's header to tell a PS2 disc from a PSP or PS1 one (or a GameCube disc from a Wii one). Files it can't place are listed, with a tip to put them in a folder named after the system.
  - **Recently played** at the top shows the last four games you played, newest first, each with its own **Play** button (Kakusei's window when it can play the game, otherwise its emulator).
  - **Find a game** (once there are more than five) narrows the list to games with those letters in their name, with "2 of 5 games" next to each system; × clears it.
- **Emulators**: finds RetroArch, mGBA, melonDS, DuckStation, PCSX2, PPSSPP and Dolphin when they're installed or sit in your Desktop, Downloads, Documents or games folder, with **Add an emulator…** for one somewhere else (Kakusei only accepts those seven). Each missing one links to its official site. Play uses the system's own emulator first and RetroArch second, with the right core; if RetroArch lacks the core it says where to get it (Online Updater → Core Downloader). PlayStation and PS2 emulators need a BIOS copied from your own console, and the page says so.
- **Make your own games**: GB Studio, a free app for making Game Boy games without code: **Get GB Studio** (or **Open GB Studio** once it's installed), how to start, and how an exported `.gb` shows up in your games to play in mGBA. Plus links to Homebrew Hub and to free GB Studio games on itch.io, shared by the people who made them.
- **Kakusei's window**: Game Boy, Game Boy Color, Game Boy Advance, NES, SNES, Mega Drive, Master System and Game Gear games play in Kakusei's own window, with its built-in emulator (below) or the libretro cores RetroArch already downloaded (mGBA, Gambatte, SameBoy, Mesen, Nestopia, Snes9x, bsnes, Genesis Plus GX and others). Kakusei downloads no cores: if one is missing the page says how to get it in RetroArch, or **Add a core file…** picks one you have somewhere else. **Play** uses the window when it can; **In mGBA** (or RetroArch) is one click away. The window runs as its own process, so a core that crashes can't take Kakusei down.
  - Keys: arrows move, **X** = A, **Z** = B, **S** = X, **A** = Y, **Q** = L, **W** = R, **Enter** = Start, **Backspace** or right **Shift** = Select, hold **Space** to go fast (or press **Tab** to turn fast forward on and off), **P** pauses, **F5** quick save, **F8** quick load, **F7** loads the quick save before that (in case F5 was pressed at a bad moment), **F11** full screen (**Esc** leaves it), **M** mutes, **−** and **+** turn the volume down and up in steps of 10%, **F12** saves a picture of the screen, **F1** lists the keys and mouse buttons, and **Shift+F10** or the Menu key opens the menu. Xbox-style controllers work too, and so do PS4 and PS5 controllers (see PlayStation above): press a button on either and play.
  - **Right-click menu**: right-click the game for Pause, Quick save, Quick load and Load the quick save before that, Fast forward and its speed (2×, 3× or 5×), Turbo A (holding A presses it again and again, for text and menus that want A pressed many times), Window size (1× to 6× the game's own size), Full screen, Mute and Volume, the three settings below, Save a picture of the screen, Keys and mouse, and Close. The game waits while the menu is open. Each item shows its key.
  - **Play with the mouse** (in the menu, off at first): click for A, right-click for B, the wheel moves up and down (Shift and the wheel: left and right), clicking the wheel is Start, and the side buttons are B and Select. **Ctrl** and right-click opens the menu then. Handy for games played mostly with A, B and the D-pad, like going through menus and bags in a Pokémon game.
  - **On-screen buttons** (in the menu, off at first): a bar under the game with ☰ (the menu), L, the D-pad, SELECT, START, B, A and R. Click a button, or hold it down; slide along the bar and the button under the pointer is the one held. The window grows by the bar's height, so the game stays the same size.
  - **Pause when the window isn't in front** (in the menu, on at first): the game waits while you're in another window, and keys, controllers and the mouse only play the game while its window is in front, so typing in a chat or pressing a controller for another game doesn't play this one. Turn it off and the game keeps running in the background (its controls still only work when it's in front). The click that brings the window to the front isn't a press in the game.
  - **F12** saves a picture of the game's screen (without the window's border or bar, made 3 times bigger so it stays sharp) to `Pictures\Kakusei`, named after the game (`Pokemon Emerald 1.png`, then 2 and so on), and says where in the title bar (in the corner in full screen).
  - Fixes for things people complain about in emulators: a game that's already open in Kakusei's window doesn't open a second time (two windows on one save overwrite each other), it says to find it on the taskbar instead; a game open in another emulator (mGBA, RetroArch or any other program started with that game file, as **Play** and double-clicking a game do) doesn't open in Kakusei's window until it's closed there, since both would write the same save; while you play with a controller Windows is told someone's playing, so the screen doesn't turn off mid-game; in full screen the pointer hides after 2 seconds without moving, and the corner shows a note for things like the volume, mute, pause and fast forward, which the title bar shows outside full screen; and **Update now** waits while a game is open (updating closes the game window, and anything since your last in-game save would be lost): close the game and press it again, or, if the game's still open, **Update anyway**.
  - The window opens where you last left it (on a screen that's still there; otherwise centred), at the size you last used for that screen size (a Game Boy game and a GBA game each keep their own), in full screen if you left it in full screen, and at the volume you set (muted stays muted, and the title bar says so).
  - Saves go next to the game as `<game>.sav`, the file mGBA uses, so a game moves between the two. Quick saves stay in Kakusei's data folder, with the one before the last kept for **F7**. RetroArch keeps its own `.srm` saves in its saves folder; import one into Kakusei (below) to carry it over.
- **Built-in emulator**: Kakusei.exe has mGBA's libretro core built in (mGBA 0.10.5, open source under the Mozilla Public License 2.0, built unchanged from mGBA's official source by `scripts/build-mgba-core.sh`), so Game Boy, Game Boy Color and Game Boy Advance games play in Kakusei's window with no RetroArch and no BIOS file. It's **off until an admin turns it on**: **Turn on…** on the Retro games page asks for the admin password (admin mode, below) and for the admin to confirm the games played are their own (copied from their cartridges) or free homebrew. Turning it on is logged on the Changes tab, and **Undo** turns it off again; **Turn off…** needs the password too. Kakusei still downloads no games. A core you add with **Add a core file…** (your own build of mGBA, changed or not) is used before the built-in one. Its license and source are in the Legal window and `THIRD-PARTY-NOTICES.md`.
- **Save backups**: Kakusei keeps copies of every game's save, so a crash, a bad save or a mistake doesn't cost progress: before a game starts, every 15 minutes while it plays in Kakusei's window, when it closes, before **Play** opens another emulator (which writes the same save), before the Pokémon save editor or an import changes it, and when you press **Back up now** (one game) or **Back up all saves** (every game in the folder). A copy is skipped when it's the same as the newest one, and the newest 30 copies of each save are kept (a patched game's save has its own). **Keep** on a copy keeps it for good: it's never deleted to make room, however many newer ones there are, and it can have a name (up to 60 letters, like "Before the Elite Four") shown instead of its time. Up to 50 copies of a save can be kept; **Don't keep** puts one back with the others, where it goes once there are 30 newer ones. **Saves** next to a game lists them, newest first, with why each was kept and which one matches the save now. **Put back** puts a copy back as the save (close the game first): it needs no password, keeps the save it replaces as a backup too, and is logged on the Changes tab, where **Undo** puts the replaced save back, until the game saves again. **Export…** saves a copy wherever you pick. Only the save files are copied: quick saves stay as they are.
- **Cheats** (Kakusei's window only): GameShark, Action Replay and CodeBreaker codes for Game Boy and GBA games, Game Genie codes for Game Boy, NES, SNES and Sega games, and Pro Action Replay codes for SNES and Sega games. Each game's list (a name, the code, and an on/off switch) is locked with the admin password (admin mode, below): seeing, adding, changing and turning cheats on all check it in Kakusei itself, not just on the page. Codes are checked when you save and cleaned up, a bad one is refused with what's wrong. Cheats are Kakusei's own setting (in its data folder): they never touch the game file or its save, and Kakusei writes no cheat file for mGBA, which keeps its own outside the lock.
- **Pokémon saves**: for the Pokémon games you own (Red, Blue and Yellow in English; Ruby, Sapphire, Emerald, FireRed and LeafGreen in English, French, German, Italian or Spanish; unzipped, in your games folder), **Party** shows the party in the game's save: species, nickname, level, moves and PP, stats, IVs and EVs (DVs and stat experience in Red/Blue/Yellow), and in the Game Boy Advance games nature, held item, gender and shiny. Reading needs no password. With the admin password you can:
  - **Edit** a Pokémon: species, nickname, level, moves, IVs and EVs, and in the GBA games its held item, nature, Poké Ball (any of the 12 the game has) and shiny. Kakusei works out its experience, stats and PP the way the game does and heals it, keeps its gender when the nature or shininess changes, and keeps the save's checksums right so the game loads it.
  - **Add a Pokémon** to a party with room: at any level, knowing the moves it would know at that level unless you pick them, with you as its trainer.
  - **Import a save…** (a `.sav` or `.srm` from another emulator or a backup, checked first: it must be a save of the same game) and **Export a copy…** to keep one.
  - Eggs, and Pokémon Kakusei can't read, are left alone. Kakusei refuses to change a save while the game is open in its window or in mGBA (either would save over the change).
  - Every change keeps a copy of the save from before it (in Kakusei's data folder), is logged on the Changes tab, and **Undo** puts the save back, until the save changes again (the game saved, or a newer change): then undo refuses rather than throw away newer progress. Undo the newer changes first.
- **Mods** (Kakusei's window only): patch files you have, in IPS, UPS or BPS format (a translation, a bug fix, new sprites, or a ROM hack with new Pokémon or Poké Balls), added to a game with the admin password. Kakusei puts them on in memory each time the game opens in its window, top to bottom, and never changes the game file. **Add a patch file…** checks the patch against the game first (UPS and BPS files say which game they're for, so a patch for another version is refused; IPS files don't, so Kakusei only checks that it fits), then keeps its own copy, so you can move or delete yours. Turn patches on or off, change their order (patches that don't work together in that order are refused with which one fails) or **Remove** them: up to 10 a game. A patched game saves to its own file next to the game, named after its patches (`Pokemon Emerald [My hack].sav`), so the save of the game without patches stays as it is; the Pokémon save editor changes that one. Cores that only open games from their file can't play patched games. Kakusei bundles and downloads no patches and doesn't link to any: use ones you made or were given.
- **Creatures** (Kakusei's window, Pokémon Emerald, FireRed and LeafGreen in English or a European language): make your own creatures from your own pictures, with the admin password. Each one takes the place of a Pokémon you pick while it's on, with its own name (up to 10 letters), one or two types, six base stats, one or two abilities, up to 20 moves it learns by level, and a 64×64 front picture (PNG, up to 15 colors plus a see-through background; without one, the top-left color is taken as the background) and an optional back picture (otherwise the front, flipped). **Start from** fills in the base stats and moves of the Pokémon it takes the place of, to change from there. Kakusei makes its shiny colors, party icon and position in battle from your picture, and checks each creature against the game before keeping it. It keeps the Pokémon's growth rate, gender ratio, evolutions, cry and Pokédex entry, and the Party editor still shows the Pokémon's own name. Creatures go on in memory after any mods each time the game opens in Kakusei's window (the game file never changes), up to 20 a game, two can't take the same Pokémon's place, and quick saves are kept apart for each set of creatures. Saves keep only the species number, so turning a creature off, or **Remove**, brings the Pokémon back. Kakusei ships no Pokémon pictures: draw your own, or use art you have permission to use.

![Creature maker (sample data: Pyrokit, an original fire fox Kakusei draws itself)](docs/creatures.png)

- **Only in Kakusei's window** (a Family controls rule, off until you turn it on): games Kakusei's window plays don't open in other emulators from the Retro games page, so only the cheats, mods and creatures you added are used, and the **In mGBA** button goes away. It lives with the other Family rules in `Program Files\Kakusei Family`, so changing it needs the family password and Windows administrator approval. An emulator opened on its own still has its own cheat menu: Kakusei doesn't change other apps. To undo it, turn the rule off on the Family page.
- **What changes on your PC**: Kakusei remembers which folder you chose, which emulators and core files you added, and when the built-in emulator was turned on (`builtinOnSince`), in its own `retro.json`, and keeps cheats, creatures (`retro-creatures.json`, pictures included) and copies of the patches you add in its data folder. Once it's on, the built-in core is unpacked to `player\builtin\mgba_libretro.dll` there. Save backups go in its `saves` folder (a folder per save with an `index.json` that also holds which copies are kept and their names; delete it to drop them all). `retro.json` also remembers when each game was last played (`played`, the newest 50) for Recently played, and `player\window.json` remembers the window's place, sizes, full screen and volume, and the menu's settings (`mousePlay`, `buttonsBar`, `pauseInBackground`, `turboA`, `fastSpeed`); delete it to start from the defaults. While a game is open, a small file in `player\open` names it (so it isn't opened twice), and goes when the window closes. Pictures from **F12** go in `Pictures\Kakusei`. **Forget it** forgets the folder; your files stay where they are. Only the Pokémon save editor, **Put back** and Kakusei's window (when the game saves) write to your saves.

![Retro games page (sample data)](docs/retro.png)

![Save backups for a game (sample data)](docs/save-backups.png)

![Pokémon party in the save editor (sample data)](docs/pokemon.png)

**iPhone.** Plug an iPhone into the PC, tap **Trust** on the phone, and Kakusei reads its storage, battery health and charge cycles, biggest apps (and how much data each keeps), crash reports from the last 30 days, and optionally how much space photos and videos use. It's read-only: nothing on the phone is changed, deleted or uploaded, and it only works with a phone that's unlocked and has trusted this PC. Turn on **Wi-Fi sync** to scan it over your home Wi-Fi without the cable. Away from home, an Apple Shortcut you build from the steps in the app saves a tiny check-in (battery, charging, Wi-Fi) to your own iCloud Drive, and Kakusei shows it. Needs Apple's free **Apple Devices** app (or iTunes) for the USB driver; Kakusei links to it if it's missing.

![iPhone check-up (sample data)](docs/iphone.png)

**Family controls.** For parents, on the PC a child uses. Protected by a family password you choose on that PC, and every change also needs Windows administrator approval:

- Block websites (type them or pick groups like social media or video), in Chrome, Edge, Brave and Firefox and optionally in every other app through the Windows hosts file
- Turn off private browsing (Incognito, InPrivate, guest windows) and stop history from being deleted
- SafeSearch on Google and Bing, YouTube Restricted Mode (moderate or strict)
- Stop websites from using location, notifications, camera and microphone, or pop-ups; turn off browser extensions
- Keep retro games in Kakusei's window, so only the cheats and mods you add are used (Kakusei's own rule: nothing outside Kakusei changes)
- A history viewer behind the password, with "Block site" next to each visit

It works through the browsers' official policy settings, so it's visible on purpose: browsers say they're "managed by your organization" and Kakusei shows a banner. Turning it off puts every setting back exactly as it was, including an organization's own policies. It warns when the child's Windows account is an administrator (which could undo the rules) and lists browsers it can't manage. For screen time across devices it links to Microsoft Family Safety, and for iPhones it walks you through Screen Time, since Apple doesn't let other apps control an iPhone.

The family password is this PC's own, chosen by the parent: it changes the rules, shows the history and turns Family controls off, and nothing else. If it's forgotten, **Forgot the family password?** lets a Windows administrator set a new one (the rules stay as they are). It isn't the admin password below, and neither one opens the other.

**Admin mode: one admin password, the owner's.** Since v0.15, Kakusei's admin features (the built-in emulator, cheats, mods, creatures and the save editor) unlock with a single admin password chosen by Kakusei's owner, the person who publishes it, and built into every copy they publish. An admin is the owner and the people they give the password to. Installing Kakusei doesn't make anyone an admin, and nobody can set, reset or change the password on their PC: if you don't know it, ask the owner. Unlocking once (on the Admin page's **Admin mode** tab, or wherever Kakusei asks) unlocks all of them, and the sidebar shows **Admin unlocked** with a **Lock** button. It locks again on its own after 10 minutes without a click or a key press in Kakusei, when Kakusei closes, or with **Lock**. Five wrong tries in a row and it waits a minute.

- **Setting or changing it (the owner):** Admin page → **Admin mode** → **Make an owner code…**, type the new password twice (at least 10 characters; a few random words are best), and copy the code. On GitHub, put it in the repository's `KAKUSEI_OWNER_HASH` secret (Settings → Secrets and variables → Actions). The next release has it built in, and copies get it when they update; until then they keep the one they have. To take admin away from someone, make a new code with a new password. A release published without the secret has admin mode off for everyone (nobody can unlock it, the owner included) until a later release has the code; a secret that isn't a whole owner code stops the release.
- **What the code is:** an Argon2id hash of the password (64 MB, 3 passes), not the password. Kakusei keeps neither, and it's never logged or sent anywhere.
- **What it can't promise:** Kakusei is open source, so someone who builds it themselves can leave the lock out of their own copy; the lock covers the copies the owner publishes. The code is inside Kakusei.exe, so anyone could try guessing passwords against it on their own computer: that's why the password should be long. A copy built without a code (from the source, without the secret) has admin mode off.
- **What it doesn't cover:** Family controls (their own family password, above), the Journal (its own password), and everything else in Kakusei, which needs no password. Settings made before v0.15 stay as they were: cheats, mods and creatures that are on stay on, and a built-in emulator that's on stays on; changing them needs the owner's password.

How it stays safe: the password is stored only as an Argon2id hash. The rules file sits in `Program Files\Kakusei Family`, which only administrators can change. Changes run through Windows PowerShell after an administrator approves the prompt, and only touch the four browsers' policy keys and the hosts file. The real lock is the child having a standard Windows account. On a shared administrator account, anyone could undo the rules.

![Family controls history (sample data)](docs/family.png)

**Ask Kakusei.** A built-in assistant powered by Claude, an AI made by Anthropic. Ask in your own words ("Why is my PC lagging in games?", "Has my PC crashed this week?", "Is my PC secure?", "How are my devices doing?") and it runs Kakusei's own checks to answer: a scan, the network check, the route check, your VPNs, your PlayStation controller and PS Remote Play, your Fortnite and Roblox settings, your retro games and emulators, storage, crashes and errors, installed apps, the security check, your devices, the change history, your music and Spotify playlists (names and counts, never where your files are), Kakusei's look, and whether your journal is set up and locked (never what's in it). Every finding has an **Ask about this** link, and the Admin and Devices pages have Ask buttons too.

**Explain something in plain English**: paste code, a script, a command someone sent you or an error message, and it says what it does, step by step, and whether it's safe to run.

It can only read. It can't change settings, delete files or run commands, so the one-click fixes stay on their buttons. **Quick / Balanced / Thorough** sets how hard it thinks, and "How Kakusei worked it out" shows its reasoning.

What it needs and costs: your own Anthropic API key (create one at console.anthropic.com → API keys). You pay Anthropic directly, usually a few cents a question, and each answer shows roughly what it cost. Kakusei checks the key with Anthropic, then saves it encrypted with Windows DPAPI so only your Windows account can read it (setting `ANTHROPIC_API_KEY` works too). Nothing is sent until you ask. When you do, your question and the results of the checks it runs go to Anthropic. If the first model declines to answer, another Claude model can finish it, and the answer says so.

![Ask Kakusei explaining a PowerShell command (sample data)](docs/ask.png)

**Admin.** What an IT person checks first, on one page, all read-only:

- **Security check**: Microsoft Defender (real-time protection, tamper protection, how old its virus definitions are) or your other antivirus, the firewall for each network type, UAC, how long since Windows last updated, the accounts on the PC and which are administrators, and the programs other devices can connect to (open ports, named in plain English, e.g. "Remote Desktop" or "Windows file and printer sharing", and whether any network or only this one can reach them)
- **Crashes & errors**: blue screens, unexpected shutdowns, app crashes and freezes, graphics driver resets and disk errors from the Windows event logs, grouped, counted and explained, for the last day, week or month. Harmless noise Windows logs all the time is labelled as such
- **Installed apps**: everything in Apps & features, searchable and sortable by size or install date
- **PC facts**: Windows version and build, maker and model, BIOS, uptime, when Windows was installed, and whether you're signed in as an administrator

Each part links to the Windows settings page that fixes it.

![Admin security check (sample data)](docs/admin.png)

**My devices.** Keep an eye on all your PCs from any of them: online or not, battery, storage, memory, network, health score, top problem and, if that PC allows it, its location, with alerts like "Battery at 12% and not charging", "Low on disk space" or "Hasn't checked in for 3 days".

- There's no Kakusei account or server. Each PC writes a small check-in file to a folder you already sync between them (OneDrive, iCloud Drive, Dropbox or Google Drive) every 15 minutes to 3 hours, through a scheduled task, so it works while Kakusei is closed.
- Your **device key** (`KKS-XXXX-…`) protects it. Check-ins are encrypted with it (ChaCha20-Poly1305), and only devices with the key can read them or join. Kakusei makes the key on the first PC, and you type it on the others. Files from anyone without the key are ignored, and changing the key locks old devices out.
- **Location, with permission.** Each PC decides for itself whether to share where it is (**Share this PC's location**, off by default, set on that PC). When it does, every device with the key sees its last location with how accurate it is (usually within tens of meters, from nearby Wi-Fi) and an **Open map** button (OpenStreetMap). It uses Windows' own location service, so Windows must allow desktop apps to use location; it may ask the first time, and shows its location icon in the taskbar when it's used. If Windows can't tell right now, the last known spot is shown with its time. If Windows location is turned off, nothing is shared and the old spot is forgotten.
- **Every device shows what the others allow**: a "Shares" row on each device (health and storage, network, location, public IP), so you can see which permissions each one gave. The public IP address (also for finding a lost laptop) is only sent if you turn it on for that PC.
- Tracking is visible on purpose. Each tracked PC says so on its Devices page (including "sharing its location"), the task shows in Task Scheduler as "Kakusei device check-in", and **Stop tracking this PC** removes it. Devices only report: nothing can be done to a device remotely.
- Ask Kakusei can tell you how your devices are doing, but exact locations and public IPs are never sent to it: they stay on the Devices page.
- iPhones show up through the iPhone page's Shortcut check-ins.

![My devices (sample data)](docs/devices.png)

**Roblox: your game.** Link your game on the **Roblox** page (paste its link), add an Open Cloud API key, and run it from your PC:

- **Game**: players online, visits and favorites, and every live server's player count, server FPS, average ping, average player FPS, uptime and version, with servers still on an old version marked. **Tell every server** shows a banner in all live servers, and **Restart outdated servers** moves everyone onto your newest version
- **Players & bans**: find anyone by name or ID; ban (1 hour to forever, with the reason they see, a private note for you, and optionally their alt accounts), unban and kick. Bans are Roblox's own, so they hold in every server, and the list includes bans made in game
- **Player data**: browse your data stores, open any player's save as JSON, edit it and save. It warns if that player is in a live server right now (their server would overwrite your edit) and offers to kick them first; saving fails safely if the game saved in between
- Bans, unbans and data edits are logged on **Changes** and can be undone. Announcements, kicks and restarts can't be, so they ask first
- **Unlink this game** (bottom of the Game tab) makes Kakusei forget the game; nothing changes in the game itself. The **API key** tab shows what the key may do, **Check again** asks Roblox afresh, and **Remove key** deletes it from this PC

Setting up the API key (once): on create.roblox.com open **Creator Dashboard → Open Cloud → API Keys** (switch to the group first for a group game) and **Create API Key**. Under **Access Permissions** add your game to each of: **User Restrictions** (read, write), **Data Stores** (list stores, list/read/update entries), **Memory Store** (sorted map read), **Messaging Service** (publish) and, optionally, **Universe** (write, for restarts). Under **Accepted IP Addresses** add `0.0.0.0/0` or your own IP, then generate the key and paste it into Kakusei. Kakusei checks it with Roblox first, shows what it's allowed to do, saves it encrypted with Windows DPAPI and only ever sends it to apis.roblox.com.

![Roblox game admin (sample data)](docs/roblox.png)

**Roblox: the Kakusei Luau library.** Choose your Rojo project folder (the one with `default.project.json`, picked or pasted as a path) and **Install library**. Kakusei puts its files in a `Kakusei` folder inside your server scripts and player scripts folders, as Rojo maps them, and never touches your own files: it refuses to install over a file it didn't write. Sync with Rojo (`rojo serve` or `rojo build`) and publish to put it live. All files are `--!strict` Luau, and the **Luau library** tab shows each one's code with a Copy button.

- **Admin commands in chat** for the owner (or the admins and group ranks in `Config.luau`): `;kick name`, `;ban name 3 reason` (days), `;ban name perm`, `;unban name`, `;announce text`, `;to name`, `;bring name`, `;respawn name`, `;stats`, `;help`. Admin rights are decided on the server only
- **SafeData** for your own code: player data with session locking (a player can't be loaded by two servers at once, which is how items get duplicated), retries, autosave, saving on leave and shutdown, schema versions with migrations, and a kick instead of an empty profile when Roblox can't load their data
- **RemoteGuard** for your own remotes: checks every argument's type and range on the server (including NaN and infinity) and rate-limits each player
- **Live link to the app**: announcements and kicks from the Kakusei app (MessagingService), and each server's stats for the Game tab (MemoryStore)
- **Smooth mode for lagging players**: when a player's frame rate stays low, it offers to turn off shadows, post effects and particles for them
- `Config.luau` is yours: Kakusei writes it once and never replaces it. **Update library** replaces only Kakusei's own files and backs up any you edited first; **Remove** backs up and deletes them. Installs and updates can be undone from Changes (undoing an update puts the previous version back)

To try saving data in Studio, turn on **Game Settings → Security → Enable Studio Access to API Services**. The library's behaviour is tested in a real Luau VM (`crates/kakusei-core/roblox-lib/tests/spec.luau`) on every push.

**Roblox: lag fixer for players.** The scan checks Roblox on this PC: its frame-rate cap against your monitor, a high graphics quality on built-in graphics, laptops that run Roblox on the weaker graphics chip (one-click fix, undoable), several Roblox windows open at once, and big log folders. The network check also tests whether Roblox answers. The **Roblox on this PC** tab gathers all of it.

Ask Kakusei knows about your game too ("Why is my Roblox game lagging?") and can read the library's code to explain how to use it, or write Luau for you. It never sees your API key, your local folders or the private notes on bans.

**Report files.** Save any scan (PC, iPhone or network) as a small `.kakusei` file in Documents\Kakusei Reports, to keep, compare later or send to someone helping you.

**Copy report for Claude.** The button at the top of a scan copies the whole scan as a Markdown report written for Claude (or any AI chat): the score, every finding with its id, what Kakusei saw and how to fix it, this PC's hardware, the busiest apps, startup apps, the settings Kakusei checks, the last network checks and the recent changes. Paste it into Claude to ask what to fix first, or to work on Kakusei itself. User names in folder paths, e-mail addresses and network addresses are left out.

**Send to the developer.** Sends the same report to Kakusei's developer as an issue on this GitHub repository, so the next version fixes what actually goes wrong on people's PCs. The window shows exactly what will be sent, warns that the issue is **public**, then copies the report and opens the repository's diagnostics form with the title filled in; you paste the report into its **Report** box, add what happened if you like, and submit it. It needs a free GitHub account, and nothing is sent until you submit the form. On top of the report, the issue carries a small block of numbers and finding ids (no free text) that the weekly summary reads. The browser preview doesn't open GitHub, because its report is sample data.

**Weekly diagnostics summary** (for the developer). Every Monday a GitHub Action (`.github/workflows/diagnostics-weekly.yml`) reads the week's diagnostics issues and posts one summary issue, labelled `diagnostics-weekly`, written for Claude to read and work from: how many reports from how many people, versions and Windows versions, scores, the commonest problems and how often each shows up, problems Kakusei has no button for yet, reports where Kakusei couldn't read something, the PCs (RAM, hard disks, laptops, ping), and what people wrote, quoted as they wrote it. Weeks without reports post nothing. Run it by hand from Actions → Weekly diagnostics → Run workflow (it can look further back than a week), or locally with `GH_TOKEN=... REPO=owner/name DRY_RUN=1 node scripts/weekly-diagnostics.mjs`. Reports are public issues anyone can open, so the summary treats them as untrusted: it checks each block's shape, and shows free text so it can't mention people, link or format. (GitHub pauses scheduled workflows in a repository with no activity for 60 days; re-enable it on the Actions tab.)

![Send to the developer (sample data)](docs/diagnostics.png)

**Looks.** Make Kakusei yours on the **Looks** page (under *Make it yours* in the sidebar). Since v0.18 Kakusei's own look is **Crimson**: black and red, blade buttons, the Mincho font and the Crimson eclipse wallpaper. Pick one of fourteen themes (Crimson; the Japanese-style **Shrine**, **Higanbana**, **Momiji** and **Red sun**, new in v0.18; Aurora, the look from before v0.18; Neon, Sakura, Awakening, Midnight, Terminal, Lantern, Ensō, Hologram), each with its own colours, corners, buttons, font and live wallpaper, then change any part: the two accent colours (a swatch or any colour), corners (Round, Cut or Sharp), **Buttons** (Solid, Glass, Neon outline, or Blade with slanted ends and capitals), **Glass panels** (see-through panels with lit corners, like a game's status window), **Font** and Compact, which fits more on a small screen. Fonts: Kakusei (Windows' own Segoe UI), Tech, Classic, Rounded, Mono, and new in v0.18 **Mincho** (Shippori Mincho headings over Zen Kaku Gothic text; Japanese characters use Windows' Yu Mincho and Yu Gothic) and three made for reading and studying: **Study** (Lexend, with wider letters that are easier on tired eyes), **Clear** (Atkinson Hyperlegible, where I, l and 1 never look alike) and **Book** (Literata, a serif made for long reading). **Reading text** picks a font just for long reading, the Journal, the Life story and Ask's answers, so the rest of the app can keep its own; Books has the reading fonts in its own editor settings (**Aa**). Every font comes with Kakusei, under the SIL Open Font License, so nothing is downloaded. The wallpaper can be **None**, **Live** (thirteen animated scenes Kakusei draws itself: Aurora, Neon grid, Sakura petals, Awakening aura, Starfield, Code rain; Crimson eclipse, a black sun over a city on the water between banks of lit clouds; Lantern rain, a lane of paper lanterns in the rain; Ensō moon, a red moon in a brush circle with a blossoming tree; and new in v0.18 **Torii in the mist**, a vermilion gate standing in still water under the moon with mist drifting past; **Spider lilies**, a field of red higanbana swaying under a thin moon; **Maple fall**, leaves falling past a pagoda at sunset; and **Red sun, wave scales**, a red sun over rolling seigaiha waves like an old woodblock print) or **Your picture or video** (PNG, JPG, WebP, GIF or BMP up to 25 MB, MP4 or WebM up to 400 MB). Kakusei keeps its own copy of a picture or video, so moving or deleting yours doesn't matter, and keeps the last 6 under Recent. **Darker**, **Blur** and **Solid panels** keep text readable over a busy picture. Live wallpapers and videos run at up to 30 frames a second while Kakusei is in front, 10 behind other windows, and stand still when Kakusei is minimized, when Windows' animation effects are off, and (each can be turned off) while a game is open in Kakusei's window and on battery. **Share this look…** saves a `.kakusei-look` file to send to a friend, with your wallpaper if it's a picture up to 8 MB (a video stays on your PC); **Import a look…** lets you try one, with **Go back** right there. Everything in a look file is checked before it's used. *What it changes:* only Kakusei's own setting, `looks\look.json` and the copies next to it in Kakusei's data folder; nothing in Windows, so it isn't in Changes. *Undo:* **Reset** puts Kakusei's own look back, with **Undo** right after.

![Looks page (sample data)](docs/looks.png)

**Music.** Play your own music while you use Kakusei or play a game in its window. On the **Music** page, **Add a music folder…** and Kakusei finds the songs in it and the folders inside it (MP3, M4A, AAC, FLAC, WAV, OGG and Opus, up to 20,000 songs) and reads their titles, artists and albums. Make playlists (**New**, or **+** on any song), put songs in order, **Save as .m3u8…** to open a playlist in other music players, and **Import a playlist (.m3u8)…** from one. The player bar at the bottom stays on every page: play, pause, next, previous, shuffle, repeat, seek and volume, and your keyboard's media keys work too. While a game is open in Kakusei's window, right-click it for **Music**: play/pause, next and previous without leaving the game. *What it changes:* nothing on your PC. Kakusei only reads your songs; it never changes, moves or deletes them, and downloads nothing. The list of songs and your playlists are kept in `music\library.json` in Kakusei's data folder. *Undo:* the × next to a folder stops using it (its songs stay on your PC), and **Delete** on a playlist removes only the playlist.

![Music page (sample data)](docs/music.png)

**Spotify.** The **Spotify** tab on the Music page shows your Spotify playlists and plays them on Spotify. Spotify only lets apps like Kakusei in through a free "app" you make on Spotify for Developers, so the tab walks you through it once (about two minutes): sign in at Spotify for Developers, **Create app**, add the Redirect URI `http://127.0.0.1:43821/callback` (there's a Copy button), tick **Web API**, and paste the app's **Client ID** into Kakusei (Kakusei never needs the Client secret). Then **Connect Spotify** opens Spotify's own sign-in page in your browser; your Spotify password never goes to Kakusei. Once connected: your playlists with their covers and songs, **Find songs**, add songs to your playlists or a new one (made private), take songs out (it asks first, because Kakusei can't undo that on Spotify), **Open in Spotify**, and play, pause, next and previous from Kakusei. Spotify plays the music, in the Spotify app on this PC or another device, and Kakusei downloads none of it. Playing from Kakusei needs Spotify Premium and Spotify open somewhere; without Premium, use **Open in Spotify**. Apps made this way are for you and a few people you add, and Spotify may ask for Premium to make one; if it says you aren't allowed, add your Spotify account under **User Management** in the app's settings. *What it changes:* only the playlists you change, on your Spotify account. The Client ID and your Spotify name are kept in `spotify\config.json`, and Spotify's sign-in key is encrypted with Windows (DPAPI). *Undo:* **Disconnect** deletes the sign-in key from this PC; to take the app's access away on Spotify's side too, remove it under Manage apps in your Spotify account. Downloading music from Spotify or YouTube isn't allowed by their terms, so Kakusei doesn't.

![Spotify on the Music page (sample data)](docs/spotify.png)

**Journal.** A private place to write, under *Make it yours* in the sidebar. Three kinds of entry: **Journal** (one for each day, with how the day felt from 1 to 5), **Note** (anything you want to keep) and **Dump** (empty your head into the box at the top and press Ctrl+Enter; no title needed). Everything saves itself as you type. Search everything, or type `#school` to see one tag; pin entries to the top; **Save as text…** saves one entry as a Markdown file. **Memories** shows your writing streak, a calendar of the last 12 weeks, your moods over the last 30 days, and what you wrote a week, a month and a year ago today.

How it's protected:

- **Its own password.** The first time, you choose a journal password (at least 8 characters; a meter says how strong it is) and get a **recovery key**, eight groups of four letters and numbers, shown once to write down or save. Either one opens the journal; nothing else does. The admin password doesn't, Ask Kakusei can't, and there's no back door, so if you lose both, what you wrote can't be got back.
- **Encrypted on your PC.** The journal is one file, `journal\journal.kj` in Kakusei's data folder, sealed with ChaCha20-Poly1305 under a random key. That key is locked twice: once with a key made from your password and once with one made from the recovery key, both by Argon2id (64 MB of memory and three passes per try, so every guess is slow). Copying the file gets someone nothing they can read.
- **Guessing is slowed down.** After 3 wrong passwords in a row each try has to wait longer (5 seconds, 15, 30, a minute, 2 minutes, then 5 minutes), and the wait carries on when Kakusei is closed and opened again. The next time you open the journal it tells you how many wrong passwords were tried, and **When it was opened** under Protection lists the last 200 events: each time it was opened (and with what), wrong passwords, a new password or recovery key, and backups saved or opened.
- **Changes are caught.** Each save keeps the copy before it (`journal.last-good.kj`). If the file has been edited or damaged outside Kakusei it fails its check, and Kakusei opens the last good copy and says so.
- **It locks itself** after a few minutes without typing or clicking (5 to start with; 1 minute to an hour, or only when you lock it), when Kakusei is minimized, when the PC sleeps, and with **Lock** or Ctrl+L. Locking wipes the key and your writing from Kakusei's memory.
- **Hidden from screen capture.** While the journal page is showing, screenshots, recordings and screen sharing show Kakusei's window blank (Windows 10 version 2004 or later). Turn it off under Protection to take a screenshot yourself.
- **Never sent anywhere.** It isn't in reports, diagnostics or Copy report for Claude, and Ask Kakusei only learns whether there's a journal and whether it's open.
- **Backups.** An encrypted backup the first time you open it each day (the last 7 are kept), and **Save an encrypted copy…** for a backup you keep yourself, on a USB stick say. **Open a backup…** brings entries back from either, with its password or recovery key: missing entries are added and the newer copy of each entry wins, so nothing you've written since is lost. Deleted entries wait in **Trash** for 30 days. Changing the password or making a new recovery key relocks the automatic backups too, so the old ones stop working; copies you saved yourself keep the password they were saved with.

What it can't promise, and the page says so: malware already running on your PC (a keylogger, say) can see what you type while the journal is open; a short or common password can still be guessed by someone who copies the file; and a text file you save from an entry isn't encrypted. *What it changes:* nothing on your PC outside the `journal` folder, so it isn't in Changes. *Undo:* **Restore** in Trash for 30 days, and **Open a backup…** for anything older. To delete it all, **Erase the journal** under Protection (or **Start over…** on the lock screen if you can't get in) sends the journal and its backups to the Recycle Bin, after you type ERASE.

![Journal page (sample data)](docs/journal.png)

**Dojo.** Typing games and short training games, under *Train and play* in the sidebar. A few minutes a day; nothing here changes your PC.

- **Typing.** Pick what to type: five packs of teachings from old books of strategy and conduct, all long out of copyright and told in Kakusei's own words (*The Five Rings* after Miyamoto Musashi, *The Art of War* after Sun Tzu, *Meditations* after Marcus Aurelius, *The Handbook* after Epictetus, and *The Samurai Virtues* of bushido), or **Your own texts**: paste in notes, rules or anything you want to remember (up to 50 texts of 20,000 characters; curly quotes and long dashes become plain ones so everything can be typed, and long texts are typed a part at a time, picking up where you got to). Then **Passage** (type one teaching word for word, with words a minute and accuracy; Backspace fixes a mistake but it still counts against accuracy), **60-second sprint** (as many words as you can in a minute) or **Falling words** (type each word before it lands; three misses and it's over; they fall faster as you go). Pasting into the typing box is off, so a score is your own typing.
- **Training.** One game for each skill: **Pattern memory** (squares light up for a moment; pick the same ones, one more each round), **Number hunt** (find 1 to 25 in a scrambled table, for focus), **Colour clash** (name the colour of the ink, not the word, for 30 seconds, for self-control), **Quick draw** (strike the moment the pad lights up, five rounds; too soon doesn't count), **Quick maths** (sums, times tables and number patterns for 60 seconds) and **Spot the tactic** (ten short scenes: name the pressure or manipulation tactic, like gaslighting, false urgency or a guilt trip, then see a calm way to answer it; it's for protecting yourself, not for using them on anyone). They're practice, not an IQ or medical test.
- **Status.** A status window with your level and title (Beginner to Sage), XP to the next level, seven skills (Typing, Memory, Focus, Control, Speed, Logic, Awareness) with their own levels, your streak (days in a row with any training) and days trained. Every finished game earns XP for its skill; stopping a game early keeps nothing, and so does leaving the page mid-game. **Today's training** picks three games a day, one typing game and two others, with +50 XP for doing all three. **Recent** lists your last games.

Ask Kakusei can see your levels, best scores and streak to suggest what to practise, never your own texts. Robert Greene's books and Carl Jung's writing are still under copyright, so Kakusei doesn't include them; paste your own notes on them into Your own texts instead. *What it changes:* nothing on your PC: your progress is kept in `dojo\progress.json` and your texts, as plain text, in `dojo\texts.json` in Kakusei's data folder (for private notes, use the Journal). *Undo:* **Delete** on a text removes it (it asks first, because it can't be undone), and **Start over…** on the Status tab puts every level back to 1 and clears best scores, streak and days trained, after asking; your texts stay.

![Dojo status window (sample data)](docs/dojo.png)

**Life.** Kakusei Life, under *Train and play* in the sidebar, is a life game: start a life in one of ten worlds, live it a year at a time, and see where it goes. Every world, name, power and rule in it is Kakusei's own, written in the spirit of the battle stories and life simulators people love, not taken from any of them.

- **Ten worlds, each with 1000 years.** The Hidden Valleys (shadow-warriors and their Vein), the Pale Shore (a city of souls and Soul Weight), the Sand Kingdoms (magicians and their Motes), Tenka, Under-Heaven (martial artists and Ki), Grey City (the hungry and their Bloodbloom), the Lantern Era (demon hunters and their Breath forms), the Cursed Capital (exorcists and Malice), the Hunter's Wilds (licensed hunters and Aura), the Tome Kingdom (spell tomes and Mana) and Hero City (inborn Gifts). Your soul's first life can start in any of them; after that, worlds open one by one (see v0.20). The era you're born into changes the dangers, the people and what can be learned.
- **Each energy trains its own way.** Ki is raw life energy and quick to pick up; Aura is slow and exact, built from four basics before any of the advanced arts; Breath forms are learned one by one from a teacher; spells appear in your tome as your mana grows. Each world has its own affinities (elements, temperaments, organs and more), its own techniques with their own mastery, and its own training to do.
- **Scaled to each world.** Power is a tier inside your world, so a prodigy grows fast but a child is held back by their age: nobody wipes out their world at eight. Health and damage work differently in each world too: humans break after a few big hits in the Lantern Era, fights in Tenka are huge but rarely final, the hungry in Grey City heal mid-fight when fed, and a soul two tiers above you in the Pale Shore pins you before the fight starts.
- **Will, presence, senses and skills.** Every world shares three kinds of Will (Sense, to read what's coming; Iron, to harden it into your body; and the rare Crown, that weaker wills fall before), a presence others can feel, keen senses (nose, ears, eyes, touch) and skills that make the rest come easier: weighted training, weight shift, breathing, stillness, study habits, fight sense, pain tolerance and a watching eye that can pick up what it sees.
- **Two rare starts.** In the Tome Kingdom a child can be born **Null**, with no mana at all, who trains the body instead and learns to cut through spells; in Hero City a **Giftless heir** can, if they show they deserve it, be handed the **Ember Line**, a gift passed down that breaks the body of anyone who uses more of it than they can hold.
- **A life.** Each year gives you time to train, study, spar, take jobs on your path (a school, an order, a guild, the knights, the hero academy, or the wrong side), and spend with your family and friends; when you're hurt you have less. Events ask you to choose, fights play out round by round (badly hurt against someone stronger, you may break away and escape), people grow up, fall in love, have children and die. When your life ends you can **carry on as one of your children**, **be born again** in any world remembering a little of what you learned, or start new; every life that ended goes in the **Graveyard** with how far it got.

New in v0.19:

- **Skills, traits, blessings, seals and gifts.** About 120 of them, each with a rarity (Common, Uncommon, Rare, Epic, Legendary, Mythic, and Unique for the one-of-a-kind), a **fighting use**, an **everyday use** and a **catch**: Spell Eater means foes who fight with energy hurt you far less and curses slide off you, but so do healers' arts; Fate Thread leaves you alive after one killing blow, once, and takes five years with it when it snaps; Green Thumb heals you between blows and grows food that pays, but a bad harvest sours your mood. You're born with one or two, learn others from books, trainers, shrines and deeds, and grow each one to level 10 by using it and practising. **Fusion** joins two at level 5 (8 for the strongest) into something new (Light Sleeper and Danger Sense become Foresight; Binding Seal and Curse Seal become Prison Seal), a few **evolve** at level 10, and high skill or sharp senses can break through into a new one. Mix them across worlds however you like. When a life ends, your **soul carries** a few of them, at half their level, into the next.
- **One ladder for every world.** Each world keeps its own tiers, but **universal power** puts everyone on one scale (your power times your world's scale times your soul's weight), with ranks from **F** through **S**, **SS**, **SSS**, **Cataclysm** and **Worldbreaker** to **Beyond**. Each world has three champions of its own, all Kakusei's own characters. The **Crossroads**, open from power 6 of 10 in your world or to a soul that has lived before, is where every world meets: challenge echoes of the champions, duel travellers, buy foreign books, and meet people from other worlds.
- **A body that remembers.** Hits leave **wounds** on the head, eyes, chest, arms or legs (bruises, strains, cuts, burns, fractures, deep wounds, scars, and sometimes a lost limb or eye) that take years to heal and weaken you meanwhile; **conditions** (bleeding, poisoned, cursed, sick, exhausted, sealed) come from fights and illness; fights cost **stamina**, and someone winded hits softer. Rest, a healer's skill, a shrine or a temple mender heals faster.
- **Peoples and hybrids.** Each world has its peoples (elder folk who live 400 years, stonefolk, wildfolk, the curse-blooded, the star-born and more), each with a gift that **race training** grows and can **awaken**. Children of two peoples, or of two worlds, are hybrids with both gifts and a little extra.
- **Towns, books, seals and runes.** Each world has five places with their own services: **libraries** with technique manuals, skill books, rune pattern books and two hidden books per world; **shops** with gear of every rarity that has rune slots; **engravers** who carve runes into your skin or your gear; **shrines** for blessings and cures; **arenas**; and **trainers**. One place in each world is hidden until a book or a search finds it. A rare child is born with a **sealed calamity** that wears away over the years. **Titles** come from what you do (Survivor, Giant Slayer, Bookworm, World Walker...).
- **The Codex.** Over 300 articles on every world, people, skill, fusion, rune, place, book, champion, rank, wound and title, searchable and by section, marking what's yours; hidden books stay secret until found.
- **A richer page.** The sheet shows your rank, title, soul and town and a body figure with your wounds; the story is a timeline; new **Skills**, **World**, **Crossroads** and **Codex** tabs; fight reports show both ranks and the foe's skills; graves keep each life's rank, title and best skills.

Saves from v0.18 carry on: a life started before 0.19 gets its people's gift and the new parts the next time it's opened.

New in v0.20:

- **Worlds open one by one, on a world map.** A new soul chooses its first world from all ten; after that only worlds it has opened can be chosen. Each road on the **world map** (Soul tab) opens with a deed done in a world next to it: win fifteen fights, reach tier 6, beat a champion's echo, and so on. Every birth lands in a **random year** of its world's thousand (the Era Compass lets you choose), and most lives land on a **what-if** branch of history: 60 turning points, over 1,500 branches, each changing that world a little (what you can learn, how fights go, what's in the shops). Children live on in their parent's timeline.
- **Karma and judgment.** Deeds, choices and who you help move your karma. When a life ends, that world's own judge weighs it with a little of your soul's karma: **rise** (choose a boon: be born heaven-touched, double this life's legacy points, choose your next world, year and family, or a warm home with a little money), **return**, or **fall** into that world's hell for three trials (endure, fight or make amends). Pass two and your soul is hell-forged; pass none and it loses one carried skill. How high or deep you go depends on how strong you were in that world.
- **The legacy and the Coiled Serpent's stall.** Every judged life earns **legacy points** (for its rank, years, titles, children, inventions and echoes beaten). Spend them between lives on the Era Compass (choose your birth year), the Lineage Thread (choose your family), Vessel tiers (the soul carries more skills), Kin Threads (pass more skills to each child), Gifted births, a starting purse, an heirloom, quicker learning, a clean slate of karma, and **time-loop charges**: when a life ends, go back to an earlier age of it, remembering what you learned. Before carrying on as your child, choose which of your skills each child inherits.
- **The old gods.** Eighteen gods from the Greek, Norse and Egyptian myths (Zeus, Hades, Athena, Odin, Thor, Freyja, Ra, Anubis, Thoth and more), as the old stories tell them. Each notices what you do; their favour brings a **blessing**, and at 60 you can face their avatar for a **grimoire**, which only gods give and which your soul keeps. Writing a grimoire of your own takes killing a god, or the First Binder who made the first grimoires. From rank SSS you can tear through a **world wall** and live on in another world, your power counted on its ladder.
- **Three ways to begin.** **Be born** as before; come **from the Plain World**, a world like ours (choose who you were and how it ended, take one of three gifts from the gate, and tell the Voice which power system to start in, or let it choose); or a **custom start**, free while Kakusei Life is in beta: your people (a hybrid if you like), your family and abilities worth up to 6 points. Some skills belong to one people only, and power changes with age: children learn fast, the prime of life fights hardest, elders know the most.
- **On the page.** New **Soul** and **Gods** tabs, a road of ages at the top of the story (last life, born, now, next stage, old age), your stage and karma under your rank, the judge, the stall and passing skills down when a life ends.

Teenagers in Kakusei Life now date only other 16- and 17-year-olds, adults only adults, and both must be 18 to marry.

Ask Kakusei can see your current life's facts (world, age, tier, universal power, people, town, title, path, skills and their levels, wounds, gear, karma, gods' favour, judgment) and your soul's legacy (open worlds, points, perks, recent verdicts without names), never the story. *What it changes:* nothing on your PC: the life you're playing is kept in `life\life.json`, the graveyard (up to 500 lives) in `life\graveyard.json` and your soul's legacy in `life\legacy.json` in Kakusei's data folder. *Undo:* **New life** and **Clear the graveyard** ask first, because they can't be undone.

![Kakusei Life's skills (sample data)](docs/life.png)

![The Crossroads and its ladder (sample data)](docs/life-crossroads.png)

![Your soul: karma, this timeline and the world map (sample data)](docs/life-soul.png)

**Books.** A place to write a novel, a story or anything long, under *Write* in the sidebar. Each book has chapters (move them up and down, mark each Draft, Revised or Done, with a short synopsis), **Notes** for characters, places and research, and a **Goal**: words a day, a length for the whole book and a date to finish by, with a chart of the last 30 days and a writing streak. The editor has headings, bold, italic, underline, strikethrough, quotes, lists, a scene break and alignment, with **Aa** for the font, line spacing and page width, and **Smart typing** turns straight quotes into curly ones and `--` into a dash as you type. Everything saves itself as you write.

- **Punctuation and grammar, checked on your PC.** Suggestions are underlined as you write and listed on the right: capital letters, *a*/*an*, *I*, mixed-up words like *could of*, end marks, commas in dialogue, quotes and brackets that don't match, double spaces and spaces before punctuation, common misspellings (*recieve*, *alot*, *dont*), curly quotes and dashes, and very long sentences or a word twice in a row. Click one for **Use…** or **Ignore**, or **Fix all**; **What to check** turns each kind on or off. It's a set of rules for English that runs inside Kakusei, not a full grammar engine, so it misses things and sometimes flags something you meant: you decide. None of your text leaves the PC for it. The **Journal** has the same check under its writing box (grammar, punctuation, spacing and misspellings to start with), and what you ignore there is forgotten when Kakusei closes, so no words from your journal are kept outside it.
- **Versions.** Each chapter keeps a version every 15 minutes of writing, plus any you keep yourself with a name (50 a chapter). **Versions** lets you read each one, and **Put back** keeps the current text as a version first, so nothing is lost.
- **Save as.** A **Word document** (.docx) in standard manuscript format (double spaced, a title page, each chapter on a new page), an **E-book** (.epub) for e-readers and book stores, a **web page**, **Markdown** or **plain text**, saved where you pick. **Print or save as PDF…** opens the print window. **Import chapters from a file…** adds the chapters of a Word (.docx), Markdown or text file to the end of a book, and **Import a file** on the Books page makes a new book from one; lines like "Chapter 3" and headings start new chapters.
- **Co-write.** Write in the same chapter at the same time as people on the same Wi-Fi or wired network, each with their own named cursor. **Co-write** shows a 10-character join code; the others choose **Join co-writing** on their Books page, pick you under **Sharing nearby** (or type the address you see) and enter the code. You say yes to each person, as **Can write** or **Can read**, and can change that or remove them at any time; Kakusei drops changes from anyone who can only read. Up to 8 people. Only the sharing PC saves the chapter, and someone who joined can **Keep a copy** in their own books when it ends (it doesn't count toward their words today). How it's kept to the people you choose: it works only on the local network (Kakusei only talks to private and link-local addresses, never through the internet or a server); everything after the first hello is encrypted with ChaCha20-Poly1305 under a key made from the code (Argon2id) and fresh random numbers from both PCs; 10 wrong codes end the session; and the announcement nearby PCs see carries only your name and a port, never the book's title or text. The first time, Windows Firewall may ask whether Kakusei can use private networks; nearby PCs find each other on UDP port 47120. Anyone you let in can copy what they see, so share with people you trust.

Ask Kakusei only gets counts (books, words, words today, your streak, whether co-writing is on), never titles, names, notes or the text. *What it changes:* nothing on your PC. Each book is a folder in `books` in Kakusei's data folder, with its versions and a copy for each of its last 7 writing days; they're plain files, not encrypted (for private writing, use the Journal). *Undo:* deleted chapters and books wait in **Trash** for 30 days (**Restore**); **Delete for good** asks first.

![Books (sample data)](docs/books.png)

**Calendar.** Plans, birthdays and things to remember, under *Make it yours* in the sidebar, connected to the Journal. **Month**, **Week**, **Day**, **Year** and **Coming up** (the next 60 days) views; the panel on the right shows the day you pick. Click an empty time in a week or day to make an event there, double-click a day in the month, or use **New event**.

- **Events.** All day or from a time to a time, over several days if you like, with a place, notes and one of nine colours. **Repeats**: every day, on the weekdays you pick, every month on the same date or on "the 2nd Wednesday" or "the last Friday", or every year, every so many days, weeks, months or years, until a day or a number of times. To drop one day of a repeat (football's off this Thursday), open it and choose **Skip** that day; skipped days are listed in the event so you can put them back.
- **Reminders.** Up to five per event (at the time, or 5 minutes to a week before; all-day events count from 9:00 on the day), shown as a card in the corner of Kakusei with **Open**, **5 min**, **15 min** and **Dismiss**, and as a Windows notification. They need Kakusei running: if it was closed, reminders from the last two hours show when it opens. **Settings** turns notifications off, or leaves event names out of them.
- **Connected to the Journal.** While the Journal is unlocked, each day shows your mood and journal entries (the Year view colours each day by mood), and a day's panel lists what you wrote and **On this day** in other years. **Write about this day**, or **Write about** an event that's over, opens the Journal on that day with the event as the title. The Journal's Write tab shows today's plans, with **Open the calendar**. Lock the Journal and all of that goes from the calendar too. Books shows the words you wrote each day.
- **Private events.** Tick **Private** and the event's name, place and notes are kept in your Journal, encrypted; the calendar file keeps only its times. While the Journal is locked it shows as "Private event", its reminders say "Private event", and you can still delete it; unlock the Journal to change it. While the Calendar shows Journal entries or private events, it's hidden from screen capture like the Journal (if that's on).
- **Bring in and save.** **Import** brings in a `.ics` file from Google Calendar, Outlook, Apple Calendar or anywhere else (events it already has aren't added twice) and **Export** saves yours as a `.ics` file; private events are left out of it.

Ask Kakusei only gets times and counts (busy this afternoon, three events this week), never names, places, notes or anything private. *What it changes:* nothing on your PC: events are kept in `calendar` in Kakusei's data folder as plain files, with a copy for each of the last 7 days they changed. *Undo:* deleted events wait in **Trash** (**Put back**); **Delete for good** asks first.

![Calendar, month view with the Journal open (sample data)](docs/calendar.png)

**Small things.** Kakusei opens on the page you last used. Messages at the bottom stay longer when they have more to say (up to 10 seconds), stay while the pointer is on them, and close with ×.

- **One Kakusei at a time**: opening Kakusei while it's already open brings the open one to the front (minimized or not) instead of starting a second copy, so two copies never save over each other's settings and history.
- **Opens where you left it**: the main window opens at the size and place you last used, maximized if it was. If that place is on a screen that's no longer there (a second monitor unplugged, a laptop off its dock), it opens in the middle of the main screen instead. Kakusei keeps this in `.window-state.json` in `%APPDATA%\app.laglens.desktop`; delete it to open at the default size.
- **No white flash**: Kakusei's window is dark from the first moment, before its page has loaded.

**Terms of Use and Privacy notice.** The first time Kakusei opens, it shows its [Terms of Use](TERMS.md) and [Privacy notice](PRIVACY.md): the main points in six lines, both documents in full, and a box to tick before **Agree and start**. **Don't agree and close** closes Kakusei. It asks again only when the terms change (they carry a version and a date). The agreement is kept in `terms.json` in Kakusei's data folder (the version and when); delete it and Kakusei asks again. The Legal window links to both documents, and the installer's license page names them. They're written to be read: what stays on your PC, what leaves it and when (only when you use a feature that sends something), no warranty, your own games only, and family controls and device tracking only for devices you own or look after, and never in secret.

![The first-run Terms of Use and Privacy notice (sample data)](docs/terms.png)

**Your data, and what Kakusei promises about it.** Kakusei has no account, no server, no ads, no analytics, no email and nothing to buy.

- **Your data** (bottom of the sidebar, next to Legal) lists everything Kakusei keeps on your PC, grouped (Journal, Books, Calendar, Games, Changes and Clean up, Looks and music, Dojo, Life game, My devices, Saved keys, Settings) with how much room each takes, and **Show the folder**. **Delete everything…** tells you first what can't be undone afterwards (your Journal, changes to Windows that could still be undone, files waiting in the holding folder, My devices check-ins, saved keys), asks you to type DELETE, removes it all, clears the window's own storage and closes Kakusei; next time it starts fresh. Family controls have to be turned off first, because their rules are kept by Windows in an administrator-only folder and would otherwise stay. Files you saved elsewhere (exports, music, pictures, games) are yours and stay.
- **Uninstalling** removes the My devices background check-in, and with **Delete the application data** ticked also Kakusei's data folder (and the LagLens-era one). Updates never delete anything.
- **No trackers.** No cookies, analytics, session recording or tracking code, and no fonts or scripts loaded from Google or anyone else: everything Kakusei shows is built in, and the window's security settings block anything remote (the one exception is Spotify's cover pictures, once you connect Spotify). The tests check this for every release: going through every page makes no request off the PC, the security settings allow no remote scripts, fonts or connections, and no analytics or session-replay package is among Kakusei's dependencies.
- **Other companies' age rules.** Before Kakusei saves an Anthropic or Roblox key or connects Spotify, an unticked box asks you to confirm you're old enough to agree to that company's terms, or that a parent or guardian agreed for you. Anthropic gives API keys to adults only, so for Ask Kakusei the key must be an adult's.
- **Readable.** Every theme, and any accent colour you pick, keeps small text and accents readable against the panels (at least 4.5:1, the WCAG AA level), and everything works from the keyboard.

## What the scan checks

| Area | Check |
|---|---|
| Display | Monitor running below its max refresh rate (e.g. 60 Hz on a 144 Hz screen) |
| CPU | Overall load during the scan, and which apps are using it |
| Memory | RAM pressure (and whether it's your apps or Windows itself), the biggest RAM users, RAM Windows can't use, too little RAM installed |
| Apps | Known background hogs (browsers, Defender scans, Windows Update, RGB software, Wallpaper Engine…) with app-specific advice |
| Graphics | Missing GPU driver (Basic Display Adapter), outdated NVIDIA/AMD/Intel drivers |
| Power | Power saver plan, "Best power efficiency" mode, laptop on battery |
| Storage | Windows drive nearly full, Windows on an HDD, games on an HDD |
| Gaming | Game Mode off, Xbox Game Bar background recording |
| Roblox | Frame-rate cap below the monitor, high graphics on built-in graphics, running on the weaker graphics chip, several Roblox windows, big log folders |
| Startup | How many apps launch with Windows (respects what you disabled in Task Manager) |
| Windows | Restart pending for updates, long uptime, Memory Integrity trade-off |
| Tweaks | Mouse acceleration, Storage Sense, and on low-end PCs window animations and transparency |

Each finding has a severity (**Fix now / Warning / Tip / OK**) and a 0–100 score that only counts real problems: 100, minus 22 for each "Fix now" and 9 for each warning. Tips never lower the score, and neither do **hardware limits** (too little RAM, a CPU with few cores, Windows or games on a hard drive). Those have their own **Hardware** tab, because no setting can fix them, so every PC can reach 100 once what *can* be fixed is fixed.

**Tweaks Kakusei leaves out, and why.** Game optimizers offer many tweaks; Kakusei only includes ones with a real, measurable effect that can be undone exactly:

- **Nagle's algorithm / TCP tweaks**: most online games send their game traffic over UDP, which Nagle doesn't affect, and games that use TCP already turn it off for their own connections, so the registry tweak has nothing left to change.
- **Timer resolution**: since Windows 10 version 2004 one app's timer request no longer speeds up the others, and Windows 11 ignores it for apps in the background, so a background timer tool does little except use more power.
- **RAM cleaners, registry cleaners, "disable services" packs, HPET and bcdedit changes**: no reliable gain, and real ways to break updates, sleep or drivers.

## Project layout

```
crates/kakusei-core/     Rust scanner (no UI). Fully unit-tested.
  src/collect/           Reads facts from the machine (mod.rs = any OS, windows.rs = registry/display APIs)
  src/analyze.rs         Rules engine: facts -> findings. Pure functions, easy to test.
  src/shortcuts.rs       Whitelisted settings pages / driver sites the UI may open
  src/fixes.rs           One-click fixes; each returns a change record with undo data
  src/changes.rs         Change log (%LOCALAPPDATA%\Kakusei\changes.json) and undo
  src/cleanup.rs         Cleanup categories, measuring and safe deletion
  src/holding.rs         Where cleaned files wait 3 days so a cleanup can be undone
  src/apps.rs            Background apps Kakusei can close (and open again on undo)
  src/optimize.rs        Optimize everything: the checklist and running it in a safe order
  src/diskmap.rs         "What's using space" folder sizes
  src/network/           Network lag check (pings, adapter and Wi-Fi details), route check (trace.rs), VPNs (vpn.rs)
  src/phone/             iPhone: pairing and read-only scan over usbmuxd (device.rs), findings (mod.rs), iCloud check-ins
  src/family/            Family controls: browser policies (policy.rs), admin-approved apply (windows.rs), history viewer
  src/assistant/         Ask Kakusei: Claude API client (streaming, tool use), read-only tools (tools.rs)
  src/admin/             Security check, crashes and errors (event logs), installed apps
  src/devices/           My devices: device key and encryption (key.rs), check-ins, location (location.rs), scheduled task (task.rs)
  src/playstation/       PlayStation controllers (HID reports, battery, stick test) and PS Remote Play readiness
  src/games.rs           Game settings: Fortnite's and Roblox's own settings files, pro-style values and their sources
  src/retro/             Retro games: reading the games folder (mod.rs), emulators and GB Studio Windows lists as installed (windows.rs),
                         Kakusei's window: the libretro frontend (player.rs, window and sound in src-tauri/src/player.rs), its menu,
                         mouse play and on-screen buttons (controls.rs), cheats (cheats.rs),
                         Pokémon saves: Red/Blue/Yellow (pokemon/gen1.rs), the GBA games (pokemon/gen3.rs), data made by scripts/pokemon-data.py,
                         mods (patches.rs: IPS, UPS, BPS), the creature maker (pokemon/creatures.rs), the built-in emulator switch
                         (builtin.rs), save backups (saves.rs)
  src/roblox/            Roblox: Open Cloud client (cloud.rs), game admin (mod.rs), library installer (library.rs), Roblox on this PC (pc.rs)
  roblox-lib/            The Kakusei Luau library (server/, client/) and its tests (tests/spec.luau, run by cargo test)
  src/terms.rs           Which version of the Terms of Use and Privacy notice was agreed to (terms.json)
  src/looks.rs           Looks: theme, colours, wallpaper, the user's own pictures and videos, .kakusei-look files
  src/music.rs           Music: folders, reading songs' tags, playlists, .m3u8 import and export
  src/spotify.rs         Spotify: sign-in (PKCE), playlists, search, playing, through the user's own Spotify app
  src/dojo.rs            Dojo: games, XP and levels, the day's training, the streak, the user's own texts
  src/life.rs            Kakusei Life: checking and saving the life being played, the graveyard of lives that ended, and the soul's legacy
  src/journal/           Journal: encryption and the recovery key (crypto.rs), entries, locking, wrong-password waits, backups, the access log
  src/books/             Books: chapters, notes, goals, versions, Trash (mod.rs), checking saved documents (doc.rs), Word/EPUB/web page/Markdown/text
                         (export.rs), import (import.rs), live co-writing on the local network (share.rs)
  src/calendar/          Calendar: events, repeats, reminders, Trash, backups, the Journal layer (mod.rs), dates (date.rs), .ics import and export (ics.rs)
  src/yourdata.rs        Your data: what Kakusei keeps on this PC, and deleting all of it
  src/secret.rs          Secrets saved with Windows DPAPI (API keys, device key, Spotify sign-in key)
  src/reports.rs         .kakusei report files
  src/diagnostics.rs     The link to the diagnostics form for "Send to the developer"
  src/platform/          The only code that writes to Windows (registry, power, display, Recycle Bin, closing apps)
  src/sample.rs          Fake "laggy gaming PC" used for tests and UI preview
  src/bin/kakusei-cli.rs Command-line version
src-tauri/               Desktop app shell (Tauri 2): commands for the UI, self-updater
src-tauri/cores/         The built-in mGBA core: built by scripts/build-mgba-core.sh (not kept in git), embedded at build time, its licenses
scripts/build-mgba-core.sh  Builds mGBA's libretro core from its official source at a pinned release (--linux: a Linux build for tests)
scripts/release.mjs      Version bump commit for a new release
scripts/third-party-notices.mjs  Writes THIRD-PARTY-NOTICES.md (npm run notices)
TERMS.md, PRIVACY.md     Terms of Use and Privacy notice (shown in the app the first time it opens)
LEGAL.md                 Legal notices: no warranty, trademarks, your games and art, online services
scripts/weekly-diagnostics.mjs  The weekly diagnostics summary (tests: npm run test:scripts)
src/                     React + TypeScript UI (src/diagnostics.ts writes the report for Claude and the developer)
src/books/, src/writing/ The Books page's editor (TipTap and Yjs) and co-writing sync; the punctuation and grammar check (tests: npm run test:scripts)
src/calendar/            The Calendar's dates and repeats for the page, its sample data, reminders and styles
src/life/                Kakusei Life's game: the engine (engine.ts), shared rules (core.ts, common.ts), the ten worlds (worlds/), the sample life (demo.ts),
                         skills and runes (skills.ts), wounds (body.ts), peoples and hybrids (races.ts), towns and books (places.ts), the one ladder
                         and champions (universe.ts), the parts that tie them in (systems.ts) and the Codex (codex.ts); karma (karma.ts),
                         the gods and world walls (divine.ts, skills-divine.ts), what-if timelines (whatif.ts), the legacy, map, stall and
                         afterlives (legacy.ts), the Plain World and custom starts (starts.ts);
                         its tests: scripts/life.test.mjs, scripts/life-systems.test.mjs and scripts/life-soul.test.mjs
src/components/scenes.ts The live wallpapers, drawn on a canvas (tests: scripts/scenes.test.mjs draws each one at every size)
src-tauri/windows/hooks.nsh  Installer hooks: replaces a LagLens install; uninstalling removes the check-in task and, if asked, Kakusei's data
e2e/                     UI tests (Playwright) against the browser preview's sample data; privacy.spec.ts checks for trackers and remote loading
.github/workflows/       build.yml: tests, UI tests and a test installer on every push; release.yml: signed release once a new version passes on main; diagnostics-weekly.yml: the weekly summary
.github/ISSUE_TEMPLATE/  diagnostics.yml: the form "Send to the developer" opens
```

## Getting the app

Download the latest **Kakusei_x.y.z_x64-setup.exe** from the [Releases page](https://github.com/spamdemon/laglens/releases/latest) and run it (no admin needed). After that, Kakusei updates itself: when a new version is out it shows an **Update now** banner, and one click downloads, verifies and installs it.

**Coming from LagLens?** It updates to Kakusei like any other update. The Kakusei installer removes the old LagLens app, its shortcuts and its Apps list entry, and Kakusei moves your change history over on first start, so earlier fixes can still be undone. (The app's internal identifier, `app.laglens.desktop`, and this repository's name were kept on purpose so updates keep working. The upgrade itself is tested on every push by `build.yml`.)

**Rather not install anything?** Download **Kakusei_x.y.z_x64-portable.exe** instead. It's the whole app in one file: keep it on your Desktop, in Downloads or on a USB stick and double-click it in File Explorer to open it. It does everything the installed version does; it just can't update itself, so when a new version is out it shows a **Download** button instead. (It needs Microsoft Edge WebView2, which Windows 10 and 11 already have.)

Windows SmartScreen will warn because the app isn't code-signed yet. Click "More info", then "Run anyway".

Test builds of every push to `main` are also available under **Actions → Build → Kakusei-windows** (needs a GitHub login; they expire after 90 days and don't self-update).

## Publishing an update

Work on a `vX.Y` branch, bump the version there, and merge it into `main` when it's ready:

```bash
node scripts/release.mjs 0.6.0     # bumps the version everywhere and commits
git push
```

Merging is the only step. Once the Build checks pass on `main`, the Release workflow builds, signs and publishes the new version (creating the tag), and about 10 minutes later every installed copy offers the update. A push to `main` that doesn't change the version publishes nothing, and Release leaves a warning on the run if `main` has work that isn't in any release yet. It never publishes the same version twice. To publish by hand instead: **Actions → Release → Run workflow**.

How updates stay safe: each release is signed with a private key stored only as the `TAURI_SIGNING_PRIVATE_KEY` repository secret. The app ships with the matching public key (`plugins.updater.pubkey` in `src-tauri/tauri.conf.json`) and refuses any download whose signature doesn't match. **Keep a backup of the private key.** If it's lost, installed copies can no longer be updated and everyone would have to reinstall manually.

## Building locally on Windows

Prerequisites: [Rust](https://rustup.rs), [Node.js 22+](https://nodejs.org), and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (Visual Studio C++ Build Tools + WebView2, already on Windows 11).

```powershell
npm install
npm run tauri dev       # run the app with hot reload
npm run tauri build     # build the installer -> target\release\bundle\nsis\
cargo test -p kakusei-core
cargo run -p kakusei-core --bin kakusei-cli            # scan this PC
cargo run -p kakusei-core --bin kakusei-cli -- network # network lag check
cargo run -p kakusei-core --bin kakusei-cli -- phone   # iPhone (add "pair" the first time, "--media" to count photos)
cargo run -p kakusei-core --bin kakusei-cli -- admin   # security check, crashes and errors, installed apps
cargo run -p kakusei-core --bin kakusei-cli -- devices # your devices (after setting them up in the app)
cargo run -p kakusei-core --bin kakusei-cli -- roblox  # your linked Roblox game
```

The Family controls test changes the real registry and hosts file and needs an administrator, so it only runs when asked (CI runs it on every push): `cargo test -p kakusei-core -- --ignored family_end_to_end`.

Working on the UI only (any OS): `npm run dev` and open http://localhost:1420. In a browser the app shows sample data instead of scanning, and fixes and cleanups are simulated (see `src/demo.ts`). After changing rules, refresh it with `npm run demo-data`.

UI tests: `npm run test:e2e` builds the preview, starts it on port 4173 and runs the Playwright tests in `e2e/` (the first time, `npx playwright install chromium`).

## Design rules

1. **Diagnose before fixing.** Every recommendation comes with the evidence that triggered it.
2. **Never guess.** If something couldn't be read, the rule stays silent rather than inventing a problem.
3. **Honest advice.** No placebo tweaks. Trade-offs (like Memory Integrity) are explained, not hidden.
4. **Everything reversible.** Every setting Kakusei changes is logged with its previous value and can be undone, closed apps can be opened again, and a VPN switched on or off is switched back. Cleanups keep their files for 3 days so they can be undone too. Only emptying the Recycle Bin, freeing kept files early and cleaning with "keep" turned off are permanent, and each of those says so before it runs. Cleanup only touches caches and leftovers that apps recreate, always shows the size first, and sends anything you might want back (old downloads) to the Recycle Bin.
5. **Ask first.** Nothing changes without a click on a button that says what it does. Ask Kakusei can read but never change anything.
6. **Light.** The scanner itself should never be a background hog.

## Roadmap

- **v0.1** Read-only scanner, plain-English report, self-updater ✅
- **v0.2** Fix & Clean: one-click fixes with undo, storage cleanup, disk space breakdown, before/after score ✅
- **v0.3** iPhone check-up over USB and Wi-Fi, network lag check, Family controls with an admin password, report files ✅
- **v0.4** Ask Kakusei (AI assistant that explains your PC and code in plain English), Admin page (security check, crashes and errors, installed apps), My devices with a device key and opt-in location sharing ✅
- **v0.5** Roblox: game admin panel (bans, player data, live servers, announcements), the Kakusei Luau library for Rojo projects, Roblox lag fixer ✅
- **v0.6** Optimize everything (one checklist, one click, undo all), close background apps to free RAM, cleanups undoable for 3 days, more cleanup (Discord, Steam, Epic, Windows web cache), mouse acceleration, animations, transparency and Storage Sense tweaks, RAM explained (Windows vs your apps, RAM Windows can't use), hardware limits don't cost points, Sticky Keys pop-ups and End task tweaks, route check (where lag starts, and whether a gaming VPN could help), VPN card (ping with and without, connect Windows VPNs) ✅
- **v0.7** Copy report for Claude, Send to the developer (a public GitHub issue) and a weekly diagnostics summary, PlayStation page (controller battery, stick drift test, PS Remote Play readiness), Game settings (pro-style Fortnite and Roblox settings from named sources, undoable), Retro games (play your own game files in emulators you install, make Game Boy games with GB Studio) ✅
- **v0.8** Kakusei's own window for Game Boy, GBA, NES, SNES and Sega games (with the libretro cores you have), cheats locked with the admin password, Pokémon save editor for Red/Blue/Yellow and the GBA games (edit and add party Pokémon, import and export saves, undoable) ✅
- **v0.9** Mods for Kakusei's window (IPS, UPS and BPS patches you have, admin-locked), a Poké Ball picker in the Pokémon save editor, a creature maker for Emerald and FireRed/LeafGreen (your own designs, starting from the species they replace), a Family rule that keeps retro games in Kakusei's window, and legal notices (a Legal window, trademark lines, third-party licenses in the installer) ✅
- **v0.10** A built-in emulator for Game Boy, Game Boy Color and GBA games (mGBA, open source, off until an admin turns it on), save backups for every game (kept before, during and after play, put back with undo), and F7 to load the quick save before the last one ✅
- **v0.11** Less hassle: one admin unlock for the whole app (Lock in the sidebar, locks itself after 10 minutes), PS4 and PS5 controllers in Kakusei's game window, the window remembers its place, size, full screen and volume (M mutes, − and + for volume), Recently played and Find a game on Retro games, Keep a save backup for good with a name, messages you can close that stay long enough to read, and Kakusei opens on the page you last used ✅
- **v0.12** Forum fixes and the mouse: play with the mouse or on-screen buttons in Kakusei's game window, a right-click menu (fast-forward speed, Turbo A, window size, volume, pause in the background), F12 pictures, a game never open twice or in two emulators at once, updates wait for open games, the screen stays on while playing with a controller, one Kakusei at a time that opens where you left it, no white flash, and a Terms of Use and Privacy notice agreed to once ✅
- **v0.13** Make it yours: a new look for the whole app, six themes with your own colours and shareable look files, live wallpapers or your own picture or video, music from your own files (playlists, a player bar on every page, Music in the game window's menu), and Spotify (your playlists, search, play from Kakusei) ✅
- **v0.14** Journal: notes, a diary with moods and quick dumps, search and tags, Memories (streak, calendar, on this day), locked with its own password and encrypted on your PC, a recovery key, slower tries after wrong passwords, an access log, locks itself, hidden from screen capture, tamper check, daily encrypted backups and a 30-day Trash ✅
- **v0.15** Dojo & looks, and admin mode with one admin password, the owner's (Family controls get a family password of their own): three new live wallpapers (Crimson eclipse, Lantern rain, Ensō moon) and four themes, button styles (Glass, Neon outline, Blade), glass panels and fonts, the Dojo's typing games (passages from old books of strategy, a sprint, falling words, your own texts) and training games for memory, focus, self-control, speed, logic and awareness, with a status window, levels, the day's training and a streak ✅
- **v0.16** Books: write books in chapters with notes, goals, a streak and versions; a punctuation and grammar check on your PC, in Books and the Journal; live co-writing with people on the same network; save as Word, EPUB, a web page, Markdown or text, print, and import from Word, Markdown and text ✅
- **v0.17** Calendar & protection: a calendar connected to the Journal (moods and entries on their days, write about any day or event, private events kept in the Journal), repeats, reminders with Windows notifications, a Year view, .ics import and export; Your data (see and delete everything Kakusei keeps), a consent box for other companies' age rules, readable contrast in every theme, no-tracker tests, and Terms and Privacy version 5 ✅
- **v0.18** Kakusei Life & Crimson: a life game across ten original worlds, each with a 1000-year timeline, its own energy, training, affinities, health and damage, plus Will, presence, keen senses and skills, two rare origins, fights, paths, families, death, carrying on as your child or being born again, and a graveyard; Crimson as Kakusei's own look, four Japanese-style themes and live wallpapers (Torii in the mist, Spider lilies, Maple fall, Red sun over wave scales), the Mincho font and fonts made for studying (Study, Clear, Book), and a separate reading font for long text ✅
- **v0.18.1** Tenka's healing and coming back to life are Kakusei's own: temple menders, and the Returning Rite, where someone who loves you gives ten years of their life to call you back once ✅
- **v0.19** Kakusei Life grows: about 120 skills, traits, blessings and seals with rarities, a fighting use, an everyday use and a catch, fusion and evolution, carried by the soul into the next life; universal power and ranks from F to Beyond across every world, thirty champions and the Crossroads; wounds by body part, conditions and stamina; peoples, race training and hybrids; towns with libraries, hidden books, shops, gear with rune slots, engravers, shrines, arenas and trainers; titles; a Codex of over 300 articles ✅
- **v0.20** Kakusei Life's soul: worlds that open one by one on a world map, random birth years and what-if timelines, karma and each world's judgment and hell, legacy points and the Coiled Serpent's stall, time loops, choosing which skills your children inherit, eighteen gods from the old myths with blessings and grimoires, world walls, the Plain World and custom starts, race-only skills and power that changes with age ✅
- **v0.21** Life basics: evolutions for every people (hybrids too) with bloodline skills, a fuller Codex (browse, back and forward, related articles, saved articles, What's new, Questions), anomaly skills and a set of virtue-and-vice skills, family names with rarities and buffs, an advisor skill that grows a mind of its own, skill strain, and devour or absorb
- **v0.22** Several energies in one person, energy research and variations, forms with stated boosts, being sensed and hiding your power, mind skills that multiply actions
- **v0.23** Martial arts and jobs in every world with mastery titles, weapon development and imbuing, dungeons, forging your own gear, a background that matches your world, a second rebirth
- **v0.24** Spirits with bloodline, purity and rank, sealing spirits and gods into a body, grimoire or item, heroes with character traits who travel and train with you, long skill trees for the gods, a training tree page
- **v0.25** What-if paths (becoming a god, a second world's energy, a cursed-eye bloodline), gifting and cursing grimoires, villain gods and gods of destruction, necromancy and world guardians, more mentors, jobs, titles, kingdoms and rivals across every timeline
- **v0.26** YouTube playlists (your own, played on YouTube), free music you're allowed to download (Creative Commons catalogues), Game profiles (when a game starts, apply fixes like power mode, pausing updates and closing background apps, and put them back when it exits, all logged and undoable), FPS and frame-time capture with before/after benchmarks, temperatures and throttling
- **Later** Per-game recommendations, comparing saved reports, community-shared results

## Legal

Kakusei is free software under the MIT License, and comes **as is, without warranty**: every change it makes is logged and can be undone, but you use it at your own risk. It's an independent project, not made, sponsored or endorsed by Microsoft, Apple, Sony Interactive Entertainment, Nintendo, The Pokémon Company, Creatures Inc., GAME FREAK inc., Sega, Roblox Corporation, Epic Games or any other company it works with; their names and trademarks belong to them and are used only to say what Kakusei works with. Kakusei includes and downloads no games, BIOS files, patches or game artwork, and downloads no emulator cores; the one emulator it includes is mGBA's open-source core (MPL-2.0), off until an admin turns it on. Use only game files you have the right to use, and pictures you drew or have permission to use.

- [TERMS.md](TERMS.md) and [PRIVACY.md](PRIVACY.md): the Terms of Use and Privacy notice, agreed to in the app the first time it opens.
- [LEGAL.md](LEGAL.md): the full notices (no warranty, trademarks, your games, saves and art, online services, takedown requests).
- [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md): the open-source libraries Kakusei is made with and their licenses, generated by `npm run notices` (the release script runs it).
- In the app, **Legal** under the version in the sidebar shows the short version. The installer shows the license and notices first, and installs `TERMS.md`, `PRIVACY.md`, `LEGAL.md`, `THIRD-PARTY-NOTICES.md` and `LICENSE.txt` in a `legal` folder next to the app.

This is general information, not legal advice.

## License

MIT
