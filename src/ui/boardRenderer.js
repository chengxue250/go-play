/**
 * Crisp Interactive SVG Go Board Renderer (儿童友好木纹围棋盘)
 *
 * Features:
 * - Warm kaya wood gradient + subtle wood grain
 * - Star points (星位) & optional coordinates
 * - Glossy convex Black & White stones with drop shadows
 * - Optional Kawaii Stone Faces (萌棋表情): happy / worried when in atari (1气)!
 * - Optional Liberty Breathing Dots (显示气): green for healthy, pulsing coral for atari!
 * - Ghost hover stone + illegal move '✕' feedback
 * - Hint target golden pulsing stars
 * - Capture burst sparkle animations
 * - Territory markers & clickable dead-stone overlay for 2-player scoring
 */

import {
  EMPTY,
  BLACK,
  WHITE,
  getAllGroups,
  getStarPoints,
  evaluateMove,
} from '../engine/goEngine.js';
import { t } from '../i18n/i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const COL_LABELS = 'ABCDEFGHJKLMNOPQRST'; // Standard Go omits 'I'

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

export class GoBoardView {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onIntersectionClick = callbacks.onIntersectionClick || (() => {});
    this.state = null;
    this.hoverCoord = null;
    this.wrongFlash = null; // { x, y, until }
    this.captureEffects = []; // [{ x, y, color }]
    this.svg = null;
  }

  /**
   * Render or re-render board from state object:
   * {
   *   board: number[][],
   *   turn: BLACK | WHITE,
   *   lastMove: { x, y, color } | null,
   *   koKey: string | null,
   *   showLiberties: boolean,
   *   cuteFaces: boolean,
   *   showCoords: boolean,
   *   hintTargets: [[x,y], ...],
   *   interactive: boolean,
   *   scoringMode: boolean,
   *   territoryMap: number[][] | null,
   *   deadStones: Set<string> | null,
   * }
   */
  render(state) {
    this.state = state;
    const size = state.board.length;
    const margin = state.showCoords ? 38 : 28;
    const cell = size <= 5 ? 76 : size <= 7 ? 62 : size <= 9 ? 52 : size <= 13 ? 38 : 28;
    const gridSpan = cell * (size - 1);
    const total = gridSpan + margin * 2;
    const stoneR = cell * 0.455;

    const svg = el('svg', {
      class: 'go-board-svg',
      viewBox: `0 0 ${total} ${total}`,
      role: 'application',
      'aria-label': t('board.aria', { size }),
    });

    // Defs: wood gradient, stone radial gradients, soft shadows
    const defs = el('defs');
    defs.innerHTML = `
      <linearGradient id="kayaWood" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#F6D598"/>
        <stop offset="50%" stop-color="#ECC27A"/>
        <stop offset="100%" stop-color="#E2B162"/>
      </linearGradient>
      <radialGradient id="blackStoneGrad" cx="32%" cy="28%" r="68%">
        <stop offset="0%" stop-color="#525B6B"/>
        <stop offset="35%" stop-color="#222731"/>
        <stop offset="100%" stop-color="#0D1016"/>
      </radialGradient>
      <radialGradient id="whiteStoneGrad" cx="32%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="65%" stop-color="#F4F1EA"/>
        <stop offset="100%" stop-color="#D8D2C5"/>
      </radialGradient>
      <filter id="stoneShadow" x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="1.4" dy="2.2" stdDeviation="1.8" flood-color="#4A2E0E" flood-opacity="0.34"/>
      </filter>
    `;
    svg.appendChild(defs);

    // Outer wooden board surface
    svg.appendChild(
      el('rect', {
        x: 2,
        y: 2,
        width: total - 4,
        height: total - 4,
        rx: 18,
        ry: 18,
        fill: 'url(#kayaWood)',
        stroke: '#C48D44',
        'stroke-width': 3.5,
      })
    );

    // Subtle decorative wood grain lines
    const grainGroup = el('g', { opacity: '0.13', stroke: '#9E6B2B', fill: 'none' });
    for (let i = 1; i <= 7; i++) {
      const gy = (total / 8) * i;
      grainGroup.appendChild(
        el('path', {
          d: `M 10 ${gy} Q ${total * 0.35} ${gy + (i % 2 === 0 ? 7 : -7)}, ${total * 0.7} ${gy + (i % 2 === 0 ? -4 : 5)} T ${total - 10} ${gy}`,
          'stroke-width': 1.2,
        })
      );
    }
    svg.appendChild(grainGroup);

    // Grid lines
    const gridGroup = el('g', { stroke: '#5D401E', 'stroke-linecap': 'round' });
    for (let i = 0; i < size; i++) {
      const pos = margin + i * cell;
      const isEdge = i === 0 || i === size - 1;
      const sw = isEdge ? (size <= 9 ? 2 : 1.5) : size <= 9 ? 1.3 : 1;
      gridGroup.appendChild(
        el('line', { x1: margin, y1: pos, x2: margin + gridSpan, y2: pos, 'stroke-width': sw })
      );
      gridGroup.appendChild(
        el('line', { x1: pos, y1: margin, x2: pos, y2: margin + gridSpan, 'stroke-width': sw })
      );
    }
    svg.appendChild(gridGroup);

    // Coordinates (optional)
    if (state.showCoords) {
      const coordG = el('g', {
        fill: '#7A5226',
        'font-size': size <= 9 ? 12 : 10,
        'font-weight': '700',
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-family': 'system-ui, sans-serif',
      });
      for (let i = 0; i < size; i++) {
        const pos = margin + i * cell;
        const colT = el('text', { x: pos, y: 15 });
        colT.textContent = COL_LABELS[i];
        coordG.appendChild(colT);

        const rowT = el('text', { x: 15, y: pos });
        rowT.textContent = String(size - i);
        coordG.appendChild(rowT);
      }
      svg.appendChild(coordG);
    }

    // Star points (星位)
    const starR = size <= 9 ? 4.2 : 3.2;
    for (const [sx, sy] of getStarPoints(size)) {
      svg.appendChild(
        el('circle', {
          cx: margin + sx * cell,
          cy: margin + sy * cell,
          r: starR,
          fill: '#4E3416',
        })
      );
    }

    // Analyze groups for atari / liberty overlays
    const groups = getAllGroups(state.board);
    const atariStoneKeys = new Set();
    const atariLibertyKeys = new Set();
    const safeLibertyKeys = new Set();

    for (const g of groups) {
      if (g.liberties.length === 1) {
        for (const [sx, sy] of g.stones) atariStoneKeys.add(`${sx},${sy}`);
        for (const [lx, ly] of g.liberties) atariLibertyKeys.add(`${lx},${ly}`);
      } else if (state.showLiberties && size <= 9) {
        for (const [lx, ly] of g.liberties) safeLibertyKeys.add(`${lx},${ly}`);
      }
    }

    // Territory markers (in scoring mode or estimate preview)
    if (state.territoryMap) {
      const terrG = el('g', { class: 'territory-layer' });
      const sq = cell * 0.28;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const owner = state.territoryMap[y][x];
          if (owner === BLACK || owner === WHITE) {
            const cx = margin + x * cell;
            const cy = margin + y * cell;
            terrG.appendChild(
              el('rect', {
                x: cx - sq / 2,
                y: cy - sq / 2,
                width: sq,
                height: sq,
                rx: 3,
                fill: owner === BLACK ? '#1F2937' : '#FFFFFF',
                stroke: owner === BLACK ? '#FFFFFF' : '#475569',
                'stroke-width': 1.5,
                opacity: '0.88',
              })
            );
          }
        }
      }
      svg.appendChild(terrG);
    }

    // KataGo neural network territory ownership heatmap (when analysis overlay is active)
    if (state.ownershipBlack && !state.scoringMode && !state.territoryMap) {
      const ownG = el('g', { class: 'ownership-layer', 'pointer-events': 'none' });
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const v = state.ownershipBlack[y * size + x];
          const conf = Math.abs(v);
          if (conf < 0.28) continue;
          const cx = margin + x * cell;
          const cy = margin + y * cell;
          const sq = cell * (0.2 + 0.24 * conf);
          const isBlackOwn = v > 0;
          ownG.appendChild(
            el('rect', {
              x: cx - sq / 2,
              y: cy - sq / 2,
              width: sq,
              height: sq,
              rx: 3,
              fill: isBlackOwn ? '#111827' : '#FFFFFF',
              stroke: isBlackOwn ? '#F8FAFC' : '#334155',
              'stroke-width': 1.2,
              opacity: String((0.25 + 0.55 * conf).toFixed(2)),
            })
          );
        }
      }
      svg.appendChild(ownG);
    }

    // Liberty breathing dots (when enabled and not scoring)
    if (state.showLiberties && !state.scoringMode) {
      const libG = el('g', { class: 'liberty-layer', 'pointer-events': 'none' });
      const dotR = Math.max(4.5, cell * 0.13);
      for (const k of safeLibertyKeys) {
        if (atariLibertyKeys.has(k)) continue;
        const [lx, ly] = k.split(',').map(Number);
        libG.appendChild(
          el('circle', {
            cx: margin + lx * cell,
            cy: margin + ly * cell,
            r: dotR,
            fill: '#34D399',
            stroke: '#FFFFFF',
            'stroke-width': 1.5,
            opacity: '0.88',
          })
        );
      }
      for (const k of atariLibertyKeys) {
        const [lx, ly] = k.split(',').map(Number);
        const cx = margin + lx * cell;
        const cy = margin + ly * cell;
        libG.appendChild(
          el('circle', {
            cx,
            cy,
            r: dotR * 1.6,
            fill: '#FB7185',
            opacity: '0.28',
            class: 'pulse-ring',
          })
        );
        libG.appendChild(
          el('circle', {
            cx,
            cy,
            r: dotR * 1.15,
            fill: '#F43F5E',
            stroke: '#FFFFFF',
            'stroke-width': 1.8,
          })
        );
      }
      svg.appendChild(libG);
    }

    // Hint target spotlight stars
    if (state.hintTargets && state.hintTargets.length > 0) {
      const hintG = el('g', { class: 'hint-layer', 'pointer-events': 'none' });
      for (const [hx, hy] of state.hintTargets) {
        const cx = margin + hx * cell;
        const cy = margin + hy * cell;
        hintG.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR * 0.85,
            fill: '#FBBF24',
            opacity: '0.32',
            class: 'pulse-ring',
          })
        );
        hintG.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR * 0.5,
            fill: 'none',
            stroke: '#F59E0B',
            'stroke-width': 3,
            'stroke-dasharray': '5 3',
          })
        );
        const starText = el('text', {
          x: cx,
          y: cy + 1,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': Math.max(14, stoneR * 0.72),
        });
        starText.textContent = '⭐';
        hintG.appendChild(starText);
      }
      svg.appendChild(hintG);
    }

    // KataGo top recommended move circles (when analysis overlay is active)
    if (state.aiTopMoves && state.aiTopMoves.length > 0 && !state.scoringMode) {
      const topG = el('g', { class: 'ai-top-moves-layer', 'pointer-events': 'none' });
      state.aiTopMoves.forEach((m, idx) => {
        if (m.x < 0 || m.y < 0 || state.board[m.y][m.x] !== EMPTY) return;
        const cx = margin + m.x * cell;
        const cy = margin + m.y * cell;
        const isBest = idx === 0;
        topG.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR * 0.78,
            fill: isBest ? 'rgba(16, 185, 129, 0.9)' : 'rgba(59, 130, 246, 0.82)',
            stroke: '#FFFFFF',
            'stroke-width': 2.2,
          })
        );
        const label = el('text', {
          x: cx,
          y: cy + 0.5,
          fill: '#FFFFFF',
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': Math.max(11, stoneR * 0.72),
          'font-weight': '900',
        });
        label.textContent = String(idx + 1);
        topG.appendChild(label);
      });
      svg.appendChild(topG);
    }

    // Stones layer
    const stonesG = el('g', { class: 'stones-layer' });
    const showFaces = state.cuteFaces && size <= 13;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const color = state.board[y][x];
        if (color === EMPTY) continue;

        const cx = margin + x * cell;
        const cy = margin + y * cell;
        const key = `${x},${y}`;
        const isAtari = atariStoneKeys.has(key);
        const isDead = state.deadStones && state.deadStones.has(key);
        const isLast =
          state.lastMove && !state.lastMove.pass && state.lastMove.x === x && state.lastMove.y === y;

        const sg = el('g', {
          class: `stone-group ${isDead ? 'stone-dead' : ''}`,
          'pointer-events': 'none',
        });

        // Atari warning aura behind stone
        if (isAtari && !state.scoringMode && (state.showLiberties || state.cuteFaces)) {
          sg.appendChild(
            el('circle', {
              cx,
              cy,
              r: stoneR * 1.12,
              fill: 'none',
              stroke: '#FB7185',
              'stroke-width': 2.5,
              opacity: '0.78',
              class: 'atari-aura',
            })
          );
        }

        // Stone circle
        sg.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR,
            fill: color === BLACK ? 'url(#blackStoneGrad)' : 'url(#whiteStoneGrad)',
            stroke: color === BLACK ? '#0B0F19' : '#B9B1A1',
            'stroke-width': 1.2,
            filter: 'url(#stoneShadow)',
            opacity: isDead ? '0.45' : '1',
          })
        );

        // Cute kawaii faces
        if (showFaces && !isDead) {
          const faceColor = color === BLACK ? '#F8FAFC' : '#334155';
          const eyeOffsetX = stoneR * 0.28;
          const eyeY = cy - stoneR * 0.08;
          const eyeR = Math.max(1.6, stoneR * 0.11);

          if (isAtari) {
            // Worried O_O face!
            sg.appendChild(el('circle', { cx: cx - eyeOffsetX, cy: eyeY, r: eyeR * 1.2, fill: faceColor }));
            sg.appendChild(el('circle', { cx: cx + eyeOffsetX, cy: eyeY, r: eyeR * 1.2, fill: faceColor }));
            sg.appendChild(
              el('circle', {
                cx,
                cy: cy + stoneR * 0.26,
                r: Math.max(2, stoneR * 0.14),
                fill: 'none',
                stroke: '#FB7185',
                'stroke-width': Math.max(1.4, stoneR * 0.09),
              })
            );
          } else {
            // Happy smiling face
            sg.appendChild(el('circle', { cx: cx - eyeOffsetX, cy: eyeY, r: eyeR, fill: faceColor }));
            sg.appendChild(el('circle', { cx: cx + eyeOffsetX, cy: eyeY, r: eyeR, fill: faceColor }));
            sg.appendChild(
              el('path', {
                d: `M ${cx - stoneR * 0.18} ${cy + stoneR * 0.2} Q ${cx} ${cy + stoneR * 0.36} ${cx + stoneR * 0.18} ${cy + stoneR * 0.2}`,
                stroke: faceColor,
                'stroke-width': Math.max(1.3, stoneR * 0.085),
                fill: 'none',
                'stroke-linecap': 'round',
              })
            );
          }
        }

        // Last move indicator ring
        if (isLast && !isDead) {
          sg.appendChild(
            el('circle', {
              cx,
              cy,
              r: showFaces ? stoneR * 0.84 : stoneR * 0.42,
              fill: 'none',
              stroke: color === BLACK ? '#FBBF24' : '#EF4444',
              'stroke-width': showFaces ? 2.4 : 2.6,
              'stroke-dasharray': showFaces ? '6 4' : 'none',
            })
          );
        }

        // Dead stone X overlay during scoring
        if (isDead) {
          const d = stoneR * 0.42;
          sg.appendChild(
            el('path', {
              d: `M ${cx - d} ${cy - d} L ${cx + d} ${cy + d} M ${cx + d} ${cy - d} L ${cx - d} ${cy + d}`,
              stroke: '#EF4444',
              'stroke-width': 3,
              'stroke-linecap': 'round',
            })
          );
        }

        stonesG.appendChild(sg);
      }
    }
    svg.appendChild(stonesG);

    // Capture sparkle animation layer
    if (this.captureEffects.length > 0) {
      const fxG = el('g', { class: 'fx-layer', 'pointer-events': 'none' });
      for (const eff of this.captureEffects) {
        const cx = margin + eff.x * cell;
        const cy = margin + eff.y * cell;
        fxG.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR * 0.9,
            fill: 'none',
            stroke: '#F59E0B',
            'stroke-width': 3.5,
            class: 'capture-burst',
          })
        );
        const pop = el('text', {
          x: cx,
          y: cy,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': Math.max(14, stoneR * 0.8),
          class: 'capture-sparkle',
        });
        pop.textContent = '✨';
        fxG.appendChild(pop);
      }
      svg.appendChild(fxG);
    }

    // Pending touch-confirm preview stone (iOS / mobile anti-misclick mode)
    if (state.pendingMove && !state.scoringMode) {
      const { x: px, y: py } = state.pendingMove;
      if (px >= 0 && px < size && py >= 0 && py < size && state.board[py][px] === EMPTY) {
        const cx = margin + px * cell;
        const cy = margin + py * cell;
        const pg = el('g', { class: 'pending-move-layer', 'pointer-events': 'none' });
        pg.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR * 1.24,
            fill: 'rgba(245, 158, 11, 0.24)',
            stroke: '#F59E0B',
            'stroke-width': 3,
            class: 'pulse-ring',
          })
        );
        pg.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR,
            fill: state.turn === BLACK ? 'url(#blackStoneGrad)' : 'url(#whiteStoneGrad)',
            stroke: '#F59E0B',
            'stroke-width': 2.6,
            opacity: '0.82',
          })
        );
        svg.appendChild(pg);
      }
    }

    // Wrong move flash halo
    if (this.wrongFlash && Date.now() < this.wrongFlash.until) {
      const cx = margin + this.wrongFlash.x * cell;
      const cy = margin + this.wrongFlash.y * cell;
      const wg = el('g', { 'pointer-events': 'none', class: 'wrong-halo' });
      wg.appendChild(
        el('circle', {
          cx,
          cy,
          r: stoneR * 0.78,
          fill: 'rgba(244, 63, 94, 0.22)',
          stroke: '#F43F5E',
          'stroke-width': 3,
        })
      );
      const d = stoneR * 0.34;
      wg.appendChild(
        el('path', {
          d: `M ${cx - d} ${cy - d} L ${cx + d} ${cy + d} M ${cx + d} ${cy - d} L ${cx - d} ${cy + d}`,
          stroke: '#E11D48',
          'stroke-width': 3.2,
          'stroke-linecap': 'round',
        })
      );
      svg.appendChild(wg);
    }

    // Hover preview layer (populated dynamically on mousemove without re-rendering whole board)
    const hoverG = el('g', { class: 'hover-layer', 'pointer-events': 'none' });
    svg.appendChild(hoverG);

    // Interactive invisible hit targets
    if (state.interactive || state.scoringMode) {
      const hitG = el('g', { class: 'hit-layer' });
      const hitSize = cell * 0.96;

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const cx = margin + x * cell;
          const cy = margin + y * cell;
          const rect = el('rect', {
            x: cx - hitSize / 2,
            y: cy - hitSize / 2,
            width: hitSize,
            height: hitSize,
            fill: 'transparent',
            class: 'hit-cell',
            'data-x': x,
            'data-y': y,
          });

          rect.addEventListener('mouseenter', () => {
            this.renderHover(hoverG, x, y, cx, cy, stoneR);
          });
          rect.addEventListener('mouseleave', () => {
            hoverG.innerHTML = '';
          });
          rect.addEventListener('click', (e) => {
            e.preventDefault();
            this.onIntersectionClick(x, y);
          });

          hitG.appendChild(rect);
        }
      }
      svg.appendChild(hitG);
    }

    this.svg = svg;
    this.container.innerHTML = '';
    this.container.appendChild(svg);
  }

  renderHover(hoverG, x, y, cx, cy, stoneR) {
    hoverG.innerHTML = '';
    const s = this.state;
    if (!s) return;

    if (s.scoringMode) {
      if (s.board[y][x] !== EMPTY) {
        hoverG.appendChild(
          el('circle', {
            cx,
            cy,
            r: stoneR * 1.08,
            fill: 'none',
            stroke: '#F59E0B',
            'stroke-width': 3,
            'stroke-dasharray': '4 3',
          })
        );
      }
      return;
    }

    if (!s.interactive || s.board[y][x] !== EMPTY) return;

    const evalRes = evaluateMove(s.board, x, y, s.turn, s.koKey);
    if (!evalRes.legal) {
      const d = stoneR * 0.34;
      hoverG.appendChild(
        el('circle', {
          cx,
          cy,
          r: stoneR * 0.65,
          fill: 'rgba(239, 68, 68, 0.16)',
          stroke: '#EF4444',
          'stroke-width': 2,
        })
      );
      hoverG.appendChild(
        el('path', {
          d: `M ${cx - d} ${cy - d} L ${cx + d} ${cy + d} M ${cx + d} ${cy - d} L ${cx - d} ${cy + d}`,
          stroke: '#DC2626',
          'stroke-width': 2.5,
          'stroke-linecap': 'round',
        })
      );
      return;
    }

    hoverG.appendChild(
      el('circle', {
        cx,
        cy,
        r: stoneR,
        fill: s.turn === BLACK ? '#1F2937' : '#FFFFFF',
        stroke: s.turn === BLACK ? '#000000' : '#94A3B8',
        'stroke-width': 1.5,
        opacity: '0.46',
      })
    );
  }

  flashWrong(x, y) {
    this.wrongFlash = { x, y, until: Date.now() + 650 };
    if (this.state) this.render(this.state);
    setTimeout(() => {
      if (this.wrongFlash && Date.now() >= this.wrongFlash.until - 20) {
        this.wrongFlash = null;
        if (this.state) this.render(this.state);
      }
    }, 670);
  }

  triggerCaptures(coords) {
    if (!coords || coords.length === 0) return;
    this.captureEffects = coords.map(([x, y]) => ({ x, y }));
    if (this.state) this.render(this.state);
    setTimeout(() => {
      this.captureEffects = [];
      if (this.state) this.render(this.state);
    }, 620);
  }
}
