/*
  now-playing.js — Populates the vinyl tile with my most recently played
  Apple Music track (via Last.fm scrobbling).

  Data source: a free third-party proxy that reads Last.fm's own API on
  our behalf and exposes the "latest song" as plain JSON with CORS open
  to any origin. We can't use Last.fm's own API from a static site
  anymore — they walled new API keys behind Pro — and their public web
  pages are now bot-protected, so neither scraping nor the old
  RSS feeds work. The proxy below is open source and returns everything
  we need (artist, title, album art URL) in one call.

    https://github.com/BiancaRosa/lastfm-last-played

  If the proxy is ever down, the tile stays in its initial "Loading…"
  state rather than breaking the page.

  Refresh cadence: every 30s. If the fetched track hasn't changed since
  the last poll, we skip the DOM update to avoid flickering the art.
*/
(function () {
  "use strict";

  var USER = "nintendoshyguy";
  var API =
    "https://lastfm-last-played.biancarosa.com.br/" + USER + "/latest-song";
  var REFRESH_MS = 30000;

  var tile = document.querySelector(".tile--vinyl");
  if (!tile) return;

  var artistEl = tile.querySelector(".vinyl__artist");
  var titleEl = tile.querySelector(".vinyl__title");
  var artEl = tile.querySelector(".vinyl__art");

  var lastKey = null;

  // Pick the biggest album-art URL the proxy gave us. Last.fm returns
  // four sizes keyed by size: "small" | "medium" | "large" | "extralarge".
  function pickLargestArt(images) {
    if (!Array.isArray(images)) return null;
    var priority = ["extralarge", "large", "medium", "small"];
    for (var i = 0; i < priority.length; i++) {
      for (var j = 0; j < images.length; j++) {
        var img = images[j];
        if (img && img.size === priority[i] && img["#text"]) {
          return img["#text"];
        }
      }
    }
    return null;
  }

  function update() {
    fetch(API)
      .then(function (res) {
        if (!res.ok) throw new Error("http " + res.status);
        return res.json();
      })
      .then(function (data) {
        var track = data && data.track;
        if (!track) throw new Error("no track in response");
        var artist = (track.artist && track.artist["#text"]) || "";
        var name = track.name || "";
        if (!artist || !name) throw new Error("missing artist or name");
        var key = artist + "||" + name;
        if (key === lastKey) return;
        lastKey = key;
        artistEl.textContent = artist;
        titleEl.textContent = name;
        var artUrl = pickLargestArt(track.image);
        if (artUrl) {
          artEl.src = artUrl;
          artEl.alt = artist + " \u2014 " + name;
        }
      })
      .catch(function (e) {
        if (window.console && console.warn) console.warn("[now-playing]", e);
      });
  }

  update();
  setInterval(update, REFRESH_MS);
})();
