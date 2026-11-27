# Codenames

A fully static online [Codenames](https://en.wikipedia.org/wiki/Codenames_(board_game)) clone — no backend, no build step, no accounts. Works from `file://` or any static host (GitHub Pages).

## Play

- **Link mode** — start a game, share the role links in your group chat. Game state travels in the URL hash, so no server is needed. Spymaster links carry the secret key; operative links never do.
- **Online rooms (WebRTC)** — Host a room and share its code, join by code, or Quick Play to find an open room. Peer-to-peer over WebRTC data channels; only the PeerJS broker (handshake) is a third party. Host must keep their tab open. Link mode stays as the zero-dependency fallback.

## Themes & decks

Four themes (Classic, GTA 6, Cyberpunk 2077, Star Wars) with distinct word decks and palettes, plus a Deck Builder to make and save your own (stored in your browser; custom words travel inside the game link).

## Files

| File | Purpose |
|------|---------|
| `index.html` | Entry point |
| `app.js` | Game logic, link + room modes |
| `webrtc.js` | PeerJS transport (host/join/quickJoin/lobby) |
| `decks.js` | Theme word decks + crests |
| `words.js` | Classic word list |
| `style.css` | Base theme |
| `themes.css` | Per-theme palettes |

## Deploy

Drop these files at the root of a repo and enable GitHub Pages — nothing else to configure. PeerJS is loaded from a CDN; for your own broker, point `webrtc.js` at a self-hosted [PeerJS server](https://github.com/peers/peerjs-server).

## Rules

Official Codenames: a correct guess keeps your turn; a wrong guess reveals one tile and ends the turn; a double agent reveals both its tiles and ends the turn; the assassin ends the game for the other team.
