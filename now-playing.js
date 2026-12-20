/*
  now-playing.js — Populates the vinyl tile with my most recently played
  Apple Music track (via Last.fm scrobbling), and wires up two
  hover-only behaviours: a 30-second audio preview and an accent-colored
  equalizer sampled from the album art.

  Data source: a free, CORS-enabled community proxy that reads Last.fm's
  API on our behalf. Last.fm's own API requires a Pro subscription for
  new keys and the public pages are bot-protected, so neither API nor
  RSS/scraping work from a static site.

    https://github.com/BiancaRosa/lastfm-last-played

  Album art + preview: we always query the iTunes Search API for every
  track, independent of what Last.fm returned, so we can:
    - fall back to Apple art when Last.fm's record is their generic
      "no image" placeholder (same hash for all missing-art tracks); and
    - capture iTunes' 30-second previewUrl for hover playback.
  iTunes is free, CORS-friendly, and needs no key.

  Equalizer accent color: on each album-art load we sample a batch of
  "vibrant" pixels (mid-brightness, reasonably saturated) into a
  candidate list. Each mouseenter on the tile picks one at random and
  sets it as a CSS custom property --eq-color; a CSS transition morphs
  the bars from the default text color into it. New random pick every
  hover, so the tile feels alive.
*/
(function () {
  "use strict";

  var USER = "nintendoshyguy";
  var API =
    "https://lastfm-last-played.biancarosa.com.br/" + USER + "/latest-song";
  var ITUNES_SEARCH = "https://itunes.apple.com/search";
  var REFRESH_MS = 30000;
  var LASTFM_PLACEHOLDER_HASH = "2a96cbd8b46e442fc41c2b86b821562f";

  var tile = document.querySelector(".tile--vinyl");
  if (!tile) return;
  var artistEl = tile.querySelector(".vinyl__artist");
  var titleEl = tile.querySelector(".vinyl__title");
  var artEl = tile.querySelector(".vinyl__art");

  // Small "No preview" pill shown on hover when Apple has no 30s clip
  // for the current song (brand-new releases, region-locked tracks…).
  var hintEl = document.createElement("span");
  hintEl.className = "vinyl__hint";
  hintEl.textContent = "No preview available";
  hintEl.setAttribute("aria-live", "polite");
  tile.appendChild(hintEl);
  function setNoPreview(on) { tile.classList.toggle("is-no-preview", on); }

  // Audio preview — created once, re-used across tracks. preload:"none"
  // so nothing is fetched until the first hover triggers play().
  var audio = new Audio();
  audio.volume = 0.6;
  audio.preload = "none";

  // Browser autoplay policy: Safari and Chrome block audio.play() until
  // the user has interacted with the page (click / tap / key / scroll).
  // A mouseenter alone doesn't count, so the very first hover would
  // silently reject. To make hover-to-play feel instant, we prime the
  // audio element on the first real user gesture by playing a
  // one-sample silent WAV muted, then pausing — that marks the element
  // as "user-activated" for the rest of the page's lifetime, so every
  // subsequent hover-triggered play() just works.
  var SILENT_WAV =
    "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=";
  var audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    var hadSrc = !!audio.src;
    if (!hadSrc) audio.src = SILENT_WAV;
    audio.muted = true;
    var p = audio.play();
    var reset = function () {
      audio.pause();
      audio.currentTime = 0;
      audio.muted = false;
      if (!hadSrc) audio.removeAttribute("src");
    };
    if (p && p.then) p.then(reset).catch(function () { audio.muted = false; });
    else reset();
  }
  // Hook the gestures the browser accepts as user activation. passive
  // so we don't interfere with scrolling; once so we only run once.
  ["pointerdown", "touchstart", "keydown", "scroll"].forEach(function (ev) {
    window.addEventListener(ev, unlockAudio, { once: true, passive: true });
  });

  var lastKey = null;
  var currentReqId = 0;
  var previewUrl = null;
  var previewExpires = false; // true for Deezer links (signed, ~15 min)
  var previewFetchedAt = 0;
  var itunesArtFallback = null;
  var accentCandidates = [];
  var lastAccentIndex = -1;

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

  // Normalize for comparisons: lowercase, drop "(feat. …)" / "[…]" /
  // " - Remastered" style suffixes, collapse punctuation and spaces.
  function norm(str) {
    return (str || "")
      .toLowerCase()
      .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "")
      .replace(/\s+-\s+.*$/, "")
      .replace(/\b(feat|ft)\.?\s.*$/, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function itunesSearch(term, limit) {
    var params = new URLSearchParams({ term: term, entity: "song", limit: String(limit) });
    return fetch(ITUNES_SEARCH + "?" + params.toString())
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) { return (data && data.results) || []; })
      .catch(function () { return []; });
  }

  // Find the right song on Apple, not just the first hit. Try
  // "artist + clean title" first, then the artist's catalog, and only
  // accept a result whose artist AND title actually match — better to
  // play nothing than the wrong song.
  function fetchItunes(artist, track) {
    var wantArtist = norm(artist);
    var wantTitle = norm(track);
    function pick(results) {
      for (var i = 0; i < results.length; i++) {
        var r = results[i];
        var a = norm(r.artistName);
        var t = norm(r.trackName);
        var artistOk = a.indexOf(wantArtist) !== -1 || wantArtist.indexOf(a) !== -1;
        if (artistOk && t === wantTitle && r.previewUrl) return r;
      }
      return null;
    }
    function shape(r) {
      return r && {
        previewUrl: r.previewUrl || null,
        artwork: r.artworkUrl100 ? r.artworkUrl100.replace("100x100bb", "600x600bb") : null,
      };
    }
    return itunesSearch(artist + " " + norm(track), 10).then(function (results) {
      var hit = pick(results);
      if (hit) return shape(hit);
      return itunesSearch(artist, 200).then(function (more) {
        var hit2 = pick(more);
        if (hit2) return shape(hit2);
        // Apple's public search index misses plenty of songs (new
        // releases especially). Deezer has far better coverage.
        return fetchDeezer(artist, track);
      });
    });
  }

  // Deezer's API sends no CORS header, so we use its JSONP mode: inject
  // a <script> that calls back into a one-off global function.
  var jsonpSeq = 0;
  function jsonp(url, timeoutMs) {
    return new Promise(function (resolve) {
      var name = "__npDeezer" + (++jsonpSeq);
      var script = document.createElement("script");
      var done = false;
      function finish(data) {
        if (done) return;
        done = true;
        delete window[name];
        script.remove();
        resolve(data);
      }
      window[name] = finish;
      script.onerror = function () { finish(null); };
      script.src = url + (url.indexOf("?") === -1 ? "?" : "&") + "output=jsonp&callback=" + name;
      document.head.appendChild(script);
      setTimeout(function () { finish(null); }, timeoutMs || 8000);
    });
  }

  function fetchDeezer(artist, track) {
    var wantArtist = norm(artist);
    var wantTitle = norm(track);
    var q = encodeURIComponent(artist + " " + norm(track));
    return jsonp("https://api.deezer.com/search?limit=10&q=" + q).then(function (data) {
      var list = (data && data.data) || [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var a = norm(r.artist && r.artist.name);
        var t = norm(r.title);
        var artistOk = a.indexOf(wantArtist) !== -1 || wantArtist.indexOf(a) !== -1;
        if (artistOk && t === wantTitle && r.preview) {
          // Only the preview: Deezer's cover CDN has no CORS header,
          // which would break the equalizer's color sampling.
          return { previewUrl: r.preview, artwork: null, expires: true };
        }
      }
      return null;
    });
  }

  function setArt(url) {
    artEl.alt = "";
    artEl.src = url;
  }

  // Sample a downscaled copy of the art and collect VISUALLY DIFFERENT
  // candidate colors. We bucket on TWO axes at once — hue (8 slices
  // around the color wheel) AND brightness (3 tiers: dark / mid /
  // light) — so even a near-monochromatic cover (say, mostly rust)
  // still yields a dark-rust / mid-rust / light-rust triad instead of
  // collapsing to one near-duplicate color. Up to 8×3 = 24 distinct
  // cells; one pixel representative per cell, picked by the highest
  // saturation seen in that cell.
  function extractAccentCandidates() {
    var canvas = document.createElement("canvas");
    var size = 48;
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    try {
      ctx.drawImage(artEl, 0, 0, size, size);
      var data = ctx.getImageData(0, 0, size, size).data;
      var HUE_BUCKETS = 8;
      var BRIGHT_TIERS = 3;
      var cells = new Array(HUE_BUCKETS * BRIGHT_TIERS);
      for (var i = 0; i < data.length; i += 4) {
        var r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 200) continue;
        var max = Math.max(r, g, b);
        var min = Math.min(r, g, b);
        if (max === min) continue; // pure grayscale, skip
        var brightness = (r + g + b) / 3;
        var sat = (max - min) / max;
        // Looser filters than before — we lean on bucketing for variety
        // rather than filtering heavily upfront.
        if (brightness < 40 || brightness > 230 || sat < 0.2) continue;
        var d = max - min;
        var hue;
        if (max === r)       hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        else if (max === g)  hue = ((b - r) / d + 2) * 60;
        else                 hue = ((r - g) / d + 4) * 60;
        var hueBucket = Math.floor(hue / (360 / HUE_BUCKETS)) % HUE_BUCKETS;
        var brightTier = brightness < 100 ? 0 : brightness < 170 ? 1 : 2;
        var key = hueBucket * BRIGHT_TIERS + brightTier;
        var score = sat;
        if (!cells[key] || cells[key].score < score) {
          cells[key] = { rgb: [r, g, b], score: score };
        }
      }
      var out = [];
      for (var k = 0; k < cells.length; k++) {
        if (cells[k]) out.push(cells[k].rgb);
      }
      return out;
    } catch (e) {
      // CORS taint or other canvas error → no color extraction.
      return [];
    }
  }

  artEl.addEventListener("load", function () {
    accentCandidates = extractAccentCandidates();
    lastAccentIndex = -1;
  });

  // On image error, try the iTunes art once as a last-ditch fallback.
  artEl.addEventListener("error", function () {
    if (itunesArtFallback && artEl.src !== itunesArtFallback) {
      var next = itunesArtFallback;
      itunesArtFallback = null;
      setArt(next);
    }
  });

  // Playback lock: true when the current play was started by a click
  // (rather than a hover). Click-started playback should NOT auto-pause
  // on mouseleave — the click is an explicit "listen to this" action.
  // Hover-started playback still pauses on leave as before.
  var playingFromClick = false;

  function startPreview() {
    if (!previewUrl) return;
    if (audio.src !== previewUrl) {
      // New track: load its preview and start from the top. Setting src
      // naturally resets currentTime to 0 so we don't need to assign it
      // here — but we also haven't downloaded anything yet (preload is
      // "none"), so the first play() on a new src has a small latency.
      audio.src = previewUrl;
    }
    // Deliberately do NOT reset audio.currentTime — if the user hovered,
    // paused by moving away, then hovers again, we resume from wherever
    // we left off. That way the preview "picks up" across hovers until
    // either the 30s ends or the track changes.
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
  }

  function stopPreview() {
    // Just pause — do NOT reset currentTime, so the next startPreview
    // on the same track resumes.
    audio.pause();
  }

  tile.addEventListener("mouseenter", function () {
    // Pick a fresh random accent each hover. Reject repeats of the most
    // recent pick so the color actually looks different hover to hover.
    if (accentCandidates.length) {
      var idx;
      if (accentCandidates.length === 1) {
        idx = 0;
      } else {
        do {
          idx = Math.floor(Math.random() * accentCandidates.length);
        } while (idx === lastAccentIndex);
      }
      lastAccentIndex = idx;
      var pick = accentCandidates[idx];
      tile.style.setProperty("--eq-color", "rgb(" + pick.join(",") + ")");
    }
    // Start the 30s preview from where we last paused — unless a click
    // already initiated playback (in which case leave it alone, so
    // hover doesn't restart mid-listen).
    if (!playingFromClick) startPreview();
  });

  tile.addEventListener("mouseleave", function () {
    // Only pause hover-initiated plays; click-locked plays keep going
    // until they end naturally or the user clicks again to pause.
    if (!playingFromClick) stopPreview();
  });

  // Click toggles play/pause explicitly and sets the lock. A click is a
  // reliable user gesture across every browser (where hover alone isn't
  // always), so this doubles as the fallback trigger when the autoplay
  // policy blocks the hover's first play() call.
  function handleClickToggle() {
    if (!audio.paused && playingFromClick) {
      // Already click-playing → pause and release the lock.
      stopPreview();
      playingFromClick = false;
    } else {
      // Paused OR hover-playing → start fresh and lock.
      startPreview();
      playingFromClick = true;
    }
  }

  tile.addEventListener("click", handleClickToggle);

  // Keyboard equivalent for role="button" + tabindex="0". Enter and
  // Space both trigger the toggle; preventDefault stops Space from
  // scrolling the page.
  tile.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      handleClickToggle();
    }
  });

  // When the 30-second preview ends naturally, release the click lock
  // and reset playback position so the NEXT hover/click starts from
  // the top (otherwise it would sit at the end and do nothing).
  audio.addEventListener("ended", function () {
    playingFromClick = false;
    audio.currentTime = 0;
  });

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
        if (key === lastKey) {
          // Same song still playing. Deezer preview links expire after
          // ~15 min, so refresh one that's getting old (only while it
          // isn't mid-play, so we never cut a listen short).
          if (previewExpires && audio.paused && Date.now() - previewFetchedAt > 12 * 60 * 1000) {
            var refreshId = currentReqId;
            previewFetchedAt = Date.now();
            fetchDeezer(artist, name).then(function (r) {
              if (refreshId !== currentReqId || !r) return;
              var resumeAt = audio.currentTime;
              previewUrl = r.previewUrl;
              audio.src = previewUrl;
              audio.currentTime = resumeAt; // keep the pick-up-where-you-left-off behavior
            });
          }
          return;
        }
        lastKey = key;
        currentReqId++;
        var reqId = currentReqId;

        // Reset per-track state; new preview + new color candidates
        // will come in with the next iTunes response and art load.
        previewUrl = null;
        previewExpires = false;
        itunesArtFallback = null;
        accentCandidates = [];
        setNoPreview(false);
        stopPreview();
        playingFromClick = false;

        artistEl.textContent = artist;
        titleEl.textContent = name;

        var lastfmArt = pickLargestArt(track.image);
        if (lastfmArt) setArt(lastfmArt);

        fetchItunes(artist, name).then(function (result) {
          if (reqId !== currentReqId) return;
          setNoPreview(!(result && result.previewUrl));
          if (!result) return;
          previewUrl = result.previewUrl;
          previewExpires = !!result.expires;
          previewFetchedAt = Date.now();
          itunesArtFallback = result.artwork;
          // If Last.fm didn't give us art (placeholder-skipped), use
          // Apple's instead.
          if (!lastfmArt && result.artwork) setArt(result.artwork);
        });
      })
      .catch(function (e) {
        if (window.console && console.warn) console.warn("[now-playing]", e);
      });
  }

  update();
  setInterval(update, REFRESH_MS);
})();
