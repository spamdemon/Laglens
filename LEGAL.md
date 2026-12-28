# Legal notices

Kakusei is free software under the [MIT License](LICENSE). This page explains what that means for you, which names in the app
belong to other companies, and what Kakusei leaves to you. It is general information, not legal advice.

## Terms of Use and Privacy notice

Using Kakusei means agreeing to its [Terms of Use](TERMS.md) and [Privacy notice](PRIVACY.md). Kakusei shows them the first time
it opens, and again whenever they change; they're also in the Legal window and the installer. They don't take away any right the
MIT License gives you to the source code.

## No warranty

Kakusei comes **as is, without warranty of any kind**, as the MIT License says. It changes Windows settings, cleans up files and
can change game saves. Every change it makes is logged on the Changes page with what's needed to undo it, cleanups are kept for
3 days before they're deleted, and anything that can't be undone asks first. Even so, you use Kakusei at your own risk: keep
backups of anything you can't afford to lose. The authors aren't liable for any damage or loss from using it.

## Not affiliated with anyone it works with

Kakusei is an independent project. It is not made, sponsored, approved or endorsed by any of the companies below. Their names,
products and trademarks belong to them, and Kakusei uses them only to say what it works with.

| Owner | Names used in Kakusei |
| --- | --- |
| Microsoft | Windows, Xbox, Edge, OneDrive, Microsoft Store, WebView2, Microsoft Word, Outlook |
| Apple | iPhone, iCloud, iTunes, Apple Devices, Shortcuts, Apple Calendar |
| Sony Interactive Entertainment | PlayStation, PS5, PS4, PS2, DualSense, DualShock, PS Remote Play |
| Nintendo | Nintendo, Game Boy, Game Boy Color, Game Boy Advance, NES, SNES, Nintendo 64, Nintendo DS, GameCube, Wii |
| Nintendo, Creatures Inc. and GAME FREAK inc. | Pokémon, the names of Pokémon species, moves, abilities and items, and the names of the Pokémon games |
| Sega | Mega Drive, Master System, Game Gear |
| Roblox Corporation | Roblox, Roblox Studio, Open Cloud |
| Epic Games | Fortnite, Epic Games Launcher |
| Valve | Steam |
| Spotify | Spotify, Spotify Premium, Spotify for Developers |
| Discord | Discord |
| Google | Chrome, Google Calendar |
| NVIDIA, AMD, Intel | their graphics drivers and apps |
| Anthropic | Claude |
| GitHub | GitHub |
| W3C (World Wide Web Consortium) | EPUB |

The emulators and apps Kakusei can find or link to (RetroArch, mGBA, melonDS, DuckStation, PCSX2, PPSSPP, Dolphin, GB Studio
and others) are made by their own developers, under their own licenses. Kakusei doesn't include them, apart from mGBA's libretro
core (see "The built-in emulator" below).

## Your games, saves and art

- **Kakusei includes no games, BIOS files, patches or game artwork, and downloads none of them, nor any emulator core.** The one
  emulator it includes is mGBA's open-source core (below). It doesn't link to places to get commercial games, BIOS files or ROM hacks.
- **Use only game files you have the right to use**: homebrew shared by the people who made it, games you made, or copies of games
  you own where the law in your country allows it. Laws on copies and backups differ from country to country; you are responsible
  for the files you add.
- **The cheats, mods, Pokémon save editor and creature maker change only your own files, on your own PC.** Mods and creatures are
  put on in memory when a game opens in Kakusei's window; the game file itself never changes. Patch files you add are yours to have:
  Kakusei keeps a private copy for you and never shares them.
- **The creature maker uses your pictures.** Kakusei ships no Pokémon or other characters' artwork: its sample creature is an
  original drawing made by Kakusei's own code. Use your own drawings, or art you have the artist's permission to use. Don't put
  other people's artwork in creatures you share, and don't share games or patched games.
- **Save backups are copies of your own saves**, kept only in Kakusei's data folder on your PC and never uploaded.
- **Pokémon game data.** To read and write saves and to find where a game keeps its Pokémon, Kakusei uses facts about the games:
  the names of species, moves, abilities and items, base stats and level-up moves, and the layout of save files and game data.
  These are used to work with your own copy; Kakusei contains no game code, graphics, music or text from the games.
- **The auto clicker and Roblox stay-awake press keys and click for you in other apps and games.** Many online games, Roblox
  among them, don't allow auto clickers, macros or software that keeps you in a server while you're away, and some can warn or ban
  an account for it. Kakusei can't tell what a game allows: check its rules, and the choice and the risk to the account are yours.
  Kakusei doesn't hide what it does from anti-cheat, read other programs' memory, or change any game. Auto-spin reads only
  what's on your screen inside the boxes you draw, with Windows' own text recognition on your PC, and never clicks a spot
  that reads Buy, Robux or Purchase; what you spend in a game is still yours to watch.

## The Dojo's texts, Kakusei Life and Kakusei's fonts

The Dojo's typing packs retell teachings from works long in the public domain (Miyamoto Musashi's *Book of Five Rings*, Sun
Tzu's *Art of War*, Marcus Aurelius's *Meditations*, Epictetus's *Handbook* and the virtues of bushido) in Kakusei's own words;
they aren't copied from any modern translation. The "Spot the tactic" scenes are Kakusei's own. Kakusei includes no text from books
still under copyright: texts you paste in yourself are yours, stay on your PC, and are for your own practice. The Dojo's games are
practice, not a psychological, medical or intelligence test.

Kakusei Life's worlds, people, powers, techniques, events and rules are Kakusei's own. It isn't affiliated with, endorsed by or
based on the characters, names or stories of any anime, manga, comic, book or game, or any life-simulation game; general ideas it
shares with many stories (martial arts, magic, spirits, heroes) belong to no one. Its themes, live wallpapers and pictures are drawn
by Kakusei itself.

The fonts that come with Kakusei (Rajdhani, Exo 2, Cinzel, EB Garamond, Nunito, JetBrains Mono, and from v0.18 Shippori Mincho,
Zen Kaku Gothic New, Lexend, Atkinson Hyperlegible and Literata) are under the SIL Open Font License 1.1; their notices are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## The built-in emulator

Kakusei.exe includes mGBA's libretro core, release 0.10.5, built unchanged from mGBA's official source
(https://github.com/mgba-emu/mgba/tree/0.10.5) by `scripts/build-mgba-core.sh`. mGBA is free software by its developers under the
Mozilla Public License 2.0; the core also contains blip_buf (GNU LGPL 2.1) and inih (BSD 3-clause). Their license texts and the
source are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). You may build the core yourself, changed or not, and add it with
**Add a core file…**: Kakusei's window then uses yours instead. mGBA's developers don't make, sponsor or endorse Kakusei.

The built-in emulator is off until an admin turns it on with the owner's admin password (admin mode) and confirms that the games played on the
PC are their own (copied from their cartridges) or free homebrew. That confirmation is a reminder, not a check: Kakusei can't tell
where a game file came from, and you remain responsible for the files you play. mGBA needs no BIOS file; Kakusei includes none.

## Online services

Apart from the network and route checks you run (which contact the servers they test), Kakusei uses these services only when
you turn them on or ask:

- **Ask Kakusei** sends your questions, and the results of the checks it runs, to Anthropic's API with your own API key. You pay
  Anthropic for each question. Anthropic's terms and privacy policy apply.
- **Roblox tools** call Roblox's Open Cloud API with your own key. Roblox's terms apply.
- **Spotify** in Music signs in to your Spotify account through a Spotify app you make yourself (with your own Client ID), and
  then reads your playlists, changes the ones you change, searches, and works Spotify's play buttons. Spotify plays the music;
  Kakusei downloads none of it. The sign-in key is kept encrypted on this PC. Spotify's terms, including its Developer Terms for
  the app you make, apply.
- **Send to the developer** opens a **public** GitHub issue that you submit yourself. GitHub's terms apply.
- **Updates** are checked and downloaded from this project's GitHub releases.
- **Co-writing** in Books isn't an online service: it connects PCs on your own local network directly, never through the
  internet or a server, and only while you share a chapter or join one.
- **My devices** shares encrypted check-ins only between PCs that have your device key, through a folder you already sync
  (OneDrive, iCloud Drive, Dropbox or Google Drive). There is no Kakusei server. Location and public IP are off unless you turn them
  on for each PC.

## Open-source libraries

Kakusei is made with open-source libraries, each the work of its authors and used under its own license. They are listed, with
their license texts, in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), which also comes with the app in its install folder.

## Questions and takedown requests

If you own a name, trademark or other right and think Kakusei uses it wrongly, open an issue on this repository and it will be
looked at promptly.
