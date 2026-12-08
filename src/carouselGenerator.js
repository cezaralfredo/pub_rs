const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { getCarouselThemeConfig } = require('./designTemplates');

/**
 * Escapa caracteres para renderização segura em SVG.
 */
function escapeXml(unsafe) {
  if (unsafe === undefined || unsafe === null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Remove artefatos de markdown, URLs cruas e espaços extras.
 */
function cleanSlideText(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^[-*•\d.]+\s+/gm, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ajusta um texto dentro de um orçamento máximo SEM nunca cortar uma palavra ao meio
 * e priorizando terminar em uma frase completa (., !, ?).
 */
function fitCompleteText(rawText, maxChars = 260, requirePunctuation = false) {
  let clean = cleanSlideText(rawText);
  if (!clean) return '';

  if (clean.length <= maxChars) {
    if (requirePunctuation && !/[.!?…]$/.test(clean)) {
      clean += '.';
    }
    return clean;
  }

  const candidate = clean.slice(0, maxChars);

  // 1. Tenta fechar no último ponto final / interrogação / exclamação completo
  const lastSentenceEnd = Math.max(
    candidate.lastIndexOf('. '),
    candidate.lastIndexOf('! '),
    candidate.lastIndexOf('? '),
    candidate.endsWith('.') ? candidate.length - 1 : -1,
    candidate.endsWith('!') ? candidate.length - 1 : -1,
    candidate.endsWith('?') ? candidate.length - 1 : -1
  );

  if (lastSentenceEnd >= Math.floor(maxChars * 0.45)) {
    return candidate.slice(0, lastSentenceEnd + 1).trim();
  }

  // 2. Caso seja uma frase muito longa, corta na última palavra inteira (nunca no meio de uma palavra)
  const lastSpace = candidate.lastIndexOf(' ');
  let trimmed = (lastSpace > 20 ? candidate.slice(0, lastSpace) : candidate).replace(/[,;:\-—]+$/, '').trim();
  if (requirePunctuation && !/[.!?]$/.test(trimmed)) {
    trimmed += '.';
  }
  return trimmed;
}

/**
 * Quebra 100% das palavras em linhas sem descartar NENHUMA palavra.
 */
function wrapFullText(text, maxCharsPerLine = 30) {
  const words = cleanSlideText(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    if (!currentLine) {
      currentLine = word;
    } else if ((currentLine + ' ' + word).length <= maxCharsPerLine) {
      currentLine += ' ' + word;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
}

/**
 * Detecta se um texto de slide é placeholder, vazio, incompleto ou eco do prompt.
 */
function isFlawedSlideText(headline, text) {
  const h = cleanSlideText(headline);
  const t = cleanSlideText(text);
  if (h.length < 4 || t.length < 24) return true;
  if (h.toLowerCase() === t.toLowerCase()) return true;
  const placeholders = [
    'título do insight',
    'titulo do insight',
    'título completo do insight',
    'explicação prática e escaneável',
    'explicação completa, prática e autocontida',
    'ponto 1',
    'ponto 2',
    'ponto 3',
    'ponto 4',
    'lorem ipsum'
  ];
  const lowerBoth = `${h} ${t}`.toLowerCase();
  if (placeholders.some(p => lowerBoth.includes(p))) return true;
  return false;
}

/**
 * Monta o arquivo PDF a partir de uma lista de buffers JPEG.
 * Padrão oficial PDF-1.4 compatível com o LinkedIn Document Posts.
 */
function compileJpegsToPdf(images) {
  const chunks = [];
  const offsets = [];
  let currentOffset = 0;

  function write(strOrBuffer) {
    const buf = Buffer.isBuffer(strOrBuffer) ? strOrBuffer : Buffer.from(strOrBuffer, 'binary');
    chunks.push(buf);
    currentOffset += buf.length;
  }

  write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const pageCount = images.length;
  const catalogObjNum = 1;
  const pagesObjNum = 2;

  offsets[catalogObjNum] = currentOffset;
  write(`${catalogObjNum} 0 obj\n<< /Type /Catalog /Pages ${pagesObjNum} 0 R >>\nendobj\n`);

  const pageObjNums = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjNums.push(`${3 + 3 * i} 0 R`);
  }
  offsets[pagesObjNum] = currentOffset;
  write(`${pagesObjNum} 0 obj\n<< /Type /Pages /Kids [ ${pageObjNums.join(' ')} ] /Count ${pageCount} >>\nendobj\n`);

  for (let i = 0; i < pageCount; i++) {
    const pageNum = 3 + 3 * i;
    const contentNum = 4 + 3 * i;
    const imageNum = 5 + 3 * i;
    const img = images[i];

    offsets[pageNum] = currentOffset;
    write(`${pageNum} 0 obj\n<< /Type /Page /Parent ${pagesObjNum} 0 R /MediaBox [ 0 0 ${img.width} ${img.height} ] /Contents ${contentNum} 0 R /Resources << /XObject << /Im${i + 1} ${imageNum} 0 R >> >> >>\nendobj\n`);

    const contentStream = `q\n${img.width} 0 0 ${img.height} 0 0 cm\n/Im${i + 1} Do\nQ\n`;
    offsets[contentNum] = currentOffset;
    write(`${contentNum} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`);

    offsets[imageNum] = currentOffset;
    write(`${imageNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.buffer.length} >>\nstream\n`);
    write(img.buffer);
    write('\nendstream\nendobj\n');
  }

  const startXref = currentOffset;
  const totalObjects = 2 + 3 * pageCount;
  write(`xref\n0 ${totalObjects + 1}\n`);
  write('0000000000 65535 f \n');
  for (let i = 1; i <= totalObjects; i++) {
    const offsetStr = String(offsets[i] || 0).padStart(10, '0');
    write(`${offsetStr} 00000 n \n`);
  }

  write(`trailer\n<< /Size ${totalObjects + 1} /Root ${catalogObjNum} 0 R >>\nstartxref\n${startXref}\n%%EOF\n`);

  return Buffer.concat(chunks);
}

/**
 * Extrai candidatos reais de slides a partir do artigo e das copies já redigidas (LinkedIn/Instagram).
 */
function buildCandidateSlidesFromContext(article = {}, copies = {}) {
  const candidates = [];
  const usedKeys = new Set();

  const pushCandidate = (headline, text) => {
    const h = fitCompleteText(headline, 62, false);
    const t = fitCompleteText(text, 270, true);
    if (isFlawedSlideText(h, t)) return;
    const key = h.toLowerCase().slice(0, 24);
    if (usedKeys.has(key)) return;
    usedKeys.add(key);
    candidates.push({ headline: h, text: t });
  };

  // Fonte A: bulletPoints do artigo
  const bullets = Array.isArray(article.bulletPoints) ? article.bulletPoints : [];
  for (const raw of bullets) {
    const clean = cleanSlideText(raw);
    if (clean.length < 25) continue;
    const sep = clean.match(/^([^:—\-]{6,64})(?::|\s+[—\-]\s+)(.+)$/);
    if (sep) {
      pushCandidate(sep[1], sep[2]);
    } else {
      const words = clean.split(/\s+/);
      if (words.length >= 8) {
        pushCandidate(words.slice(0, 5).join(' '), clean);
      }
    }
  }

  // Fonte B: headings pareados com paragraphs do artigo
  const headings = Array.isArray(article.headings) ? article.headings.map(cleanSlideText).filter(h => h.length >= 6) : [];
  const paragraphs = Array.isArray(article.paragraphs) ? article.paragraphs.map(cleanSlideText).filter(p => p.length >= 35) : [];

  for (let i = 0; i < headings.length; i++) {
    const p = paragraphs[i + 1] || paragraphs[i] || '';
    if (p) pushCandidate(headings[i], p);
  }

  // Fonte C: parágrafos do artigo sozinhos (extraindo frase inicial como manchete)
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const sentences = p.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length >= 2) {
      pushCandidate(sentences[0], sentences.slice(1).join(' '));
    } else if (p.length >= 50) {
      const words = p.split(/\s+/);
      pushCandidate(words.slice(0, 5).join(' '), p);
    }
  }

  // Fonte D: parágrafos das copies geradas para LinkedIn / Instagram (já contextualizados pela IA)
  const copySources = [
    typeof copies?.linkedin === 'string' ? copies.linkedin : copies?.linkedin?.post,
    typeof copies?.instagram === 'string' ? copies.instagram : copies?.instagram?.post
  ].filter(Boolean);

  for (const src of copySources) {
    const blocks = String(src)
      .split(/\n{2,}/)
      .map(cleanSlideText)
      .filter(b => b.length >= 45 && !b.startsWith('#') && !b.toLowerCase().includes('leia o artigo'));
    for (const block of blocks) {
      const sep = block.match(/^([^:—\-]{6,62})(?::|\s+[—\-]\s+)(.+)$/);
      if (sep) {
        pushCandidate(sep[1], sep[2]);
      } else {
        const sentences = block.split(/(?<=[.!?])\s+/).filter(Boolean);
        if (sentences.length >= 2) {
          pushCandidate(sentences[0], sentences.slice(1).join(' '));
        }
      }
    }
  }

  return candidates;
}

/**
 * Extrai, revisa e garante a completude de 100% dos slides do carrossel.
 * Nunca retorna slides vazios, truncados no meio de palavras ou com placeholders.
 */
function extractCarouselSlidesData(article = {}, client = {}, copies = {}) {
  const brand = client.brandName || client.name || 'Marca';
  const handle = client.brandHandle || '';
  const rawTitle = copies?.carousel?.title || article.title || 'Guia Prático Estratégico';
  const rawDesc = copies?.carousel?.subtitle ||
    article.description ||
    (Array.isArray(article.paragraphs) && article.paragraphs[0]) ||
    'Os principais insights e direcionamentos práticos para aplicar agora na sua estratégia.';

  const coverTitle = fitCompleteText(rawTitle, 96, false);
  const coverSubtitle = fitCompleteText(rawDesc, 165, true);

  let repairedCount = 0;
  const validatedSlides = [];
  const usedHeadlines = new Set();

  // 1. Revisa os slides fornecidos pela IA (ou copywriter)
  const incomingSlides = Array.isArray(copies?.carousel?.slides) ? copies.carousel.slides : [];
  for (const s of incomingSlides) {
    if (!s || typeof s !== 'object') {
      repairedCount++;
      continue;
    }
    const rawH = s.headline || s.title || s.heading || '';
    const rawT = s.text || s.body || s.content || s.description || '';
    const cleanH = fitCompleteText(rawH, 66, false);
    const cleanT = fitCompleteText(rawT, 280, true);

    if (isFlawedSlideText(cleanH, cleanT)) {
      repairedCount++;
      continue;
    }
    const key = cleanH.toLowerCase().slice(0, 24);
    if (usedHeadlines.has(key)) continue;
    usedHeadlines.add(key);
    validatedSlides.push({ headline: cleanH, text: cleanT });
  }

  // 2. Se faltarem slides para completar 4 insights ricos, complementa com conteúdo real do artigo/copies
  const targetInsightsCount = 4;
  if (validatedSlides.length < targetInsightsCount) {
    const contextCandidates = buildCandidateSlidesFromContext(article, copies);
    for (const cand of contextCandidates) {
      if (validatedSlides.length >= targetInsightsCount) break;
      const key = cand.headline.toLowerCase().slice(0, 24);
      if (usedHeadlines.has(key)) continue;
      usedHeadlines.add(key);
      validatedSlides.push(cand);
      repairedCount++;
    }
  }

  // 3. Último recurso contextualizado ao tema real (jamais genérico vazio)
  const shortTopic = fitCompleteText(article.title || 'esta estratégia', 44, false);
  const contextualFallbacks = [
    {
      headline: 'Diagnóstico do Cenário Atual',
      text: `Entender o contexto por trás de "${shortTopic}" permite identificar gargalos invisíveis e priorizar decisões de maior impacto.`
    },
    {
      headline: 'Estrutura e Aplicação Prática',
      text: `Transformar teoria em execução consistente exige processos claros, metas mensuráveis e adaptação à realidade da sua operação.`
    },
    {
      headline: 'Indicadores que Guiam Resultados',
      text: `Acompanhar métricas reais de eficiência e conversão garante clareza sobre o que gera retorno e o que precisa ser ajustado.`
    },
    {
      headline: 'Posicionamento e Próximo Passo',
      text: `Quem aplica esses fundamentos com disciplina constrói vantagem competitiva sustentável e autoridade no mercado.`
    }
  ];

  for (const fb of contextualFallbacks) {
    if (validatedSlides.length >= targetInsightsCount) break;
    const key = fb.headline.toLowerCase().slice(0, 24);
    if (usedHeadlines.has(key)) continue;
    usedHeadlines.add(key);
    validatedSlides.push(fb);
    repairedCount++;
  }

  const finalSlides = validatedSlides.slice(0, 5).map((s, idx) => ({
    step: String(idx + 1).padStart(2, '0'),
    headline: s.headline,
    text: s.text
  }));

  const rawCta = copies?.carousel?.cta || `Gostou da análise? Salve este carrossel e siga ${handle || brand} para mais estratégias práticas!`;
  const cta = fitCompleteText(rawCta, 145, true);

  return {
    title: coverTitle,
    subtitle: coverSubtitle,
    slides: finalSlides,
    cta,
    audit: {
      verified: true,
      version: 2,
      contentSlidesCount: finalSlides.length,
      repairedCount
    }
  };
}

/**
 * Localiza e prepara os buffers de imagem de fundo (Capa + Slides internos) a partir
 * da imagem principal do artigo ou imagem gerada por IA.
 */
async function resolveCarouselBackgrounds(outputDir, explicitBackground = null, isLight = false) {
  let rawBuffer = null;
  let sourceName = null;

  if (Buffer.isBuffer(explicitBackground)) {
    rawBuffer = explicitBackground;
    sourceName = 'buffer';
  } else if (typeof explicitBackground === 'string' && explicitBackground && fs.existsSync(explicitBackground)) {
    rawBuffer = fs.readFileSync(explicitBackground);
    sourceName = path.basename(explicitBackground);
  } else if (outputDir) {
    const imagesDir = path.join(outputDir, 'images');
    const candidates = [
      path.join(imagesDir, 'bg_source_original.jpg'),
      path.join(imagesDir, 'custom_cover_original.jpg'),
      path.join(imagesDir, 'ai_cover_original.jpg'),
      path.join(imagesDir, 'custom_bg_upload.jpg'),
      path.join(imagesDir, 'linkedin_twitter_facebook_16x9.jpg')
    ];
    const found = candidates.find(p => fs.existsSync(p));
    if (found) {
      rawBuffer = fs.readFileSync(found);
      sourceName = path.basename(found);
    }
  }

  if (!rawBuffer) {
    return { hasPhotoBg: false, coverBg: null, slideBg: null, sourceName: null };
  }

  try {
    const isCompositeFallback = sourceName === 'linkedin_twitter_facebook_16x9.jpg';

    // Capa: foto cheia vibrante e bem evidente (blur suave apenas se fallback legado com texto)
    let coverPipeline = sharp(rawBuffer)
      .resize(1080, 1350, { fit: 'cover', position: 'center' });
    if (isCompositeFallback) {
      coverPipeline = coverPipeline.blur(10);
    }
    const coverBg = await coverPipeline
      .modulate({
        brightness: isLight ? 1.04 : 0.94,
        saturation: isLight ? 0.72 : 1.06
      })
      .png()
      .toBuffer();

    // Slides internos e CTA: foto evidente com desfoque editorial leve para profundidade e contraste
    const slideBg = await sharp(rawBuffer)
      .resize(1080, 1350, { fit: 'cover', position: 'center' })
      .blur(isCompositeFallback ? 12 : 7)
      .modulate({
        brightness: isLight ? 1.06 : 0.80,
        saturation: isLight ? 0.65 : 1.02
      })
      .png()
      .toBuffer();

    return { hasPhotoBg: true, coverBg, slideBg, sourceName };
  } catch (err) {
    console.warn(`   ⚠️ [CARROSSEL] Falha ao preparar foto de background (${err.message}). Usando gradiente.`);
    return { hasPhotoBg: false, coverBg: null, slideBg: null, sourceName: null };
  }
}

/**
 * Gera o SVG de um slide específico no padrão 1080x1350 (4:5 Retrato)
 * com posicionamento dinâmico, fonte auto-ajustável (ZERO cortes) e suporte a background fotográfico.
 */
function renderSlideSvg({
  type = 'content', // 'cover', 'content', 'cta'
  slideIndex = 1,
  totalSlides = 6,
  title = '',
  subtitle = '',
  headline = '',
  text = '',
  brandName = 'Marca',
  brandHandle = '',
  colors = ['#38bdf8', '#818cf8'],
  designTemplate = 'editorial-dark',
  colorTheme = 'brand',
  hasPhotoBg = false
}) {
  const width = 1080;
  const height = 1350;

  const theme = getCarouselThemeConfig(designTemplate, colorTheme, colors);
  const color1 = theme.accent1 || colors[0] || '#38bdf8';
  const color2 = theme.accent2 || colors[1] || '#818cf8';
  const textMain = theme.textPrimary;
  const textSub = theme.textSecondary;
  const cardFill = hasPhotoBg
    ? (theme.isLight ? 'rgba(255, 255, 255, 0.82)' : 'rgba(9, 14, 28, 0.68)')
    : theme.cardBg;
  const cardStroke = theme.cardBorder;
  const titleFont = theme.titleFont;
  const bodyFont = "'Montserrat', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif";
  const trackBg = theme.isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.16)';
  const pillFill = theme.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(9,14,28,0.62)';

  const frameAccent = (theme.templateId === 'bold-impact' || theme.templateId === 'glass-frame')
    ? `<rect x="28" y="28" width="${width - 56}" height="${height - 56}" rx="${theme.templateId === 'glass-frame' ? 24 : 0}" fill="none" stroke="${color1}" stroke-opacity="${theme.templateId === 'bold-impact' ? '0.65' : '0.45'}" stroke-width="${theme.templateId === 'bold-impact' ? '3' : '2'}" />`
    : '';

  const cleanBrand = escapeXml(brandName).toUpperCase();
  const cleanHandle = escapeXml(brandHandle);

  // Scrim sobre foto (equilibrado para deixar o background bem evidente sem perder leitura)
  const coverBackdrop = hasPhotoBg
    ? `
      <defs>
        <linearGradient id="coverScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.bg1}" stop-opacity="${theme.isLight ? '0.52' : '0.26'}" />
          <stop offset="45%" stop-color="${theme.bg2}" stop-opacity="${theme.isLight ? '0.56' : '0.34'}" />
          <stop offset="100%" stop-color="${theme.bg1}" stop-opacity="${theme.isLight ? '0.82' : '0.72'}" />
        </linearGradient>
        <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${color1}" />
          <stop offset="100%" stop-color="${color2}" />
        </linearGradient>
        <filter id="txtShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="3" stdDeviation="9" flood-color="#000000" flood-opacity="${theme.isLight ? '0.10' : '0.78'}" />
        </filter>
      </defs>
      <rect width="100%" height="100%" fill="url(#coverScrim)" />
    `
    : `
      <defs>
        <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${theme.bg1}" />
          <stop offset="60%" stop-color="${theme.bg2}" />
          <stop offset="100%" stop-color="${theme.bg3}" />
        </linearGradient>
        <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${color1}" />
          <stop offset="100%" stop-color="${color2}" />
        </linearGradient>
        <filter id="txtShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000000" flood-opacity="0.25" />
        </filter>
      </defs>
      <rect width="100%" height="100%" fill="url(#bgGrad)" />
    `;

  const innerBackdrop = hasPhotoBg
    ? `
      <defs>
        <linearGradient id="innerScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.bg1}" stop-opacity="${theme.isLight ? '0.60' : '0.38'}" />
          <stop offset="50%" stop-color="${theme.bg2}" stop-opacity="${theme.isLight ? '0.56' : '0.34'}" />
          <stop offset="100%" stop-color="${theme.bg1}" stop-opacity="${theme.isLight ? '0.74' : '0.58'}" />
        </linearGradient>
        <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${color1}" />
          <stop offset="100%" stop-color="${color2}" />
        </linearGradient>
        <filter id="innerTxtShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="3" stdDeviation="8" flood-color="#000000" flood-opacity="${theme.isLight ? '0.08' : '0.75'}" />
        </filter>
      </defs>
      <rect width="100%" height="100%" fill="url(#innerScrim)" />
    `
    : `
      <defs>
        <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${theme.bg1}" />
          <stop offset="50%" stop-color="${theme.bg2}" />
          <stop offset="100%" stop-color="${theme.bg3}" />
        </linearGradient>
        <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${color1}" />
          <stop offset="100%" stop-color="${color2}" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#bgGrad)" />
    `;

  // =========================================================================
  // SLIDE 1: CAPA (Posicionamento 100% dinâmico — ZERO cortes ou sobreposições)
  // =========================================================================
  if (type === 'cover') {
    let titleFontSize = 60;
    let titleChars = 22;
    let titleLines = wrapFullText(title, titleChars);
    if (titleLines.length > 4) {
      titleFontSize = 50;
      titleChars = 27;
      titleLines = wrapFullText(title, titleChars);
    }
    if (titleLines.length > 5) {
      titleFontSize = 42;
      titleChars = 32;
      titleLines = wrapFullText(title, titleChars);
    }
    const titleLineH = Math.round(titleFontSize * 1.24);

    let subFontSize = 28;
    let subChars = 38;
    let subLines = wrapFullText(subtitle, subChars);
    if (subLines.length > 4) {
      subFontSize = 24;
      subChars = 44;
      subLines = wrapFullText(subtitle, subChars);
    }
    const subLineH = Math.round(subFontSize * 1.44);

    const titleStartY = 390;
    const titleEndY = titleStartY + (titleLines.length - 1) * titleLineH;
    const dividerY = titleEndY + 46;
    const subStartY = dividerY + 62;

    const titleSpans = titleLines.map((line, idx) =>
      `<tspan x="90" dy="${idx === 0 ? 0 : titleLineH}">${escapeXml(line)}</tspan>`
    ).join('\n');

    const subSpans = subLines.map((line, idx) =>
      `<tspan x="90" dy="${idx === 0 ? 0 : subLineH}">${escapeXml(line)}</tspan>`
    ).join('\n');

    return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${coverBackdrop}
      ${frameAccent}

      <!-- Barra superior / Header -->
      <rect x="90" y="80" width="${Math.min(540, cleanBrand.length * 14 + 56)}" height="44" rx="22" fill="${pillFill}" stroke="${color1}" stroke-width="1.5" />
      <text x="118" y="108" font-family="${bodyFont}" font-size="16" font-weight="700" fill="${color1}" letter-spacing="2">
        ${cleanBrand}
      </text>

      <text x="${width - 90}" y="108" text-anchor="end" font-family="${bodyFont}" font-size="15" font-weight="700" fill="${textMain}" fill-opacity="0.82" letter-spacing="1.8">
        CARROSSEL • ${String(totalSlides).padStart(2, '0')} SLIDES
      </text>

      <!-- Badge de Categoria / Tag -->
      <rect x="90" y="270" width="210" height="38" rx="19" fill="${color1}" fill-opacity="0.22" stroke="${color1}" stroke-opacity="0.55" stroke-width="1" />
      <text x="195" y="295" text-anchor="middle" font-family="${bodyFont}" font-size="15" font-weight="800" fill="${color1}" letter-spacing="1.8">
        GUIA PRÁTICO
      </text>

      <!-- Título Principal Completo -->
      <text x="90" y="${titleStartY}" font-family="${titleFont}" font-size="${titleFontSize}" font-weight="800" fill="${textMain}" letter-spacing="-0.8" filter="url(#txtShadow)">
        ${titleSpans}
      </text>

      <!-- Linha divisória dinâmica -->
      <line x1="90" y1="${dividerY}" x2="310" y2="${dividerY}" stroke="url(#accentGrad)" stroke-width="5" stroke-linecap="round" />

      <!-- Subtítulo Completo -->
      <text x="90" y="${subStartY}" font-family="${bodyFont}" font-size="${subFontSize}" font-weight="400" fill="${textSub}" filter="url(#txtShadow)">
        ${subSpans}
      </text>

      <!-- Rodapé / Indicador de Swipe -->
      <rect x="90" y="${height - 172}" width="${width - 180}" height="88" rx="20" fill="${cardFill}" stroke="${cardStroke}" stroke-width="1.5" />
      <text x="136" y="${height - 121}" font-family="${bodyFont}" font-size="21" font-weight="700" fill="${textMain}">
        Deslize para ler o guia completo
      </text>
      <text x="${width - 136}" y="${height - 118}" text-anchor="end" font-family="${bodyFont}" font-size="28" font-weight="800" fill="${color1}">
        ➔
      </text>
    </svg>
    `;
  }

  // =========================================================================
  // SLIDE FINAL: CTA / FECHAMENTO
  // =========================================================================
  if (type === 'cta') {
    const ctaTitle = headline || 'Gostou desta análise estratégica?';
    const ctaBody = text || `Salve este carrossel e siga ${handle || brandName} para receber novas análises práticas.`;

    const ctaLines = wrapFullText(ctaTitle, 24);
    const subLines = wrapFullText(ctaBody, 36);
    const ctaLineH = 64;
    const subLineH = 42;

    const ctaStartY = 445;
    const subStartY = ctaStartY + (ctaLines.length - 1) * ctaLineH + 66;

    const ctaSpans = ctaLines.map((line, idx) =>
      `<tspan x="${width / 2}" dy="${idx === 0 ? 0 : ctaLineH}">${escapeXml(line)}</tspan>`
    ).join('\n');

    const subSpans = subLines.map((line, idx) =>
      `<tspan x="${width / 2}" dy="${idx === 0 ? 0 : subLineH}">${escapeXml(line)}</tspan>`
    ).join('\n');

    return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${innerBackdrop}
      ${frameAccent}

      <!-- Top Header -->
      <text x="${width / 2}" y="118" text-anchor="middle" font-family="${bodyFont}" font-size="20" font-weight="800" fill="${color1}" letter-spacing="3.5">
        ${cleanBrand}
      </text>

      <!-- Selo Central -->
      <rect x="${width / 2 - 46}" y="250" width="92" height="92" rx="46" fill="${theme.badgeBg}" stroke="${color1}" stroke-width="2" />
      <text x="${width / 2}" y="310" text-anchor="middle" font-family="${bodyFont}" font-weight="900" font-size="36" fill="${color1}">★</text>

      <!-- Headline de Fechamento -->
      <text x="${width / 2}" y="${ctaStartY}" text-anchor="middle" font-family="${titleFont}" font-size="50" font-weight="800" fill="${textMain}" letter-spacing="-0.6">
        ${ctaSpans}
      </text>

      <!-- Subtítulo Completo -->
      <text x="${width / 2}" y="${subStartY}" text-anchor="middle" font-family="${bodyFont}" font-size="26" font-weight="400" fill="${textSub}">
        ${subSpans}
      </text>

      <!-- Cards de Ação Recomendada -->
      <g transform="translate(100, 845)">
        <rect x="0" y="0" width="${width - 200}" height="84" rx="18" fill="${cardFill}" stroke="${cardStroke}" stroke-width="1.5" />
        <text x="42" y="51" font-family="${bodyFont}" font-size="22" font-weight="700" fill="${textMain}">
          01. Salve este carrossel para consultar quando precisar
        </text>

        <rect x="0" y="106" width="${width - 200}" height="84" rx="18" fill="${cardFill}" stroke="${cardStroke}" stroke-width="1.5" />
        <text x="42" y="157" font-family="${bodyFont}" font-size="22" font-weight="700" fill="${textMain}">
          02. Compartilhe sua visão nos comentários
        </text>

        <rect x="0" y="212" width="${width - 200}" height="84" rx="18" fill="${cardFill}" stroke="${cardStroke}" stroke-width="1.5" />
        <text x="42" y="263" font-family="${bodyFont}" font-size="22" font-weight="700" fill="${textMain}">
          03. Siga ${cleanHandle || cleanBrand} para mais estratégias
        </text>
      </g>

      <!-- Rodapé -->
      <text x="${width / 2}" y="${height - 64}" text-anchor="middle" font-family="${bodyFont}" font-size="18" font-weight="600" fill="${textSub}">
        ${cleanBrand}  |  Conteúdo Estratégico
      </text>
    </svg>
    `;
  }

  // =========================================================================
  // SLIDES DE CONTEÚDO (Posicionamento dinâmico + auto-scale — ZERO cortes!)
  // =========================================================================
  let headFontSize = 46;
  let headChars = 24;
  let headLines = wrapFullText(headline, headChars);
  if (headLines.length > 3) {
    headFontSize = 38;
    headChars = 30;
    headLines = wrapFullText(headline, headChars);
  }
  if (headLines.length > 4) {
    headFontSize = 34;
    headChars = 34;
    headLines = wrapFullText(headline, headChars);
  }
  const headLineH = Math.round(headFontSize * 1.24);
  const headStartY = 395;
  const headEndY = headStartY + (headLines.length - 1) * headLineH;

  const cardTop = Math.max(540, headEndY + 54);
  const cardBottomLimit = height - 155;
  const availableCardH = Math.max(360, cardBottomLimit - cardTop);

  let bodyFontSize = 30;
  let bodyChars = 34;
  let textLines = wrapFullText(text, bodyChars);
  let bodyLineH = Math.round(bodyFontSize * 1.48);

  if (textLines.length * bodyLineH > availableCardH - 110) {
    bodyFontSize = 26;
    bodyChars = 40;
    textLines = wrapFullText(text, bodyChars);
    bodyLineH = Math.round(bodyFontSize * 1.46);
  }
  if (textLines.length * bodyLineH > availableCardH - 110) {
    bodyFontSize = 23;
    bodyChars = 46;
    textLines = wrapFullText(text, bodyChars);
    bodyLineH = Math.round(bodyFontSize * 1.44);
  }

  const cardH = Math.min(availableCardH, Math.max(320, textLines.length * bodyLineH + 128));
  const textStartY = cardTop + 76;

  const headSpans = headLines.map((line, idx) =>
    `<tspan x="90" dy="${idx === 0 ? 0 : headLineH}">${escapeXml(line)}</tspan>`
  ).join('\n');

  const textSpans = textLines.map((line, idx) =>
    `<tspan x="136" dy="${idx === 0 ? 0 : bodyLineH}">${escapeXml(line)}</tspan>`
  ).join('\n');

  const stepNumber = String(slideIndex).padStart(2, '0');
  const totalNumber = String(totalSlides).padStart(2, '0');

  return `
  <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    ${innerBackdrop}
    ${frameAccent}

    <!-- Barra Superior: Nome da Marca & Contador de Slides -->
    <text x="90" y="105" font-family="${bodyFont}" font-size="18" font-weight="800" fill="${color1}" letter-spacing="2.2">
      ${cleanBrand}
    </text>

    <!-- Indicador de Página (ex: 02 / 06) -->
    <rect x="${width - 216}" y="74" width="126" height="42" rx="21" fill="${pillFill}" stroke="${cardStroke}" stroke-width="1.5" />
    <text x="${width - 153}" y="101" text-anchor="middle" font-family="${bodyFont}" font-size="16" font-weight="800" fill="${textMain}">
      ${stepNumber} / ${totalNumber}
    </text>

    <!-- Linha de Progresso Visual -->
    <rect x="90" y="142" width="${width - 180}" height="5" rx="2.5" fill="${trackBg}" />
    <rect x="90" y="142" width="${Math.round(((width - 180) / totalSlides) * slideIndex)}" height="5" rx="2.5" fill="url(#accentGrad)" />

    <!-- Badge do Número do Passo / Insight -->
    <g transform="translate(90, 224)">
      <rect x="0" y="0" width="146" height="64" rx="16" fill="${theme.badgeBg}" stroke="${color1}" stroke-width="1.8" />
      <text x="73" y="42" text-anchor="middle" font-family="${bodyFont}" font-size="28" font-weight="800" fill="${color1}" letter-spacing="2">
        #${stepNumber}
      </text>
    </g>

    <!-- Headline Completa do Ponto Chave -->
    <text x="90" y="${headStartY}" font-family="${titleFont}" font-size="${headFontSize}" font-weight="800" fill="${textMain}" letter-spacing="-0.5"${hasPhotoBg ? ' filter="url(#innerTxtShadow)"' : ''}>
      ${headSpans}
    </text>

    <!-- Card Translúcido de Conteúdo Explicativo (com altura dinâmica para caber 100% do texto) -->
    <rect x="90" y="${cardTop}" width="${width - 180}" height="${cardH}" rx="26" fill="${cardFill}" stroke="${cardStroke}" stroke-width="1.5" />
    <line x1="90" y1="${cardTop + 26}" x2="90" y2="${cardTop + cardH - 26}" stroke="${color1}" stroke-width="7" stroke-linecap="round" />

    <text x="136" y="${textStartY}" font-family="${bodyFont}" font-size="${bodyFontSize}" font-weight="400" fill="${textSub}">
      ${textSpans}
    </text>

    <!-- Rodapé -->
    <text x="90" y="${height - 78}" font-family="${bodyFont}" font-size="18" font-weight="600" fill="${textSub}">
      ${cleanHandle || cleanBrand}
    </text>
    <text x="${width - 90}" y="${height - 78}" text-anchor="end" font-family="${bodyFont}" font-size="18" font-weight="800" fill="${color1}">
      Deslize ➔
    </text>
  </svg>
  `;
}

/**
 * Helper: compõe o SVG do slide sobre a imagem fotográfica de fundo (se disponível)
 * e retorna buffers JPEG e WebP.
 */
async function renderSlideBuffers(svgString, bgBuffer = null) {
  const svgBuf = Buffer.from(svgString);
  const pipeline = bgBuffer
    ? sharp(bgBuffer).composite([{ input: svgBuf, left: 0, top: 0 }])
    : sharp(svgBuf);

  const jpg = await pipeline.clone().jpeg({ quality: 92 }).toBuffer();
  const webp = await pipeline.clone().webp({ quality: 92 }).toBuffer();
  return { jpg, webp };
}

/**
 * Motor Principal: Revisa integridade do conteúdo, aplica imagem de fundo principal/IA,
 * gera todos os slides do carrossel e compila o PDF.
 */
async function generateCarousel({ article, client, copies = {}, outputDir, designTemplate, colorTheme, backgroundImage = null }) {
  const brandName = client.brandName || client.name || 'Marca';
  const brandHandle = client.brandHandle || '';
  const colors = client.visualIdentity?.preferredColors || ['#38bdf8', '#818cf8'];
  const activeTemplate = designTemplate || article?.designTemplate || 'editorial-dark';
  const activeColorTheme = colorTheme || article?.colorTheme || 'brand';
  const theme = getCarouselThemeConfig(activeTemplate, activeColorTheme, colors);

  const carouselDir = path.join(outputDir, 'images', 'carousel');
  if (!fs.existsSync(carouselDir)) {
    fs.mkdirSync(carouselDir, { recursive: true });
  }

  // 1. Extrai e revisa automaticamente a completude de 100% dos slides
  const data = extractCarouselSlidesData(article, client, copies);
  const slidesData = data.slides || [];
  const totalSlides = slidesData.length + 2; // Capa + Insights + CTA

  // 2. Carrega a imagem principal / gerada por IA como background dos slides
  const bgPack = await resolveCarouselBackgrounds(outputDir, backgroundImage, theme.isLight);

  console.log(
    `   📑 [CARROSSEL] Gerando ${totalSlides} slides (Template: ${activeTemplate} | Paleta: ${activeColorTheme} | Fundo: ${bgPack.hasPhotoBg ? bgPack.sourceName : 'gradiente'} | Revisão: ${data.audit.repairedCount > 0 ? data.audit.repairedCount + ' reparado(s)' : '100% íntegro'})...`
  );

  const slideImages = [];
  const generatedSlidesInfo = [];

  // Slide 1: Capa (com foto nítida de fundo)
  const coverSvg = renderSlideSvg({
    type: 'cover',
    slideIndex: 1,
    totalSlides,
    title: data.title,
    subtitle: data.subtitle,
    brandName,
    brandHandle,
    colors,
    designTemplate: activeTemplate,
    colorTheme: activeColorTheme,
    hasPhotoBg: bgPack.hasPhotoBg
  });
  const coverOut = await renderSlideBuffers(coverSvg, bgPack.coverBg);
  fs.writeFileSync(path.join(carouselDir, 'slide_01.jpg'), coverOut.jpg);
  fs.writeFileSync(path.join(carouselDir, 'slide_01.webp'), coverOut.webp);
  slideImages.push({ buffer: coverOut.jpg, width: 1080, height: 1350 });
  generatedSlidesInfo.push({
    index: 1,
    type: 'cover',
    name: 'Capa / Gancho',
    headline: data.title,
    text: data.subtitle,
    jpg: 'slide_01.jpg',
    webp: 'slide_01.webp'
  });

  // Slides 2 a N-1: Conteúdo dos Insights (com foto atmosférica de fundo)
  for (let i = 0; i < slidesData.length; i++) {
    const s = slidesData[i];
    const currentIndex = i + 2;
    const slideNumberStr = String(currentIndex).padStart(2, '0');

    const contentSvg = renderSlideSvg({
      type: 'content',
      slideIndex: currentIndex,
      totalSlides,
      headline: s.headline,
      text: s.text,
      brandName,
      brandHandle,
      colors,
      designTemplate: activeTemplate,
      colorTheme: activeColorTheme,
      hasPhotoBg: bgPack.hasPhotoBg
    });

    const contentOut = await renderSlideBuffers(contentSvg, bgPack.slideBg);
    const jpgName = `slide_${slideNumberStr}.jpg`;
    const webpName = `slide_${slideNumberStr}.webp`;

    fs.writeFileSync(path.join(carouselDir, jpgName), contentOut.jpg);
    fs.writeFileSync(path.join(carouselDir, webpName), contentOut.webp);
    slideImages.push({ buffer: contentOut.jpg, width: 1080, height: 1350 });
    generatedSlidesInfo.push({
      index: currentIndex,
      type: 'content',
      name: s.headline,
      headline: s.headline,
      text: s.text,
      jpg: jpgName,
      webp: webpName
    });
  }

  // Slide N: CTA / Fechamento
  const ctaSvg = renderSlideSvg({
    type: 'cta',
    slideIndex: totalSlides,
    totalSlides,
    headline: 'Gostou desta análise estratégica?',
    text: data.cta,
    brandName,
    brandHandle,
    colors,
    designTemplate: activeTemplate,
    colorTheme: activeColorTheme,
    hasPhotoBg: bgPack.hasPhotoBg
  });
  const ctaOut = await renderSlideBuffers(ctaSvg, bgPack.slideBg);
  const lastIndexStr = String(totalSlides).padStart(2, '0');
  fs.writeFileSync(path.join(carouselDir, `slide_${lastIndexStr}.jpg`), ctaOut.jpg);
  fs.writeFileSync(path.join(carouselDir, `slide_${lastIndexStr}.webp`), ctaOut.webp);
  slideImages.push({ buffer: ctaOut.jpg, width: 1080, height: 1350 });
  generatedSlidesInfo.push({
    index: totalSlides,
    type: 'cta',
    name: 'Fechamento & CTA',
    headline: 'Gostou desta análise estratégica?',
    text: data.cta,
    jpg: `slide_${lastIndexStr}.jpg`,
    webp: `slide_${lastIndexStr}.webp`
  });

  // 3. Compilar PDF oficial multipáginas
  console.log(`   📄 [CARROSSEL PDF] Compilando ${slideImages.length} páginas em carousel_linkedin.pdf...`);
  const pdfBuffer = compileJpegsToPdf(slideImages);

  const pdfPathInside = path.join(carouselDir, 'carousel_linkedin.pdf');
  const pdfPathRoot = path.join(outputDir, 'images', 'carousel_linkedin.pdf');

  fs.writeFileSync(pdfPathInside, pdfBuffer);
  fs.writeFileSync(pdfPathRoot, pdfBuffer);

  console.log(`   ✓ Carrossel PDF gerado com sucesso! (${(pdfBuffer.length / 1024).toFixed(1)} KB)`);

  return {
    pdfFileName: 'carousel_linkedin.pdf',
    pdfPath: pdfPathRoot,
    pdfSizeKb: Math.round(pdfBuffer.length / 1024),
    slidesCount: totalSlides,
    slides: generatedSlidesInfo,
    title: data.title,
    subtitle: data.subtitle,
    hasPhotoBg: bgPack.hasPhotoBg,
    backgroundSource: bgPack.sourceName,
    audit: data.audit
  };
}

module.exports = {
  generateCarousel,
  compileJpegsToPdf,
  renderSlideSvg,
  extractCarouselSlidesData,
  fitCompleteText
};
