// Renames of setting keys between versions.
// Shared by the extension (js/background.js) and the userscript (Userscript/user.js).
// eslint-disable-next-line no-unused-vars -- used by other scripts
const SettingsMigration = {
   keyRenames: {
      // 'oldKey': 'newKey',
      'disable_in_frame': 'exclude_iframe',
      'custom-api-key': 'user-api-key',
      'shorts-disable': 'thumbs_hide_shorts',
      'shorts_disable': 'thumbs_hide_shorts',
      'premiere-disable': 'thumbs_hide_premieres',
      'premieres-disable': 'thumbs_hide_premieres',
      'premieres_disable': 'thumbs_hide_premieres',
      'thumbs_min_duration': 'thumbs_hide_min_duration',
      'shorts_disable_min_duration': 'thumbs_hide_min_duration',
      'streams-disable': 'thumbs_hide_live',
      'streams_disable': 'thumbs_hide_live',
      'live_disable': 'thumbs_hide_live',
      'thumbnails-mix-hide': 'thumbs_hide_mix',
      'thumb_mix_disable': 'thumbs_hide_mix',
      'mix_disable': 'thumbs_hide_mix',
      'player_fullscreen_mode_exit': 'player_fullscreen_mode_onpause',
      'subtitle-transparent': 'subtitle_transparent',
      'video-description-expand': 'description-expand',
      'video_quality_in_music': 'video_quality_in_music_playlist',
      'player_float_progress_bar_color': 'player_progress_bar_color',
      'header-short': 'header-compact',
      'player-buttons-custom': 'player-quick-buttons',
      'shorts_thumbnails_time': 'shorts-thumbnails-time',
      'comments-sidebar-position-exchange': 'move-in-sidebar',
      'move-in-sidebar': 'move-to-sidebar',
      'comments_sidebar_position_exchange_target': 'move_in_sidebar_target',
      'move_in_sidebar_target': 'move_to_sidebar_target',
      'streamed_disable_channel_exception': 'thumbs_hide_live_channels_exception',
      'streamed_disable_channels_exception': 'thumbs_hide_live_channels_exception',
      'video_quality_in_music_quality': 'video_quality_for_music',
      'volume_normalization': 'volume_loudness_normalization',
      'button_no_labels_opacity': 'details_buttons_opacity',
      'details_button_no_labels_opacity': 'details_buttons_opacity',
      'button-no-labels': 'details_buttons_label_hide',
      'details_button_no_labels': 'details_buttons_label_hide',
      'volume-wheel': 'video-volume',
      'rate-wheel': 'video-rate',
      'video-stop-preload': 'video-autostop',
      'stop_preload_ignore_playlist': 'video_autostop_ignore_playlist',
      'stop_preload_ignore_live': 'video_autostop_ignore_live',
      'stop_preload_embed': 'video_autostop_embed',
      'disable-video-cards': 'pages-clear',
      'volume_level_default': 'volume_default',
      'thumb_filter_title_blocklist': 'thumbs_filter_title_blocklist',
      'search_filter_channel_blocklist': 'search_filter_channels_blocklist',
      'streamed_disable': 'thumbs_hide_streamed',
      'watched_disable': 'thumbs_hide_watched',
      'watched_disable_percent_complete': 'thumbs_hide_watched_percent_complete',
      'sidebar-channel-links-patch': 'sidebar-thumbs-channel-link-patch',
      'skip_into_step': 'skip_into_sec',
      'miniplayer-disable': 'default-miniplayer-disable',
      'thumbnails_title_normalize_show_full': 'thumbs_title_show_full',
      'thumbs_title_show_full': 'thumbs-title-show-full',
      'thumbnails_title_normalize_smart_max_words': 'thumbs_title_normalize_smart_max_words',
      'thumbnails_title_clear_emoji': 'thumbs_title_clear_emoji',
      'thumbnails_title_clear_symbols': 'thumbs_title_clear_symbols',
      'thumbnails-clear': 'thumbs-clear',
      'thumbnails_clear_preview_timestamp': 'thumbs_clear_preview_timestamp',
      'thumbnails_clear_overlay': 'thumbs_clear_overlay',
      'thumbnails-grid-count': 'thumbs-grid-count',
      'thumbnails_grid_count': 'thumbs_grid_count',
      'thumbnails-watched': 'thumbs-watched',
      'thumbnails_watched_frame_color': 'thumbs_watched_frame_color',
      'thumbnails_watched_title': 'thumbs_watched_title',
      'thumbnails_watched_title_color': 'thumbs_watched_title_color',
      'details-buttons': 'details-buttons-visibility',
      'comments_sort_words_blocklist': 'comments_sort_blocklist',
      'thumbnails-title-normalize': 'thumbs-title-normalize',
      'time_remaining_mode': 'time_remaining_format',
      'player_buttons_custom_screenshot': 'player_buttons_custom_screenshot_format',
      'description-popup': 'description-dropdown',
      'comments-popup': 'comments-dropdown',
      'comments_popup_width': 'comments_dropdown_width',
      'comments_popup_hide_textarea': 'comments_dropdown_hide_textarea',
   },

   // Follows chains of renames (a key renamed more than once) to the current name.
   resolveKey(key) {
      const seen = new Set();
      while (Object.hasOwn(this.keyRenames, key) && !seen.has(key)) {
         seen.add(key);
         key = this.keyRenames[key];
      }
      return key;
   },

   // The plugins that are on after the first install. Only what changes nothing on the page
   // and is safe on every device. Who already has settings does not get them
   firstInstall: {
      'video-codec': true, // automatic: does nothing if the video card plays all codecs
   },

   // A switch that became on by default. A plugin that was on before keeps it off:
   // an unchecked switch was not saved, and the settings page would show it on
   // 'plugin-id': ['option_key'],
   newDefaultsOn: {
      'thumbs-hide': ['thumbs_hide_shorts'],
   },

   /**
    * @param  {object} settings
    * @return {{ settings: object, renamed: Array<[string, string]>, keptOff: string[] }} a new object, the input is not changed
   */
   apply(settings) {
      const result = {}, renamed = [], keptOff = [];

      if (!settings || typeof settings !== 'object') return { settings: result, renamed, keptOff };

      // current keys first: a value saved under the new name wins over an outdated one
      for (const key of Object.keys(settings)) {
         if (this.resolveKey(key) === key) result[key] = settings[key];
      }
      for (const key of Object.keys(settings)) {
         const newKey = this.resolveKey(key);
         if (newKey === key) continue;
         if (!Object.hasOwn(result, newKey)) result[newKey] = settings[key];
         renamed.push([key, newKey]);
      }
      for (const [pluginId, keys] of Object.entries(this.newDefaultsOn)) {
         if (!Object.hasOwn(result, pluginId)) continue;
         keys.forEach(key => {
            if (Object.hasOwn(result, key)) return;
            result[key] = false;
            keptOff.push(key);
         });
      }
      return { settings: result, renamed, keptOff };
   },
};
