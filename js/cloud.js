/* Bloom Brigade — BB.Cloud: Sign in with Google + Supabase Cloud Save Sync.
 * Uses only the Supabase Project URL and Publishable Key (protected by RLS on public.player_saves).
 * Safe no-op in headless Node or offline browsers; localStorage save always works independently.
 */
(function () {
  'use strict';
  var BB = (window.BB = window.BB || {});

  var SUPABASE_URL = 'https://hcmaaayaokgxatvohecr.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_A_Aq34k2MwP2fL9XsG4zUQ_SpSHBHtg';
  var SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.min.js';

  var client = null;
  var sdkLoading = null;
  var user = null;
  var syncStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'error'
  var listeners = [];
  var pushTimer = 0;
  var inited = false;
  var pulling = false;
  var lastSubmittedRunId = null;

  function refreshAuthUi() {
    if (typeof document === 'undefined') return;
    var btn = document.querySelector('[data-part="authBtn"]');
    if (!btn) return;
    if (user) {
      var name = displayName();
      var ava = avatarUrl();
      var dot = ava
        ? '<img class="g-ava" src="' + ava.replace(/"/g, '&quot;') + '" alt="" referrerpolicy="no-referrer">'
        : '<span class="g-dot" aria-hidden="true">' + (name.charAt(0).toUpperCase() || 'P') + '</span>';
      var tip = syncStatus === 'syncing' ? 'Syncing cloud save...'
        : syncStatus === 'error' ? 'Cloud sync paused (click to sign out)'
        : 'Signed in as ' + name + ' (Cloud synced · click to sign out)';
      btn.classList.add('is-signed');
      btn.setAttribute('title', tip);
      btn.innerHTML = dot + '<span class="bl" data-part="authLabel">' + name.replace(/[<>&]/g, '') + '</span>';
    } else {
      btn.classList.remove('is-signed');
      btn.setAttribute('title', 'Sign in with Google to sync your save');
      btn.innerHTML = '<span class="g-dot" aria-hidden="true">G</span><span class="bl" data-part="authLabel">Sign in</span>';
    }
  }

  function emit() {
    refreshAuthUi();
    var snap = { user: user, status: syncStatus };
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](snap); } catch (e) { /* ignore */ }
    }
  }

  function progressScore(d) {
    if (!d || typeof d !== 'object') return 0;
    var cleared = d.stageProgress && d.stageProgress.cleared ? Object.keys(d.stageProgress.cleared).length : 0;
    var sprouts = Array.isArray(d.unlockedSprouts) ? d.unlockedSprouts.length : 0;
    var upg = 0, stars = 0, muts = 0, k;
    if (d.upgrades) {
      for (k in d.upgrades) upg += (d.upgrades[k] || 0);
    }
    if (d.stars) {
      for (k in d.stars) stars += (d.stars[k] || 0);
    }
    var specials = d.specialClears ? Object.keys(d.specialClears).length : 0;
    var achs = d.achievements ? Object.keys(d.achievements).length : 0;
    if (d.mutatorClears) {
      for (k in d.mutatorClears) muts += (d.mutatorClears[k] || 0);
    }
    return cleared * 1000 + specials * 400 + sprouts * 200 + upg * 150 + achs * 100 + muts * 75 + stars * 50 + (d.coins || 0);
  }

  function applyCloudSave(cloudData) {
    if (!cloudData || !BB.Save || typeof BB.Save.sanitize !== 'function') return;
    var sanitized = BB.Save.sanitize(cloudData);
    var local = BB.Save.data || BB.Save.load();
    var localJson = JSON.stringify(local);
    var cloudJson = JSON.stringify(sanitized);
    var merged;
    if (typeof BB.Save.merge === 'function') {
      merged = BB.Save.merge(local, sanitized);
    } else {
      merged = progressScore(sanitized) > progressScore(local) ? sanitized : local;
    }
    var mergedJson = JSON.stringify(merged);
    if (mergedJson !== localJson) {
      BB.Save.data = merged;
      BB.Save.write();
      if (BB.Meta && typeof BB.Meta.init === 'function') BB.Meta.init();
    }
    if (mergedJson !== cloudJson) {
      schedulePush();
    }
  }

  function pullSave() {
    if (!client || !user || pulling) return Promise.resolve();
    pulling = true;
    syncStatus = 'syncing';
    emit();
    return client
      .from('player_saves')
      .select('save_data')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(function (res) {
        pulling = false;
        if (res.error) {
          syncStatus = 'error';
          emit();
          return;
        }
        if (res.data && res.data.save_data && Object.keys(res.data.save_data).length > 0) {
          applyCloudSave(res.data.save_data);
          syncStatus = 'synced';
          emit();
        } else {
          // First login (or empty trigger row): upload current local save immediately
          return pushSaveNow();
        }
      })
      .catch(function () {
        pulling = false;
        syncStatus = 'error';
        emit();
      });
  }

  function fullDisplayName() {
    if (!user) return null;
    var md = user.user_metadata || {};
    return md.full_name || md.name || (user.email ? String(user.email).split('@')[0] : null);
  }

  function pushSaveNow() {
    if (!client || !user || !BB.Save) return Promise.resolve();
    var data = BB.Save.data || (typeof BB.Save.load === 'function' ? BB.Save.load() : null);
    if (!data) return Promise.resolve();
    syncStatus = 'syncing';
    emit();
    return client
      .from('player_saves')
      .upsert({
        user_id: user.id,
        display_name: fullDisplayName(),
        email: user.email || null,
        avatar_url: avatarUrl() || null,
        save_data: data,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' })
      .then(function (res) {
        syncStatus = res.error ? 'error' : 'synced';
        emit();
      })
      .catch(function () {
        syncStatus = 'error';
        emit();
      });
  }

  function isDailyBoard(board) {
    return typeof board === 'string' && board.indexOf('daily:') === 0;
  }

  function isBetterScore(board, score, timeSec, prev) {
    if (!prev) return true;
    var prevScore = prev.score | 0;
    var prevTime = +prev.time_sec || 0;
    if (score > prevScore) return true;
    if (score < prevScore) return false;
    if (isDailyBoard(board)) return timeSec > 0 && (prevTime <= 0 || timeSec < prevTime);
    return timeSec > prevTime;
  }

  function submitScore(entry) {
    if (!client || !user || !entry || !entry.board) return Promise.resolve(false);
    var board = String(entry.board).slice(0, 64);
    var score = Math.max(0, Math.floor(+entry.score || 0));
    var timeSec = Math.max(0, Math.round((+entry.timeSec || 0) * 100) / 100);
    var stageId = entry.stageId ? String(entry.stageId).slice(0, 32) : null;
    var meta = (entry.meta && typeof entry.meta === 'object' && !Array.isArray(entry.meta)) ? entry.meta : {};

    return client
      .from('leaderboards')
      .select('score, time_sec')
      .eq('board', board)
      .eq('user_id', user.id)
      .maybeSingle()
      .then(function (existing) {
        if (existing && !existing.error && existing.data && !isBetterScore(board, score, timeSec, existing.data)) {
          return true;
        }
        return client
          .from('leaderboards')
          .upsert({
            board: board,
            user_id: user.id,
            display_name: fullDisplayName() || displayName() || 'Player',
            avatar_url: avatarUrl() || null,
            score: score,
            time_sec: timeSec,
            stage_id: stageId,
            meta: meta,
            updated_at: new Date().toISOString()
          }, { onConflict: 'board,user_id' })
          .then(function (res) { return !(res && res.error); });
      })
      .catch(function () { return false; });
  }

  function fetchLeaderboard(board, limit) {
    if (!board || !client) return Promise.resolve([]);
    var b = String(board).slice(0, 64);
    var lim = Math.max(1, Math.min(100, Math.floor(+limit || 20)));
    var daily = isDailyBoard(b);
    return client
      .from('leaderboards')
      .select('user_id, display_name, avatar_url, score, time_sec, stage_id, meta, updated_at')
      .eq('board', b)
      .order('score', { ascending: false })
      .order('time_sec', { ascending: daily })
      .limit(lim)
      .then(function (res) {
        if (!res || res.error || !Array.isArray(res.data)) return [];
        return res.data;
      })
      .catch(function () { return []; });
  }

  function maybeAutoSubmitScore() {
    if (!client || !user || !BB.Meta || !BB.Meta.lastResult) return;
    var r = BB.Meta.lastResult;
    if (!r.runId || r.runId === lastSubmittedRunId) return;
    if (r.mode === 'endless' && (r.waves | 0) > 0) {
      lastSubmittedRunId = r.runId;
      submitScore({
        board: 'endless',
        score: r.waves | 0,
        timeSec: +r.time || 0,
        stageId: r.stageId || 'endless',
        meta: { mutators: Array.isArray(r.mutators) ? r.mutators.slice() : [] }
      });
    } else if (r.daily && r.won) {
      lastSubmittedRunId = r.runId;
      submitScore({
        board: 'daily:' + r.daily,
        score: 1,
        timeSec: +r.time || 0,
        stageId: r.stageId || null,
        meta: { stars: r.stars | 0 }
      });
    }
  }

  function schedulePush() {
    if (!client || !user) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = 0;
      pushSaveNow();
    }, 1200);
  }

  function loadSdk() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
    if (window.supabase && typeof window.supabase.createClient === 'function') return Promise.resolve(true);
    if (sdkLoading) return sdkLoading;
    sdkLoading = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = SUPABASE_CDN;
      s.async = true;
      s.onload = function () { resolve(!!(window.supabase && window.supabase.createClient)); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
    return sdkLoading;
  }

  function init() {
    if (inited) return Promise.resolve(!!client);
    inited = true;
    return loadSdk().then(function (ok) {
      if (!ok || !window.supabase) return false;
      try {
        client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });

        client.auth.getSession().then(function (res) {
          user = res && res.data && res.data.session ? res.data.session.user : null;
          emit();
          if (user) pullSave();
        }).catch(function () {});

        client.auth.onAuthStateChange(function (event, session) {
          var nextUser = session ? session.user : null;
          var changed = (user ? user.id : null) !== (nextUser ? nextUser.id : null);
          user = nextUser;
          if (!user) syncStatus = 'idle';
          emit();
          if (user && (changed || event === 'SIGNED_IN')) pullSave();
        });

        if (BB.Meta && typeof BB.Meta.on === 'function') {
          BB.Meta.on('change', function (ev) {
            if (ev && (ev.what === 'sync' || ev.what === 'init')) return;
            schedulePush();
            if (ev && ev.what === 'report') maybeAutoSubmitScore();
          });
        }
        return true;
      } catch (e) {
        client = null;
        return false;
      }
    });
  }

  function signInWithGoogle() {
    var readyP = client ? Promise.resolve(true) : init();
    return readyP.then(function (ok) {
      if (!ok || !client) return { ok: false, reason: 'offline' };
      var redirectTo = (typeof window !== 'undefined' && window.location && window.location.origin)
        ? (window.location.origin + window.location.pathname)
        : 'https://bloom-brigade.vercel.app/';
      return client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectTo }
      });
    });
  }

  function signOut() {
    if (!client) return Promise.resolve();
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = 0; }
    return client.auth.signOut().then(function () {
      user = null;
      syncStatus = 'idle';
      emit();
    });
  }

  function displayName() {
    if (!user) return '';
    var md = user.user_metadata || {};
    var full = md.full_name || md.name || user.email || 'Player';
    return String(full).split(' ')[0].slice(0, 14);
  }

  function avatarUrl() {
    if (!user || !user.user_metadata) return '';
    return user.user_metadata.avatar_url || user.user_metadata.picture || '';
  }

  BB.Cloud = {
    init: init,
    signInWithGoogle: signInWithGoogle,
    signOut: signOut,
    pushSave: pushSaveNow,
    pullSave: pullSave,
    submitScore: submitScore,
    fetchLeaderboard: fetchLeaderboard,
    getUser: function () { return user; },
    getStatus: function () { return syncStatus; },
    displayName: displayName,
    avatarUrl: avatarUrl,
    isAvailable: function () { return !!(client || (typeof window !== 'undefined' && window.supabase)); },
    on: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
      return fn;
    }
  };

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', function () { init(); });
  }
})();
