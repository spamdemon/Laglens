# Kakusei Privacy notice

**Version 5 · 22 December 2026**

The short version: Kakusei has no account, no server of its own, no ads and no analytics. What it learns about your PC stays on
your PC, except when you use one of the features listed under "What leaves your PC", and then only what's listed.

This notice is part of Kakusei's [Terms of Use](TERMS.md).

## What stays on your PC

Kakusei keeps its files in `%LOCALAPPDATA%\Kakusei`:

- the change log with what's needed to undo each change (`changes.json`), and cleaned-up files, kept for 3 days (`Holding`);
- network results kept to compare over time, and the My devices settings and check-ins (`devices.json`);
- the Retro page's settings: your games folder, recently played, cheats, patches and creatures, save backups (`saves`), the game
  window's settings (`player\window.json`) and quick saves;
- that you agreed to these terms, and to which version (`terms.json`);
- your look: theme, colours and wallpaper, with copies of the last few pictures or videos you chose as wallpaper (`looks`);
- Music: the folders you added, the list of songs found in them (names, artists, lengths and where each file is) and your
  playlists (`music\library.json`). The songs themselves stay where they are; Kakusei only reads them;
- Spotify, once you connect it: your Spotify app's Client ID and your Spotify display name (`spotify\config.json`);
- your Journal, encrypted with a key made from the journal password you choose, with its automatic backups and the times it was
  opened and locked and wrong passwords were tried (`journal`). Without that password or its recovery key nobody can read it,
  including us, and it's never sent anywhere, not even to Ask Kakusei;
- the Dojo: your levels, XP, best scores, the days you trained and your last 50 games (`dojo\progress.json`), and the texts you
  paste in to practise typing, kept as plain text, not encrypted (`dojo\texts.json`). Ask Kakusei can see your levels and scores,
  never your texts;
- your Books: each book's chapters, notes, goal, words written each day, saved versions and a copy for each of its last 7 writing
  days (`books`). They're plain files, not encrypted (for private writing, use the Journal), and Ask Kakusei only gets counts,
  never titles, names, notes or text. The punctuation and grammar check in Books and the Journal runs on your PC: none of your text
  is sent anywhere for it, and what you ignore in the Journal's check is forgotten when Kakusei closes;
- your Calendar: each event's name, times, place, notes, repeats, skipped days and reminders, the Calendar's settings and its Trash,
  with a copy for each of the last 7 days it changed (`calendar`). They're plain files, not encrypted. A **private** event keeps
  its name, place and notes in your Journal, encrypted; the calendar file keeps only its times. Ask Kakusei only gets times and
  counts from the Calendar, never names, places or notes;
- Kakusei Life: the life you're playing, with its story, and the graveyard of lives that ended (`life`). Ask Kakusei can see the
  game's facts (world, age, power, path) and your best lives, never the story;
- your Anthropic and Roblox API keys, your Spotify sign-in key and your device key, encrypted with Windows (DPAPI), so only your
  Windows account can read them (`secrets`).

Elsewhere on the PC:

- Family controls keep their rules in `C:\Program Files\Kakusei Family`, where only an administrator can change them. The family
  password is kept only as a salted hash (Argon2), never as the password itself.
- The admin password (admin mode) isn't kept on your PC at all: Kakusei.exe contains a salted hash of it (Argon2id), made by
  Kakusei's owner. What you type to unlock is only checked and held in memory while it's unlocked, and is never saved, logged or
  sent anywhere.
- The main window's size and place, the page you were on, the Books editor's settings, the name you co-write under, and which
  kinds of suggestion the Journal's check shows, are kept in `%APPDATA%\app.laglens.desktop` and
  `%LOCALAPPDATA%\app.laglens.desktop`.
- Calendar reminders are shown by Windows as notifications, so Windows keeps them in its notification list until you clear them.
  They say the event's name unless you turn that off in the Calendar's settings; a private event's never does. Which reminders
  were already shown is kept in the window's own storage above.
- Games save next to the game file (`<game>.sav`). Pictures of the game screen go to `Pictures\Kakusei`. Reports you save go where
  you choose.

## What Kakusei looks at

To do its job, Kakusei reads, on your PC only: hardware and Windows information, running and startup apps, Windows settings,
folder sizes, the games folder you choose and its saves, connected controllers, and the iPhone you connect and pair over USB.
Family controls read the recent browsing history of the Windows account they're set on, from a copy of each browser's history
file, to show the parent on that PC.

None of this is uploaded unless you send it with one of the features below.

## What leaves your PC, and when

- **Network and route checks** contact the servers they test (such as Cloudflare's 1.1.1.1, www.microsoft.com, www.google.com,
  www.roblox.com, or a server you enter). Like any website, they see your public IP address.
- **Ask Kakusei** (off until you add your key) sends your questions, and the results of the checks it runs to answer them, to
  Anthropic's API with your key. Kakusei keeps private details out of those results (local paths, keys, exact locations, private
  notes), but anything you type into a question goes to Anthropic. Anthropic charges for each question, and its privacy policy
  applies. Kakusei doesn't keep your conversations after you start a new chat or close the app.
- **Roblox tools** (off until you add your key) call Roblox's Open Cloud APIs with your key.
- **Spotify** (off until you connect it) talks to Spotify (accounts.spotify.com and api.spotify.com) with your sign-in, to show
  and change your playlists, search, and work Spotify's play buttons; cover pictures load from Spotify's picture servers. Spotify
  sees your account, the Spotify app you made, and your IP address, and its privacy policy applies. Music from your own files
  doesn't leave your PC.
- **Send to the developer** opens a form on GitHub in your browser and copies the report to your clipboard, so you can read exactly
  what you'd send. Nothing is sent until you press Submit on GitHub, and then it's public.
- **Updates**: when it opens, Kakusei asks this project's GitHub releases whether there's a new version, and downloads it when you
  choose Update now. GitHub sees your IP address.
- **My devices** (off until you set it up) writes check-ins, encrypted with your device key, to a folder you already sync
  (OneDrive, iCloud Drive, Dropbox or Google Drive), so they go wherever that service keeps your files. There's no Kakusei server.
  A PC's public IP address (looked up at api.ipify.org) and its location are included only if you turn them on for that PC. Map
  links open OpenStreetMap in your browser. Check-ins run on a schedule in Windows Task Scheduler, which the My devices page sets
  up and removes.
- **Co-writing** (only while you share a chapter or join one) sends the chapter's text, your changes, your name, where your cursor
  is, and its own messages to the other PCs in the session, over your local network only: Kakusei only connects to private and
  link-local addresses, never through the internet or a server. It's encrypted with a key made from the join code. While you share,
  your PC announces your chosen name and a port to the local network every 2 seconds so nearby PCs can find it, never the book's
  title or text. Anyone you let in sees the chapter and can copy it, and someone who joins can keep a copy when it ends.
- **Links you click** (help pages, driver downloads, store pages) open in your browser.

## What Kakusei doesn't do

- No account, sign-in or Kakusei server.
- No analytics, telemetry, crash uploads, ads or tracking.
- No email: Kakusei never asks for your email address and never sends you email, newsletters or messages.
- No payments: Kakusei is free, with nothing to buy and no subscription, so it never asks for card or bank details.
- It doesn't sell or share information about you: we never receive it in the first place.

## Cookies and trackers

Kakusei is a desktop app, not a website. It uses no cookies, tracking pixels, fingerprinting, session recording or "heatmaps", and
nothing in it watches how you use it. Its fonts and pictures are built into the app: it doesn't load fonts, scripts or anything
else from Google or other companies when it starts. The app's security settings block that, and its tests check every release
for analytics or tracking code. The only things its window loads from the internet are Spotify's cover pictures, once you
connect Spotify.

The window keeps a few settings in its own storage on your PC (see "Elsewhere on the PC" above). That storage isn't shared with
anyone and isn't used to track you.

## Who makes Kakusei

Kakusei is a free, open-source, non-commercial project published by the GitHub account **spamdemon** at
https://github.com/spamdemon/Laglens. It isn't a company and has no office. Because Kakusei never receives information about you,
there's nothing about you for us to look up, correct, hand over or delete: what Kakusei keeps is on your PC, and you can see and
delete it yourself (see "Deleting your information").

## Children

Kakusei isn't made for children to use on their own, and we collect nothing about anyone, children included: no names, ages,
email addresses or anything else. A parent or guardian sets up family controls, and what they show stays on the family's PC.

Some features connect to another company's account, and those companies have their own age rules. Before Kakusei saves an
Anthropic key, a Roblox key or connects Spotify, it asks you to confirm that you're old enough to agree to that company's terms, or
that a parent or guardian agreed for you. Anthropic only gives API keys to adults, so for Ask Kakusei the key must belong to an
adult.

## Deleting your information

**Your data**, at the bottom of Kakusei's sidebar, shows everything Kakusei keeps on your PC and how big it is, and can delete all of
it at once. It tells you first what can't be undone afterwards, asks you to type DELETE, and then closes Kakusei. Turn family
controls off first: their rules are kept by Windows in an administrator-only folder. Uninstalling Kakusei with **Delete the
application data** ticked removes the same things.

To remove things one at a time instead:

1. If you want Kakusei's changes reversed, undo them on the Changes page first.
2. Remove your API keys on the Ask Kakusei and Roblox pages, disconnect Spotify on the Music page, and leave My devices on its
   page. To take away the Spotify app's access on Spotify's side too, remove it under Manage apps in your Spotify account.
3. Turn family controls off with the family password. To delete your Journal and its backups, choose Erase the journal under Protection
   on its page, or Start over on its lock screen (it goes to the Recycle Bin), or delete the `journal` folder. Encrypted copies you saved elsewhere stay where you put them. To clear the Dojo, use Start over on its Status tab and Delete on each of
   your texts, or delete the `dojo` folder. To delete a book, choose Move to Trash in its settings and then Delete for good in
   Trash on the Books page, or delete the `books` folder. Copies you saved as files, and copies people kept after co-writing with
   you, stay where they are. To delete calendar events, delete them on the Calendar page and then Delete for good in its Trash, or
   delete the `calendar` folder. To clear Kakusei Life, use Clear the graveyard on its Graveyard tab and New life, or delete the
   `life` folder.
4. Uninstall Kakusei from Windows Settings → Apps, then delete `%LOCALAPPDATA%\Kakusei`, `%APPDATA%\app.laglens.desktop` and
   `%LOCALAPPDATA%\app.laglens.desktop`. Save files next to your games and pictures in `Pictures\Kakusei` are yours, and stay.

What you sent to Anthropic, Roblox, Spotify or GitHub is kept under their policies; delete it with them.

## Changes to this notice

The version and date are at the top. When this notice changes, Kakusei shows it and asks you to agree again before you carry on.

## Questions

Open an issue at https://github.com/spamdemon/Laglens/issues. Issues are public, so don't put private information in them.
