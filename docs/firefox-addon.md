# Texts for the listing on addons.mozilla.org

Copy each part into the field with the same name.

## Name

Supernova for YouTube

## Summary

90+ optional tweaks for YouTube: player, playback speed, quality, thumbnails, comments and more. You choose what to turn on. A continuation of Nova YouTube by raingart.

## Description

More than 90 small, optional tweaks for YouTube. You choose what to turn on.

This is a continuation of Nova YouTube by raingart. The plugins are raingart's work; this project repairs them for today's YouTube and keeps them maintained.

What it can do:

- Lighter playback: videos come in a format your video card can play, instead of AV1/VP9 on the processor. On after the install. It cut processor load from 189% to 59% of a core in our test
- Player: default quality, speed and volume on the mouse wheel, resume where you stopped, theater mode, pinned player while scrolling, SponsorBlock with undo on Enter
- Player controls: extra buttons such as loop and screenshot, time remaining, custom subtitles you can drag and search, loading the next minutes ahead, hotkeys, your own color of the progress bar
- Thumbnails: hide Shorts (home, search, subscriptions, the menu), the "Watch together" and Playables sections, live streams, mixes and watched videos, block by title or channel, more thumbnails in a row
- Below the video: full publication date, dislike count, transcript, expanded description
- Smooth mode: smoother scrolling on pages with many comments
- Comments, sidebar, playlists and header: hide or collapse them, sort comments, playlist duration, compact header

How to use: click the spark button in the top bar of YouTube or the icon of the add-on, turn on the plugins you want, press Save and reload YouTube.

Only the plugins you turned on are loaded into YouTube pages. No tracking and no ads. Settings can be exported to a file and imported back.

## Categories

Photos, Music & Videos. Second choice: Appearance.

## Other fields

- License: Apache License 2.0
- Homepage: https://github.com/ShayorForYou/supernova-youtube
- Support site: https://github.com/ShayorForYou/supernova-youtube/issues
- Screenshots: see below
- This add-on is experimental: no. Requires payment: no.
- Privacy policy: not needed, the add-on declares that it collects no data. If the form asks for one, use the text below.

## Screenshots

Upload the files from docs/screenshots/ in this order, each with its caption.

1. 1-player.jpg: SponsorBlock segments on the seekbar, your own progress bar colors, speed and quality in the player
2. 2-lighter-playback.jpg: Lighter playback: less work for the processor. On after the install
3. 3-quality-menu.jpg: Pick the video quality from a menu right in the player
4. 4-grid.jpg: Choose how many videos fit in a row, from 2 to 10
5. 5-dislikes.jpg: The dislike count is back, estimated by Return YouTube Dislike
6. 6-settings.jpg: 90+ tweaks, you choose what is on. Only the ones you turn on are loaded into YouTube

## Privacy policy

Supernova for YouTube collects no data and has no server. Your settings are kept in the storage of your browser (and in Firefox Sync, if you use it). Some plugins, only when you turn them on, send the id of the video you watch to the service they are made for: SponsorBlock (sponsor.ajay.app), Return YouTube Dislike (returnyoutubedislikeapi.com) and the YouTube Data API (googleapis.com).

## Notes to reviewer

The add-on works on youtube.com without an account. On install it opens its settings page; only the plugin "Lighter playback (video codec)" is on, every other one is off until it is enabled there and saved. That plugin answers "not supported" to YouTube for the codecs the device does not decode in hardware; it sends no requests and reads no data.

Source code: the uploaded archive is the repository at the tag of this version (https://github.com/ShayorForYou/supernova-youtube).

Build, on any OS with Node.js 22 or newer and npm:

    npm ci
    npm run build

The result is in dist/firefox/ and dist/supernova-youtube-firefox-v<version>.zip, the same as the uploaded file. The build (scripts/build.mjs, scripts/slim.mjs) does no bundling and no renaming. It removes comments and extra whitespace from the scripts that are loaded into YouTube pages (js/plugins-container.js, js/plugins.js, js/main.js, plugins/), removes from the plugins their texts for the settings page and writes those to js/plugins-meta.js. All other files are copied as they are. The only build dependencies that touch the code are acorn (to find comments) and fflate (zip).

Permissions:
- storage: the settings.
- scripting: the background script registers a content script (world MAIN) with only the plugins the user enabled, see js/background.js.
- host permissions for YouTube: the pages where the plugins run.

No remote code is loaded or executed. innerHTML is used by plugins to build their own controls from fixed templates inside YouTube pages.
