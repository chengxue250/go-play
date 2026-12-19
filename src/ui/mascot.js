/**
 * Adorable SVG Panda Go Teacher「团团」with dynamic moods
 * Moods: 'happy' | 'cheer' | 'think' | 'oops'
 */

import { t } from '../i18n/i18n.js';

export function renderMascotSVG(mood = 'happy', size = 76) {
  const eyes = {
    happy: `
      <circle cx="38" cy="48" r="3.6" fill="#fff"/>
      <circle cx="62" cy="48" r="3.6" fill="#fff"/>
      <circle cx="39.2" cy="47.2" r="1.3" fill="#222"/>
      <circle cx="63.2" cy="47.2" r="1.3" fill="#222"/>
    `,
    cheer: `
      <path d="M33 49 Q38 43 43 49" stroke="#fff" stroke-width="2.8" fill="none" stroke-linecap="round"/>
      <path d="M57 49 Q62 43 67 49" stroke="#fff" stroke-width="2.8" fill="none" stroke-linecap="round"/>
    `,
    think: `
      <circle cx="38" cy="47" r="3.5" fill="#fff"/>
      <circle cx="62" cy="47" r="3.5" fill="#fff"/>
      <circle cx="39.5" cy="45.8" r="1.5" fill="#222"/>
      <circle cx="63.5" cy="45.8" r="1.5" fill="#222"/>
    `,
    oops: `
      <path d="M34 45 L42 51 M42 45 L34 51" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M58 45 L66 51 M66 45 L58 51" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
    `,
  };

  const mouth = {
    happy: `<path d="M44 60 Q50 66 56 60" stroke="#2D3142" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
    cheer: `<path d="M42 58 Q50 69 58 58 Z" fill="#F26457" stroke="#2D3142" stroke-width="2" stroke-linejoin="round"/>`,
    think: `<circle cx="51" cy="61.5" r="2.8" fill="none" stroke="#2D3142" stroke-width="2.3"/>`,
    oops: `<path d="M45 63 Q50 58 55 63" stroke="#2D3142" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  };

  const extra = {
    cheer: `
      <text x="10" y="26" font-size="14">✨</text>
      <text x="78" y="24" font-size="14">⭐</text>
    `,
    think: `
      <circle cx="83" cy="20" r="8" fill="#FFF2B2" stroke="#F59E0B" stroke-width="1.5"/>
      <text x="79" y="24" font-size="10">💡</text>
    `,
    oops: `
      <path d="M80 30 Q84 37 80 41 Q76 37 80 30 Z" fill="#7DD3FC" stroke="#0284C7" stroke-width="1"/>
    `,
    happy: '',
  };

  return `
    <svg class="mascot-svg mood-${mood}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-label="${t('mascot.aria')}">
      <!-- Ears -->
      <circle cx="24" cy="24" r="14" fill="#2D3142"/>
      <circle cx="76" cy="24" r="14" fill="#2D3142"/>
      <circle cx="24" cy="24" r="7" fill="#525870"/>
      <circle cx="76" cy="24" r="7" fill="#525870"/>
      <!-- Tiny Go hat / bamboo leaf -->
      <path d="M48 16 Q56 5 64 13 Q56 20 48 16 Z" fill="#3EA86B"/>
      <path d="M50 17 Q42 8 36 14 Q43 20 50 17 Z" fill="#52C482"/>
      <!-- Head -->
      <ellipse cx="50" cy="52" rx="34" ry="31" fill="#FFFDF9" stroke="#2D3142" stroke-width="3"/>
      <!-- Eye patches -->
      <ellipse cx="37" cy="49" rx="10.5" ry="12" transform="rotate(-14 37 49)" fill="#2D3142"/>
      <ellipse cx="63" cy="49" rx="10.5" ry="12" transform="rotate(14 63 49)" fill="#2D3142"/>
      ${eyes[mood] || eyes.happy}
      <!-- Cheeks -->
      <ellipse cx="26" cy="59" rx="5.5" ry="3.3" fill="#FCA5A5" opacity="0.78"/>
      <ellipse cx="74" cy="59" rx="5.5" ry="3.3" fill="#FCA5A5" opacity="0.78"/>
      <!-- Nose -->
      <ellipse cx="50" cy="54.5" rx="4.2" ry="3" fill="#2D3142"/>
      ${mouth[mood] || mouth.happy}
      <!-- Cute Go stones held at bottom -->
      <circle cx="25" cy="81" r="8" fill="#1F2937" stroke="#0F172A" stroke-width="1.5"/>
      <circle cx="22.5" cy="78.5" r="2.2" fill="#fff" opacity="0.4"/>
      <circle cx="75" cy="81" r="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>
      ${extra[mood] || ''}
    </svg>
  `;
}
