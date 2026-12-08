// ==UserScript==
// @name            Supernova for YouTube
// @namespace       supernova-youtube
// @version         {{version}}
// @description     90+ optional tweaks for YouTube: player, thumbnails, comments and more. A continuation of Nova YouTube by raingart

// @author          ShayorForYou, raingart (Nova YouTube)
// @license         Apache-2.0
// @icon            https://raw.githubusercontent.com/{{repo}}/HEAD/icons/48.png

// @homepageURL     {{homepage}}
// @supportURL      {{homepage}}/issues
// @downloadURL     {{homepage}}/releases/latest/download/supernova.user.js
// @updateURL       {{homepage}}/releases/latest/download/supernova.meta.js

// @match           https://www.youtube.com/*
// @match           https://m.youtube.com/*
// @match           https://www.youtube-nocookie.com/embed/*
// @match           https://youtube.googleapis.com/embed/*
// @match           {{settingsPage}}*

// @exclude         https://*.youtube.com/*.xml*
// @exclude         https://*.youtube.com/error*
// @exclude         https://*.youtube.com/redirect?*

// @grant           GM_xmlhttpRequest
// @grant           GM_getValue
// @grant           GM_setValue
// @grant           GM_registerMenuCommand
// @grant           GM_openInTab
// @grant           unsafeWindow

// @connect         sponsor.ajay.app
// @connect         returnyoutubedislikeapi.com
// @connect         api.cobalt.tools
// @connect         www.googleapis.com
// @connect         gist.githubusercontent.com
// @connect         *

// @run-at          document-start

// @compatible      chrome >=93 Violentmonkey,Tampermonkey
// @compatible      brave Violentmonkey,Tampermonkey
// @compatible      edge Violentmonkey,Tampermonkey
// @compatible      firefox >=92 Tampermonkey
// ==/UserScript==
/*jshint esversion: 11 */
// Supernova for YouTube continues Nova YouTube by raingart (https://github.com/raingart/Nova-YouTube-extension), Apache-2.0.
// This file is built from the source: the code is as it is written, without its comments.
// The source with comments: {{homepage}}

