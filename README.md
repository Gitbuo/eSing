<p align="left">
  <img src="./public/assets/aistudio/E_fe28cdcc.png" alt="eSing SVS Logo" width="84" />
</p>

# eSing SVS Editor

A browser-based **Singing Voice Synthesizer (SVS)** modeled after classic desktop vocal DAWs. Edit vocal melodies on a piano roll, paint freehand pitch bends, preview IPA transcriptions across 13 languages, import/export industry vocal formats, and render 44.1 kHz stereo `.wav` mixdowns — all locally in the browser with no backend required.

## Features

- **DAW Workspace** — Matte-charcoal layout with Menu Bar, Transport Counter, Track Arranger, Piano Roll Editor, **SingerPart** Inspector, and bottom Mixer Console.
- **Interactive Track Arranger** — Real miniature piano-roll note previews, shifted harmony region preview, labeled backing chord blocks, per-track Mute/Solo/Power toggles, song length (`+/- bars`) controls, beat sub-ticks, and click-and-drag playhead scrubbing.
- **Piano Roll & Pitch Expression** — Freehand note drawing, resizing, drag-to-move, eraser/cut tool, quantize grid (`1/4`, `1/8`, `1/16`, `OFF`), scale lock, toggleable cyan waveform silhouette overlay, orange continuous pitch curve, and a dedicated drawable parameter lane (`±6 st`).
- **Dual Synthesis Engines**
  - **Formant SVS** — Real-time 4-band Klatt vocal tract morphing driven by IPA phoneme rules with vibrato, legato glide, breathiness, formant shift, robot voice, harmony doubling, and chord pad backing.
  - **eSpeak Vocal** — Powered by [`espeakng.js`](https://www.jsdelivr.com/package/npm/espeakng.js) via CDN, pitch-shifted to match piano-roll notes.
- **13 Languages** — English (`en`), Vietnamese (`vi`), Japanese (`ja`), Korean (`ko`), Chinese (`zh`), French (`fr`), Spanish (`es`), German (`de`), Italian (`it`), Portuguese (`pt`), Russian (`ru`), Thai (`th`), and Indonesian (`id`).
- **Multi-Format Project Support** — Import and export:
  - `.ust` (UTAU)
  - `.ustx` (OpenUtau)
  - `.svp` (Synthesizer V)
  - `.vsqx` / `.vpr` (VOCALOID)
  - `.musicxml` (MusicXML)
  - `.mid` (Standard MIDI File with pitch bend automation)
  - `.esing.json` (native eSing project)
  - `.wav` (Audio Mixdown export, 44.1 kHz stereo)

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Stop |
| `1` | Select tool |
| `2` | Pencil (Draw Note) tool |
| `3` | Pitch Bend brush tool |
| `4` | Eraser / Cut tool |
| `Delete` / `Backspace` | Delete selected note |

## Local Development

```bash
npm install
npm run dev
```

To create a production build:

```bash
npm run build
npm run preview
```

## Free Deployment with GitHub Pages

This repository is pre-configured for free static hosting on **GitHub Pages** (`base: './'` in `vite.config.ts` and `.github/workflows/deploy.yml`).

1. Push your code to the `main` branch on GitHub.
2. Open your repository on GitHub and go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Trigger a push (or run **Actions → Deploy eSing SVS to GitHub Pages → Run workflow**).
5. Your app will be live at `https://<your-username>.github.io/<repo-name>/`.

## License & Attribution

This project is licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see the [LICENSE](./LICENSE) file for details.

- Uses [`espeakng.js`](https://github.com/rhdunn/espeakng.js) / [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0) via jsDelivr CDN.
- Built with React, Vite, TypeScript, Tailwind CSS, and Lucide icons.
