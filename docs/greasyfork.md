More than 90 small, optional tweaks for YouTube. You choose what to turn on: after the install only lighter video playback is on.

<a href="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/1-player.jpg"><img src="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/1-player.jpg" alt="The player with SponsorBlock marks on the progress bar, a speed slider and extra buttons" width="100%"></a>

This is a continuation of [Nova YouTube](https://github.com/raingart/Nova-YouTube-extension) by raingart, which is no longer available here. The plugins are raingart's work; this project repairs them for today's YouTube and keeps them maintained. The license is Apache-2.0, as in the original.

## What it can do

- Lighter playback: videos come in a format your video card can play, instead of AV1/VP9 on the processor. On after the install. It cut processor load from 189% to 59% of a core in our test
- Player: default quality, speed and volume on the mouse wheel, resume where you stopped, theater mode, pinned player while scrolling, SponsorBlock with undo on Enter
- Player controls: extra buttons such as loop and screenshot, time remaining, custom subtitles you can drag and search, loading the next minutes ahead, hotkeys
- Thumbnails: hide Shorts (home, search, subscriptions, the menu), the "Watch together" and Playables sections, live streams, mixes and watched videos, block by title or channel, more thumbnails in a row
- Below the video: full publication date, dislike count, transcript, expanded description
- Comments, sidebar, playlists and header: hide or collapse them, sort comments, playlist duration, compact header

## What it looks like

<a href="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/2-lighter-playback.jpg"><img src="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/2-lighter-playback.jpg" alt="Processor load: 189% of one core without Lighter playback, 59% with it" width="49%"></a>
<a href="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/4-grid.jpg"><img src="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/4-grid.jpg" alt="A channel page with five videos in a row" width="49%"></a>
<a href="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/5-dislikes.jpg"><img src="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/5-dislikes.jpg" alt="The dislike count next to the like button" width="49%"></a>
<a href="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/6-settings.jpg"><img src="https://raw.githubusercontent.com/ShayorForYou/supernova-youtube/main/docs/screenshots/6-settings.jpg" alt="The settings page with all plugins in four columns" width="49%"></a>

## How to use

1. Install the script and open YouTube.
2. Click the spark button in the top bar of YouTube, or Settings in the menu of your script manager.
3. Turn on the plugins you want, press Save and reload YouTube.

Settings can be exported to a file and imported back on the Other tab of the settings page.

## Good to know

- No tracking and no ads.
- The settings page is a separate page hosted on GitHub Pages. The settings themselves stay in your script manager.
- Only plugins you turned on make requests: [SponsorBlock](https://sponsor.ajay.app), [Return YouTube Dislike](https://returnyoutubedislike.com) and the YouTube Data API.
- Tested in Chrome and Brave with Tampermonkey.

## Links

- [Source code](https://github.com/ShayorForYou/supernova-youtube)
- [Report a bug](https://github.com/ShayorForYou/supernova-youtube/issues)
