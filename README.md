<h1><img src="icons/48.png" width="32" height="32" alt="" align="top"> Supernova for YouTube</h1>

More than 90 small, optional tweaks for YouTube: playback speed and volume on the mouse wheel, default quality, thumbnail and channel filters, comment tools, extra player buttons, a cleaner page. Everything is off until you turn it on.

Available as a Chrome extension and as a userscript for Tampermonkey.

![The settings page](docs/settings.png)

## A continuation of Nova YouTube

Supernova continues [Nova YouTube](https://github.com/raingart/Nova-YouTube-extension) by raingart, whose extension is built on Manifest V2, which current Chrome no longer runs. The plugins are the same; this project repairs and repackages them:

- **Works in current Chrome.** The extension is rewritten for Manifest V3 (Chrome 111 or newer).
- **Fixed for today's YouTube.** Thumbnail filters, title and channel blocking, the compact header and other plugins are updated for the current page markup.
- **New settings page.** All plugins on one screen, in columns by part of the page, one line each, as in Nova. A note says what a plugin or option does when the pointer rests on its title; "Details" writes it under every title. Search, an "enabled" filter, light and dark themes, full keyboard and screen reader support.
- **Light on the page.** Only the plugins you turned on are loaded into a YouTube page; with none on, nothing is.
- **No third-party services.** No remote switch, no shared API keys, no external error form. Plugins that need the YouTube Data API use your own key.

## Install

Pick one. Do not enable both at once.

### Chrome extension

1. Download `supernova-youtube.zip` from the [latest release](https://github.com/ShayorForYou/supernova-youtube/releases/latest) and unpack it to a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unpacked folder.
4. The settings page opens. Enable the plugins you want and press **Save**. Reload the YouTube tabs that are already open.

To update, replace the contents of the folder with the new release and press the reload button of the extension on `chrome://extensions`. Settings are kept.

Later the settings open from the spark button in the top bar of YouTube, next to your account buttons, or from the icon of the extension in the browser toolbar. The button can be hidden in **Other → Hide the Supernova button**.

The extension asks to read and change data on youtube.com: it loads the plugins you enabled into YouTube pages, and nothing else.

Works the same way in Edge, Brave, Vivaldi and other Chromium browsers.

### Userscript (Tampermonkey)

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. In Chrome, open `chrome://extensions`, open the details of Tampermonkey and turn on **Allow User Scripts** (in older versions of Chrome: **Developer mode**). Without it Chrome does not run userscripts.
3. Open [supernova.user.js](https://github.com/ShayorForYou/supernova-youtube/releases/latest/download/supernova.user.js). Tampermonkey offers to install it.
4. Open YouTube and click the spark button in its top bar, or click the Tampermonkey icon and choose **Supernova for YouTube → Settings**. Enable the plugins you want and press **Save**. Reload YouTube.

Tampermonkey updates the script from the latest release by itself. To move or back up your settings, open the settings page and use **Other → Import / Export**. The file is the same as the one of the extension.

Firefox: use the userscript.

## License

[Apache-2.0](LICENSE). Supernova is maintained by [ShayorForYou](https://github.com/ShayorForYou). It is based on Nova YouTube by raingart: see [NOTICE](NOTICE).
