// --- Mulberry32 PRNG ---
function mulberry32(seed) {
  return function() {
    seed |= 0;
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// --- b64url encode / decode ---
function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  const b64 = btoa(String.fromCharCode(...bytes));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(b64url) {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// --- Game state helpers ---
function makeGameId() {
  return (Date.now() % 1e9) + Math.floor(Math.random() * 1000);
}

function generateBoard(id, words) {
  const rng = mulberry32(id);
  const source = (words && words.length >= 25) ? [...words] : [...WORDS];
  for (let i = source.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [source[i], source[j]] = [source[j], source[i]];
  }
  return source.slice(0, 25);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme || 'classic';
}

function assignColors(board) {
  const rev = Array(25).fill('?');
  const key = [];
  const counts = { R: 9, B: 9, D: 1, A: 1, N: 5 };
  const pool = [];
  for (const c of Object.keys(counts)) {
    for (let i = 0; i < counts[c]; i++) pool.push(c);
  }
  const rng = mulberry32(Date.now() + Math.random() * 1e9);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return { key: pool.join(''), rev };
}

function getRole(linkState) {
  return linkState.role || null;
}

function getKeyName(role) {
  return role === 'SR' ? 'RED' : role === 'SB' ? 'BLUE' : null;
}

function getTeam(role) {
  if (role === 'SR' || role === 'R') return 'red';
  if (role === 'SB' || role === 'B') return 'blue';
  return null;
}

function isSpymaster(role) {
  return role === 'SR' || role === 'SB';
}

function isOperative(role) {
  return role === 'R' || role === 'B';
}

function encodeState(state) {
  return b64urlEncode(JSON.stringify(state));
}

function decodeState(hash) {
  try {
    const json = b64urlDecode(hash);
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

function makeLink(state, role, key) {
  const s = { ...state };
  if (key) s.key = key; else delete s.key;
  if (role) s.role = role;
  return location.href.split('#')[0] + '#/g/' + encodeState(s);
}

function generateLinks(gameState, board, key, turn) {
  const redKey = key;
  const blueKey = key;
  const links = [];
  // Red spymaster
  links.push({ label: 'Red Spymaster', url: makeLink(gameState, 'SR', redKey) });
  // Blue spymaster
  links.push({ label: 'Blue Spymaster', url: makeLink(gameState, 'SB', blueKey) });
  // Red operative
  links.push({ label: 'Red Operative', url: makeLink(gameState, 'R', null) });
  // Blue operative
  links.push({ label: 'Blue Operative', url: makeLink(gameState, 'B', null) });
  return links;
}

function generateRevealLinks(gameState, board, key, turn) {
  const links = [];
  // Current spymaster link
  const smRole = turn === 'red' ? 'SR' : 'SB';
  links.push({ label: 'Your Spymaster Link', url: makeLink(gameState, smRole, key) });
  // Other spymaster link
  const otherRole = turn === 'red' ? 'SB' : 'SR';
  links.push({ label: 'Other Spymaster Link', url: makeLink(gameState, otherRole, key) });
  // Operative links
  links.push({ label: 'Red Operative', url: makeLink(gameState, 'R', null) });
  links.push({ label: 'Blue Operative', url: makeLink(gameState, 'B', null) });
  return links;
}

function getWinner(state) {
  const rev = state.rev;
  if (!rev) return null;
  // Assassin hit: the guessing team lost; resolveGuess already flipped turn, so current turn is the winner.
  if (rev.includes('A')) return state.turn;
  // Win by clearing: only unrevealed-by-gameplay counts matter — use guess-driven reveals:
  // a team wins when all 9 of its tiles were revealed WITHOUT a full assassin reveal.
  const redCount = rev.split('').filter(c => c === 'R').length;
  const blueCount = rev.split('').filter(c => c === 'B').length;
  if (redCount === 9) return 'red';
  if (blueCount === 9) return 'blue';
  return null;
}

function isGameOver(state) {
  const winner = getWinner(state);
  if (winner) return true;
  if (state.rev.includes('A')) return true;
  return false;
}

function resolveGuess(state, guessIdx, key, board) {
  const identity = key[guessIdx];
  const rev = state.rev.split('');
  rev[guessIdx] = identity;

  if (identity === 'A') {
    // Assassin: reveal all with true identities, other team wins
    for (let i = 0; i < 25; i++) {
      if (rev[i] === '?') {
        rev[i] = key[i];
      }
    }
    const hist = [...state.hist, `${state.turn}: '${state.clue} ${state.num}' → ${board[guessIdx]} (${identity})`];
    return { ...state, rev: rev.join(''), guess: null, clue: null, hist: hist, turn: state.turn === 'red' ? 'blue' : 'red' };
  }

  if (identity === 'D') {
    // Double agent: reveal all of same color
    for (let i = 0; i < 25; i++) {
      if (rev[i] === '?' && key[i] === identity) {
        rev[i] = identity;
      }
    }
    const hist = [...state.hist, `${state.turn}: '${state.clue} ${state.num}' → ${board[guessIdx]} (${identity})`];
    return { ...state, rev: rev.join(''), guess: null, clue: null, hist: hist, turn: state.turn === 'red' ? 'blue' : 'red' };
  }

  if (identity === 'N') {
    // Neutral: switch turn
    const hist = [...state.hist, `${state.turn}: '${state.clue} ${state.num}' → ${board[guessIdx]} (${identity})`];
    return { ...state, rev: rev.join(''), guess: null, clue: null, hist: hist, turn: state.turn === 'red' ? 'blue' : 'red' };
  }

  // Identity is R or B
  const sameTeam = (identity === 'R' && state.turn === 'red') || (identity === 'B' && state.turn === 'blue');
  if (sameTeam) {
    // Correct guess: stay on same team
    const hist = [...state.hist, `${state.turn}: '${state.clue} ${state.num}' → ${board[guessIdx]} (${identity})`];
    return { ...state, rev: rev.join(''), guess: null, hist: hist };
  }

  // Wrong team: just reveal the guessed tile and switch turn
  const hist = [...state.hist, `${state.turn}: '${state.clue} ${state.num}' → ${board[guessIdx]} (${identity})`];
  return { ...state, rev: rev.join(''), guess: null, clue: null, hist: hist, turn: state.turn === 'red' ? 'blue' : 'red' };
}

// --- DOM helpers ---
function $(sel, parent) {
  return (parent || document).querySelector(sel);
}

function $$(all, parent) {
  return Array.from((parent || document).querySelectorAll(all));
}

function html(str) {
  const d = document.createElement('div');
  d.innerHTML = str;
  return d;
}

function createEl(tag, attrs, children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') el.className = v;
      else if (k === 'textContent') el.textContent = v;
      else el.setAttribute(k, v);
    }
  }
  if (children) {
    if (typeof children === 'string') el.textContent = children;
    else if (children.length) {
      for (const c of children) el.appendChild(c);
    } else el.appendChild(children);
  }
  return el;
}

// --- Module state ---
let selTheme = 'classic';
let selDeck = null;

// --- Room state ---
let roomSelf = { conn: null, isHost: false, code: null };
let roomState = null;
let roomRoles = {};
let myRole = null;
let keyValue = null;
let roomActive = false;
let roomConnId = null;

// --- Deck helpers ---
function getCustomDecks() {
  try {
    return JSON.parse(localStorage.getItem('cn:decks') || '[]');
  } catch { return []; }
}

function saveCustomDeck(deck) {
  const decks = getCustomDecks();
  decks.push(deck);
  localStorage.setItem('cn:decks', JSON.stringify(decks));
}

function deleteCustomDeck(id) {
  const decks = getCustomDecks().filter(d => d.id !== id);
  localStorage.setItem('cn:decks', JSON.stringify(decks));
}

function getDeckWords(deck) {
  if (THEMES[deck]) return THEMES[deck].words;
  const custom = getCustomDecks().find(d => d.id === deck);
  return custom ? custom.words : WORDS;
}

function getDeckLabel(deck) {
  if (THEMES[deck]) return THEMES[deck].name;
  const custom = getCustomDecks().find(d => d.id === deck);
  return custom ? 'Custom: ' + custom.name : 'Classic';
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      fallbackCopy(text);
    });
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch(e) {}
  document.body.removeChild(ta);
}

// --- Render ---
function renderHome() {
  const container = $('#app');
  container.innerHTML = '';
  applyTheme(selTheme);

  // Append chip styles once
  if (!$('#cn-chip-styles')) {
    const style = createEl('style', { id: 'cn-chip-styles' });
    style.textContent = '.chip{margin:0 6px 6px 0}.chip.on{background:linear-gradient(160deg,#3b82f6,#2563eb);border:none;color:#fff}.crest{display:inline-block;width:24px;height:24px;vertical-align:middle;margin-right:8px}';
    document.head.appendChild(style);
  }

  const card = createEl('div', { className: 'card' });
  const h1 = createEl('h1', { textContent: 'Codenames' });
  const crest = createEl('span', { className: 'crest' });
  crest.innerHTML = (THEMES[selTheme] || THEMES.classic).crest;
  h1.prepend(crest);
  const muted = createEl('p', { className: 'muted', textContent: 'Play Codenames in your group chat — share links, no accounts, no server.' });
  card.appendChild(h1);
  card.appendChild(muted);

  // Theme chips
  const themeRow = createEl('div', { className: 'theme-row' });
  for (const key of Object.keys(THEMES)) {
    const btn = createEl('button', {
      textContent: THEMES[key].name,
      className: 'btn chip' + (selTheme === key ? ' btn-primary' : '')
    });
    btn.addEventListener('click', () => {
      selTheme = key;
      // Update dropdown to match
      const dd = $('#deck-select');
      if (dd) dd.value = key;
      renderHome();
    });
    themeRow.appendChild(btn);
  }
  const themeSec = createEl('div', { className: 'home-section' });
  themeSec.appendChild(createEl('h3', { textContent: 'Theme' }));
  themeSec.appendChild(themeRow);
  card.appendChild(themeSec);

  // Deck selector
  const deckRow = createEl('div', { className: 'deck-row' });
  const deckLabel = createEl('label', { textContent: 'Word Deck:' });
  const deckSelect = createEl('select', { className: 'num-select', id: 'deck-select' });
  for (const key of Object.keys(THEMES)) {
    const opt = createEl('option', { value: key, textContent: THEMES[key].name });
    if (key === selTheme) opt.selected = true;
    deckSelect.appendChild(opt);
  }
  const customDecks = getCustomDecks();
  for (const d of customDecks) {
    const opt = createEl('option', { value: d.id, textContent: 'Custom: ' + d.name });
    if (selDeck === d.id) opt.selected = true;
    deckSelect.appendChild(opt);
  }
  deckSelect.addEventListener('change', () => {
    const val = deckSelect.value;
    if (THEMES[val]) {
      selTheme = val;
      applyTheme(val);
    } else {
      selDeck = val;
    }
  });
  deckRow.appendChild(deckLabel);
  deckRow.appendChild(deckSelect);

  // Play section: deck row + New Game
  const playSec = createEl('div', { className: 'home-section' });
  playSec.appendChild(deckRow);
  const ngBtn = createEl('button', { textContent: 'New Game', className: 'btn btn-primary' });
  ngBtn.addEventListener('click', startNewGame);
  const ngRow = createEl('div', { className: 'btn-row' });
  ngRow.appendChild(ngBtn);
  playSec.appendChild(ngRow);
  card.appendChild(playSec);

  // Deck Builder
  const details = createEl('details', { className: 'deck-builder' });
  const summary = createEl('summary', { textContent: 'Deck Builder' });
  details.appendChild(summary);
  const builder = createEl('div', { className: 'deck-builder-body' });
  const deckNameInput = createEl('input', { className: 'link-input', placeholder: 'Deck name', style: 'width:100%;margin-bottom:8px' });
  const wordTextarea = createEl('textarea', { className: 'link-input', placeholder: 'One word per line (min 25)', style: 'width:100%;min-height:100px;margin-bottom:8px' });
  const saveBtn = createEl('button', { textContent: 'Save Deck', className: 'btn btn-primary' });
  saveBtn.addEventListener('click', () => {
    const name = deckNameInput.value.trim();
    if (!name) return;
    const lines = wordTextarea.value.split('\n').map(l => l.trim().toLowerCase()).filter(l => l);
    const unique = [...new Set(lines)];
    if (unique.length < 25) { alert('Need at least 25 unique words'); return; }
    const deck = { id: 'cd-' + Date.now(), name, words: unique };
    saveCustomDeck(deck);
    renderHome();
  });
  builder.appendChild(deckNameInput);
  builder.appendChild(wordTextarea);
  builder.appendChild(saveBtn);

  // List existing custom decks
  const listDiv = createEl('div', { className: 'custom-deck-list' });
  for (const d of customDecks) {
    const item = createEl('div', { className: 'link-item' });
    const label = createEl('label', { textContent: d.name });
    const delBtn = createEl('button', { textContent: 'Delete', className: 'btn btn-small' });
    delBtn.addEventListener('click', () => {
      deleteCustomDeck(d.id);
      renderHome();
    });
    item.appendChild(label);
    item.appendChild(delBtn);
    listDiv.appendChild(item);
  }
  builder.appendChild(listDiv);
  details.appendChild(builder);

  // Deck Builder section
  const dbSec = createEl('div', { className: 'home-section' });
  dbSec.appendChild(details);
  card.appendChild(dbSec);

  // Play online section (only if PeerJS loaded)
  if (window.Peer) {
    card.appendChild(createEl('hr', { className: 'home-divider' }));
    const onlineSection = createEl('div', { className: 'home-section online-section' });
    const onlineTitle = createEl('h3', { textContent: 'Play Online' });
    onlineSection.appendChild(onlineTitle);

    // Host Room
    const hostBtn = createEl('button', { textContent: 'Host Room', className: 'btn btn-primary' });
    hostBtn.addEventListener('click', roomHost);
    const hostRow = createEl('div', { className: 'btn-row' });
    hostRow.appendChild(hostBtn);
    onlineSection.appendChild(hostRow);

    // Join by code
    const joinRow = createEl('div', { className: 'join-row' });
    const joinInput = createEl('input', { className: 'link-input', placeholder: 'Room code', id: 'join-code' });
    const joinBtn = createEl('button', { textContent: 'Join', className: 'btn btn-primary' });
    joinBtn.addEventListener('click', () => {
      const code = joinInput.value.trim();
      if (code) roomJoinFlow(code);
    });
    joinRow.appendChild(joinInput);
    joinRow.appendChild(joinBtn);
    onlineSection.appendChild(joinRow);

    // Quick Play
    const quickBtn = createEl('button', { textContent: 'Quick Play (random room)', className: 'btn btn-primary' });
    quickBtn.addEventListener('click', roomQuickJoin);
    const quickRow = createEl('div', { className: 'btn-row' });
    quickRow.appendChild(quickBtn);
    onlineSection.appendChild(quickRow);

    card.appendChild(onlineSection);
  }

  container.appendChild(card);
}

function startNewGame() {
  const id = makeGameId();
  const deckKey = $('#deck-select') ? $('#deck-select').value : selTheme;
  const deckWords = getDeckWords(deckKey);
  const board = generateBoard(id, deckWords);
  const { key, rev } = assignColors(board);
  const firstWord = Math.random() < 0.5 ? 'red' : 'blue';
  const gameState = {
    id,
    turn: firstWord,
    clue: null,
    num: null,
    rev: rev.join(''),
    guess: null,
    hist: [],
    w: board,
    t: selTheme
  };
  const links = generateLinks(gameState, board, key, firstWord);
  showGameSetup(id, board, key, gameState, links);
}

function showGameSetup(id, board, key, gameState, links) {
  const container = $('#app');
  container.innerHTML = '';

  const card = createEl('div', { className: 'card' });
  const h1 = createEl('h1', { textContent: 'Codenames' });
  const crest = createEl('span', { className: 'crest' });
  crest.innerHTML = (THEMES[gameState.t] || THEMES.classic).crest;
  h1.prepend(crest);
  card.appendChild(h1);

  const info = createEl('p', { textContent: `Game ID: ${id}` });
  card.appendChild(info);

  const section = createEl('div', { className: 'links-section' });
  for (const link of links) {
    const linkDiv = createEl('div', { className: 'link-item' });
    const label = createEl('label', { textContent: link.label });
    const input = createEl('input', { className: 'link-input', readOnly: true, value: link.url });
    const copyBtn = createEl('button', { textContent: 'Copy', className: 'btn btn-small' });
    copyBtn.addEventListener('click', () => {
      copyText(link.url);
      copyBtn.textContent = 'Copied!';
      copyBtn.classList.add('btn-copied');
      setTimeout(() => { copyBtn.textContent = 'Copy'; copyBtn.classList.remove('btn-copied'); }, 1200);
    });
    linkDiv.appendChild(label);
    linkDiv.appendChild(input);
    linkDiv.appendChild(copyBtn);
    section.appendChild(linkDiv);
  }

  // Key lines
  const keySection = createEl('div', { className: 'key-section' });
  const keyTitle = createEl('h3', { textContent: 'Keys — open link, do not share' });
  keySection.appendChild(keyTitle);
  const keyGrid = createEl('div', { className: 'key-grid' });
  const LETTER = { R: 'red', B: 'blue', N: 'neutral', A: 'assassin', D: 'double' };
  key.split('').forEach((c, i) => {
    const cell = createEl('div', { className: 'key-cell key-' + (LETTER[c] || 'neutral') });
    cell.textContent = board[i];
    cell.title = i + ' — ' + c;
    keyGrid.appendChild(cell);
  });
  keySection.appendChild(keyGrid);
  const keyHint = createEl('p', { className: 'muted', textContent: 'Hover a word for its index.' });
  keySection.appendChild(keyHint);
  card.appendChild(section);
  card.appendChild(keySection);
  container.appendChild(card);
}

function showInvalidLink() {
  const container = $('#app');
  container.innerHTML = '';
  const card = createEl('div', { className: 'card' });
  const h1 = createEl('h1', { textContent: 'Invalid Link' });
  const p = createEl('p', { textContent: 'This link appears to be corrupted or invalid.' });
  const btn = createEl('button', { textContent: 'Go Home', className: 'btn btn-primary' });
  btn.addEventListener('click', () => { window.location.hash = ''; });
  card.appendChild(h1);
  card.appendChild(p);
  card.appendChild(btn);
  container.appendChild(card);
}

function showGameView(state, board, key, role, roomActive) {
  const container = $('#app');
  container.innerHTML = '';

  const header = createEl('div', { className: 'game-header' });
  const title = createEl('h1', { textContent: 'Codenames' });
  const crest = createEl('span', { className: 'crest' });
  crest.innerHTML = (THEMES[state.t] || THEMES.classic).crest;
  title.prepend(crest);
  header.appendChild(title);

  const turnInfo = createEl('div', { className: 'turn-info' });
  const turnLabel = createEl('span', { textContent: `Turn: ${state.turn.toUpperCase()}`, className: `turn-badge turn-${state.turn}` });
  turnInfo.appendChild(turnLabel);

  const clueInfo = createEl('div', { className: 'clue-pill' });
  if (state.clue) {
    clueInfo.textContent = `Clue: "${state.clue}" (${state.num})`;
  } else {
    clueInfo.textContent = 'Waiting for clue...';
  }
  turnInfo.appendChild(clueInfo);
  header.appendChild(turnInfo);

  // Legend
  if (key) {
    const legend = createEl('div', { className: 'legend' });
    const rev = state.rev;
    const keyChars = key.split('');
    const counts = { R: 0, B: 0, A: 0, D: 0, N: 0 };
    for (const c of keyChars) counts[c]++;
    const revealed = {};
    for (const c of rev) {
      if (c !== '?') revealed[c] = (revealed[c] || 0) + 1;
    }
    const remaining = {};
    for (const c of Object.keys(counts)) {
      remaining[c] = counts[c] - (revealed[c] || 0);
    }
    const dotMap = { R: 'dot-red', B: 'dot-blue', A: 'dot-assassin', D: 'dot-double', N: 'dot-neutral' };
    const labelMap = { R: 'Red', B: 'Blue', A: 'Assassin', D: 'Double', N: 'Neutral' };
    for (const c of ['R', 'B', 'A', 'D', 'N']) {
      if (remaining[c] > 0) {
        const span = createEl('span');
        const dot = createEl('span', { className: `dot ${dotMap[c]}` });
        const text = createEl('span', { textContent: `${labelMap[c]} (${remaining[c]})` });
        span.appendChild(dot);
        span.appendChild(text);
        legend.appendChild(span);
      }
    }
    header.appendChild(legend);
  }

  // History
  if (state.hist.length > 0) {
    const histDiv = createEl('div', { className: 'history' });
    const histTitle = createEl('h3', { textContent: 'History' });
    histDiv.appendChild(histTitle);
    const histList = createEl('ul');
    for (const h of state.hist) {
      const li = createEl('li', { textContent: h });
      histList.appendChild(li);
    }
    histDiv.appendChild(histList);
    header.appendChild(histDiv);
  }
  container.appendChild(header);

  // Board
  const boardDiv = createEl('div', { className: 'board' });
  const over = isGameOver(state);
  const sm = isSpymaster(role);
  const op = isOperative(role);
  const team = getTeam(role);
  const isMyTurn = state.turn === team;

  for (let i = 0; i < 25; i++) {
    const tile = createEl('div', { className: 'tile' });
    const identity = state.rev[i];
    const word = board[i];

    const effId = (over && key) ? key[i] : identity;

    let colorClass = '';
    if (effId === 'R') colorClass = 'tile-red';
    else if (effId === 'B') colorClass = 'tile-blue';
    else if (effId === 'A') colorClass = 'tile-assassin';
    else if (effId === 'D') colorClass = 'tile-double';
    else if (effId === 'N') colorClass = 'tile-neutral';

    // When game over, reveal all tiles with true colors
    if (over && colorClass) {
      tile.classList.add(colorClass);
    } else if (sm) {
      if (effId !== '?') {
        if (colorClass) tile.classList.add(colorClass);
      } else {
        tile.classList.add('tile-dimmed');
        // dimmed with color tint
        const tint = key[i];
        if (tint === 'R') tile.classList.add('tile-red-dimmed');
        else if (tint === 'B') tile.classList.add('tile-blue-dimmed');
        else if (tint === 'A') tile.classList.add('tile-assassin-dimmed');
        else if (tint === 'D') tile.classList.add('tile-double-dimmed');
        else tile.classList.add('tile-neutral-dimmed');
      }
    } else if (op) {
      if (effId !== '?' && colorClass) {
        tile.classList.add(colorClass);
      }
      // operatives see unrevealed as white (no class)
    }

    tile.textContent = word;
    tile.dataset.index = i;

    // Click handler for operatives
    if (op && isMyTurn && state.clue && state.guess === null && !over && !roomActive) {
      tile.classList.add('tile-clickable');
      tile.addEventListener('click', () => handleGuess(state, i, board));
    }

    // Room mode: operatives click tiles
    if (op && isMyTurn && state.clue && state.guess === null && !over && roomActive) {
      tile.classList.add('tile-clickable');
      tile.addEventListener('click', () => {
        roomSend({ k: 'action', type: 'pick', idx: i });
      });
    }

    boardDiv.appendChild(tile);
  }
  container.appendChild(boardDiv);

  // Action area
  const actionDiv = createEl('div', { className: 'action-area' });

  if (sm && !over) {
    if (state.guess !== null) {
      const revealBtn = createEl('button', { textContent: 'Reveal Guess', className: 'btn btn-primary' });
      revealBtn.addEventListener('click', () => handleReveal(state, key));
      actionDiv.appendChild(revealBtn);
    } else if (isMyTurn) {
      const clueInput = createEl('input', { className: 'clue-input', placeholder: 'Clue word' });
      const numSelect = createEl('select', { className: 'num-select' });
      for (let n = 1; n <= 9; n++) {
        const opt = createEl('option', { value: String(n), textContent: String(n) });
        numSelect.appendChild(opt);
      }
      const sendBtn = createEl('button', { textContent: 'Send Clue', className: 'btn btn-primary' });
      sendBtn.addEventListener('click', () => handleSendClue(state, clueInput.value, numSelect.value, key));
      actionDiv.appendChild(clueInput);
      actionDiv.appendChild(numSelect);
      actionDiv.appendChild(sendBtn);
    } else {
      const info = createEl('p', { textContent: 'Waiting for your turn...' });
      actionDiv.appendChild(info);
    }
  } else if (op && !over) {
    if (!isMyTurn || !state.clue) {
      const info = createEl('p', { textContent: 'Waiting for clue...' });
      actionDiv.appendChild(info);
    } else if (state.guess !== null) {
      const info = createEl('p', { textContent: 'Waiting for spymaster to reveal...' });
      actionDiv.appendChild(info);
    }
  } else if (over) {
    const winner = getWinner(state);
    if (winner) {
      const banner = createEl('div', { className: 'banner' });
      banner.textContent = `${winner.toUpperCase()} WINS!`;
      actionDiv.appendChild(banner);
    } else {
      const banner = createEl('div', { className: 'banner' });
      banner.textContent = 'GAME OVER';
      actionDiv.appendChild(banner);
    }
  }

  container.appendChild(actionDiv);

  // Links section
  if (sm && !over && !roomActive) {
    const linksDiv = createEl('div', { className: 'links-section' });
    const links = generateRevealLinks(state, board, key, state.turn);
    for (const link of links) {
      const linkItem = createEl('div', { className: 'link-item' });
      const label = createEl('label', { textContent: link.label });
      const input = createEl('input', { className: 'link-input', readOnly: true, value: link.url });
      const copyBtn = createEl('button', { textContent: 'Copy', className: 'btn btn-small' });
      copyBtn.addEventListener('click', () => {
        copyText(link.url);
        copyBtn.textContent = 'Copied!';
        copyBtn.classList.add('btn-copied');
        setTimeout(() => { copyBtn.textContent = 'Copy'; copyBtn.classList.remove('btn-copied'); }, 1200);
      });
      linkItem.appendChild(label);
      linkItem.appendChild(input);
      linkItem.appendChild(copyBtn);
      linksDiv.appendChild(linkItem);
    }
    container.appendChild(linksDiv);
  }
}

function handleGuess(state, guessIdx, board) {
  const old = document.querySelector('.guess-panel');
  if (old) old.remove();
  const newState = { ...state, guess: guessIdx };
  delete newState.key;
  const encoded = encodeState(newState);
  const url = location.href.split('#')[0] + '#/g/' + encoded;

  const container = $('#app');
  const panel = createEl('div', { className: 'guess-panel' });
  const h2 = createEl('h2', { textContent: `Confirm guess for "${board[guessIdx]}"` });
  panel.appendChild(h2);

  const linkItem = createEl('div', { className: 'link-item' });
  const label = createEl('label', { textContent: 'Send to spymaster' });
  const input = createEl('input', { className: 'link-input', readOnly: true, value: url });
  const copyBtn = createEl('button', { textContent: 'Copy', className: 'btn btn-small' });
  copyBtn.addEventListener('click', () => {
    copyText(url);
    copyBtn.textContent = 'Copied!';
    copyBtn.classList.add('btn-copied');
    setTimeout(() => { copyBtn.textContent = 'Copy'; copyBtn.classList.remove('btn-copied'); }, 1200);
  });
  linkItem.appendChild(label);
  linkItem.appendChild(input);
  linkItem.appendChild(copyBtn);
  panel.appendChild(linkItem);

  container.appendChild(panel);
}

function handleReveal(state, key) {
  const guessIdx = state.guess;
  const board = state.w ? state.w : generateBoard(state.id);
  const newState = resolveGuess(state, guessIdx, key, board);
  if (roomActive) {
    roomSend({ k: 'action', type: 'reveal' });
    return;
  }
  const encoded = encodeState(newState);
  window.location.hash = '/g/' + encoded;
}

function handleSendClue(state, clue, num, key) {
  if (!clue.trim()) return;
  if (roomActive) {
    roomSend({ k: 'action', type: 'clue', clue: clue.trim(), num: parseInt(num) });
    return;
  }
  const newState = { ...state, clue: clue.trim(), num: parseInt(num), guess: null };
  const encoded = encodeState(newState);
  window.location.hash = '/g/' + encoded;
}

// --- Room mode functions ---
function applyAction(state, key, type, data) {
  if (type === 'clue') {
    return { ...state, clue: data.clue, num: data.num, guess: null };
  }
  if (type === 'pick') {
    return { ...state, guess: data.idx };
  }
  if (type === 'reveal') {
    const board = state.w ? state.w : generateBoard(state.id);
    return resolveGuess(state, state.guess, key, board);
  }
  return state;
}

function roomSend(msg) {
  if (roomSelf.isHost) {
    for (const connId of Object.keys(roomRoles)) {
      if (connId !== roomSelf.conn.id) {
        roomSelf.conn.send(msg, connId);
      }
    }
  } else {
    roomSelf.conn.send(msg);
  }
}

function applyRemoteAction(msg) {
  if (msg.k === 'action') {
    roomState = applyAction(roomState, keyValue, msg.action.type, msg.action);
    renderRoom();
  }
}

function roomHost() {
  const code = RTC.makeCode();
  const id = makeGameId();
  const deckKey = $('#deck-select') ? $('#deck-select').value : selTheme;
  const deckWords = getDeckWords(deckKey);
  const board = generateBoard(id, deckWords);
  const { key, rev } = assignColors(board);
  const firstWord = Math.random() < 0.5 ? 'red' : 'blue';
  roomState = {
    id,
    turn: firstWord,
    clue: null,
    num: null,
    rev: rev.join(''),
    guess: null,
    hist: [],
    w: board,
    t: selTheme
  };
  keyValue = key;
  roomSelf = { conn: null, isHost: true, code: code };
  roomRoles = {};
  myRole = 'SR';
  roomConnId = null;
  applyTheme(roomState.t || selTheme || 'classic');

  const handlers = {
    onJoin(connId) {
      if (!roomRoles[connId]) {
        const role = Object.keys(roomRoles).length === 0 ? 'SB' : Object.keys(roomRoles).length === 1 ? 'R' : 'B';
        roomRoles[connId] = role;
      }
      const role = roomRoles[connId];
      roomSelf.conn.send({ k: 'roles', self: role, roster: roomRoles }, connId);
      if (role === 'SR' || role === 'SB') {
        roomSelf.conn.send({ k: 'key', key: keyValue }, connId);
      }
      roomSelf.conn.broadcast({ k: 'state', state: { ...roomState, key: undefined } });
      renderRoom();
    },
    onLeave(connId) {
      delete roomRoles[connId];
      roomSelf.conn.broadcast({ k: 'state', state: { ...roomState, key: undefined } });
      renderRoom();
    },
    onMsg(msg, connId) {
      if (msg.k === 'hello') {
        roomConnId = connId;
        if (!roomRoles[connId]) {
          const role = Object.keys(roomRoles).length === 0 ? 'SB' : Object.keys(roomRoles).length === 1 ? 'R' : 'B';
          roomRoles[connId] = role;
        }
        const role = roomRoles[connId];
        roomSelf.conn.send({ k: 'roles', self: role, roster: roomRoles }, connId);
        if (role === 'SR' || role === 'SB') {
          roomSelf.conn.send({ k: 'key', key: keyValue }, connId);
        }
        roomSelf.conn.broadcast({ k: 'state', state: { ...roomState, key: undefined } });
        renderRoom();
      } else if (msg.k === 'action') {
        roomState = applyAction(roomState, keyValue, msg.action.type, msg.action);
        roomSelf.conn.broadcast({ k: 'state', state: { ...roomState, key: undefined } });
        renderRoom();
      }
    },
    onError(e) {
      showToast('Room error: ' + e.message);
    },
    onOpen() {
      renderRoom();
    }
  };

  RTC.host(code, handlers).then(room => {
    roomSelf.conn = room;
    RTC.hostLobby(code).catch(function () {});
    renderRoom();
  }).catch(e => {
    showToast('Failed to host room: ' + e.message);
  });
}

function roomJoinFlow(code) {
  const handlers = {
    onMsg(msg) {
      if (msg.k === 'roles') {
        myRole = msg.self;
        roomRoles = msg.roster;
        roomConnId = msg.connId;
      } else if (msg.k === 'key') {
        keyValue = msg.key;
      } else if (msg.k === 'state') {
        roomState = msg.state;
        renderRoom();
      } else if (msg.k === 'action') {
        roomState = applyAction(roomState, keyValue, msg.action.type, msg.action);
        renderRoom();
      }
    },
    onClose() {
      showToast('Host left');
      renderHome();
    },
    onError(e) {
      showToast('Room error: ' + e.message);
    },
    onOpen() {
      roomSelf.conn.send({ k: 'hello' });
    }
  };

  RTC.join(code, handlers).then(conn => {
    roomSelf = { conn: conn, isHost: false, code: code };
    roomSelf.conn.send({ k: 'hello' });
    renderRoom();
  }).catch(e => {
    showToast(e.message === 'room-not-found' ? 'Room not found' : 'Failed to join room');
  });
}

function roomQuickJoin() {
  const handlers = {
    onMsg(msg) {
      if (msg.k === 'roles') {
        myRole = msg.self;
        roomRoles = msg.roster;
        roomConnId = msg.connId;
      } else if (msg.k === 'key') {
        keyValue = msg.key;
      } else if (msg.k === 'state') {
        roomState = msg.state;
        renderRoom();
      } else if (msg.k === 'action') {
        roomState = applyAction(roomState, keyValue, msg.action.type, msg.action);
        renderRoom();
      }
    },
    onClose() {
      showToast('Host left');
      renderHome();
    },
    onError(e) {
      showToast('Room error: ' + e.message);
    },
    onOpen() {
      roomSelf.conn.send({ k: 'hello' });
    }
  };

  RTC.quickJoin(handlers).then(result => {
    roomSelf = { conn: result.conn, isHost: false, code: result.code };
    roomSelf.conn.send({ k: 'hello' });
    renderRoom();
  }).catch(e => {
    showToast('No open room found — host one or enter a code');
  });
}

function renderRoom() {
  if (!roomState) return;
  applyTheme(roomState.t || 'classic');
  const board = roomState.w ? roomState.w : generateBoard(roomState.id);
  showGameView(roomState, board, keyValue, myRole, true);
  if (roomSelf.isHost) {
    const inv = createEl('div', { className: 'card links-section room-invite' });
    inv.appendChild(createEl('h3', { textContent: 'Room code: ' + roomSelf.code }));
    const inp = createEl('input', { className: 'link-input', readOnly: true });
    inp.value = location.href.split('#')[0] + '#r/' + roomSelf.code;
    inv.appendChild(inp);
    const btn = createEl('button', { textContent: 'Copy invite' });
    btn.addEventListener('click', () => {
      navigator.clipboard && navigator.clipboard.writeText(inp.value);
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = 'Copy invite'; }, 1200);
    });
    inv.appendChild(btn);
    inv.appendChild(createEl('p', { className: 'muted', textContent: 'Players: ' + (1 + Object.keys(roomRoles).length) + '/4' }));
    document.getElementById('app').appendChild(inv);
  }
}

function showToast(msg) {
  let toast = $('#cn-toast');
  if (!toast) {
    toast = createEl('div', { id: 'cn-toast', className: 'muted' });
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  setTimeout(() => { toast.textContent = ''; }, 3000);
}

// --- Init ---
function init() {
  const hash = window.location.hash;
  const app = createEl('div', { id: 'app' });
  document.body.appendChild(app);

  if (hash.startsWith('#r/')) {
    const code = hash.slice(3);
    roomJoinFlow(code);
    return;
  }

  if (!hash || hash === '#') {
    renderHome();
    return;
  }

  if (!hash.startsWith('#/g/')) {
    renderHome();
    return;
  }

  const b64 = hash.slice(4);
  const state = decodeState(b64);
  if (!state) {
    showInvalidLink();
    return;
  }

  // Apply theme from state
  applyTheme(state.t || 'classic');

  const role = getRole(state);
  const key = state.key || null;
  const board = state.w ? state.w : generateBoard(state.id);

  // Handle localStorage secrets
  const storageKey = 'cn:' + state.id;
  const stored = localStorage.getItem(storageKey);
  let effKey = state.key || null;
  let effRole = state.role || null;
  if (stored) {
    try {
      const sd = JSON.parse(stored);
      if (sd.key && !effKey && isSpymaster(effRole)) { effKey = sd.key; }
      if (!effRole && sd.role) { effRole = sd.role; }
    } catch(e) {}
  }
  if (effKey && effRole && isSpymaster(effRole)) {
    localStorage.setItem(storageKey, JSON.stringify({ key: effKey, role: effRole }));
  }

  showGameView(state, board, effKey, effRole);
}

init();

window.addEventListener('hashchange', () => location.reload());
