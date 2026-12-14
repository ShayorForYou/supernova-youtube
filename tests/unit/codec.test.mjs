// The plugin "video-codec" (plugins/player/codec.js) in a simulated browser: what it answers the player
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from '../../scripts/build.mjs';

const source = (await readFile(path.join(ROOT, 'plugins/player/codec.js'), 'utf8')).replaceAll('\r\n', '\n');

const
   AV1 = 'video/mp4; codecs="av01.0.09M.08"; width=1920; height=1080; framerate=60',
   VP9 = 'video/webm; codecs="vp09.00.51.08.01.01.01.01.00"; width=1920; height=1080',
   VP9_SHORT = 'video/webm; codecs="vp9"',
   H264 = 'video/mp4; codecs="avc1.64002A"',
   OPUS = 'audio/webm; codecs="opus"',
   AAC = 'audio/mp4; codecs="mp4a.40.2"';

const familyOf = type => /av01/.test(type) ? 'av1' : /vp0?9/.test(type) ? 'vp9' : /avc1/.test(type) ? 'h264' : 'other';

/**
 * @param {object} settings - user settings
 * @param {string[]} supported - families the browser plays
 * @param {string[]} hardware - families the device decodes in hardware ("powerEfficient")
 * @param {*} cache - the stored answer of the last page
 */
async function run({ settings = {}, screen = { width: 1920, height: 1080 }, dpr = 1, supported = ['av1', 'vp9', 'h264'], hardware = [], cache, failed } = {}) {
   const store = cache === undefined ? {} : { 'nova-video-codec-auto': JSON.stringify(cache) };
   if (failed) store['nova-video-codec-failed'] = String(failed);
   const listeners = {};
   const window = {
      document: { addEventListener: (name, listener) => { listeners[name] = listener; } },
      nova_plugins: [],
      screen, devicePixelRatio: dpr,
      Promise,
      MediaSource: { isTypeSupported: type => familyOf(type) == 'other' || supported.includes(familyOf(type)) },
      HTMLMediaElement: { prototype: { canPlayType(type) { return supported.includes(familyOf(type)) || familyOf(type) == 'other' ? 'probably' : ''; } } },
      navigator: {
         mediaCapabilities: {
            decodingInfo: async config => {
               const family = familyOf(config.video.contentType);
               return { supported: supported.includes(family), smooth: true, powerEfficient: hardware.includes(family) };
            },
         },
      },
   };
   const localStorage = {
      getItem: key => store[key] ?? null,
      setItem: (key, value) => { store[key] = String(value); },
   };
   vm.runInNewContext(source, { window, localStorage, console: { ...console, warn() { } }, setTimeout });
   const plugin = window.nova_plugins[0];
   plugin._document_start({ 'video-codec': 'on', ...settings });

   const answers = () => ({
      av1: window.MediaSource.isTypeSupported(AV1),
      vp9: window.MediaSource.isTypeSupported(VP9),
      h264: window.MediaSource.isTypeSupported(H264),
   });
   const before = answers(); // before the asynchronous check of the device
   await new Promise(resolve => setTimeout(resolve, 10));
   return { window, before, after: answers(), cache: store['nova-video-codec-auto'], answers, listeners, store };
}

test('video-codec: "AV1" and "AV1 and VP9" avoid the codecs from the start', async () => {
   let { before, after } = await run({ settings: { video_codec_avoid: 'av1' } });
   assert.deepEqual(before, { av1: false, vp9: true, h264: true });
   assert.deepEqual(after, before);

   let window;
   ({ before, window } = await run({ settings: { video_codec_avoid: 'av1-vp9' } }));
   assert.deepEqual(before, { av1: false, vp9: false, h264: true });
   assert.equal(window.MediaSource.isTypeSupported(VP9_SHORT), false);
   // audio and other formats are not touched
   assert.equal(window.MediaSource.isTypeSupported(OPUS), true);
   assert.equal(window.MediaSource.isTypeSupported(AAC), true);
   assert.equal(window.MediaSource.isTypeSupported('video/webm'), true);
   // the other ways to ask
   assert.equal(window.HTMLMediaElement.prototype.canPlayType(AV1), '');
   assert.equal(window.HTMLMediaElement.prototype.canPlayType(H264), 'probably');
   assert.equal((await window.navigator.mediaCapabilities.decodingInfo({ type: 'media-source', video: { contentType: VP9 } })).supported, false);
   assert.equal((await window.navigator.mediaCapabilities.decodingInfo({ type: 'media-source', video: { contentType: H264 } })).supported, true);
});

test('video-codec: auto avoids only what the device does not decode in hardware', async () => {
   // Intel HD 520: H.264 in hardware, AV1 and VP9 by the processor
   let r = await run({ hardware: ['h264'] });
   assert.deepEqual(r.after, { av1: false, vp9: false, h264: true });
   assert.equal(r.cache, JSON.stringify(['av1', 'vp9']));

   // VP9 in hardware, no AV1: only AV1 is avoided
   r = await run({ hardware: ['vp9', 'h264'] });
   assert.deepEqual(r.after, { av1: false, vp9: true, h264: true });

   // everything in hardware: nothing is avoided
   r = await run({ hardware: ['av1', 'vp9', 'h264'] });
   assert.deepEqual(r.after, { av1: true, vp9: true, h264: true });

   // nothing in hardware: avoiding gives nothing, nothing is avoided
   r = await run({ hardware: [] });
   assert.deepEqual(r.after, { av1: true, vp9: true, h264: true });
});

test('video-codec: auto uses the answer of the last page until the device answers', async () => {
   let r = await run({ hardware: ['h264'], cache: ['av1', 'vp9'] });
   assert.deepEqual(r.before, { av1: false, vp9: false, h264: true });

   // the first page: nothing is known yet
   r = await run({ hardware: ['h264'] });
   assert.deepEqual(r.before, { av1: true, vp9: true, h264: true });
   assert.deepEqual(r.after, { av1: false, vp9: false, h264: true });

   // a damaged or strange stored value is ignored
   for (const cache of ['text', { a: 1 }, ['h264', 'other'], null]) {
      r = await run({ hardware: [], cache });
      assert.deepEqual(r.before, { av1: true, vp9: true, h264: true }, JSON.stringify(cache));
   }
});

test('video-codec: never leaves the player without a video format', async () => {
   // a browser without H.264
   let r = await run({ settings: { video_codec_avoid: 'av1-vp9' }, supported: ['av1', 'vp9'] });
   assert.deepEqual(r.before, { av1: false, vp9: true, h264: false });

   // without H.264 and VP9: nothing is avoided
   r = await run({ settings: { video_codec_avoid: 'av1' }, supported: ['av1'] });
   assert.deepEqual(r.before, { av1: true, vp9: false, h264: false });

   // auto: an old stored answer does not apply to a browser that lost H.264
   r = await run({ supported: ['av1', 'vp9'], cache: ['av1', 'vp9'] });
   assert.deepEqual(r.before, { av1: false, vp9: true, h264: false });
});

test('video-codec: auto keeps VP9 when "Video quality" is set above 1080p (H.264 is up to 1080p)', async () => {
   for (const settings of [
      { 'video-quality': 'on', video_quality: 'hd1440' },
      { 'video-quality': 'on', video_quality: 'hd1080', video_quality_for_fullscreen: 'hd2160' },
      { 'video-quality': 'on', video_quality: 'hd720', video_quality_for_music: 'highres' },
   ]) {
      const r = await run({ settings, hardware: ['h264'], cache: ['av1', 'vp9'] });
      assert.deepEqual(r.before, { av1: false, vp9: true, h264: true }, JSON.stringify(settings));
      assert.deepEqual(r.after, { av1: false, vp9: true, h264: true }, JSON.stringify(settings));
      // the stored answer is about the device, not the settings
      assert.equal(r.cache, JSON.stringify(['av1', 'vp9']));
   }

   // up to 1080p, or the plugin "Video quality" is off
   for (const settings of [
      { 'video-quality': 'on', video_quality: 'hd1080' },
      { video_quality: 'hd2160' },
   ]) {
      const r = await run({ settings, hardware: ['h264'] });
      assert.deepEqual(r.after, { av1: false, vp9: false, h264: true }, JSON.stringify(settings));
   }

   // without the plugin "Video quality": by the screen
   for (const [screen, dpr, vp9] of [
      [{ width: 1920, height: 1080 }, 1, false],
      [{ width: 1920, height: 1200 }, 1, false],
      [{ width: 1080, height: 1920 }, 1, false], // turned
      [{ width: 1536, height: 864 }, 1.25, false], // 1080p scaled by Windows
      [{ width: 2560, height: 1440 }, 1, true],
      [{ width: 1440, height: 900 }, 2, true], // retina
   ]) {
      const r = await run({ screen, dpr, hardware: ['h264'] });
      assert.deepEqual(r.after, { av1: false, vp9, h264: true }, JSON.stringify([screen, dpr]));
   }
   // the quality chosen in the plugin wins over the screen
   const chosen = await run({ screen: { width: 3840, height: 2160 }, hardware: ['h264'], settings: { 'video-quality': 'on', video_quality: 'hd1080' } });
   assert.equal(chosen.after.vp9, false);

   // a manual choice is kept as it is
   const r = await run({ settings: { video_codec_avoid: 'av1-vp9', 'video-quality': 'on', video_quality: 'hd2160' } });
   assert.deepEqual(r.before, { av1: false, vp9: false, h264: true });
});

test('video-codec: the device fails to decode the video: all codecs are allowed again', async () => {
   const { after, answers, listeners, store } = await run({ hardware: ['vp9', 'h264'] });
   assert.equal(after.av1, false);

   const loaded = [];
   const player = { getVideoData: () => ({ video_id: 'test' }), loadVideoById: (...args) => loaded.push(args) };
   const failWith = code => listeners.error({ target: { localName: 'video', error: { code }, currentTime: 7, closest: () => player } });

   failWith(2); // the network
   assert.equal(answers().av1, false);

   failWith(3);
   failWith(3); // the player is not restarted twice
   await new Promise(resolve => setTimeout(resolve, 10));
   assert.equal(answers().av1, true);
   assert.deepEqual(loaded, [['test', 7]]);

   // remembered for the next pages, not forever
   const DAY = 24 * 60 * 60 * 1000;
   const failed = Number(store['nova-video-codec-failed']);
   assert.equal((await run({ hardware: ['vp9', 'h264'], failed })).after.av1, true);
   assert.equal((await run({ hardware: ['vp9', 'h264'], failed: failed - 8 * DAY })).after.av1, false);
});
