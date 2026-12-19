/*
  now-playing.js — Populates the vinyl tile with my most recently played
  Apple Music track (via Last.fm scrobbling).

  Data source: a free, CORS-enabled community proxy that reads Last.fm's
  API on our behalf. Last.fm's own API now requires a Pro subscription
  for new keys and the public pages are bot-protected, so neither the
  official API nor scraping/RSS work from a static site.

    https://github.com/BiancaRosa/lastfm-last-played

  Album art: Last.fm often returns their generic "no image available"
  placeholder for tracks without cover art in their database. We detect
  that placeholder by its known hash in the URL and fall back to the
  iTunes Search API (free, CORS-friendly, no key) for a real cover.
  Also set an onerror fallback on the <img> so unreachable URLs trigger
  the same iTunes lookup.

  Refresh cadence: every 30s. If the fetched track hasn't changed, we
  skip DOM updates to avoid re-flashing the disc art.
*/
(function () {
  "use strict";

  var USER = "nintendoshyguy";
  var API =
    "https://lastfm-last-played.biancarosa.com.br/" + USER + "/latest-song";
  var ITUNES_SEARCH = "https://itunes.apple.com/search";
  var REFRESH_MS = 30000;

  // Last.fm's famous "no image available" placeholder — same file hash
  // for every missing-art track at every size. We treat any URL
  // containing it as "no art" and reach for iTunes instead.
  var LASTFM_PLACEHOLDER_HASH = "2a96cbd8b46e442fc41c2b86b821562f";

  var tile = document.querySelector(".tile--vinyl");
  if (!tile) return;

  var artistEl = tile.querySelector(".vinyl__artist");
  var titleEl = tile.querySelector(".vinyl__title");
  var artEl = tile.querySelector(".vinyl__art");

  var lastKey = null;
  var currentArtRequest = 0;

  function pickLargestArt(images) {
    if (!Array.isArray(images)) return null;
    var priority = ["extralarge", "large", "medium", "small"];
    for (var i = 0; i < priority.length; i++) {
      for (var j = 0; j < images.length; j++) {
        var img = images[j];
        if (img && img.size === priority[i] && img["#text"]) {
          var url = img["#text"];
          if (url.indexOf(LASTFM_PLACEHOLDER_HASH) >= 0) return null;
          return url;
        }
      }
    }
    return null;
  }

  function fetchItunesArt(artist, track) {
    var params = new URLSearchParams({
      term: artist + " " + track,
      entity: "song",
      limit: "1",
    });
    return fetch(ITUNES_SEARCH + "?" + params.toString())
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var r = data && data.results && data.results[0];
        if (!r || !r.artworkUrl100) return null;
        // Apple serves the same filename at larger sizes; swap the
        // path segment for a crisper label.
        return r.artworkUrl100.replace("100x100bb", "600x600bb");
      })
      .catch(function () { return null; });
  }

  function setArt(url, requestId) {
    // Guard against a stale response arriving after a newer track has
    // already been set.
    if (requestId !== currentArtRequest) return;
    // alt stays empty — the artist / title text is the accessible label.
    // An empty alt also means broken-image fallback doesn't render
    // visible text over the disc.
    artEl.alt = "";
    artEl.src = url;
  }

  function loadArtWithFallback(initialUrl, artist, track, requestId) {
    if (initialUrl) {
      // Try the URL we have; on load error, fall through to iTunes.
      artEl.onerror = function () {
        artEl.onerror = null;
        fetchItunesArt(artist, track).then(function (url) {
          if (url) setArt(url, requestId);
        });
      };
      setArt(initialUrl, requestId);
    } else {
      artEl.onerror = null;
      fetchItunesArt(artist, track).then(function (url) {
        if (url) setArt(url, requestId);
      });
    }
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
        currentArtRequest++;
        var reqId = currentArtRequest;
        var lastfmArt = pickLargestArt(track.image);
        loadArtWithFallback(lastfmArt, artist, name, reqId);
      })
      .catch(function (e) {
        if (window.console && console.warn) console.warn("[now-playing]", e);
      });
  }

  update();
  setInterval(update, REFRESH_MS);
})();
