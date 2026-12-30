<div align="center">

<img src="icons/128.png" width="72" height="72" alt="">

# Supernova for YouTube

**Make YouTube lighter, cleaner and yours.**<br>
90+ small tweaks. Turn on the ones you like, ignore the rest.

[**Firefox**](https://addons.mozilla.org/firefox/addon/supernova-youtube/) · [**Chrome, Edge, Brave**](#install) · [**Userscript**](#install)

<img src="docs/screenshots/1-player.jpg" alt="The YouTube player with SponsorBlock marks on a purple progress bar, a speed slider and extra buttons" width="820">

</div>

## What you get

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/2-lighter-playback.jpg" alt="Processor load: 189% of one core without Lighter playback, 59% with it"><br>
<b>Lighter playback</b><br>
Less work for your processor on computers that struggle with YouTube's newer video formats.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/4-grid.jpg" alt="A channel page with five videos in a row"><br>
<b>A tidier page</b><br>
Choose how many videos fit in a row. Hide Shorts, the "Watch together" section, streams, mixes and videos you have watched.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/5-dislikes.jpg" alt="The dislike count next to the like button"><br>
<b>Dislikes are back</b><br>
An estimated count from Return YouTube Dislike, next to the like button.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/6-settings.jpg" alt="The settings page with all plugins in four columns"><br>
<b>Simple settings</b><br>
Everything on one page, with search and a note on what each tweak does.
</td>
</tr>
</table>

**SponsorBlock you can undo.** Skips sponsors, intros and outros. Skipped something you wanted? Press <kbd>Enter</kbd>.

<img src="docs/sponsorblock-undo.png" alt="Skipped Ad 0:14. Press Enter to undo" width="350">

**Also popular**

- Default video quality, and a quality menu right in the player
- Speed and volume on the mouse wheel
- Resume videos where you stopped
- Player that stays in view while you scroll
- Block videos by title or channel
- Sort playlists by date, views, length, title or channel, or play them in reverse
- Subtitles you can drag, resize and search
- Preload: load the next minutes of the video, or as much as fits, without skipping
- Listen only: hide the picture to save battery and data
- Smooth mode: smoother scrolling on pages with many comments
- Screenshot, loop and picture-in-picture buttons

## Good to know

- **You are in control.** After a new install only Lighter playback is on. Tweaks that are off are not loaded into YouTube at all.
- **Private.** No tracking, no ads, no account. Tweaks that need another service, such as SponsorBlock or the dislike count, contact it only if you turn them on. The version installed from the zip asks GitHub once a day if there is a new release. You can turn that off in **Other**.
- **Free and open source.** Settings can be exported and imported.

## Install

| | |
|---|---|
| **Firefox** 140+ | [Add it from addons.mozilla.org](https://addons.mozilla.org/firefox/addon/supernova-youtube/) |
| **Chrome, Edge, Brave** 111+ | [Download the zip](https://github.com/ShayorForYou/supernova-youtube/releases/latest) and follow the steps below |
| **Tampermonkey** | [Install the userscript](https://github.com/ShayorForYou/supernova-youtube/releases/latest/download/supernova.user.js) |

Then click the spark button at the top of YouTube, turn on what you like, press **Save** and reload the page. Use only one version at a time.

<details>
<summary><b>Chrome, Edge, Brave: step by step</b></summary>

1. Download `supernova-youtube.zip` from the [latest release](https://github.com/ShayorForYou/supernova-youtube/releases/latest) and unpack it to a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder.

To update, click the new version at the top of the settings. The first time, choose the folder from step 1. After that it only takes **Update now**. Your settings are kept.

In Brave, first set `brave://flags/#file-system-access-api` to **Enabled** and restart it. Or update by hand: replace the contents of the folder with the new release and press the reload button of the extension on `chrome://extensions`.

</details>

<details>
<summary><b>Tampermonkey: step by step</b></summary>

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. In Chrome, open `chrome://extensions`, open the details of Tampermonkey and turn on **Allow User Scripts** (in older versions: **Developer mode**).
3. Open [supernova.user.js](https://github.com/ShayorForYou/supernova-youtube/releases/latest/download/supernova.user.js) and confirm. It updates by itself.

</details>

<details>
<summary><b>More about Lighter playback</b></summary>

YouTube sends most videos in AV1 or VP9. Many computers can only play those on the processor. Lighter playback picks a format your video card can play, usually H.264, and changes nothing if your card already plays them all.

Measured with a 1080p60 video in Brave, on a laptop with an Intel i5-6300U: processor load went from 189% to 59% of one core, dropped frames from 701 to 7. Your result depends on your device.

| Video format | Choose it if |
| --- | --- |
| **Automatic** | You are not sure. It checks your computer and skips only what is hard for it |
| **Skip AV1** | Videos stutter, the computer gets hot or the fan is loud. 4K still works |
| **Only H.264** | Skip AV1 did not help, or the computer is old. Up to 1080p, uses more internet |

H.264 goes up to 1080p. The automatic mode keeps VP9 if you chose more than 1080p in **Video quality**, or if you do not use that plugin and your screen is sharper than 1080p. If 1440p or 4K is missing from the menu, turn Lighter playback off.

If you had Supernova before version 2.0.1, turn it on yourself: **Player → Lighter playback (video codec)**.

</details>

## Credits

Supernova continues [Nova YouTube](https://github.com/raingart/Nova-YouTube-extension) by raingart, repaired for today's YouTube and current browsers. Maintained by [ShayorForYou](https://github.com/ShayorForYou) under [Apache-2.0](LICENSE), see [NOTICE](NOTICE).

Found a problem or have an idea? [Open an issue](https://github.com/ShayorForYou/supernova-youtube/issues).
