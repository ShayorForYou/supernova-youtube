/* global exportFunction, cloneInto -- Firefox: API of the sandbox of a userscript */
// for test:
// https://www.youtube.com/watch?v=aqz-KE-bpKQ - AV1 by default (1080p60, 4K)
// https://www.youtube.com/watch?v=LXb3EKWsInQ - VP9 by default
// "Stats for nerds" (right click on the video) shows the codec that plays: av01, vp09 or avc1

// YouTube picks AV1 or VP9 even when the video card cannot decode them: then the processor does it.
// On a laptop without AV1/VP9 decoding in hardware (Intel HD 520) 1080p60 took 3 times more processor time
// with AV1 or VP9 than with H.264, that the video card decodes.
// The player asks the browser which formats it can play. The plugin answers "no" for the avoided codecs,
// and YouTube takes the next one. It must answer before the player asks first: the work is done
// in "_document_start", that is called as soon as the settings are known, before the page is loaded.

window.nova_plugins.push({
   id: 'video-codec',
   title: 'Lighter playback (video codec)',
   run_on_pages: 'watch, embed',
   section: 'player',
   desc: 'Less heat, less fan noise and a longer battery life: YouTube sends videos in a format that is easy for your computer to play. If you are not sure, turn it on and leave it on Automatic',
   _document_start: user_settings => {

      // alt1 - https://github.com/erkserkserks/h264ify
      // alt2 - https://github.com/alextrv/enhanced-h264ify

      const
         win = (typeof unsafeWindow == 'object' && unsafeWindow) || window,
         MODE = user_settings.video_codec_avoid || 'auto',
         CACHE_NAME = 'nova-video-codec-auto',
         FAILED_NAME = 'nova-video-codec-failed',
         FAILED_DAYS = 7,
         // a family of codecs by the name in the "codecs" parameter: "av01.0.08M.08", "vp09.00.40.08", "vp9", "avc1.4d401f"
         FAMILY = {
            av1: codec => codec.startsWith('av01'),
            vp9: codec => codec == 'vp9' || codec.startsWith('vp9.') || codec.startsWith('vp09'),
         },
         // for the check of the device. 1080p, 8 bit
         PROBE = {
            av1: 'video/mp4; codecs="av01.0.08M.08"',
            vp9: 'video/webm; codecs="vp09.00.40.08"',
            h264: 'video/mp4; codecs="avc1.4d4028"',
         },
         MediaSourceAPI = win.MediaSource,
         isTypeSupported = MediaSourceAPI?.isTypeSupported?.bind(MediaSourceAPI),
         decodingInfo = win.navigator.mediaCapabilities?.decodingInfo?.bind(win.navigator.mediaCapabilities);

      if (!isTypeSupported || isFailedBefore()) return;

      // the browser can play without the avoided codecs: never leave the player without a video format
      const canPlay = family => isTypeSupported(PROBE[family]);

      // families of codecs that are answered "not supported"
      let avoid = [];

      switch (MODE) {
         case 'av1':
            avoid = keepPlayable(['av1']);
            break;

         case 'av1-vp9':
            avoid = keepPlayable(['av1', 'vp9']);
            break;

         // codecs that the device decodes without the processor. The browser answers it asynchronously:
         // until then the answer of the last page (the device does not change)
         default:
            avoid = keepQuality(keepPlayable(readCache()));
            detectHardware()
               .then(families => {
                  families = keepPlayable(families);
                  writeCache(families);
                  avoid = keepQuality(families);
               })
               .catch(err => console.warn('video-codec: the device check failed:', err));
            break;
      }

      hook();
      restoreOnFailure();

      function keepPlayable(families) {
         if (!Array.isArray(families)) return [];
         const
            result = families.filter(family => FAMILY[family]),
            rest = ['av1', 'vp9', 'h264'].filter(family => !result.includes(family));
         // H.264 is the last one: without it only AV1 is avoided, and only if VP9 can play
         if (!rest.some(canPlay)) {
            return (result.includes('av1') && canPlay('vp9')) ? ['av1'] : [];
         }
         return result;
      }

      // YouTube has H.264 up to 1080p: without VP9 the higher qualities are gone from the menu of the player.
      // VP9 is not avoided if they are useful: chosen in the plugin "video-quality",
      // or, without that plugin, the screen is sharper than 1080p
      function keepQuality(families) {
         const
            ABOVE_1080 = ['highres', 'hd2880', 'hd2160', 'hd1440'],
            screenLines = Math.min(win.screen?.width, win.screen?.height) * (win.devicePixelRatio || 1),
            wantsAbove1080 = user_settings.hasOwnProperty('video-quality')
               ? [user_settings.video_quality, user_settings.video_quality_for_fullscreen, user_settings.video_quality_for_music]
                  .some(quality => ABOVE_1080.includes(quality))
               : screenLines > 1200; // 1920x1200 is still a 1080p screen

         return wantsAbove1080 ? families.filter(family => family != 'vp9') : families;
      }

      async function detectHardware() {
         if (!decodingInfo) return [];

         const check = family => decodingInfo({
            type: 'media-source',
            video: { contentType: PROBE[family], width: 1920, height: 1080, bitrate: 4_000_000, framerate: 30 },
         })
            .then(info => info.supported && info.powerEfficient)
            .catch(() => false);

         const [av1, vp9, h264] = await Promise.all(['av1', 'vp9', 'h264'].map(check));
         const result = [];
         // only if a codec that the device decodes is left: else avoiding gives nothing
         if (!av1 && (vp9 || h264)) result.push('av1');
         if (!vp9 && h264) result.push('vp9');
         return result;
      }

      function readCache() {
         try {
            return JSON.parse(localStorage.getItem(CACHE_NAME));
         } catch {
            return []; // no access to localStorage (sandboxed iframe) or damaged
         }
      }

      function writeCache(families) {
         try {
            localStorage.setItem(CACHE_NAME, JSON.stringify(families));
         } catch { }
      }

      // The device says that it decodes a codec, and then it fails (seen on Android: VP9 is broken, AV1 plays).
      // A video that plays with more processor time is better than no video: all the codecs are allowed again
      function restoreOnFailure() {
         win.document.addEventListener('error', ({ target }) => {
            if (!avoid.length || target?.localName != 'video' || target.error?.code != 3) return; // MEDIA_ERR_DECODE
            console.warn('video-codec: the video cannot be decoded, all codecs are allowed again:', target.error.message);
            avoid = [];
            const time = target.currentTime;
            try {
               localStorage.setItem(FAILED_NAME, Date.now());
            } catch { }
            // the player asks for the codecs again only when it loads a video
            const player = target.closest('#movie_player');
            const videoId = player?.getVideoData?.().video_id;
            if (videoId) setTimeout(() => player.loadVideoById(videoId, time));
         }, true);
      }

      // not forever: it could be a single failure, or the device got an update
      function isFailedBefore() {
         try {
            return Date.now() - localStorage.getItem(FAILED_NAME) < FAILED_DAYS * 24 * 60 * 60 * 1000;
         } catch {
            return false;
         }
      }

      function isAvoided(type) {
         if (!avoid.length || typeof type != 'string') return false;
         // 'video/webm; codecs="vp09.00.51.08.01.01.01.01.00"; width=1920' => ['vp09.00.51.08.01.01.01.01.00']
         const codecs = type.match(/codecs\s*=\s*"?([^";]+)/i)?.[1]
            .split(',').map(codec => codec.trim().toLowerCase()) || [];
         return codecs.some(codec => avoid.some(family => FAMILY[family](codec)));
      }

      function hook() {
         // A userscript in Firefox may run in a sandbox: the page can call its functions and read its objects
         // only after they are given to the page
         const
            toPage = fn => (typeof exportFunction == 'function') ? exportFunction(fn, win) : fn,
            objectToPage = obj => (typeof cloneInto == 'function') ? cloneInto(obj, win) : obj;

         // Media Source Extensions: the player of YouTube
         [MediaSourceAPI, win.ManagedMediaSource].forEach(api => {
            if (typeof api?.isTypeSupported != 'function') return;
            const original = api.isTypeSupported;
            api.isTypeSupported = toPage(function (type) {
               return isAvoided(type) ? false : original.apply(this, arguments);
            });
         });

         // <video src>
         const proto = win.HTMLMediaElement?.prototype;
         if (typeof proto?.canPlayType == 'function') {
            const original = proto.canPlayType;
            proto.canPlayType = toPage(function (type) {
               return isAvoided(type) ? '' : original.apply(this, arguments);
            });
         }

         // asked for AV1 by YouTube
         const capabilities = win.navigator.mediaCapabilities;
         if (typeof capabilities?.decodingInfo == 'function') {
            const original = capabilities.decodingInfo;
            capabilities.decodingInfo = toPage(function (config) {
               return isAvoided(config?.video?.contentType)
                  ? win.Promise.resolve(objectToPage({ supported: false, smooth: false, powerEfficient: false, keySystemAccess: null }))
                  : original.apply(this, arguments);
            });
         }
      }
   },
   // everything is done before the page is loaded (see "_document_start")
   _runtime: () => { },
   options: {
      video_codec_avoid: {
         _tagName: 'select',
         label: 'Video format',
         // one line for each choice: the settings page shows them all the time
         title: [
            'Automatic: checks your computer and skips only the formats that are hard for it to play. Start here',
            'Skip AV1: if videos stutter, the computer gets hot or the fan is loud. AV1 is the newest and hardest format. 4K still works',
            'Only H.264: if Skip AV1 did not help, or the computer is old. The easiest format, but the quality is up to 1080p and it uses more internet',
         ].join('\n'),
         options: [
            { label: 'Automatic (recommended)', value: 'auto', selected: true },
            { label: 'Skip AV1', value: 'av1' },
            { label: 'Only H.264', value: 'av1-vp9' },
         ],
      },
   },
});
