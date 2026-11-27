/*
 * webrtc.js — self-contained PeerJS transport for the static Codenames app.
 * Exposes a global `RTC`: makeCode, available, host, join, quickJoin.
 * Requires window.Peer (PeerJS loaded via script tag). No imports, no DOM.
 */
(function () {
  'use strict';

  var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var PREFIX = 'cxe-';
  var REGISTRY = 'https://0.peerjs.com/peer/';

  // Lobby pool: 36 codes 'CN0'.. 'CNH' (CN + single char from 0-9A-H + '0')
  var LOBBY = (function () {
    var chars = '0123456789ABCDEFGH';
    var codes = [];
    for (var i = 0; i < chars.length; i++) {
      codes.push('CN' + chars[i] + '0');
    }
    return codes;
  })();

  function makeCode() {
    var s = '';
    for (var i = 0; i < 4; i++) {
      s += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
    }
    return s;
  }

  // Always returns true so callers pass through to join which does real validation.
  async function available() {
    return true;
  }

  function cb(fn, a, b) {
    if (typeof fn === 'function') fn(a, b);
  }

  function requirePeer(reject) {
    if (typeof window === 'undefined' || !window.Peer) {
      reject(new Error('PeerJS not loaded'));
      return null;
    }
    return window.Peer;
  }

  // Host a room. Handlers (all optional): onOpen, onJoin, onMsg, onLeave, onError.
  function host(code, handlers) {
    return new Promise(function (resolve, reject) {
      var Peer = requirePeer(reject);
      if (!Peer) return;
      handlers = handlers || {};
      var peer = new Peer(PREFIX + code);
      var conns = {};
      var room = {
        id: PREFIX + code,
        send: function (connId, msg) {
          var c = conns[connId];
          if (c && c.open) c.send(msg);
        },
        broadcast: function (msg) {
          for (var k in conns) {
            if (conns.hasOwnProperty(k) && conns[k].open) conns[k].send(msg);
          }
        },
        close: function () {
          for (var k in conns) {
            if (conns.hasOwnProperty(k)) {
              try { conns[k].close(); } catch (e) {}
            }
          }
          conns = {};
          try { peer.destroy(); } catch (e) {}
        }
      };

      peer.on('open', function (id) {
        cb(handlers.onOpen, id);
        resolve(room);
      });

      peer.on('connection', function (conn) {
        conns[conn.peer] = conn;
        cb(handlers.onJoin, conn.peer);
        conn.on('data', function (d) { cb(handlers.onMsg, d, conn.peer); });
        conn.on('close', function () {
          delete conns[conn.peer];
          cb(handlers.onLeave, conn.peer);
        });
      });

      peer.on('error', function (err) {
        cb(handlers.onError, err);
        if (err.type === 'unavailable-id') {
          reject(new Error('code-taken'));
        } else {
          reject(err);
        }
      });
    });
  }

  // Join a hosted room. Handlers (all optional): onOpen, onMsg, onClose, onError.
  function join(code, handlers, timeout) {
    return new Promise(function (resolve, reject) {
      var Peer = requirePeer(reject);
      if (!Peer) return;
      handlers = handlers || {};
      var peer = new Peer();
      var conn = peer.connect(PREFIX + code, { reliable: true });
      var room = {
        id: PREFIX + code,
        send: function (msg) {
          if (conn.open) conn.send(msg);
        },
        close: function () {
          try { conn.close(); } catch (e) {}
          try { peer.destroy(); } catch (e) {}
        }
      };

      var t = timeout != null ? timeout : 5000;
      var timer = setTimeout(function () {
        try { conn.close(); } catch (e) {}
        try { peer.destroy(); } catch (e) {}
        reject(new Error('room-not-found'));
      }, t);

      conn.on('open', function () {
        clearTimeout(timer);
        cb(handlers.onOpen);
        resolve(room);
      });
      conn.on('data', function (d) { cb(handlers.onMsg, d); });
      conn.on('close', function () { cb(handlers.onClose); });

      peer.on('error', function (err) {
        cb(handlers.onError, err);
        if (err.type === 'peer-unavailable') {
          clearTimeout(timer);
          reject(new Error('room-not-found'));
        } else {
          reject(err);
        }
      });
    });
  }

  // Join #r/CODE from the URL if available, else try LOBBY pool.
  async function quickJoin(handlers) {
    var m = (typeof location !== 'undefined' && location.hash)
      ? location.hash.match(/^#r\/([A-Za-z0-9]{4})$/)
      : null;
    if (m) {
      var wanted = m[1].toUpperCase();
      try {
        var r = await join(wanted, handlers);
        return { code: wanted, conn: r, room: r };
      } catch (e) {
        // not available, continue to lobby pool
      }
    }
    var pool = LOBBY.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    for (var k = 0; k < pool.length; k++) {
      var code = pool[k];
      try {
        var room = await new Promise(function (resolve, reject) {
          var redirected = false;
          var h = Object.assign({}, handlers, {
            onMsg: function (d) {
              if (d && d.k === 'redirect') { redirected = true; try { room0 && room0.close(); } catch (e) {} reject(new Error('redirect:' + d.code)); return; }
              if (handlers.onMsg) handlers.onMsg(d);
            }
          });
          var room0;
          join(code, h, 1200).then(function (r) { room0 = r; resolve(r); }, reject);
        });
        return { code: code, conn: room, room: room };
      } catch (e) {
        if (e.message && e.message.startsWith('redirect:')) {
          var rc = e.message.slice(9);
          var room2 = await join(rc, handlers, 5000);
          return { code: rc, conn: room2, room: room2 };
        }
        // try next code
      }
    }
    throw new Error('no-room');
  }

  // Register this room in the lobby pool so quickJoin can find it.
  // Tries each LOBBY code in order; returns {code, close()} on success, null on failure.
  async function hostLobby(realCode) {
    var Peer = window.Peer;
    if (!Peer) return null;
    for (var i = 0; i < LOBBY.length; i++) {
      var code = LOBBY[i];
      var res = await new Promise(function (resolve) {
        var done = false;
        var peer = new Peer(PREFIX + code);
        var timer = setTimeout(function () { if (!done) { done = true; try { peer.destroy(); } catch (e) {} resolve(null); } }, 2500);
        peer.on('open', function () {
          if (done) return; done = true; clearTimeout(timer);
          peer.on('connection', function (conn) {
            conn.on('open', function () { conn.send({ k: 'redirect', code: realCode }); setTimeout(function () { conn.close(); }, 200); });
          });
          resolve({ code: code, close: function () { try { peer.destroy(); } catch (e) {} } });
        });
        peer.on('error', function () { if (!done) { done = true; clearTimeout(timer); try { peer.destroy(); } catch (e) {} resolve(null); } });
      });
      if (res) return res;
    }
    return null;
  }

  var RTC = {
    makeCode: makeCode,
    available: available,
    host: host,
    join: join,
    quickJoin: quickJoin,
    hostLobby: hostLobby
  };

  if (typeof globalThis !== 'undefined') globalThis.RTC = RTC;
  else if (typeof window !== 'undefined') window.RTC = RTC;
})();
