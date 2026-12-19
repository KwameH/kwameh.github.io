/*
  now-playing.js — Populates the vinyl tile with my most recently played
  Apple Music track (via Last.fm scrobbling).

  Data source: Last.fm's public RSS feed. No API key needed (their API
  is behind a Pro subscription now, but the RSS feed is still open).
  Browsers can't read the RSS cross-origin, so we go through
  allorigins.win — a free CORS proxy with no account. If allorigins is
  down or rate-limits us, the tile stays in its initial "Loading…" state
  rather than breaking the page.

  Album art: Last.fm RSS doesn't include cover images, so we query the
  iTunes Search API with "artist track" and use its artworkUrl100,
  upgraded to 600×600 for a sharper label.

  Refresh cadence: every 30s while the tab is open. Nothing fancy — if
  the fetched track hasn't changed, we skip the DOM update and the art
  fetch.
*/
(function () {
  "use strict";

  var USER = "nintendoshyguy";
  var RSS_URL = "https://ws.audioscrobbler.com/1.0/user/" + USER + "/recenttracks.rss";
  var PROXY = "https://api.allorigins.win/raw?url=";
  var ITUNES_SEARCH = "https://itunes.apple.com/search";
  var REFRESH_MS = 30000;

  var tile = document.querySelector(".tile--vinyl");
  if (!tile) return;

  var artistEl = tile.querySelector(".vinyl__artist");
  var titleEl = tile.querySelector(".vinyl__title");
  var artEl = tile.querySelector(".vinyl__art");

  var last = { artist: null, track: null };

  function splitArtistTrack(rawTitle) {
    // Last.fm RSS titles come in as "Artist - Track" with a plain hyphen
    // or occasionally an en/em dash. Check for each surrounded by spaces
    // so we don't split a hyphen inside the artist or track name.
    var seps = [" – ", " — ", " - "];
    for (var i = 0; i < seps.length; i++) {
      var idx = rawTitle.indexOf(seps[i]);
      if (idx > 0) {
        return {
          artist: rawTitle.substring(0, idx).trim(),
          track: rawTitle.substring(idx + seps[i].length).trim(),
        };
      }
    }
    return null;
  }

  function fetchRecentTrack() {
    return fetch(PROXY + encodeURIComponent(RSS_URL))
      .then(function (res) {
        if (!res.ok) throw new Error("rss fetch " + res.status);
        return res.text();
      })
      .then(function (xml) {
        var doc = new DOMParser().parseFromString(xml, "text/xml");
        var item = doc.querySelector("item");
        if (!item) throw new Error("no items in rss");
        var titleNode = item.querySelector("title");
        if (!titleNode) throw new Error("no title in item");
        var parsed = splitArtistTrack(titleNode.textContent || "");
        if (!parsed) throw new Error("title not 'artist - track'");
        return parsed;
      });
  }

  function fetchArt(artist, track) {
    var params = new URLSearchParams({
      term: artist + " " + track,
      entity: "song",
      limit: "1",
    });
    return fetch(ITUNES_SEARCH + "?" + params.toString())
      .then(function (res) {
        if (!res.ok) throw new Error("itunes " + res.status);
        return res.json();
      })
      .then(function (data) {
        var r = data.results && data.results[0];
        if (!r || !r.artworkUrl100) return null;
        // Upgrade the 100×100 thumbnail URL to 600×600 for a crisper
        // label. Apple serves the same filename at both sizes.
        return r.artworkUrl100.replace("100x100bb", "600x600bb");
      })
      .catch(function () { return null; });
  }

  function update() {
    fetchRecentTrack()
      .then(function (t) {
        if (t.artist === last.artist && t.track === last.track) return;
        last = t;
        artistEl.textContent = t.artist;
        titleEl.textContent = t.track;
        return fetchArt(t.artist, t.track).then(function (url) {
          if (url) {
            artEl.src = url;
            artEl.alt = t.artist + " — " + t.track;
          }
        });
      })
      .catch(function (e) {
        // Keep whatever's on screen. Only log in dev; console.warn is
        // cheap and helps debug the feed if something's wrong.
        if (window.console && console.warn) console.warn("[now-playing]", e);
      });
  }

  update();
  setInterval(update, REFRESH_MS);
})();
