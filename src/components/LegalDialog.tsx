import { useState } from "react";
import termsText from "../../TERMS.md?raw";
import privacyText from "../../PRIVACY.md?raw";
import { isDesktop, openShortcut } from "../api";
import { errMsg } from "../format";
import { Markdown } from "./Markdown";
import { Modal } from "./Modal";
import { unwrap } from "./TermsGate";

/**
 * The legal notices in short: the Terms of Use and Privacy notice (readable
 * in full here), the license, no warranty, trademarks, and what Kakusei
 * leaves to the user (their own games, saves and art). The full notices are
 * LEGAL.md and THIRD-PARTY-NOTICES.md, shipped with the app and on GitHub.
 */
export function LegalDialog(props: { version: string; onClose: () => void; notify: (m: string) => void }) {
  const [doc, setDoc] = useState<"terms" | "privacy" | null>(null);
  const open = (id: "legalNotices" | "thirdPartyNotices") => {
    if (!isDesktop) {
      props.notify("The preview can't open links. In the app this opens the notices on GitHub.");
      return;
    }
    openShortcut(id).catch((e) => props.notify(errMsg(e)));
  };
  if (doc) {
    return (
      <Modal
        title={doc === "terms" ? "Terms of Use" : "Privacy notice"}
        wide
        onClose={props.onClose}
        footer={
          <>
            <button className="btn" onClick={() => setDoc(doc === "terms" ? "privacy" : "terms")}>
              {doc === "terms" ? "Privacy notice" : "Terms of Use"}
            </button>
            <button className="btn" onClick={() => setDoc(null)}>
              Back
            </button>
            <button className="btn primary" onClick={props.onClose}>
              Done
            </button>
          </>
        }
      >
        <div className="terms-text legal-doc" tabIndex={0}>
          <Markdown text={unwrap(doc === "terms" ? termsText : privacyText)} />
        </div>
      </Modal>
    );
  }
  return (
    <Modal
      title="Legal"
      wide
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={() => open("thirdPartyNotices")}>
            Third-party licenses
          </button>
          <button className="btn" onClick={() => open("legalNotices")}>
            Read the full legal notices
          </button>
          <button className="btn primary" onClick={props.onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="legal">
        <p>
          <strong>Kakusei {props.version}</strong> is free software under the MIT License. It comes <strong>as is, without warranty</strong>:
          every change it makes to Windows is logged and can be undone from Changes, but you use it at your own risk.
        </p>
        <h4>Terms of Use and Privacy</h4>
        <p>
          Using Kakusei means agreeing to its{" "}
          <button className="linkish" onClick={() => setDoc("terms")}>
            Terms of Use
          </button>{" "}
          and{" "}
          <button className="linkish" onClick={() => setDoc("privacy")}>
            Privacy notice
          </button>
          , which you agreed to when Kakusei first opened. In short: no account, ads or analytics; what Kakusei learns about your PC
          stays on it unless you use a feature that sends something; your own games only; family controls and My devices only for
          devices you own or look after, never in secret.
        </p>
        <h4>Not affiliated</h4>
        <p>
          Kakusei is an independent project. It isn't made, sponsored or endorsed by Microsoft, Apple, Sony Interactive Entertainment,
          Nintendo, The Pokémon Company, Creatures Inc., GAME FREAK inc., Sega, Roblox Corporation, Epic Games, Valve, Spotify, Discord, Google,
          Anthropic, GitHub, the W3C or any other company it works with. Their names and trademarks (such as Windows, iPhone, PlayStation, Game Boy,
          Pokémon, Roblox, Fortnite, Spotify, Microsoft Word and EPUB) belong to them and are used only to say what Kakusei works with.
        </p>
        <h4>Your games, saves and art</h4>
        <p>
          Kakusei includes no games, BIOS files, patches, or Pokémon or other characters' artwork, and downloads none of them, nor any
          emulator core. Use only game files you have the right to use, such as copies of games you own where your country's law allows
          it, or homebrew. The cheats, mods, save editor and creature maker change only your own files on this PC, and save backups stay
          on this PC. Pictures you add to the creature maker should be your own drawings or art you have permission to use; don't share
          games or other people's art.
        </p>
        <h4>Kakusei Life</h4>
        <p>
          Kakusei Life's worlds, people, powers and rules are Kakusei's own. It isn't affiliated with or based on the characters, names or
          stories of any anime, manga, comic, book or game, or any life-simulation game.
        </p>
        <h4>Built-in emulator</h4>
        <p>
          Kakusei includes mGBA's libretro core (0.10.5), built unchanged from mGBA's official source. mGBA is free software by its
          developers under the Mozilla Public License 2.0, and its core contains blip_buf (LGPL 2.1) and inih (BSD); their licenses and
          source are in Third-party licenses. It's off until an admin turns it on and confirms the games played are their own or free
          homebrew. A core you add with Add a core file… is used instead of it.
        </p>
        <h4>Online services</h4>
        <p>
          Ask Kakusei sends your questions to Anthropic with your own API key, which costs money per question; Roblox tools use your own
          Roblox key; Spotify in Music uses a Spotify app you make, signs in to your account, and plays through Spotify (nothing is
          downloaded); Send to the developer posts a public GitHub issue. Each service's own terms apply.
        </p>
        <p className="muted small-text">
          Kakusei is made with open-source libraries, each under its own license (Third-party licenses). The notices also come with the app,
          in its install folder. This is general information, not legal advice.
        </p>
      </div>
    </Modal>
  );
}
