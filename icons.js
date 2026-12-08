// Coloured file-type icons. window.FileIcons.svgFor(name, isDir) returns SVG markup
// built only from the constants in this file (never from the file name itself).
(() =>
{
  'use strict';

  const wrap = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  const FONT = 'font-family="Segoe UI, system-ui, sans-serif" font-weight="800" text-anchor="middle"';

  // Bold coloured letters with no background, e.g. "C" or "PY".
  function letters(label, color)
  {
    const size = label.length === 1 ? 18 : label.length === 2 ? 12.5 : 8.6;
    const y = label.length === 1 ? 18.5 : label.length === 2 ? 16.5 : 15.2;
    return wrap(`<text x="12" y="${y}" font-size="${size}" fill="${color}" ${FONT}>${label}</text>`);
  }

  // Filled rounded square with a short label, e.g. "JS".
  function badge(label, color, ink)
  {
    const size = label.length <= 2 ? 9.5 : 7;
    return wrap(`<rect x="3" y="3" width="18" height="18" rx="3" fill="${color}"/>` +
      `<text x="12" y="${label.length <= 2 ? 17.8 : 15}" font-size="${size}" fill="${ink}" ${FONT}>${label}</text>`);
  }

  const line = (d, color, width) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width || 1.7}" stroke-linecap="round" stroke-linejoin="round"/>`;

  const SHAPES = {
    folder: wrap('<path fill="#4a9eea" d="M2.5 6.6A1.6 1.6 0 0 1 4.1 5h5.2l2 2.3h8.6a1.6 1.6 0 0 1 1.6 1.6v8.5a1.6 1.6 0 0 1-1.6 1.6H4.1a1.6 1.6 0 0 1-1.6-1.6Z"/>'),
    file: wrap('<path fill="#9aa5b1" d="M6.5 2.5h7.2L19.5 8.3v11.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z"/><path fill="#fff" fill-opacity=".55" d="M13.5 2.8v4.4a1.3 1.3 0 0 0 1.3 1.3h4.4Z"/>'),
    text: wrap('<path fill="#8fa3b5" d="M6.5 2.5h7.2L19.5 8.3v11.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z"/>' +
      line('M8 12h8M8 15h8M8 18h5', '#fff', 1.4)),
    git: wrap('<rect x="4.6" y="4.6" width="14.8" height="14.8" rx="2.6" transform="rotate(45 12 12)" fill="#e64a19"/>' +
      line('M12 8v8M12 10.2l3 2.6', '#fff', 1.3) +
      '<circle cx="12" cy="8" r="1.5" fill="#fff"/><circle cx="12" cy="16" r="1.5" fill="#fff"/><circle cx="15.2" cy="13" r="1.5" fill="#fff"/>'),
    json: wrap(line('M9 4.5c-2.4 0-3 1-3 2.8v2.2c0 1.5-.8 2.3-2.2 2.5 1.4.2 2.2 1 2.2 2.5v2.2c0 1.8.6 2.8 3 2.8', '#f5b301', 2) +
      line('M15 4.5c2.4 0 3 1 3 2.8v2.2c0 1.5.8 2.3 2.2 2.5-1.4.2-2.2 1-2.2 2.5v2.2c0 1.8-.6 2.8-3 2.8', '#f5b301', 2)),
    node: wrap(line('M12 2.6l8.1 4.7v9.4L12 21.4l-8.1-4.7V7.3Z', '#7cb342', 1.7) +
      `<text x="12" y="15" font-size="6.8" fill="#7cb342" ${FONT}>JS</text>`),
    info: wrap('<circle cx="12" cy="12" r="9.5" fill="#42a5f5"/><rect x="10.9" y="10.4" width="2.2" height="6.8" rx="1.1" fill="#fff"/><circle cx="12" cy="7.4" r="1.4" fill="#fff"/>'),
    terminal: wrap('<rect x="2.5" y="4" width="19" height="16" rx="2.6" fill="#ff7043"/>' + line('M6.5 9.3l3.2 2.7-3.2 2.7M12 15.2h5', '#fff', 1.7)),
    image: wrap('<rect x="3" y="4.5" width="18" height="15" rx="2.4" fill="#26a69a"/><circle cx="8.4" cy="9.4" r="1.8" fill="#fff"/><path fill="#fff" d="M5 17.2l4.6-4.8 3 3.1 2.4-2.4 4 4.1Z"/>'),
    video: wrap('<rect x="3" y="4.5" width="18" height="15" rx="2.4" fill="#ef5350"/><path fill="#fff" d="M10 8.6v6.8l5.6-3.4Z"/>'),
    audio: wrap('<g fill="#ab47bc"><circle cx="8.6" cy="17" r="3"/><rect x="9.9" y="4.5" width="1.8" height="12.5"/><path d="M9.9 4.5h8v3.4h-8Z"/></g>'),
    archive: wrap('<rect x="4" y="3" width="16" height="18" rx="2.4" fill="#b08a3e"/>' + line('M12 3v2M12 7v2M12 11v2', '#fff', 1.8) + '<rect x="10.2" y="14.2" width="3.6" height="3.6" rx=".8" fill="#fff"/>'),
    settings: wrap(line('M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1', '#78909c', 1.8) +
      '<circle cx="15" cy="7" r="2" fill="#78909c"/><circle cx="9" cy="12" r="2" fill="#78909c"/><circle cx="17" cy="17" r="2" fill="#78909c"/>'),
    markup: wrap(line('M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5', '#e8622c', 2.1)),
    database: wrap('<g fill="#5c8fd6"><ellipse cx="12" cy="6.2" rx="7.5" ry="3.2"/><path d="M4.5 8.6c1.2 1.6 4 2.4 7.5 2.4s6.300-.8 7.500-2.400v3.600c-1.200 1.600-4 2.400-7.500 2.400s-6.300-.8-7.500-2.400Z"/><path d="M4.5 14.400c1.200 1.600 4 2.400 7.500 2.400s6.300-.8 7.500-2.400v3.400c0 1.800-3.400 3.200-7.500 3.200s-7.500-1.400-7.500-3.200Z"/></g>'),
  };

  const BY_EXT = {};
  const reg = (exts, svg) => exts.split(' ').forEach((e) => { BY_EXT[e] = svg; });

  reg('js mjs cjs', badge('JS', '#f5c518', '#1f1f1f'));
  reg('jsx', badge('JSX', '#f5c518', '#1f1f1f'));
  reg('ts', badge('TS', '#3178c6', '#fff'));
  reg('tsx', badge('TSX', '#3178c6', '#fff'));
  reg('json', SHAPES.json);
  reg('c', letters('C', '#3f8ad8'));
  reg('h', letters('H', '#9a6bd6'));
  reg('cpp cc cxx', letters('C+', '#3f8ad8'));
  reg('hpp', letters('H+', '#9a6bd6'));
  reg('ino', letters('INO', '#18a3a3'));
  reg('py', letters('PY', '#3b82b8'));
  reg('v vh', letters('V', '#d9483b'));
  reg('sv svh', letters('SV', '#d9483b'));
  reg('vhd vhdl', letters('VHD', '#2e9e5b'));
  reg('tcl', letters('TCL', '#e0612b'));
  reg('xdc sdc qsf qpf', letters('XDC', '#c98a12'));
  reg('java', letters('JV', '#e0612b'));
  reg('cs', letters('C#', '#7b53c1'));
  reg('go', letters('GO', '#19a7c9'));
  reg('rs', letters('RS', '#c4673a'));
  reg('rb', letters('RB', '#cc342d'));
  reg('php', letters('PHP', '#7a86b8'));
  reg('md markdown', letters('MD', '#4c8ecb'));
  reg('css scss less', letters('#', '#42a5f5'));
  reg('html htm xml svg qsys sopcinfo', SHAPES.markup);
  reg('sh bash zsh bat cmd ps1 psm1', SHAPES.terminal);
  reg('yml yaml toml ini cfg conf env properties', SHAPES.settings);
  reg('sql db sqlite', SHAPES.database);
  reg('txt log csv tsv rtf', SHAPES.text);
  reg('pdf', badge('PDF', '#e5484d', '#fff'));
  reg('doc docx', badge('W', '#2b6cc4', '#fff'));
  reg('xls xlsx', badge('X', '#1f8f4e', '#fff'));
  reg('ppt pptx', badge('P', '#d9532c', '#fff'));
  reg('png jpg jpeg gif webp avif bmp ico tif tiff', SHAPES.image);
  reg('mp4 webm mov m4v mkv avi', SHAPES.video);
  reg('mp3 wav ogg m4a flac aac opus', SHAPES.audio);
  reg('zip rar 7z tar gz bz2 xz tgz', SHAPES.archive);
  reg('bin hex elf sof pof bit mcs jic', badge('01', '#607d8b', '#fff'));

  const BY_NAME = {
    'package.json': SHAPES.node, 'package-lock.json': SHAPES.node,
    '.gitignore': SHAPES.git, '.gitattributes': SHAPES.git, '.gitmodules': SHAPES.git, '.gitkeep': SHAPES.git,
    makefile: letters('M', '#e0612b'), dockerfile: SHAPES.terminal,
    license: SHAPES.text, '.editorconfig': SHAPES.settings, '.env': SHAPES.settings,
  };

  function svgFor(name, isDir)
  {
    if (isDir) return SHAPES.folder;
    const lower = name.toLowerCase();
    if (BY_NAME[lower]) return BY_NAME[lower];
    if (lower.startsWith('readme')) return SHAPES.info;
    const dot = lower.lastIndexOf('.');
    return (dot > 0 && BY_EXT[lower.slice(dot + 1)]) || SHAPES.file;
  }

  window.FileIcons = { svgFor };
})();
