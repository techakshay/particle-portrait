# जय श्री राम! 🙏 — text mosaic reel

"जय श्री राम" written 10,800 times (108 × 100, a hundred rounds of the mala),
until the words become Hanuman ji. A 9:16 reel-style page:

1. Opens on a few big glowing lines of the phrase.
2. Pulls back as they multiply into 10,800 tiny copies, and the picture shows through the letters.
3. Tours मुख → गदा → हृदय (Rama and Sita in his heart), with highlighted words.
4. Ends on **जय श्री राम! 🙏** with a shimmer running through the text.

The code panel types itself in sync, and the HUD counts words and malas.

## Run locally

```bash
python3 -m http.server 5179
```

Open http://localhost:5179/jai-shri-ram/

## Export the video

With the local server running:

```bash
node jai-shri-ram/tools/record.mjs exports/jai-shri-ram-reel.mp4
```

This renders a 1080×1920, 30 fps MP4 frame by frame with headless Chrome and ffmpeg, about a minute on a recent Mac.
You can also just screen-record the page on a phone.
Tap/click or press `R` to replay, and add `?loop` to restart automatically.

## Customise

Everything is in `config.js`: image, phrase and its variants, word count, caption, closing line,
handle, and the camera stops (`intro` and `chapters`, in 0–1 image coordinates).
`?t=12` jumps the timeline, which helps when adjusting.
