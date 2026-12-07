const sharp = require('sharp');

/**
 * Motor Modular de Templates Visuais do Social360 Studio (v2 — Designer Pack)
 * 9 layouts profissionais distintos para Posts (16:9, 4:5, 1:1, 9:16) e Carrosséis (4:5 + PDF)
 * usando Google Fonts reais instaladas no container (Playfair Display, Montserrat, Dancing Script, Caveat, Great Vibes).
 */

const DESIGN_TEMPLATES = [
  {
    id: 'editorial-dark',
    name: 'Editorial Dark',
    icon: '🌑',
    tagline: 'Foto cheia com degradê cinemático e tipografia dual',
    previewBg: 'linear-gradient(135deg, #090f1f 0%, #1e293b 100%)',
    previewAccent: '#38bdf8'
  },
  {
    id: 'bold-impact',
    name: 'Bold Impact',
    icon: '⚡',
    tagline: 'Tipografia gigante brutalista com tarja marca-texto',
    previewBg: 'linear-gradient(135deg, #111827 0%, #000000 100%)',
    previewAccent: '#f59e0b'
  },
  {
    id: 'news-alert',
    name: 'Jornalístico',
    icon: '🚨',
    tagline: 'Pílula destaque + manchete à direita alternando Light e Bold',
    previewBg: 'linear-gradient(135deg, #18181b 0%, #450a0a 100%)',
    previewAccent: '#e11d48'
  },
  {
    id: 'luxury-serif',
    name: 'Editorial Luxo',
    icon: '👑',
    tagline: 'Playfair Display centralizada com destaque dourado e linha guia',
    previewBg: 'linear-gradient(135deg, #3b332b 0%, #1f1a16 100%)',
    previewAccent: '#f5e29c'
  },
  {
    id: 'viral-hook',
    name: 'Gancho Viral',
    icon: '🔥',
    tagline: 'Kicker fino + palavra-hero gigante em Montserrat Black',
    previewBg: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    previewAccent: '#f8fafc'
  },
  {
    id: 'glass-frame',
    name: 'Moldura Glass',
    icon: '🪟',
    tagline: 'Moldura fina transparente sobre a foto com serifa em caixa alta',
    previewBg: 'linear-gradient(135deg, #27272a 0%, #18181b 100%)',
    previewAccent: '#e4e4e7'
  },
  {
    id: 'dual-side',
    name: 'Editorial Script',
    icon: '✍️',
    tagline: 'Composição assimétrica: Sans à esquerda + manuscrito à direita',
    previewBg: 'linear-gradient(135deg, #3f3b3a 0%, #262322 100%)',
    previewAccent: '#d6d3d1'
  },
  {
    id: 'script-mix',
    name: 'Script Pessoal',
    icon: '✨',
    tagline: 'Mix de Montserrat com caligrafia central e assinatura cursiva',
    previewBg: 'linear-gradient(135deg, #44372d 0%, #231c17 100%)',
    previewAccent: '#fde68a'
  },
  {
    id: 'golden-serif',
    name: 'Clássico Dourado',
    icon: '🏆',
    tagline: 'Vinheta azul-noite + serifa poética dourada (Itálico & Bold)',
    previewBg: 'linear-gradient(135deg, #061026 0%, #020617 100%)',
    previewAccent: '#d4af37'
  }
];

const ARCHETYPE_TO_TEMPLATE = {
  dica: 'viral-hook',
  opiniao: 'dual-side',
  mito: 'bold-impact',
  case: 'luxury-serif',
  visao_executiva: 'glass-frame',
  deep_dive: 'editorial-dark',
  contraintuitivo: 'golden-serif',
  mercado_brasil: 'news-alert'
};

const FONT_SERIF = "'Playfair Display', 'DejaVu Serif', Georgia, serif";
const FONT_SANS = "'Montserrat', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif";
const FONT_SCRIPT_BOLD = "'Dancing Script', 'Caveat', 'DejaVu Serif', cursive";
const FONT_HAND = "'Caveat', 'Dancing Script', 'DejaVu Serif', cursive";
const FONT_SIGNATURE = "'Great Vibes', 'Dancing Script', 'DejaVu Serif', cursive";

function resolveDesignTemplateId(requestedTemplate, archetype) {
  const clean = (requestedTemplate || 'auto').trim().toLowerCase();
  if (clean && clean !== 'auto' && DESIGN_TEMPLATES.some(t => t.id === clean)) {
    return clean;
  }
  if (archetype && ARCHETYPE_TO_TEMPLATE[archetype]) {
    return ARCHETYPE_TO_TEMPLATE[archetype];
  }
  return 'editorial-dark';
}

function escapeXml(unsafe) {
  if (unsafe === undefined || unsafe === null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapFullText(text, maxCharsPerLine = 26) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length <= maxCharsPerLine) {
      current = (current + ' ' + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Resolve paleta de cores coerente conforme o tema escolhido (brand, dark, light, vibrant).
 */
function resolvePalette(clientColors = [], colorTheme = 'brand') {
  const c0 = clientColors[0] || '#0052FF';
  const c1 = clientColors[1] || '#0A0E17';
  const c2 = clientColors[2] || clientColors[0] || '#00D2FF';

  if (colorTheme === 'light') {
    return {
      mode: 'light',
      bgPrimary: '#F7F5F0',
      bgSecondary: '#ECE8DF',
      primary: c0,
      accent: c0,
      gold: '#D4AF37',
      newsRed: '#DC2626',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      border: 'rgba(15, 23, 42, 0.14)'
    };
  }
  if (colorTheme === 'vibrant') {
    return {
      mode: 'dark',
      bgPrimary: '#13072E',
      bgSecondary: '#220E4A',
      primary: '#EC4899',
      accent: '#F59E0B',
      gold: '#FDE047',
      newsRed: '#F43F5E',
      textPrimary: '#FFFFFF',
      textSecondary: '#E2E8F0',
      border: 'rgba(245, 158, 11, 0.45)'
    };
  }
  if (colorTheme === 'dark') {
    return {
      mode: 'dark',
      bgPrimary: '#060A14',
      bgSecondary: '#0F172A',
      primary: '#38BDF8',
      accent: '#38BDF8',
      gold: '#F5E29C',
      newsRed: '#E11D48',
      textPrimary: '#F8FAFC',
      textSecondary: '#94A3B8',
      border: 'rgba(56, 189, 248, 0.35)'
    };
  }
  return {
    mode: 'dark',
    bgPrimary: '#070B16',
    bgSecondary: c1.startsWith('#') ? c1 : '#0D152A',
    primary: c0,
    accent: c2,
    gold: '#F5E29C',
    newsRed: '#E11D48',
    textPrimary: '#FFFFFF',
    textSecondary: '#CBD5E1',
    border: 'rgba(255, 255, 255, 0.18)'
  };
}

/**
 * Helper: escolhe a palavra mais marcante de uma linha para destaque (número/ano ou palavra longa).
 */
function pickHighlightWord(line) {
  const words = (line || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { before: '', highlight: words[0] || '', after: '' };
  let idx = words.findIndex(w => /\d/.test(w));
  if (idx === -1) {
    // Última palavra com >= 4 caracteres (ou última palavra)
    for (let i = words.length - 1; i >= 0; i--) {
      if (words[i].replace(/[^a-zA-ZÀ-ÿ]/g, '').length >= 4) {
        idx = i;
        break;
      }
    }
    if (idx === -1) idx = words.length - 1;
  }
  return {
    before: words.slice(0, idx).join(' '),
    highlight: words[idx],
    after: words.slice(idx + 1).join(' ')
  };
}

/**
 * Divide título em 3 partes inteligentes para layouts em pirâmide / sanduíche (viral-hook, script-mix).
 */
function splitTitleIntoThree(rawTitle, description = '') {
  const clean = (rawTitle || 'Descubra o novo padrão').trim();
  const sep = clean.match(/^([^:—?]+?[?]?)(?:\s*:\s*|\s+[—\-]\s+)(.+)$/);
  if (sep) {
    const partA = sep[1].trim();
    const partB = sep[2].trim();
    const bWords = partB.split(/\s+/);
    if (bWords.length >= 4) {
      return {
        top: partA,
        hero: bWords.slice(0, 3).join(' '),
        bottom: bWords.slice(3).join(' ')
      };
    }
    return {
      top: partA,
      hero: partB,
      bottom: (description || '').split(/[.!?]/)[0].trim().slice(0, 56) || 'SINAIS QUE VOCÊ NÃO DEVE IGNORAR'
    };
  }

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 4) {
    return {
      top: words.slice(0, 1).join(' '),
      hero: words.slice(1).join(' ') || clean,
      bottom: (description || '').split(/[.!?]/)[0].trim().slice(0, 56) || 'SAIBA MAIS NA LEGENDA'
    };
  }
  if (words.length <= 7) {
    return {
      top: words.slice(0, 3).join(' '),
      hero: words.slice(3, 5).join(' '),
      bottom: words.slice(5).join(' ') || (description || '').split(/[.!?]/)[0].trim().slice(0, 56)
    };
  }
  return {
    top: words.slice(0, 3).join(' '),
    hero: words.slice(3, 6).join(' '),
    bottom: words.slice(6, 12).join(' ')
  };
}

/**
 * Renderiza um Post completo em Sharp usando um dos 9 Templates Visuais.
 * Retorna Buffer PNG pronto para salvar em .webp e .jpg (ou null para editorial-dark clássico).
 */
async function renderPostWithTemplate({
  templateId = 'editorial-dark',
  colorTheme = 'brand',
  inputBuffer,
  width,
  height,
  format,
  title,
  description = '',
  brandName,
  brandHandle,
  colors = [],
  footerText,
  dataAnchor = '',
  categoryLabel = 'DESTAQUE'
}) {
  const tpl = resolveDesignTemplateId(templateId);
  const pal = resolvePalette(colors, colorTheme);
  const cleanBrand = escapeXml((brandName || 'Marca').toUpperCase());
  const rawHandle = brandHandle || `@${(brandName || 'marca').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const cleanHandle = escapeXml(rawHandle);
  const cleanFooter = escapeXml(footerText || `${brandName || 'Social360'}  •  Conteúdo Estratégico`);
  const cleanCategory = escapeXml((categoryLabel || 'DESTAQUE').toUpperCase().slice(0, 22));
  const isLandscape = width > height;
  const isStories = format === 'instagram_stories_reels_9x16';
  const isSquare = width === height;

  // =========================================================================
  // 1. BOLD IMPACT / BRUTALISTA (MANTIDO)
  // =========================================================================
  if (tpl === 'bold-impact') {
    const bgBase = colorTheme === 'light' ? '#F8FAFC' : '#090D16';
    const textCol = colorTheme === 'light' ? '#090D16' : '#FFFFFF';
    const highlightBg = colorTheme === 'vibrant' ? '#F59E0B' : pal.accent;
    const highlightText = '#060A14';

    const bgPhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: colorTheme === 'light' ? 1.15 : 0.28, saturation: 0.4 })
      .png()
      .toBuffer();

    const pad = isLandscape ? 64 : 76;
    const maxChars = isLandscape ? 19 : (isSquare ? 17 : 15);
    let fontSize = isLandscape ? 60 : (isStories ? 82 : (isSquare ? 66 : 74));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 4) fontSize = Math.round(fontSize * 0.8);
    if (lines.length > 6) fontSize = Math.round(fontSize * 0.82);
    const lineH = Math.round(fontSize * 1.18);

    const totalH = lines.length * lineH;
    const startY = Math.round((height - totalH) / 2) + Math.round(fontSize * 0.72);

    const linesSvg = lines.map((line, idx) => {
      const y = startY + idx * lineH;
      const isHighlight = idx === 0 || (lines.length >= 3 && idx === lines.length - 1);
      if (isHighlight) {
        const approxW = Math.min(width - pad * 2, Math.round(line.length * fontSize * 0.64) + 38);
        return `
          <rect x="${pad - 14}" y="${y - Math.round(fontSize * 0.86)}" width="${approxW}" height="${Math.round(fontSize * 1.12)}" rx="8" fill="${highlightBg}" />
          <text x="${pad + 4}" y="${y}" font-family="${FONT_SANS}" font-weight="900" font-size="${fontSize}" fill="${highlightText}" letter-spacing="-1.2">${escapeXml(line.toUpperCase())}</text>
        `;
      }
      return `<text x="${pad}" y="${y}" font-family="${FONT_SANS}" font-weight="900" font-size="${fontSize}" fill="${textCol}" letter-spacing="-1.2">${escapeXml(line.toUpperCase())}</text>`;
    }).join('');

    const overlaySvg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="${bgBase}" fill-opacity="${colorTheme === 'light' ? '0.86' : '0.78'}" />
        <rect x="28" y="28" width="${width - 56}" height="${height - 56}" fill="none" stroke="${highlightBg}" stroke-width="3" stroke-opacity="0.7" />
        <rect x="${pad}" y="${isStories ? 120 : 62}" width="${Math.min(340, cleanBrand.length * 14 + 44)}" height="36" rx="4" fill="${highlightBg}" />
        <text x="${pad + 16}" y="${(isStories ? 120 : 62) + 24}" font-family="${FONT_SANS}" font-weight="900" font-size="16" fill="${highlightText}" letter-spacing="2">${cleanBrand}</text>
        ${linesSvg}
        <line x1="${pad}" y1="${height - (isStories ? 130 : 88)}" x2="${width - pad}" y2="${height - (isStories ? 130 : 88)}" stroke="${textCol}" stroke-opacity="0.22" stroke-width="2" />
        <text x="${pad}" y="${height - (isStories ? 88 : 54)}" font-family="${FONT_SANS}" font-weight="700" font-size="19" fill="${textCol}" fill-opacity="0.82">${cleanFooter}</text>
      </svg>
    `);

    return sharp(bgPhoto).composite([{ input: overlaySvg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 2. JORNALÍSTICO / BREAKING NEWS (Ref 1: fundacaoais)
  // Foto cheia + degradê inferior + pílula vermelha/acento à direita +
  // manchete alinhada à direita alternando Montserrat Light/Regular e ExtraBold
  // =========================================================================
  if (tpl === 'news-alert') {
    const pillColor = colorTheme === 'brand' ? pal.newsRed : (colorTheme === 'vibrant' ? '#F43F5E' : pal.accent);
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .png()
      .toBuffer();

    const padX = isLandscape ? 64 : 68;
    const rightX = width - padX;
    const maxChars = isLandscape ? 28 : (isSquare ? 24 : 23);
    let fontSize = isLandscape ? 46 : (isStories ? 62 : (isSquare ? 50 : 54));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 5) fontSize = Math.round(fontSize * 0.84);
    const lineH = Math.round(fontSize * 1.24);

    // Pílula de categoria (tenta extrair primeiro termo antes de ':' ou usa categoryLabel)
    let pillText = cleanCategory;
    const colonMatch = (title || '').match(/^([^:—]{3,20}):/);
    if (colonMatch) {
      pillText = escapeXml(colonMatch[1].trim().toUpperCase());
    }
    const pillW = Math.min(340, Math.max(150, pillText.length * 14 + 44));
    const bottomY = height - (isStories ? 140 : 66);
    const startY = bottomY - (lines.length - 1) * lineH;
    const pillY = startY - fontSize - 46;

    const linesSvg = lines.map((line, i) => {
      const y = startY + i * lineH;
      // Ritmo jornalístico: alterna Regular (400) e ExtraBold (800) nas linhas de impacto
      const isBold = (i === lines.length - 1) || (lines.length >= 4 && i === 2) || (lines.length === 3 && i === 1);
      const weight = isBold ? '800' : '400';
      const fillOpacity = isBold ? '1' : '0.93';
      return `<text x="${rightX}" y="${y}" text-anchor="end" font-family="${FONT_SANS}" font-weight="${weight}" font-size="${fontSize}" fill="#FFFFFF" fill-opacity="${fillOpacity}" filter="url(#newsShadow)">${escapeXml(line)}</text>`;
    }).join('');

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="newsGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#000000" stop-opacity="0.22" />
            <stop offset="38%" stop-color="#000000" stop-opacity="0.06" />
            <stop offset="68%" stop-color="#05070c" stop-opacity="0.72" />
            <stop offset="100%" stop-color="#05070c" stop-opacity="0.95" />
          </linearGradient>
          <filter id="newsShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#000000" flood-opacity="0.65" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#newsGrad)" />

        <!-- Selo discreto da marca no canto superior esquerdo -->
        <circle cx="${padX + 26}" cy="${isStories ? 120 : 66}" r="26" fill="#FFFFFF" fill-opacity="0.92" />
        <text x="${padX + 26}" y="${(isStories ? 120 : 66) + 7}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="900" font-size="18" fill="#0F172A">${escapeXml((brandName || 'S').slice(0, 2).toUpperCase())}</text>
        <text x="${padX + 64}" y="${(isStories ? 120 : 66) + 6}" font-family="${FONT_SANS}" font-weight="700" font-size="16" fill="#FFFFFF" fill-opacity="0.9" letter-spacing="1.5" filter="url(#newsShadow)">${cleanBrand}</text>

        <!-- Pílula de destaque alinhada à direita -->
        <rect x="${rightX - pillW}" y="${pillY}" width="${pillW}" height="38" rx="19" fill="${pillColor}" />
        <text x="${rightX - pillW / 2}" y="${pillY + 25}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="800" font-size="17" fill="#FFFFFF" letter-spacing="2">${pillText}</text>

        <!-- Manchete à direita com contraste de pesos -->
        ${linesSvg}
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 3. EDITORIAL LUXO / CAMPANHA (Ref 2: rebecavnutri "Comece 2027 cuidando de você")
  // Playfair Display gigante centralizada + palavra/número em dourado champanhe +
  // linha guia fina em L conectando bloco lateral ao @handle na base
  // =========================================================================
  if (tpl === 'luxury-serif') {
    const goldColor = colorTheme === 'vibrant' ? '#FDE047' : '#F3E29B';
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: 0.72, saturation: 0.85 })
      .png()
      .toBuffer();

    const maxChars = isLandscape ? 24 : (isSquare ? 18 : 17);
    let fontSize = isLandscape ? 76 : (isStories ? 104 : (isSquare ? 88 : 96));
    const lines = wrapFullText(title, maxChars).slice(0, 4);
    if (lines.length >= 3) fontSize = Math.round(fontSize * 0.82);
    const lineH = Math.round(fontSize * 1.02);

    const heroTopY = isLandscape ? 190 : (isStories ? 420 : (isSquare ? 260 : 320));

    // Renderiza cada linha com destaque dourado na palavra-chave da 1ª linha
    const heroSvg = lines.map((line, idx) => {
      const y = heroTopY + idx * lineH;
      if (idx === 0) {
        const { before, highlight, after } = pickHighlightWord(line);
        return `
          <text x="${width / 2}" y="${y}" text-anchor="middle" font-family="${FONT_SERIF}" font-weight="400" font-size="${fontSize}" fill="#FFFFFF" letter-spacing="-2.5" filter="url(#luxShadow)">
            ${before ? `<tspan fill="#FFFFFF">${escapeXml(before)} </tspan>` : ''}<tspan fill="${goldColor}" font-style="italic">${escapeXml(highlight)}</tspan>${after ? `<tspan fill="#FFFFFF"> ${escapeXml(after)}</tspan>` : ''}
          </text>
        `;
      }
      return `<text x="${width / 2}" y="${y}" text-anchor="middle" font-family="${FONT_SERIF}" font-weight="400" font-size="${fontSize}" fill="#FFFFFF" letter-spacing="-2.5" filter="url(#luxShadow)">${escapeXml(line)}</text>`;
    }).join('');

    const padX = isLandscape ? 76 : 86;
    const subSnippet = (dataAnchor || description || 'CONTEÚDO EXCLUSIVO PARA TRANSFORMAR RESULTADOS').trim().slice(0, 66).toUpperCase();
    const subLines = wrapFullText(subSnippet, 22).slice(0, 3);
    const detailY = heroTopY + lines.length * lineH + (isLandscape ? 42 : 74);
    const footerY = height - (isStories ? 120 : 64);

    const leftDetailSvg = subLines.map((l, i) =>
      `<text x="${padX}" y="${detailY + i * 28}" font-family="${FONT_SANS}" font-weight="${i === 0 ? '800' : '400'}" font-size="18" fill="#FFFFFF" letter-spacing="1.2">${escapeXml(l)}</text>`
    ).join('');

    const guideStartY = detailY + subLines.length * 28 + 20;
    const guideEndY = footerY - 56;

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="luxVeil" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1c1814" stop-opacity="0.48" />
            <stop offset="45%" stop-color="#1c1814" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#120f0c" stop-opacity="0.72" />
          </linearGradient>
          <filter id="luxShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="4" stdDeviation="10" flood-color="#000000" flood-opacity="0.45" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#luxVeil)" />

        <!-- Cabeçalho fino centralizado -->
        <text x="${width / 2}" y="${isStories ? 220 : (isLandscape ? 72 : 112)}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="600" font-size="17" fill="#FFFFFF" fill-opacity="0.9" letter-spacing="3.5">${cleanBrand}  |  ${cleanCategory}</text>

        <!-- Manchete Playfair Gigante com destaque champanhe -->
        ${heroSvg}

        <!-- Bloco lateral esquerdo + linha guia minimalista em L -->
        ${!isLandscape ? `
          ${leftDetailSvg}
          ${guideEndY > guideStartY + 40 ? `
            <path d="M ${padX + 60} ${guideStartY} L ${padX + 60} ${guideEndY} L ${width / 2 + 110} ${guideEndY}" fill="none" stroke="${goldColor}" stroke-opacity="0.55" stroke-width="1.5" />
          ` : ''}
          <text x="${width - padX}" y="${guideEndY - 36}" text-anchor="end" font-family="${FONT_SANS}" font-weight="700" font-size="17" fill="#FFFFFF" letter-spacing="1.5">EDIÇÃO ESPECIAL</text>
          <rect x="${width - padX - 150}" y="${guideEndY - 22}" width="150" height="28" rx="4" fill="${goldColor}" fill-opacity="0.28" />
          <text x="${width - padX - 75}" y="${guideEndY - 3}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="700" font-size="15" fill="${goldColor}" letter-spacing="1.5">${cleanBrand.slice(0, 14)}</text>
        ` : ''}

        <!-- Assinatura centralizada na base -->
        <text x="${width / 2}" y="${footerY - 10}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="700" font-size="20" fill="#FFFFFF">${cleanHandle}</text>
        <text x="${width / 2}" y="${footerY + 18}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="16" fill="#E2E8F0" fill-opacity="0.85">${escapeXml(brandName || '')}</text>
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 4. GANCHO VIRAL / HERO CENTER (Ref 3: rebecavnutri "SEU INTESTINO ESTÁ pedindo socorro?")
  // Pirâmide centralizada: kicker Light+Bold caixa alta + hero gigante minúsculo
  // Montserrat Black bem apertado + subtítulo clean + @handle na base
  // =========================================================================
  if (tpl === 'viral-hook') {
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: 0.72 })
      .png()
      .toBuffer();

    const parts = splitTitleIntoThree(title, description);
    const kickerPick = pickHighlightWord(parts.top.toUpperCase());
    const heroLines = wrapFullText(parts.hero.toLowerCase(), isLandscape ? 16 : 11).slice(0, 3);
    const subLines = wrapFullText((parts.bottom || 'SINAIS QUE VOCÊ NÃO DEVE IGNORAR').toUpperCase(), isLandscape ? 42 : 34).slice(0, 2);

    let heroSize = isLandscape ? 88 : (isStories ? 128 : (isSquare ? 104 : 114));
    if (heroLines.length >= 3) heroSize = Math.round(heroSize * 0.8);
    const heroLineH = Math.round(heroSize * 0.94);

    const centerY = Math.round(height * 0.50);
    const heroBlockH = heroLines.length * heroLineH;
    const heroStartY = centerY - Math.round(heroBlockH / 2) + Math.round(heroSize * 0.75);
    const kickerY = heroStartY - heroSize - 16;
    const subStartY = heroStartY + (heroLines.length - 1) * heroLineH + (isLandscape ? 46 : 58);

    const heroSvg = heroLines.map((line, i) =>
      `<text x="${width / 2}" y="${heroStartY + i * heroLineH}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="900" font-size="${heroSize}" fill="#FFFFFF" letter-spacing="-3.5" filter="url(#viralShadow)">${escapeXml(line)}</text>`
    ).join('');

    const subSvg = subLines.map((line, i) =>
      `<text x="${width / 2}" y="${subStartY + i * 32}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="${isLandscape ? 21 : 24}" fill="#FFFFFF" fill-opacity="0.92" letter-spacing="1.6" filter="url(#viralShadow)">${escapeXml(line)}</text>`
    ).join('');

    const padX = isLandscape ? 60 : 72;
    const topY = isStories ? 140 : 74;
    const footerY = height - (isStories ? 120 : 62);

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="viralVignette" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stop-color="#050811" stop-opacity="0.52" />
            <stop offset="100%" stop-color="#050811" stop-opacity="0.78" />
          </radialGradient>
          <filter id="viralShadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="6" stdDeviation="14" flood-color="#000000" flood-opacity="0.65" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#viralVignette)" />

        <!-- Micro-labels superiores esquerda/direita -->
        <text x="${padX}" y="${topY}" font-family="${FONT_SANS}" font-weight="400" font-size="18" fill="#FFFFFF" fill-opacity="0.88">${escapeXml(brandName || '')}</text>
        <text x="${width - padX}" y="${topY}" text-anchor="end" font-family="${FONT_SANS}" font-weight="400" font-size="18" fill="#FFFFFF" fill-opacity="0.88">${cleanCategory}</text>

        <!-- Kicker Light + Bold -->
        <text x="${width / 2}" y="${kickerY}" text-anchor="middle" font-family="${FONT_SANS}" font-size="${isLandscape ? 30 : 36}" fill="#FFFFFF" letter-spacing="1.5" filter="url(#viralShadow)">
          ${kickerPick.before ? `<tspan font-weight="300">${escapeXml(kickerPick.before)} </tspan>` : ''}<tspan font-weight="800">${escapeXml(kickerPick.highlight)}</tspan>${kickerPick.after ? `<tspan font-weight="300"> ${escapeXml(kickerPick.after)}</tspan>` : ''}
        </text>

        <!-- Hero Gigante Lowercase Black -->
        ${heroSvg}

        <!-- Subtítulo Clean -->
        ${subSvg}

        <!-- Assinatura central na base -->
        <text x="${width / 2}" y="${footerY - 6}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="700" font-size="20" fill="#FFFFFF">${cleanHandle}</text>
        <text x="${width / 2}" y="${footerY + 20}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="16" fill="#CBD5E1">${escapeXml(brandName || '')}</text>
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 5. MOLDURA GLASS / EDITORIAL (Ref 4: rebecavnutri "VOCÊ FOI AO MERCADO COM SUA NUTRI")
  // Moldura retangular fina translúcida sobre a foto + Playfair Bold CAIXA ALTA +
  // subtítulo sans limpo + CTA "ARRASTA PARA O LADO ›" abaixo
  // =========================================================================
  if (tpl === 'glass-frame') {
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: 0.78 })
      .png()
      .toBuffer();

    const frameW = isLandscape ? Math.round(width * 0.74) : Math.round(width * 0.76);
    const frameX = Math.round((width - frameW) / 2);

    const maxCharsHead = isLandscape ? 24 : 18;
    let headSize = isLandscape ? 48 : (isStories ? 62 : 56);
    const headLines = wrapFullText((title || '').toUpperCase(), maxCharsHead).slice(0, 4);
    if (headLines.length >= 4) headSize = Math.round(headSize * 0.85);
    const headLineH = Math.round(headSize * 1.12);

    const subText = (description || 'Veja os pontos essenciais que não podem faltar na sua estratégia.').split(/[.!?]/)[0].trim();
    const subLines = wrapFullText(subText, isLandscape ? 42 : 30).slice(0, 2);
    const subSize = isLandscape ? 22 : 27;
    const subLineH = Math.round(subSize * 1.32);

    const contentH = headLines.length * headLineH + 26 + subLines.length * subLineH;
    const frameH = contentH + (isLandscape ? 78 : 96);
    const frameY = isLandscape
      ? Math.round((height - frameH) / 2) - 10
      : Math.round(height * 0.56 - frameH / 2);

    const headStartY = frameY + (isLandscape ? 66 : 78);
    const headSvg = headLines.map((line, i) =>
      `<text x="${width / 2}" y="${headStartY + i * headLineH}" text-anchor="middle" font-family="${FONT_SERIF}" font-weight="700" font-size="${headSize}" fill="#FFFFFF" letter-spacing="-0.8" filter="url(#frameShadow)">${escapeXml(line)}</text>`
    ).join('');

    const subStartY = headStartY + (headLines.length - 1) * headLineH + 46;
    const subSvg = subLines.map((line, i) =>
      `<text x="${width / 2}" y="${subStartY + i * subLineH}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="${subSize}" fill="#F8FAFC" fill-opacity="0.95" filter="url(#frameShadow)">${escapeXml(line)}</text>`
    ).join('');

    const ctaY = frameY + frameH + (isLandscape ? 46 : 68);
    const footerY = height - (isStories ? 110 : 54);

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="frameScrim" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#05070c" stop-opacity="0.18" />
            <stop offset="50%" stop-color="#05070c" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#05070c" stop-opacity="0.82" />
          </linearGradient>
          <filter id="frameShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="6" flood-color="#000000" flood-opacity="0.65" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#frameScrim)" />

        <!-- Moldura fina arredondada semi-transparente -->
        <rect x="${frameX}" y="${frameY}" width="${frameW}" height="${frameH}" rx="28" fill="#070b14" fill-opacity="0.36" stroke="#FFFFFF" stroke-opacity="0.65" stroke-width="2" />

        ${headSvg}
        ${subSvg}

        <!-- CTA limpo abaixo da moldura -->
        <text x="${width / 2}" y="${Math.min(ctaY, footerY - 54)}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="600" font-size="18" fill="#FFFFFF" fill-opacity="0.92" letter-spacing="3.5">ARRASTA PARA O LADO ›</text>

        <!-- Assinatura central na base -->
        <text x="${width / 2}" y="${footerY - 6}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="700" font-size="20" fill="#FFFFFF">${cleanHandle}</text>
        <text x="${width / 2}" y="${footerY + 18}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="15" fill="#CBD5E1">${escapeXml(brandName || '')}</text>
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 6. EDITORIAL SCRIPT / ASSIMÉTRICO (Ref 5: rebecavnutri "Posso pesar o clima? / Não parece, mas engorda.")
  // Esquerda superior: Montserrat Light + Bold | Direita inferior: Manuscrito Caveat inclinado
  // =========================================================================
  if (tpl === 'dual-side') {
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: 0.78 })
      .png()
      .toBuffer();

    const sep = (title || '').match(/^([^:—?]+?[?]?)(?:\s*:\s*|\s+[—\-]\s+|\?\s+)(.+)$/);
    let leftText = title || 'Posso falar a verdade?';
    let rightText = (description || 'Nem sempre o que trava resultados é óbvio.').split(/[.!?]/)[0].trim();

    if (sep) {
      leftText = sep[1].trim();
      rightText = sep[2].trim();
    } else {
      const words = leftText.split(/\s+/);
      if (words.length >= 6) {
        const mid = Math.ceil(words.length * 0.55);
        leftText = words.slice(0, mid).join(' ');
        rightText = words.slice(mid).join(' ');
      }
    }

    const padX = isLandscape ? 64 : 68;
    const leftLines = wrapFullText(leftText, isLandscape ? 16 : 12).slice(0, 4);
    const rightLines = wrapFullText(rightText, isLandscape ? 18 : 13).slice(0, 4);

    let leftSize = isLandscape ? 52 : (isStories ? 68 : 60);
    if (leftLines.length >= 4) leftSize = Math.round(leftSize * 0.84);
    const leftLineH = Math.round(leftSize * 1.06);
    const leftStartY = isLandscape ? Math.round(height * 0.34) : Math.round(height * 0.33);

    const leftSvg = leftLines.map((line, i) =>
      `<text x="${padX}" y="${leftStartY + i * leftLineH}" font-family="${FONT_SANS}" font-weight="${i === 0 ? '300' : '800'}" font-size="${leftSize}" fill="#FFFFFF" letter-spacing="-1.2" filter="url(#dualShadow)">${escapeXml(line)}</text>`
    ).join('');

    let rightSize = isLandscape ? 54 : (isStories ? 74 : 66);
    if (rightLines.length >= 4) rightSize = Math.round(rightSize * 0.85);
    const rightLineH = Math.round(rightSize * 1.05);
    const rightStartY = isLandscape ? Math.round(height * 0.54) : Math.round(height * 0.62);

    const rightSvg = rightLines.map((line, i) =>
      `<text x="${width - padX}" y="${rightStartY + i * rightLineH}" text-anchor="end" font-family="${FONT_HAND}" font-weight="700" font-style="italic" font-size="${rightSize}" fill="#FFFFFF" filter="url(#dualShadow)">${escapeXml(line)}</text>`
    ).join('');

    const topY = isStories ? 140 : 72;

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sideVignette" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0a0a0c" stop-opacity="0.68" />
            <stop offset="42%" stop-color="#0a0a0c" stop-opacity="0.16" />
            <stop offset="58%" stop-color="#0a0a0c" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#0a0a0c" stop-opacity="0.72" />
          </linearGradient>
          <filter id="dualShadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="4" stdDeviation="10" flood-color="#000000" flood-opacity="0.6" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#sideVignette)" />

        <!-- Cabeçalho minimalista nos dois cantos -->
        <text x="${padX}" y="${topY}" font-family="${FONT_SANS}" font-weight="700" font-size="18" fill="#FFFFFF" fill-opacity="0.9">${cleanHandle}</text>
        <text x="${width - padX}" y="${topY}" text-anchor="end" font-family="${FONT_SANS}" font-weight="600" font-size="18" fill="#FFFFFF" fill-opacity="0.9">${cleanCategory}</text>

        <!-- Lado esquerdo: Sans Light + Bold -->
        ${leftSvg}

        <!-- Lado direito: Manuscrito Expressivo -->
        ${rightSvg}
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 7. SCRIPT PESSOAL / ELEGANTE (Ref 6: dralarissaalmeidarc "Vem aí uma nova fase aqui nesse perfil / Acompanhe")
  // Sanduíche centralizado: Sans + Dancing Script Bold central + Sans + Great Vibes assinatura
  // =========================================================================
  if (tpl === 'script-mix') {
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: 0.80 })
      .png()
      .toBuffer();

    const parts = splitTitleIntoThree(title, description);
    const topLine = wrapFullText(parts.top, isLandscape ? 32 : 24)[0] || parts.top;
    const heroScript = wrapFullText(parts.hero.toLowerCase(), isLandscape ? 22 : 16).slice(0, 2);
    const botLine = wrapFullText(parts.bottom || 'aqui nesse perfil', isLandscape ? 34 : 26)[0] || 'aqui nesse perfil';
    const sigWord = 'Acompanhe';

    const sansSize = isLandscape ? 36 : (isStories ? 50 : 44);
    const scriptSize = isLandscape ? 82 : (isStories ? 114 : 98);
    const sigSize = isLandscape ? 88 : (isStories ? 124 : 108);

    const anchorBottom = height - (isStories ? 180 : (isLandscape ? 58 : 88));
    const sigY = anchorBottom;
    const botY = sigY - (isLandscape ? 82 : 108);
    const scriptLineH = Math.round(scriptSize * 0.94);
    const scriptLastY = botY - (isLandscape ? 48 : 60);
    const scriptFirstY = scriptLastY - (heroScript.length - 1) * scriptLineH;
    const topY = scriptFirstY - (isLandscape ? 66 : 82);

    const scriptSvg = heroScript.map((l, i) =>
      `<text x="${width / 2}" y="${scriptFirstY + i * scriptLineH}" text-anchor="middle" font-family="${FONT_SCRIPT_BOLD}" font-weight="700" font-size="${scriptSize}" fill="#FFFFFF" filter="url(#scriptShadow)">${escapeXml(l)}</text>`
    ).join('');

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="scriptGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#14100d" stop-opacity="0.12" />
            <stop offset="45%" stop-color="#14100d" stop-opacity="0.28" />
            <stop offset="100%" stop-color="#0d0a08" stop-opacity="0.82" />
          </linearGradient>
          <filter id="scriptShadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="4" stdDeviation="10" flood-color="#000000" flood-opacity="0.65" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#scriptGrad)" />

        <!-- Linha superior Sans -->
        <text x="${width / 2}" y="${topY}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="${sansSize}" fill="#FFFFFF" filter="url(#scriptShadow)">${escapeXml(topLine)}</text>

        <!-- Destaque central em Brush Script Bold -->
        ${scriptSvg}

        <!-- Linha complementar Sans -->
        <text x="${width / 2}" y="${botY}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="400" font-size="${sansSize}" fill="#FFFFFF" filter="url(#scriptShadow)">${escapeXml(botLine)}</text>

        <!-- Assinatura caligráfica aérea na base -->
        <text x="${width / 2}" y="${sigY}" text-anchor="middle" font-family="${FONT_SIGNATURE}" font-weight="400" font-size="${sigSize}" fill="#FFFFFF" fill-opacity="0.96" filter="url(#scriptShadow)">${escapeXml(sigWord)}</text>
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 8. CLÁSSICO DOURADO / POÉTICO (Ref 7: arautosdoevangelho)
  // Vinheta azul-noite profunda + Playfair Display em gradiente metálico dourado
  // alternando Itálico, Regular, Negrito e CAIXA ALTA
  // =========================================================================
  if (tpl === 'golden-serif') {
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .modulate({ brightness: 0.65, saturation: 0.85 })
      .png()
      .toBuffer();

    const maxChars = isLandscape ? 26 : (isSquare ? 20 : 19);
    let fontSize = isLandscape ? 58 : (isStories ? 82 : (isSquare ? 68 : 74));
    const lines = wrapFullText(title, maxChars).slice(0, 6);
    if (lines.length >= 5) fontSize = Math.round(fontSize * 0.84);
    const lineH = Math.round(fontSize * 1.12);

    const footerY = height - (isStories ? 120 : 54);
    const bottomY = isLandscape
      ? Math.round(height * 0.56 + (lines.length * lineH) / 2)
      : footerY - 64;
    const startY = bottomY - (lines.length - 1) * lineH;

    const goldLinesSvg = lines.map((line, idx) => {
      const y = startY + idx * lineH;
      // Primeira e última linha em Itálico elegante
      if (idx === 0 || idx === lines.length - 1) {
        return `<text x="${width / 2}" y="${y}" text-anchor="middle" font-family="${FONT_SERIF}" font-style="italic" font-weight="${idx === 0 ? '400' : '700'}" font-size="${Math.round(fontSize * 1.06)}" fill="url(#goldMetal)" filter="url(#goldShadow)">${escapeXml(line)}</text>`;
      }
      // Penúltima linha com palavra-chave em CAIXA ALTA Bold
      if (idx === lines.length - 2 && lines.length >= 4) {
        const { before, highlight, after } = pickHighlightWord(line);
        return `
          <text x="${width / 2}" y="${y}" text-anchor="middle" font-family="${FONT_SERIF}" font-size="${fontSize}" fill="url(#goldMetal)" filter="url(#goldShadow)">
            ${before ? `<tspan font-weight="400">${escapeXml(before)} </tspan>` : ''}<tspan font-weight="900" letter-spacing="1.5">${escapeXml(highlight.toUpperCase())}</tspan>${after ? `<tspan font-weight="400"> ${escapeXml(after)}</tspan>` : ''}
          </text>
        `;
      }
      // Linhas intermediárias alternando Regular + Bold
      const { before, highlight, after } = pickHighlightWord(line);
      return `
        <text x="${width / 2}" y="${y}" text-anchor="middle" font-family="${FONT_SERIF}" font-size="${fontSize}" fill="url(#goldMetal)" filter="url(#goldShadow)">
          ${before ? `<tspan font-weight="400">${escapeXml(before)} </tspan>` : ''}<tspan font-weight="700">${escapeXml(highlight)}</tspan>${after ? `<tspan font-weight="400"> ${escapeXml(after)}</tspan>` : ''}
        </text>
      `;
    }).join('');

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="goldMetal" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#FFF2BD" />
            <stop offset="48%" stop-color="#E4B858" />
            <stop offset="100%" stop-color="#B9872B" />
          </linearGradient>
          <linearGradient id="midnightScrim" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#030816" stop-opacity="0.32" />
            <stop offset="42%" stop-color="#030816" stop-opacity="0.28" />
            <stop offset="75%" stop-color="#030816" stop-opacity="0.78" />
            <stop offset="100%" stop-color="#020612" stop-opacity="0.96" />
          </linearGradient>
          <filter id="goldShadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="4" stdDeviation="10" flood-color="#000000" flood-opacity="0.82" />
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="url(#midnightScrim)" />

        ${goldLinesSvg}

        <!-- Marca discreta dourada na base -->
        <text x="${width / 2}" y="${footerY}" text-anchor="middle" font-family="${FONT_SANS}" font-weight="600" font-size="16" fill="#E4B858" fill-opacity="0.72" letter-spacing="3">${cleanBrand}</text>
      </svg>
    `);

    return sharp(basePhoto).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer();
  }

  // =========================================================================
  // 9. EDITORIAL DARK (MANTIDO — compositor clássico em imageProcessor.js)
  // =========================================================================
  return null;
}

/**
 * Retorna a paleta/configuração visual de Carrossel correspondente a cada um dos 9 templates.
 */
function getCarouselThemeConfig(templateId = 'editorial-dark', colorTheme = 'brand', clientColors = []) {
  const tpl = resolveDesignTemplateId(templateId);
  const pal = resolvePalette(clientColors, colorTheme);
  const isLight = colorTheme === 'light';

  if (isLight) {
    return {
      isLight: true,
      bg1: '#F7F5F0',
      bg2: '#EDE9E0',
      bg3: '#FFFFFF',
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(15, 23, 42, 0.14)',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      accent1: tpl === 'news-alert' ? '#DC2626' : (tpl === 'golden-serif' ? '#B9872B' : pal.primary),
      accent2: pal.accent,
      badgeBg: 'rgba(2, 132, 199, 0.12)',
      dotColor: 'rgba(15, 23, 42, 0.08)',
      titleFont: (tpl === 'luxury-serif' || tpl === 'glass-frame' || tpl === 'golden-serif') ? FONT_SERIF : FONT_SANS,
      templateId: tpl
    };
  }

  if (tpl === 'news-alert') {
    return {
      isLight: false,
      bg1: '#09090B',
      bg2: '#18181B',
      bg3: '#270A0F',
      cardBg: 'rgba(24, 24, 27, 0.88)',
      cardBorder: 'rgba(225, 29, 72, 0.35)',
      textPrimary: '#FFFFFF',
      textSecondary: '#E4E4E7',
      accent1: '#E11D48',
      accent2: '#FB7185',
      badgeBg: 'rgba(225, 29, 72, 0.22)',
      dotColor: 'rgba(255, 255, 255, 0.05)',
      titleFont: FONT_SANS,
      templateId: tpl
    };
  }

  if (tpl === 'luxury-serif' || tpl === 'script-mix') {
    return {
      isLight: false,
      bg1: '#1C1814',
      bg2: '#29221C',
      bg3: '#14110E',
      cardBg: 'rgba(38, 32, 27, 0.85)',
      cardBorder: 'rgba(243, 226, 155, 0.35)',
      textPrimary: '#FFFFFF',
      textSecondary: '#E7E5E4',
      accent1: '#F3E29B',
      accent2: '#D4AF37',
      badgeBg: 'rgba(243, 226, 155, 0.18)',
      dotColor: 'rgba(243, 226, 155, 0.06)',
      titleFont: FONT_SERIF,
      templateId: tpl
    };
  }

  if (tpl === 'golden-serif') {
    return {
      isLight: false,
      bg1: '#030816',
      bg2: '#07122B',
      bg3: '#020612',
      cardBg: 'rgba(7, 18, 43, 0.84)',
      cardBorder: 'rgba(228, 184, 88, 0.4)',
      textPrimary: '#FFF2BD',
      textSecondary: '#E2E8F0',
      accent1: '#E4B858',
      accent2: '#FFF2BD',
      badgeBg: 'rgba(228, 184, 88, 0.16)',
      dotColor: 'rgba(228, 184, 88, 0.07)',
      titleFont: FONT_SERIF,
      templateId: tpl
    };
  }

  if (tpl === 'bold-impact') {
    return {
      isLight: false,
      bg1: '#090D16',
      bg2: '#000000',
      bg3: '#111827',
      cardBg: 'rgba(17, 24, 39, 0.92)',
      cardBorder: colorTheme === 'vibrant' ? '#F59E0B' : pal.accent,
      textPrimary: '#FFFFFF',
      textSecondary: '#E2E8F0',
      accent1: colorTheme === 'vibrant' ? '#F59E0B' : pal.accent,
      accent2: pal.primary,
      badgeBg: 'rgba(245, 158, 11, 0.22)',
      dotColor: 'rgba(255, 255, 255, 0.06)',
      titleFont: FONT_SANS,
      templateId: tpl
    };
  }

  if (tpl === 'glass-frame' || tpl === 'dual-side') {
    return {
      isLight: false,
      bg1: '#181717',
      bg2: '#272525',
      bg3: '#121111',
      cardBg: 'rgba(255, 255, 255, 0.06)',
      cardBorder: 'rgba(255, 255, 255, 0.32)',
      textPrimary: '#FFFFFF',
      textSecondary: '#D6D3D1',
      accent1: '#F8FAFC',
      accent2: pal.accent,
      badgeBg: 'rgba(255, 255, 255, 0.12)',
      dotColor: 'rgba(255, 255, 255, 0.05)',
      titleFont: tpl === 'glass-frame' ? FONT_SERIF : FONT_SANS,
      templateId: tpl
    };
  }

  return {
    isLight: false,
    bg1: pal.bgPrimary,
    bg2: pal.bgSecondary,
    bg3: '#0B132B',
    cardBg: 'rgba(15, 23, 42, 0.78)',
    cardBorder: pal.border,
    textPrimary: '#FFFFFF',
    textSecondary: '#CBD5E1',
    accent1: pal.accent,
    accent2: pal.primary,
    badgeBg: 'rgba(56, 189, 248, 0.16)',
    dotColor: 'rgba(255, 255, 255, 0.06)',
    titleFont: FONT_SANS,
    templateId: tpl
  };
}

module.exports = {
  DESIGN_TEMPLATES,
  ARCHETYPE_TO_TEMPLATE,
  resolveDesignTemplateId,
  renderPostWithTemplate,
  getCarouselThemeConfig
};
