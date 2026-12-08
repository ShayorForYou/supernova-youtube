**Supernova for YouTube** is more than 90 small, optional tweaks for YouTube. Everything is off until you turn it on.

It is a continuation of **Nova YouTube** by [raingart](https://github.com/raingart/Nova-YouTube-extension), which is no longer available here. The plugins are raingart's work; this project repairs them for today's YouTube and keeps them maintained. Apache-2.0, as the original.

## What it can do

- **Player**: default quality, playback speed and volume on the mouse wheel, remember the position, theater mode, pin the player while scrolling, zoom, SponsorBlock
- **Player controls**: extra buttons (loop, screenshot, picture in picture and others), jump by chapters, time remaining, custom subtitles, shortcuts that always work
- **Thumbnails**: hide Shorts, live streams, mixes and watched videos, block by title or channel, real preview images instead of clickbait, more thumbnails in a row
- **Below the video**: publication date in your format, Return YouTube Dislike, transcript, expanded description, hide the buttons you do not use
- **Comments, sidebar, playlist, header**: hide or collapse them, sort comments, playlist duration, reverse order, a compact header
- A settings page with search, where every plugin and option says what it does

## How to use

1. Install the script and open YouTube.
2. Click the spark button in the top bar of YouTube, or **Settings** in the menu of your script manager.
3. Turn on the plugins you want and press **Save**. Reload YouTube.

Settings can be exported to a file and imported back: **Other → Settings transfer** on the settings page.

## Good to know

- The settings page is a separate page (GitHub Pages). It has no access to your data: the script itself keeps the settings in your script manager and gives them to the page.
- No tracking, no ads, no remote switches. A few plugins read the YouTube Data API; you can give them your own key on the **Other** tab.
- Requests are made only by the plugins that need them and only when they are on: SponsorBlock (sponsor.ajay.app), Return YouTube Dislike (returnyoutubedislikeapi.com), the YouTube Data API.
- Tested in Chrome and Brave with Tampermonkey.

Source code, bug reports and the changes since Nova YouTube: [github.com/ShayorForYou/supernova-youtube](https://github.com/ShayorForYou/supernova-youtube)
