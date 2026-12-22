/* global movie_player -- globals of the YouTube page */

window.nova_plugins.push({
   id: 'extra-hotkeys',
   title: 'More keyboard shortcuts',
   desc: 'Q: picture in picture, Y: copy the link at the current moment, G: like. The keys can be changed',
   run_on_pages: 'watch, -mobile',
   section: 'player-control',
   _runtime: user_settings => {

      const actions = {
         extra_hotkeys_pip: togglePictureInPicture,
         extra_hotkeys_copy: copyLink,
         extra_hotkeys_like: like,
      };

      document.addEventListener('keyup', evt => {
         if (NOVA.currentPage != 'watch' || NOVA.editableFocused(evt.target)) return;
         if (evt.ctrlKey || evt.altKey || evt.shiftKey || evt.metaKey) return;

         const name = Object.keys(actions).find(name => user_settings[name] && user_settings[name] === evt.code);
         if (name) actions[name]();
      });

      function togglePictureInPicture() {
         const video = document.body.querySelector('#movie_player video');
         (document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture())
            .catch(() => notify('Picture in picture is not available'));
      }

      function copyLink() {
         const
            id = movie_player.getVideoData().video_id,
            time = Math.trunc(movie_player.getCurrentTime());
         navigator.clipboard.writeText(`https://youtu.be/${id}` + (time ? `?t=${time}` : ''))
            .then(() => notify(`Link at ${NOVA.formatTime.HMS.digit(time)} copied`))
            .catch(() => notify('The browser does not allow to copy'));
      }

      function like() {
         const button = document.body.querySelector('ytd-watch-metadata like-button-view-model button');
         if (!button) return notify('The like button is not found');
         const wasLiked = button.ariaPressed == 'true';
         button.click();
         // signed out: YouTube asks to sign in
         setTimeout(() => (button.ariaPressed == 'true') != wasLiked && notify(wasLiked ? 'Like removed' : 'Liked'), 300);
      }

      function notify(message) {
         NOVA.showOSD({ message, source: 'extra-hotkeys' });
      }

   },
   options: Object.fromEntries([
      ['extra_hotkeys_pip', 'Picture in picture', 'Q'],
      ['extra_hotkeys_copy', 'Copy the link at the current moment', 'Y'],
      ['extra_hotkeys_like', 'Like', 'G'],
   ].map(([name, label, key]) => [name, {
      _tagName: 'select',
      label,
      options: [
         { label: 'none' }, // fill value if no "selected" mark another option
         ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(letter => ({
            label: letter, value: 'Key' + letter, ...(letter == key && { selected: true }),
         })),
      ],
   }])),
});
