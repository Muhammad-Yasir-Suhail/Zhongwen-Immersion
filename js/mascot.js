// Xiao Hu (小狐) — the app's mascot (an original fox drawing, SVG).
// fox(pose, size): pose = 'happy' | 'wave' | 'cheer' | 'think' | 'sleep' | 'head' | 'study'
const C = { o: '#f0782f', od: '#d8601e', cr: '#fff3e4', w: '#ffffff', dk: '#3a2a22', ear: '#ffd6bd', blush: '#ff9f86', scarf: '#2c3d5e' };

const ear = side => {
  const m = d => side === 'r' ? d.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${200 - +x} ${y}`) : d;
  return `<path fill="${C.o}" d="${m('M58 76 Q48 36 58 16 Q80 28 96 54 Z')}"/>
    <path fill="${C.ear}" d="${m('M63 66 Q57 42 62 30 Q76 40 87 54 Z')}"/>
    <path fill="${C.dk}" d="${m('M58 16 Q54 24 55 33 L68 26 Q63 20 58 16 Z')}"/>`;
};
const arm = (cx, cy, rot) => `<ellipse cx="${cx}" cy="${cy}" rx="8.5" ry="15" fill="${C.o}" transform="rotate(${rot} ${cx} ${cy})"/><ellipse cx="${cx + Math.sin(-rot * Math.PI / 180) * 11}" cy="${cy + Math.cos(rot * Math.PI / 180) * 11}" rx="6" ry="5" fill="${C.cr}"/>`;
const star = (x, y, s = 1) => `<path fill="#ffc53d" transform="translate(${x} ${y}) scale(${s})" d="M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z"/>`;

function eyes(pose) {
  if (pose === 'sleep') return `<path d="M74 92 Q82 98 90 92 M110 92 Q118 98 126 92" stroke="${C.dk}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  if (pose === 'cheer') return `<path d="M74 93 Q82 84 90 93 M110 93 Q118 84 126 93" stroke="${C.dk}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
  const look = pose === 'think' ? 2 : 0;
  return `<ellipse cx="${82 + look}" cy="${90 - look}" rx="6.5" ry="8.5" fill="${C.dk}"/><ellipse cx="${118 + look}" cy="${90 - look}" rx="6.5" ry="8.5" fill="${C.dk}"/>
    <circle cx="${84.5 + look}" cy="${86.5 - look}" r="2.4" fill="#fff"/><circle cx="${120.5 + look}" cy="${86.5 - look}" r="2.4" fill="#fff"/>`;
}
function mouth(pose) {
  if (pose === 'cheer') return `<path d="M92 116 Q100 131 108 116 Z" fill="${C.dk}"/><path d="M95.5 121 Q100 127 104.5 121 Q100 119 95.5 121 Z" fill="#ff7b74"/>`;
  if (pose === 'sleep') return `<path d="M96 118 Q100 121 104 118" stroke="${C.dk}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if (pose === 'think') return `<path d="M95 119 Q100 117 106 119" stroke="${C.dk}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
  return `<path d="M100 113 Q100 119 93.5 120 M100 113 Q100 119 106.5 120" stroke="${C.dk}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
}
function head(pose) {
  return `${ear('l')}${ear('r')}
    <path fill="${C.o}" d="M52 92 C52 62 74 46 100 46 C126 46 148 62 148 92 C148 104 140 114 128 120 L100 133 L72 120 C60 114 52 104 52 92 Z"/>
    <path fill="${C.o}" d="M54 94 L36 110 L62 113 Z M146 94 L164 110 L138 113 Z"/>
    <path fill="${C.cr}" d="M66 103 C76 98 90 97 100 106 C110 97 124 98 134 103 C129 117 115 126 100 134 C85 126 71 117 66 103 Z"/>
    <path fill="${C.cr}" d="M62 110 L42 109 L64 104 Z M138 110 L158 109 L136 104 Z"/>
    ${eyes(pose)}
    <ellipse cx="69" cy="106" rx="7" ry="4" fill="${C.blush}" opacity=".55"/><ellipse cx="131" cy="106" rx="7" ry="4" fill="${C.blush}" opacity=".55"/>
    <path fill="${C.dk}" d="M94.5 108 Q100 103.5 105.5 108 Q103 113.5 100 113.5 Q97 113.5 94.5 108 Z"/>
    ${mouth(pose)}`;
}

export function fox(pose = 'happy', size = 120, label = 'Xiao Hu the fox') {
  if (pose === 'head') {
    return `<svg class="fox" width="${size}" height="${size * .78}" viewBox="32 10 136 128" role="img" aria-label="${label}">${head('happy')}</svg>`;
  }
  const armsFor = {
    happy: arm(72, 156, 18) + arm(128, 156, -18),
    sleep: arm(74, 158, 22) + arm(126, 158, -22),
    wave: arm(72, 156, 18) + arm(141, 118, -145),
    cheer: arm(60, 120, 145) + arm(140, 120, -145),
    think: arm(72, 156, 18) + arm(117, 132, -150),
    study: arm(78, 156, 40) + arm(122, 156, -40),
  };
  const extra = {
    wave: `<path d="M158 96 q6 -4 4 -12 M164 106 q8 -3 8 -11" stroke="${C.od}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    cheer: star(40, 70, 1.1) + star(165, 62, .9) + star(172, 140, .7) + star(28, 130, .7),
    think: `<circle cx="160" cy="48" r="17" fill="#fff" stroke="${C.line || '#e6dcd0'}" stroke-width="2"/><circle cx="146" cy="70" r="4" fill="#fff" stroke="#e6dcd0" stroke-width="2"/><text x="160" y="56" text-anchor="middle" font-size="22" font-weight="800" fill="${C.od}" font-family="Georgia,serif">?</text>`,
    sleep: `<text x="150" y="50" font-size="20" font-weight="800" fill="${C.od}" font-family="Georgia,serif">z</text><text x="166" y="34" font-size="15" font-weight="800" fill="${C.od}" font-family="Georgia,serif" opacity=".7">z</text>`,
    study: `<path d="M70 162 L100 170 L130 162 L130 184 L100 192 L70 184 Z" fill="#fff" stroke="${C.dk}" stroke-width="2"/><path d="M100 170 L100 192" stroke="${C.dk}" stroke-width="2"/><text x="85" y="184" font-size="10" text-anchor="middle" fill="${C.od}" font-family="sans-serif">中</text><text x="115" y="184" font-size="10" text-anchor="middle" fill="${C.od}" font-family="sans-serif">文</text>`,
  }[pose] || '';
  const tilt = pose === 'sleep' ? 'rotate(-7 100 100)' : pose === 'think' ? 'rotate(4 100 100)' : '';
  return `<svg class="fox fox-${pose}" width="${size}" height="${size}" viewBox="0 0 200 200" role="img" aria-label="${label}">
    <path fill="${C.o}" d="M126 172 C160 178 188 150 182 114 C178 96 160 90 156 103 C167 120 160 146 128 152 Z"/>
    <path fill="${C.cr}" d="M182 114 C178 96 160 90 156 103 C163 111 170 115 182 114 Z"/>
    <ellipse cx="84" cy="188" rx="14" ry="7" fill="${C.od}"/><ellipse cx="116" cy="188" rx="14" ry="7" fill="${C.od}"/>
    <path fill="${C.o}" d="M66 152 C62 130 78 122 100 122 C122 122 138 130 134 152 C132 174 118 188 100 188 C82 188 68 174 66 152 Z"/>
    <ellipse cx="100" cy="161" rx="20" ry="22" fill="${C.cr}"/>
    <path fill="${C.scarf}" d="M73 124 Q100 137 127 124 L129 133 Q100 147 71 133 Z"/><path fill="${C.scarf}" d="M110 135 L124 154 L113 152 Z"/>
    ${pose === 'study' ? '' : armsFor[pose] || armsFor.happy}
    <g transform="${tilt}">${head(pose)}</g>
    ${pose === 'study' ? armsFor.study : ''}
    ${extra}
  </svg>`;
}

/** Small brand mark: the fox head on an orange disc */
export function foxMark(size = 42) {
  return `<svg class="brand-mark" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="#ee5a2c"/>
    <g transform="translate(50 54) scale(.62) translate(-100 -90)">${head('happy').replaceAll(C.o, '#ffffff').replaceAll(C.cr, '#ffe2d2').replaceAll(C.ear, '#ffc7aa')}</g></svg>`;
}
