const sharp = require('sharp');

/**
 * Motor Modular de Templates Visuais do Social360 Studio
 * 8 layouts profissionais distintos para Posts (16:9, 4:5, 1:1, 9:16) e Carrosséis (4:5 + PDF)
 * com suporte a Paletas de Cor (Marca, Dark, Light, Vibrante) e Auto-seleção por Arquétipo.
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
    id: 'editorial-light',
    name: 'Revista Light',
    icon: '📰',
    tagline: 'Fundo papel creme, foto emoldurada e alto contraste',
    previewBg: 'linear-gradient(135deg, #f8f6f1 0%, #e7e2d8 100%)',
    previewAccent: '#0f172a'
  },
  {
    id: 'split-screen',
    name: 'Split-Screen 50/50',
    icon: '◧',
    tagline: 'Metade imagem limpa, metade bloco editorial da marca',
    previewBg: 'linear-gradient(90deg, #0d152a 50%, #0284c7 50%)',
    previewAccent: '#38bdf8'
  },
  {
    id: 'bold-impact',
    name: 'Bold Impact',
    icon: '⚡',
    tagline: 'Tipografia gigante com tarja marca-texto de alto CTR',
    previewBg: 'linear-gradient(135deg, #111827 0%, #000000 100%)',
    previewAccent: '#f59e0b'
  },
  {
    id: 'glass-tech',
    name: 'Glassmorphism Tech',
    icon: '🧊',
    tagline: 'Cartão translúcido centralizado sobre fundo desfocado',
    previewBg: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
    previewAccent: '#818cf8'
  },
  {
    id: 'quote-authority',
    name: 'Quote Autoridade',
    icon: '❝',
    tagline: 'Tese editorial com aspas gigantes e assinatura da marca',
    previewBg: 'linear-gradient(135deg, #0b132b 0%, #1c2541 100%)',
    previewAccent: '#10b981'
  },
  {
    id: 'data-kpi',
    name: 'Data / KPI Destaque',
    icon: '📊',
    tagline: 'Número ou métrica gigante no topo (E-E-A-T & ROI)',
    previewBg: 'linear-gradient(135deg, #050b18 0%, #0f2942 100%)',
    previewAccent: '#00d2ff'
  },
  {
    id: 'magazine-cover',
    name: 'Capa de Revista',
    icon: '🏛️',
    tagline: 'Masthead no topo, selo de edição e composição editorial',
    previewBg: 'linear-gradient(135deg, #18181b 0%, #27272a 100%)',
    previewAccent: '#e11d48'
  }
];

const ARCHETYPE_TO_TEMPLATE = {
  case: 'data-kpi',
  contraintuitivo: 'bold-impact',
  mito: 'bold-impact',
  visao_executiva: 'editorial-light',
  deep_dive: 'glass-tech',
  opiniao: 'quote-authority',
  mercado_brasil: 'magazine-cover',
  dica: 'split-screen'
};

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

function parseDualFontTitle(rawTitle, maxCharsHeadline = 22, maxCharsKicker = 26) {
  const clean = (rawTitle || 'Artigo em Destaque').trim();
  const separatorMatch = clean.match(/^([^:—]+?)(?:\s*:\s*|\s+[—\-]\s+)(.+)$/);
  if (separatorMatch) {
    const kickerRaw = separatorMatch[1].trim();
    const mainRaw = separatorMatch[2].trim();
    if (kickerRaw.length <= 55) {
      return {
        hasKicker: true,
        kickerLines: wrapFullText(kickerRaw, maxCharsKicker),
        headlineLines: wrapFullText(mainRaw, maxCharsHeadline)
      };
    }
  }
  const allLines = wrapFullText(clean, maxCharsHeadline);
  if (allLines.length <= 1) {
    return { hasKicker: false, kickerLines: [], headlineLines: allLines };
  }
  return {
    hasKicker: true,
    kickerLines: [allLines[0]],
    headlineLines: allLines.slice(1)
  };
}

/**
 * Extrai um KPI / estatística marcante de dataAnchor ou do título para o template Data/KPI.
 */
function extractKpiMetric(title = '', dataAnchor = '') {
  const combined = `${dataAnchor || ''} ${title || ''}`;
  const match = combined.match(/([+\-]?\d+(?:[.,]\d+)?\s*(?:%|x|X|mil|M|B|k|K|anos|dias|horas)|R\$\s*\d+(?:[.,]\d+)?[kKmMbB]?|\$\s*\d+(?:[.,]\d+)?[kKmMbB]?)/);
  if (match && match[1]) {
    const raw = match[1].trim();
    let label = 'DADO DE IMPACTO';
    if (raw.includes('%')) label = 'TAXA / IMPACTO ANALÍTICO';
    else if (/x/i.test(raw)) label = 'FATOR DE ESCALA & ROI';
    else if (raw.includes('R$') || raw.includes('$')) label = 'INDICADOR FINANCEIRO';
    return { metric: raw.toUpperCase(), label };
  }
  return { metric: '360°', label: 'ANÁLISE ESTRATÉGICA' };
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
      surface: '#FFFFFF',
      primary: c0,
      accent: c0,
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      border: 'rgba(15, 23, 42, 0.12)'
    };
  }
  if (colorTheme === 'vibrant') {
    return {
      mode: 'dark',
      bgPrimary: '#13072E',
      bgSecondary: '#220E4A',
      surface: 'rgba(255, 255, 255, 0.08)',
      primary: '#EC4899',
      accent: '#F59E0B',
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
      surface: 'rgba(15, 23, 42, 0.82)',
      primary: '#38BDF8',
      accent: '#38BDF8',
      textPrimary: '#F8FAFC',
      textSecondary: '#94A3B8',
      border: 'rgba(56, 189, 248, 0.35)'
    };
  }
  // 'brand' (padrão)
  return {
    mode: 'dark',
    bgPrimary: '#070B16',
    bgSecondary: c1.startsWith('#') ? c1 : '#0D152A',
    surface: 'rgba(13, 21, 42, 0.84)',
    primary: c0,
    accent: c2,
    textPrimary: '#FFFFFF',
    textSecondary: '#CBD5E1',
    border: 'rgba(255, 255, 255, 0.16)'
  };
}

/**
 * Helper: cria imagem com cantos arredondados via máscara SVG em Sharp.
 */
async function createRoundedImageBuffer(inputBuffer, width, height, radius = 24) {
  const resized = await sharp(inputBuffer)
    .resize(width, height, { fit: 'cover', position: 'center' })
    .png()
    .toBuffer();

  if (radius <= 0) return resized;

  const mask = Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`
  );

  return sharp(resized)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

/**
 * Renderiza um Post completo em Sharp usando um dos 8 Templates Visuais.
 * Retorna Buffer PNG pronto para salvar em .webp e .jpg.
 */
async function renderPostWithTemplate({
  templateId = 'editorial-dark',
  colorTheme = 'brand',
  inputBuffer,
  width,
  height,
  format,
  title,
  brandName,
  brandHandle,
  colors = [],
  footerText,
  dataAnchor = '',
  categoryLabel = 'INSIGHT EDITORIAL'
}) {
  const tpl = resolveDesignTemplateId(templateId);
  const pal = resolvePalette(colors, colorTheme);
  const cleanBrand = escapeXml((brandName || 'Marca').toUpperCase());
  const cleanHandle = escapeXml(brandHandle || '');
  const cleanFooter = escapeXml(footerText || `${brandName || 'Social360'}  •  Conteúdo Estratégico`);
  const cleanCategory = escapeXml((categoryLabel || 'INSIGHT EDITORIAL').toUpperCase());
  const isLandscape = width > height;
  const isStories = format === 'instagram_stories_reels_9x16';
  const isSquare = width === height;

  // =========================================================================
  // 1. REVISTA / EDITORIAL LIGHT (Fundo papel creme + foto emoldurada + tinta escura)
  // =========================================================================
  if (tpl === 'editorial-light') {
    const bgColor = colorTheme === 'dark' ? '#0B1120' : '#F7F5F0';
    const inkColor = colorTheme === 'dark' ? '#F8FAFC' : '#111827';
    const mutedColor = colorTheme === 'dark' ? '#94A3B8' : '#4B5563';
    const accent = colorTheme === 'vibrant' ? '#E11D48' : pal.primary;
    const ruleColor = colorTheme === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(17,24,39,0.14)';

    const pad = isLandscape ? 52 : 64;
    let imgW, imgH, imgLeft, imgTop;
    let textX, textYStart, maxChars, fontSize, lineH;

    if (isLandscape) {
      imgW = Math.round(width * 0.44);
      imgH = height - pad * 2 - 48;
      imgLeft = width - pad - imgW;
      imgTop = pad + 44;
      textX = pad;
      textYStart = pad + 115;
      maxChars = 22;
      fontSize = 44;
      lineH = 54;
    } else {
      imgW = width - pad * 2;
      imgH = isStories ? 760 : (isSquare ? 480 : 620);
      imgLeft = pad;
      imgTop = isStories ? 180 : 128;
      textX = pad;
      textYStart = imgTop + imgH + (isStories ? 95 : 68);
      maxChars = isSquare ? 25 : 22;
      fontSize = isStories ? 62 : (isSquare ? 48 : 56);
      lineH = Math.round(fontSize * 1.22);
    }

    const photoCard = await createRoundedImageBuffer(inputBuffer, imgW, imgH, 20);
    const { hasKicker, kickerLines, headlineLines } = parseDualFontTitle(title, maxChars, maxChars + 4);
    const allTotalLines = kickerLines.length + headlineLines.length;
    if (allTotalLines > 5) {
      fontSize = Math.round(fontSize * 0.84);
      lineH = Math.round(fontSize * 1.2);
    }

    let curY = textYStart;
    const kickerSvg = hasKicker ? kickerLines.map(line => {
      const y = curY;
      curY += Math.round(lineH * 0.82);
      return `<text x="${textX}" y="${y}" font-family="'DejaVu Serif', Georgia, serif" font-style="italic" font-size="${Math.round(fontSize * 0.72)}" fill="${accent}">${escapeXml(line)}</text>`;
    }).join('') : '';

    if (hasKicker) curY += 10;

    const headSvg = headlineLines.map(line => {
      const y = curY;
      curY += lineH;
      return `<text x="${textX}" y="${y}" font-family="'Liberation Sans', 'DejaVu Sans', Arial, sans-serif" font-weight="800" font-size="${fontSize}" fill="${inkColor}" letter-spacing="-0.8">${escapeXml(line)}</text>`;
    }).join('');

    const headerY = isStories ? 115 : 74;
    const footerY = height - (isStories ? 90 : 44);

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="${bgColor}" />
        <!-- Cabeçalho Editorial -->
        <text x="${pad}" y="${headerY}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="800" font-size="20" fill="${inkColor}" letter-spacing="3">${cleanBrand}</text>
        <text x="${width - pad}" y="${headerY}" text-anchor="end" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="16" fill="${accent}" letter-spacing="2">${cleanCategory}</text>
        <line x1="${pad}" y1="${headerY + 18}" x2="${width - pad}" y2="${headerY + 18}" stroke="${ruleColor}" stroke-width="2" />

        <!-- Barra de destaque antes do texto -->
        <rect x="${textX}" y="${textYStart - Math.round(fontSize * 0.95)}" width="64" height="5" rx="2.5" fill="${accent}" />
        ${kickerSvg}
        ${headSvg}

        <!-- Rodapé -->
        <line x1="${pad}" y1="${footerY - 28}" x2="${width - pad}" y2="${footerY - 28}" stroke="${ruleColor}" stroke-width="1.5" />
        <text x="${pad}" y="${footerY}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="600" font-size="18" fill="${mutedColor}">${cleanFooter}</text>
        ${cleanHandle ? `<text x="${width - pad}" y="${footerY}" text-anchor="end" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="18" fill="${accent}">${cleanHandle}</text>` : ''}
      </svg>
    `);

    return sharp(svg)
      .composite([{ input: photoCard, left: imgLeft, top: imgTop }])
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 2. SPLIT-SCREEN 50/50 (Metade imagem nítida + Metade bloco sólido da marca)
  // =========================================================================
  if (tpl === 'split-screen') {
    const panelBg = colorTheme === 'light' ? '#FFFFFF' : pal.bgPrimary;
    const textCol = colorTheme === 'light' ? '#0F172A' : '#FFFFFF';
    const subCol = colorTheme === 'light' ? '#475569' : '#94A3B8';
    const accent = pal.accent;

    let imgW, imgH, imgLeft, imgTop;
    let panelX, panelY, panelW, panelH;

    if (isLandscape) {
      panelW = Math.round(width * 0.54);
      panelH = height;
      panelX = 0;
      panelY = 0;
      imgW = width - panelW;
      imgH = height;
      imgLeft = panelW;
      imgTop = 0;
    } else {
      imgW = width;
      imgH = isStories ? Math.round(height * 0.45) : Math.round(height * 0.48);
      imgLeft = 0;
      imgTop = 0;
      panelX = 0;
      panelY = imgH;
      panelW = width;
      panelH = height - imgH;
    }

    const photoSlice = await sharp(inputBuffer)
      .resize(imgW, imgH, { fit: 'cover', position: 'center' })
      .png()
      .toBuffer();

    const padX = isLandscape ? 54 : 68;
    const maxChars = isLandscape ? 20 : (isSquare ? 24 : 21);
    let fontSize = isLandscape ? 44 : (isStories ? 64 : (isSquare ? 48 : 56));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 4) fontSize = Math.round(fontSize * 0.82);
    const lineH = Math.round(fontSize * 1.2);

    const textBlockH = lines.length * lineH;
    const textStartY = panelY + Math.round((panelH - textBlockH) / 2) + Math.round(fontSize * 0.55);

    const headSvg = lines.map((line, i) =>
      `<text x="${panelX + padX}" y="${textStartY + i * lineH}" font-family="'Liberation Sans', 'DejaVu Sans', Arial, sans-serif" font-weight="800" font-size="${fontSize}" fill="${textCol}" letter-spacing="-0.6">${escapeXml(line)}</text>`
    ).join('');

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" fill="${panelBg}" />
        <!-- Barra de acento na divisão -->
        ${isLandscape
          ? `<rect x="${panelW - 6}" y="0" width="6" height="${height}" fill="${accent}" />`
          : `<rect x="0" y="${panelY}" width="${width}" height="8" fill="${accent}" />`
        }
        <!-- Marca + Pill -->
        <rect x="${panelX + padX}" y="${panelY + 46}" width="12" height="28" rx="3" fill="${accent}" />
        <text x="${panelX + padX + 24}" y="${panelY + 67}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="800" font-size="20" fill="${textCol}" letter-spacing="2.5">${cleanBrand}</text>

        <!-- Manchete centralizada verticalmente no painel -->
        ${headSvg}

        <!-- Rodapé -->
        <text x="${panelX + padX}" y="${height - (isStories ? 76 : 42)}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="600" font-size="18" fill="${subCol}">${cleanFooter}</text>
      </svg>
    `);

    return sharp({
      create: { width, height, channels: 4, background: { r: 7, g: 11, b: 22, alpha: 1 } }
    })
      .composite([
        { input: photoSlice, left: imgLeft, top: imgTop },
        { input: svg, left: 0, top: 0 }
      ])
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 3. BOLD IMPACT / BRUTALISTA (Tipografia gigante + tarja marca-texto)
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
    let fontSize = isLandscape ? 62 : (isStories ? 86 : (isSquare ? 68 : 76));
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
        const approxW = Math.min(width - pad * 2, Math.round(line.length * fontSize * 0.62) + 36);
        return `
          <rect x="${pad - 14}" y="${y - Math.round(fontSize * 0.86)}" width="${approxW}" height="${Math.round(fontSize * 1.12)}" rx="8" fill="${highlightBg}" />
          <text x="${pad + 4}" y="${y}" font-family="'Liberation Sans', 'DejaVu Sans', Arial, sans-serif" font-weight="900" font-size="${fontSize}" fill="${highlightText}" letter-spacing="-1.2">${escapeXml(line.toUpperCase())}</text>
        `;
      }
      return `<text x="${pad}" y="${y}" font-family="'Liberation Sans', 'DejaVu Sans', Arial, sans-serif" font-weight="900" font-size="${fontSize}" fill="${textCol}" letter-spacing="-1.2">${escapeXml(line.toUpperCase())}</text>`;
    }).join('');

    const overlaySvg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="${bgBase}" fill-opacity="${colorTheme === 'light' ? '0.86' : '0.78'}" />
        <!-- Moldura geométrica brutalista -->
        <rect x="28" y="28" width="${width - 56}" height="${height - 56}" fill="none" stroke="${highlightBg}" stroke-width="3" stroke-opacity="0.7" />
        <!-- Badge topo -->
        <rect x="${pad}" y="${isStories ? 120 : 62}" width="260" height="36" rx="4" fill="${highlightBg}" />
        <text x="${pad + 16}" y="${(isStories ? 120 : 62) + 24}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="900" font-size="16" fill="${highlightText}" letter-spacing="2">${cleanBrand}</text>

        ${linesSvg}

        <!-- Barra inferior -->
        <line x1="${pad}" y1="${height - (isStories ? 130 : 88)}" x2="${width - pad}" y2="${height - (isStories ? 130 : 88)}" stroke="${textCol}" stroke-opacity="0.22" stroke-width="2" />
        <text x="${pad}" y="${height - (isStories ? 88 : 54)}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="19" fill="${textCol}" fill-opacity="0.82">${cleanFooter}</text>
      </svg>
    `);

    return sharp(bgPhoto)
      .composite([{ input: overlaySvg, left: 0, top: 0 }])
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 4. GLASSMORPHISM TECH (Cartão translúcido centralizado sobre fundo desfocado)
  // =========================================================================
  if (tpl === 'glass-tech') {
    const blurredBg = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .blur(26)
      .modulate({ brightness: colorTheme === 'light' ? 0.92 : 0.5 })
      .png()
      .toBuffer();

    const marginX = isLandscape ? 85 : 68;
    const marginY = isStories ? 220 : (isLandscape ? 58 : 90);
    const cardW = width - marginX * 2;
    const cardH = height - marginY * 2;
    const thumbH = isLandscape ? 0 : (isStories ? 480 : (isSquare ? 310 : 410));

    let thumbBuffer = null;
    if (thumbH > 0) {
      thumbBuffer = await createRoundedImageBuffer(inputBuffer, cardW - 64, thumbH, 18);
    }

    const cardFill = colorTheme === 'light' ? 'rgba(255,255,255,0.88)' : 'rgba(11,17,32,0.82)';
    const textCol = colorTheme === 'light' ? '#0F172A' : '#FFFFFF';
    const subCol = colorTheme === 'light' ? '#475569' : '#94A3B8';
    const accent = pal.accent;

    const maxChars = isLandscape ? 28 : 22;
    let fontSize = isLandscape ? 48 : (isStories ? 60 : (isSquare ? 46 : 54));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 4) fontSize = Math.round(fontSize * 0.84);
    const lineH = Math.round(fontSize * 1.24);

    const textStartY = thumbH > 0
      ? marginY + 96 + thumbH + 78
      : marginY + 165;

    const textSvg = lines.map((line, i) =>
      `<text x="${marginX + 44}" y="${textStartY + i * lineH}" font-family="'Liberation Sans', 'DejaVu Sans', Arial, sans-serif" font-weight="800" font-size="${fontSize}" fill="${textCol}" letter-spacing="-0.6">${escapeXml(line)}</text>`
    ).join('');

    const glassSvg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="glassBorder" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${accent}" stop-opacity="0.85" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0.18" />
          </linearGradient>
        </defs>
        <rect x="${marginX}" y="${marginY}" width="${cardW}" height="${cardH}" rx="28" fill="${cardFill}" stroke="url(#glassBorder)" stroke-width="2.5" />
        <!-- Window dots + Brand -->
        <circle cx="${marginX + 44}" cy="${marginY + 46}" r="7" fill="#ef4444" />
        <circle cx="${marginX + 68}" cy="${marginY + 46}" r="7" fill="#f59e0b" />
        <circle cx="${marginX + 92}" cy="${marginY + 46}" r="7" fill="#10b981" />
        <text x="${marginX + 122}" y="${marginY + 52}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="18" fill="${textCol}" letter-spacing="2">${cleanBrand}</text>
        <rect x="${marginX + cardW - 220}" y="${marginY + 28}" width="180" height="32" rx="16" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-opacity="0.5" />
        <text x="${marginX + cardW - 130}" y="${marginY + 49}" text-anchor="middle" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="13" fill="${accent}" letter-spacing="1.2">SOCIAL360 TECH</text>

        ${textSvg}

        <!-- Footer no rodapé do card -->
        <line x1="${marginX + 44}" y1="${marginY + cardH - 68}" x2="${marginX + cardW - 44}" y2="${marginY + cardH - 68}" stroke="${accent}" stroke-opacity="0.25" stroke-width="1.5" />
        <text x="${marginX + 44}" y="${marginY + cardH - 34}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="600" font-size="18" fill="${subCol}">${cleanFooter}</text>
      </svg>
    `);

    const layers = [{ input: glassSvg, left: 0, top: 0 }];
    if (thumbBuffer) {
      layers.push({ input: thumbBuffer, left: marginX + 32, top: marginY + 86 });
    }

    return sharp(blurredBg)
      .composite(layers)
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 5. QUOTE / TESE DE AUTORIDADE (Aspas gigantes + gradiente editorial)
  // =========================================================================
  if (tpl === 'quote-authority') {
    const bg1 = colorTheme === 'light' ? '#F7F5F0' : pal.bgPrimary;
    const bg2 = colorTheme === 'light' ? '#E2E8F0' : pal.bgSecondary;
    const textCol = colorTheme === 'light' ? '#0F172A' : '#FFFFFF';
    const subCol = colorTheme === 'light' ? '#475569' : '#94A3B8';
    const accent = pal.accent;

    const subtlePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .blur(12)
      .modulate({ brightness: colorTheme === 'light' ? 1.1 : 0.25 })
      .png()
      .toBuffer();

    const pad = isLandscape ? 88 : 88;
    const maxChars = isLandscape ? 26 : (isSquare ? 22 : 20);
    let fontSize = isLandscape ? 50 : (isStories ? 68 : (isSquare ? 54 : 60));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 4) fontSize = Math.round(fontSize * 0.84);
    const lineH = Math.round(fontSize * 1.28);

    const totalH = lines.length * lineH;
    const startY = Math.round((height - totalH) / 2) + Math.round(fontSize * 0.55);

    const quoteSvg = lines.map((line, i) =>
      `<text x="${pad}" y="${startY + i * lineH}" font-family="'DejaVu Serif', Georgia, serif" font-weight="700" font-size="${fontSize}" fill="${textCol}">${escapeXml(line)}</text>`
    ).join('');

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="qGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${bg1}" stop-opacity="0.93" />
            <stop offset="100%" stop-color="${bg2}" stop-opacity="0.91" />
          </linearGradient>
          <pattern id="qDots" width="36" height="36" patternUnits="userSpaceOnUse">
            <circle cx="18" cy="18" r="1.2" fill="${accent}" fill-opacity="0.14" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#qGrad)" />
        <rect width="100%" height="100%" fill="url(#qDots)" />

        <!-- Aspas gigantes decorativas -->
        <text x="${pad - 14}" y="${startY - Math.round(fontSize * 0.7)}" font-family="'DejaVu Serif', Georgia, serif" font-weight="900" font-size="${isLandscape ? 180 : 230}" fill="${accent}" fill-opacity="0.32">“</text>

        <!-- Barra lateral vertical de autoridade -->
        <rect x="${pad - 32}" y="${startY - fontSize}" width="6" height="${totalH + 24}" rx="3" fill="${accent}" />

        ${quoteSvg}

        <!-- Assinatura do autor / marca -->
        <rect x="${pad}" y="${startY + totalH + 34}" width="68" height="4" rx="2" fill="${accent}" />
        <text x="${pad}" y="${startY + totalH + 74}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="800" font-size="24" fill="${textCol}" letter-spacing="2">${cleanBrand}</text>
        <text x="${pad}" y="${startY + totalH + 104}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="500" font-size="18" fill="${subCol}">${cleanHandle || cleanFooter}</text>
      </svg>
    `);

    return sharp(subtlePhoto)
      .composite([{ input: svg, left: 0, top: 0 }])
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 6. DATA / KPI DESTAQUE (Métrica gigante + barra visual + manchete)
  // =========================================================================
  if (tpl === 'data-kpi') {
    const { metric, label } = extractKpiMetric(title, dataAnchor);
    const bgCol = colorTheme === 'light' ? '#F8FAFC' : '#050B18';
    const textCol = colorTheme === 'light' ? '#0F172A' : '#FFFFFF';
    const subCol = colorTheme === 'light' ? '#475569' : '#94A3B8';
    const accent = pal.accent;

    const pad = isLandscape ? 60 : 72;
    const stripH = isLandscape ? 0 : (isStories ? 440 : (isSquare ? 260 : 340));
    let stripPhoto = null;
    if (stripH > 0) {
      stripPhoto = await createRoundedImageBuffer(inputBuffer, width - pad * 2, stripH, 20);
    }

    const metricFontSize = isLandscape ? 128 : (isStories ? 168 : 148);
    const metricY = isStories ? 320 : (isLandscape ? 230 : 250);
    const maxChars = isLandscape ? 28 : 22;
    let headSize = isLandscape ? 42 : (isStories ? 56 : (isSquare ? 44 : 50));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 4) headSize = Math.round(headSize * 0.85);
    const lineH = Math.round(headSize * 1.24);
    const headY = metricY + 95;

    const headSvg = lines.map((line, i) =>
      `<text x="${pad}" y="${headY + i * lineH}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="800" font-size="${headSize}" fill="${textCol}" letter-spacing="-0.6">${escapeXml(line)}</text>`
    ).join('');

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="${bgCol}" />
        <!-- Grid de dados sutil -->
        <defs>
          <pattern id="kpiGrid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="${accent}" stroke-opacity="0.08" stroke-width="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#kpiGrid)" />

        <!-- Cabeçalho -->
        <text x="${pad}" y="${isStories ? 110 : 66}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="800" font-size="20" fill="${textCol}" letter-spacing="2.5">${cleanBrand}</text>
        <rect x="${width - pad - 220}" y="${(isStories ? 110 : 66) - 24}" width="220" height="34" rx="17" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="1.5" />
        <text x="${width - pad - 110}" y="${(isStories ? 110 : 66) - 2}" text-anchor="middle" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="13" fill="${accent}" letter-spacing="1.5">${escapeXml(label)}</text>

        <!-- KPI Gigante -->
        <text x="${pad}" y="${metricY}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="900" font-size="${metricFontSize}" fill="${accent}" letter-spacing="-4">${escapeXml(metric)}</text>

        <!-- Barra de progresso / gráfico minimalista -->
        <rect x="${pad}" y="${metricY + 26}" width="${width - pad * 2}" height="10" rx="5" fill="${accent}" fill-opacity="0.18" />
        <rect x="${pad}" y="${metricY + 26}" width="${Math.round((width - pad * 2) * 0.72)}" height="10" rx="5" fill="${accent}" />

        ${headSvg}

        <!-- Rodapé -->
        <text x="${pad}" y="${height - (isStories ? 70 : 40)}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="600" font-size="18" fill="${subCol}">${cleanFooter}</text>
      </svg>
    `);

    const layers = [];
    if (stripPhoto) {
      const stripTop = height - (isStories ? 120 : 84) - stripH;
      layers.push({ input: stripPhoto, left: pad, top: stripTop });
    }

    return sharp(svg)
      .composite(layers)
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 7. CAPA DE REVISTA (MAGAZINE COVER)
  // =========================================================================
  if (tpl === 'magazine-cover') {
    const accent = colorTheme === 'vibrant' ? '#E11D48' : pal.accent;
    const basePhoto = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .png()
      .toBuffer();

    const pad = isLandscape ? 54 : 64;
    const mastheadSize = isLandscape ? 64 : (isStories ? 94 : 84);
    const mastheadY = isStories ? 170 : 112;
    const maxChars = isLandscape ? 26 : 18;
    let headSize = isLandscape ? 48 : (isStories ? 68 : (isSquare ? 52 : 62));
    const lines = wrapFullText(title, maxChars);
    if (lines.length > 4) headSize = Math.round(headSize * 0.84);
    const lineH = Math.round(headSize * 1.18);

    const footerY = height - (isStories ? 80 : 46);
    const textBottomY = footerY - 68;
    const startY = textBottomY - (lines.length - 1) * lineH;

    const headSvg = lines.map((line, i) =>
      `<text x="${pad}" y="${startY + i * lineH}" font-family="'DejaVu Serif', Georgia, serif" font-weight="700" font-size="${headSize}" fill="#FFFFFF">${escapeXml(line)}</text>`
    ).join('');

    const yearStr = new Date().getFullYear();

    const overlaySvg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="magTop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#050811" stop-opacity="0.88" />
            <stop offset="100%" stop-color="#050811" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="magBot" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#050811" stop-opacity="0" />
            <stop offset="45%" stop-color="#050811" stop-opacity="0.72" />
            <stop offset="100%" stop-color="#050811" stop-opacity="0.96" />
          </linearGradient>
        </defs>
        <!-- Scrims superior e inferior -->
        <rect x="0" y="0" width="${width}" height="${Math.round(height * 0.28)}" fill="url(#magTop)" />
        <rect x="0" y="${Math.round(height * 0.42)}" width="${width}" height="${Math.round(height * 0.58)}" fill="url(#magBot)" />

        <!-- Borda fina de capa de revista -->
        <rect x="20" y="20" width="${width - 40}" height="${height - 40}" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2" />

        <!-- Masthead Gigante -->
        <text x="${width / 2}" y="${mastheadY}" text-anchor="middle" font-family="'DejaVu Serif', Georgia, serif" font-weight="900" font-size="${mastheadSize}" fill="#FFFFFF" letter-spacing="8">${cleanBrand}</text>
        <line x1="${pad}" y1="${mastheadY + 22}" x2="${width - pad}" y2="${mastheadY + 22}" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="1.5" />
        <text x="${pad}" y="${mastheadY + 46}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="15" fill="#E2E8F0" letter-spacing="2">EDIÇÃO ESPECIAL • ${yearStr}</text>
        <text x="${width - pad}" y="${mastheadY + 46}" text-anchor="end" font-family="'Liberation Sans', Arial, sans-serif" font-weight="700" font-size="15" fill="${accent}" letter-spacing="2">${cleanCategory}</text>

        <!-- Selo de destaque acima da manchete -->
        <rect x="${pad}" y="${startY - headSize - 34}" width="180" height="32" rx="4" fill="${accent}" />
        <text x="${pad + 90}" y="${startY - headSize - 13}" text-anchor="middle" font-family="'Liberation Sans', Arial, sans-serif" font-weight="800" font-size="14" fill="#FFFFFF" letter-spacing="2">DESTAQUE</text>

        ${headSvg}

        <!-- Rodapé -->
        <line x1="${pad}" y1="${footerY - 26}" x2="${width - pad}" y2="${footerY - 26}" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1" />
        <text x="${pad}" y="${footerY}" font-family="'Liberation Sans', Arial, sans-serif" font-weight="600" font-size="18" fill="#CBD5E1">${cleanFooter}</text>
      </svg>
    `);

    return sharp(basePhoto)
      .composite([{ input: overlaySvg, left: 0, top: 0 }])
      .png()
      .toBuffer();
  }

  // =========================================================================
  // 8. EDITORIAL DARK (Padrão clássico refinado — foto cheia + degradê + dual font)
  // =========================================================================
  return null; // Sinaliza ao imageProcessor para usar o compositor clássico editorial-dark
}

/**
 * Retorna a paleta/configuração visual de Carrossel correspondente ao template escolhido.
 */
function getCarouselThemeConfig(templateId = 'editorial-dark', colorTheme = 'brand', clientColors = []) {
  const tpl = resolveDesignTemplateId(templateId);
  const pal = resolvePalette(clientColors, colorTheme);
  const isLight = tpl === 'editorial-light' || colorTheme === 'light';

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
      accent1: pal.primary,
      accent2: pal.accent,
      badgeBg: 'rgba(2, 132, 199, 0.12)',
      dotColor: 'rgba(15, 23, 42, 0.08)',
      titleFont: tpl === 'magazine-cover' || tpl === 'quote-authority' ? "'DejaVu Serif', Georgia, serif" : "'Liberation Sans', Arial, sans-serif",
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
      titleFont: "'Liberation Sans', Arial, sans-serif",
      templateId: tpl
    };
  }

  if (tpl === 'magazine-cover') {
    return {
      isLight: false,
      bg1: '#141418',
      bg2: '#1E1E24',
      bg3: '#09090B',
      cardBg: 'rgba(24, 24, 27, 0.88)',
      cardBorder: 'rgba(255, 255, 255, 0.22)',
      textPrimary: '#FFFFFF',
      textSecondary: '#D4D4D8',
      accent1: colorTheme === 'vibrant' ? '#E11D48' : pal.accent,
      accent2: pal.primary,
      badgeBg: 'rgba(225, 29, 72, 0.2)',
      dotColor: 'rgba(255, 255, 255, 0.05)',
      titleFont: "'DejaVu Serif', Georgia, serif",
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
    titleFont: tpl === 'quote-authority' ? "'DejaVu Serif', Georgia, serif" : "'Liberation Sans', Arial, sans-serif",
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
