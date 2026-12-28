# Setlist

A band setlist where every song shows its lyrics, colour-coded bars for which instruments play on each line and what they play, and stems you can solo with one tap. It's a plain static site: no build step and no accounts. It runs free on GitHub Pages.

## Using it

- **Tap a coloured bar** (or the coloured lane at the left of a line) to solo that instrument's stem from that line. Tap it again to pause.
- **Tap a lyric** to play the full band from that line. Tap a section heading to start from that section.
- **M / S** in the legend mute or solo instruments. You can solo several at once.
- **My part** (top right) labels your instrument on every line and dims everyone else. Each bandmate's phone remembers their own choice.
- **Follow** keeps the current line in view while it plays. Space bar plays and pauses.

## The band and the set order

`songs/setlist.txt` holds the band's name, the band roster (every part, with its colour) and the order of the set:

```
title: Osher Shimoni

band:
vox     | Vocals          | #e08a80
ac      | Acoustic guitar | #c9a46e
...

songs:
cvs.txt
dragon-dance.txt
```

Every song uses the same roster, so each instrument has the same column and colour in every song. Use those ids (`vox`, `bgv`, `ac`, `el`, `bass`, `drums`, `aux`) in the `>` lines. `> all` means every instrument except the singers.

A song with no `>` lines yet shows just its lyrics, marked "Arrangement not added yet". Add `tags: Bari` (comma-separated) to a song for small labels on the home page, and `artist:` for covers.

## Adding a song

1. Make a text file in `songs/`, for example `songs/my-song.txt`.
2. Add its file name under `songs:` in `songs/setlist.txt`, where you play it in the set.
3. Put its stems in `stems/my-song/` (the folder name matches the song file name). MP3 keeps the files small.

### Song file format

```
title: My Song
artist: Original
key: E minor
bpm: 96
length: 3:40
notes: Anything the band needs to know (count-in, cues…)

demo: demo.m4a | Full band demo
// repeat the demo: line for a second player; the "| label" is optional

instruments:
// only needed for stems: id | name | colour | stem file
vox     |         |                   | vocals.mp3
bass    |         |                   | bass.mp3

[Intro] 0:00
> el: riff, clean | drums: toms only
(instrumental)

[Verse 1] 0:14
> vox | el: palm-muted 8ths | bass: roots | drums: hats + kick
0:14 First line of lyrics
0:18 Second line of lyrics
> + keys: pad comes in
0:22 Third line
> - drums
0:26 Fourth line, drums drop out
```

- `[Section] 0:14` starts a section. The time is optional.
- `> a: what they play | b: …` sets **who's playing** from here on. It stays until you change it:
  - `>` replaces the whole list,
  - `> +` adds or changes instruments,
  - `> -` removes them.
- A line that starts with a time (`0:18`) is where that line begins in the stems, so tapping it jumps there. Lines without a time are spaced evenly between the times around them.
- `(instrumental)` or any text in brackets shows as a non-lyric line.
- Lines starting with `//` are comments.
- You can leave colours out. Common names (vox, gtr, bass, drums, keys, sax…) get a colour automatically.
- An instrument with no stem file still shows its parts. It just can't be played.

All stems for a song must start at the same moment (export them from your DAW from bar 1), so they stay in sync.


## Running it on your computer

Browsers won't load the song files from a double-clicked `index.html`, so serve the folder instead. This small server also supports seeking in the audio:

```bash
python3 serve.py
```

Then open http://localhost:8000.

## Putting it online (GitHub Pages)

1. Make a new repository on github.com and push this folder to it.
2. In the repository, open **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, then pick `main` and `/ (root)`.
3. After a minute the site is live at `https://<your-username>.github.io/<repo-name>/`. Send that link to the band.

To update a song later, edit its file on github.com (the pencil icon) or push from your computer. The site refreshes within a minute or two.

**Privacy:** on a free GitHub account, Pages sites come from public repositories, so anyone who finds the link or the repo can hear the stems. For unreleased material, keep the repo private and host the site on GitHub Pages with a paid plan, or use Netlify or Cloudflare Pages connected to a private repo (both free).

GitHub refuses files over 100 MB. MP3 stems are usually far below that.
