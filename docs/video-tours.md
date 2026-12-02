# Video tours and listing photos

Posters add a short walkthrough video to a listing from the InternNest iPhone app. The app checks the video against
the tour rules, compresses it, makes a thumbnail, and uploads both; listings with a tour show a ▶ Tour button.

## How it fits together

```
iPhone app (Capacitor)                                       Supabase
┌──────────────────────────────────────────┐
│ /list page (web)  ──pickVideo()──▶  VideoTourPlugin.swift │
│                                     │ PHPicker            │
│                                     │ ListingMediaKit:       │
│                                     │  inspectVideo  (AVFoundation: size, rotation, codec, fps, audio)
│                                     │  TourSpec.check (10 s–2 min, ≥720p, size; tips for codec/portrait/silence)
│        ◀── report + checks ─────────┘                     │
│        ──prepareTour()──▶  compress (H.264 ≤1080p, fast-start MP4) + best-frame thumbnail
│        ◀── file paths                                     │
│ lib/videoTour.ts: read files, upload ─────────────────────────────▶ listing-tours bucket (owner's folder)
│                   save paths on the listing ──────────────────────▶ listings.tour_video / tour_thumbnail
└──────────────────────────────────────────┘
```

- `ios/ListingMediaKit/`: a Swift package with all the media logic. It has no UIKit or Capacitor code, so it builds and
  is tested on a Mac with just the command-line tools.
- `ios/App/App/VideoTourPlugin.swift`: the Capacitor bridge (picker + calls into ListingMediaKit).
- `ios/App/App/MainViewController.swift`: registers the plugin. `Main.storyboard` now uses this view controller.
- `lib/videoTour.ts`, `components/AddTour.tsx`: the web side.
- `supabase/migrations/20261126_listing_tours.sql`: the bucket, upload rules and listing columns.

## Try it now (no Xcode needed)

```bash
cd ios/ListingMediaKit
swift test                                   # 8 tests: the rules and thumbnail frame picking
# With only the Command Line Tools (no Xcode), point Swift at the Swift Testing plugin:
swift test -Xswiftc -plugin-path -Xswiftc /Library/Developer/CommandLineTools/usr/lib/swift/host/plugins/testing
swift run mediacheck ~/path/to/video.mp4      # report + checks
swift run mediacheck ~/path/to/video.mp4 --prepare /tmp/tour   # also writes the compressed MP4 and thumbnail
```

## Run it in the iPhone app

1. Install **Xcode** from the App Store, then `sudo xcode-select -s /Applications/Xcode.app`.
2. Run the 4th migration (`20261126_listing_tours.sql`) after the other three.
3. `npm run ios` (builds the site, syncs it into the app, opens Xcode).
4. Nothing to set up in Xcode: the project already includes `VideoTourPlugin.swift`, `MainViewController.swift` and the
   local `ListingMediaKit` package, and targets iOS 16 (what the package needs). Xcode resolves the package on first open.
5. Pick an iPhone simulator, press ▶︎. Drag a video file onto the simulator window to add it to Photos (it saves it
   there), so you have one to pick.
6. Sign in, post a listing, and tap **Choose a video** on the success screen.

## What I'd say about it (Apple Services Media Tools interview)

- **The problem:** listings need trust, and a real walkthrough is the strongest signal. Users upload all kinds of
  video (portrait, HEVC, 4K, silent, too long), so it works like a small **delivery pipeline**: validate against a
  spec, normalize, package for streaming.
- **Validation:** AVFoundation's async `load` APIs read size, `preferredTransform` (so portrait phone video is
  measured correctly), codec four-char codes, frame rate and audio tracks. Hard rules block; soft rules are tips,
  because re-encoding fixes codec issues anyway.
- **Normalization:** `AVAssetExportSession` to H.264 ≤1080p with `shouldOptimizeForNetworkUse`, which moves the
  `moov` atom to the front so playback starts before the full download.
- **A real bug I hit:** the first thumbnail was a black frame (a fade-in at 2 s). Now it samples five points and keeps
  the frame with the highest brightness spread, with a unit test for black, flat and detailed frames.
- **Design choices:** media logic in a pure Swift package (testable without a device or UI), a thin native bridge,
  and uploads done from the web side so the signed-in session lives in one place. Storage rules let people write only
  into their own folder, and a database trigger stops a listing from pointing at someone else's video.
- **Next:** HLS packaging for long tours, a web fallback using `<video>` metadata, and an agent that drafts the
  listing description from the tour (with the poster approving it).

## Listing photos (same pipeline)

`ListingMediaKit` prepares photos the way it prepares tours: inspect, check against a spec, normalize.

- `PhotoSpec.swift`: `inspectPhoto` reads size, EXIF orientation, GPS and quality from ImageIO without decoding the full
  image. Rules: at least 600 px on the short side (blocker); dark or blurry (tips; blur is the variance of a Laplacian on
  a 256 px grayscale copy).
- `PhotoPreparer.swift`: `CGImageSourceCreateThumbnailAtIndex` decodes straight to 2048 px with the orientation applied,
  so a 48 MP photo never sits in memory at full size; it's drawn into an sRGB bitmap and written as JPEG with no source
  properties, so EXIF and the GPS location are dropped. Quality steps down (0.82 → 0.72 → 0.6) if it would pass the
  8 MB bucket limit. `preparePhotos` does several, two at a time, in order, and one bad file doesn't stop the rest.
- `ios/App/App/ListingPhotosPlugin.swift`: PHPicker with ordered multi-select, then the steps above. The web side
  (`lib/nativePhotos.ts`, `components/ListingPhotos.tsx`) uploads the prepared JPEGs as they are. On the web and Android,
  `preparePhoto` in `lib/listings.ts` does the same with a canvas.

Try it: `swift run mediacheck ~/Pictures/IMG_1234.HEIC --prepare /tmp/out` (prints size, location, brightness,
sharpness, the checks, and the prepared file).

Tests (17 in all): the tour rules, end-to-end tour preparation on a generated video (fits the limit, falls back to
720p, cleans up on failure and on cancel), and for photos: GPS removed and sRGB JPEG out, portrait orientation applied,
4032×3024 resized to 2048, small/dark/blurry flagged, and several photos returned in order with one bad file.
