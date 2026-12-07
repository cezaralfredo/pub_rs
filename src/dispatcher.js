const fs = require('fs');
const path = require('path');

async function exportAndDispatch({ article, client, copies, images, carousel, outputDir }) {
  const copysDir = path.join(outputDir, 'copys');
  if (!fs.existsSync(copysDir)) {
    fs.mkdirSync(copysDir, { recursive: true });
  }

  // 1. Salvar arquivos individuais de texto para cópia direta
  fs.writeFileSync(path.join(copysDir, 'linkedin.txt'), copies.linkedin.post, 'utf8');
  fs.writeFileSync(path.join(copysDir, 'instagram_feed.txt'), copies.instagram.post, 'utf8');
  fs.writeFileSync(path.join(copysDir, 'instagram_stories.txt'), copies.stories.post, 'utf8');
  fs.writeFileSync(path.join(copysDir, 'twitter_thread.txt'), copies.twitter.thread.join('\n\n---\n\n'), 'utf8');
  fs.writeFileSync(path.join(copysDir, 'threads.txt'), copies.threads.post, 'utf8');
  fs.writeFileSync(path.join(copysDir, 'facebook.txt'), copies.facebook.post, 'utf8');

  // Ganchos Alternativos (A/B Hooks)
  if (copies.hooks) {
    const hooksTxt =
`=== GANCHOS ALTERNATIVOS (A/B HOOKS) ===

[1. CONTRARIANO / PROVOCATIVO]:
${copies.hooks.contrarian || 'N/A'}

[2. BASEADO EM DADOS / MÉTRICAS]:
${copies.hooks.dataDriven || 'N/A'}

[3. NARRATIVO / STORYTELLING]:
${copies.hooks.storytelling || 'N/A'}
`;
    fs.writeFileSync(path.join(copysDir, 'ganchos_ab.txt'), hooksTxt, 'utf8');
  }

  // Primeiro comentário separado
  const firstCommentsTxt = 
`=== PRIMEIROS COMENTÁRIOS OFICIAIS ===

[LINKEDIN - 1º COMENTÁRIO]:
${copies.linkedin.firstComment || ''}

[INSTAGRAM - 1º COMENTÁRIO]:
${copies.instagram.firstComment || ''}

[FACEBOOK - 1º COMENTÁRIO]:
${copies.facebook.firstComment || ''}
`;
  fs.writeFileSync(path.join(copysDir, 'primeiros_comentarios.txt'), firstCommentsTxt, 'utf8');

  // 2. Montar Relatório Markdown Executivo
  const generatorName = copies.meta?.generator || 'pub_rs Engine';
  const carouselSection = carousel ? `
---

## 📑 Carrossel em Slides & PDF (LinkedIn Document Posts)

* **Arquivo PDF Oficial:** \`images/carousel_linkedin.pdf\` (${carousel.pdfSizeKb} KB)
* **Quantidade de Slides:** ${carousel.slidesCount} slides no formato 4:5 Retrato (1080 x 1350 px)
* **Pasta dos Slides:** \`images/carousel/\`
` : '';

  const articleBaseLine = article.isTopicMode
    ? `**Tema Autoral:** ${article.title} *(Modo Interesses / Tema Livre)*`
    : `**Artigo Base:** [${article.title}](${article.canonicalUrl || article.url})`;

  const editorialSection = article.isTopicMode ? `
**Matriz Editorial Especialista:**
* **Arquétipo:** \`${article.archetype || 'dica'}\`
* **Profundidade:** \`${article.editorialDepth || 'especialista'}\`
* **Viés / Ângulo:** \`${article.editorialAngle || 'equilibrado'}\`
* **Público da Edição:** \`${article.targetAudienceOverride || client.targetAudience || 'Geral'}\`
* **Objetivo de Conversão:** \`${article.conversionGoal || 'autoridade'}\`
${article.dataAnchor ? `* **Âncora de Autoridade E-E-A-T:** *"${article.dataAnchor}"*` : ''}
` : '';

  const reportMd = 
`# 📦 Pacote de Distribuição Multicanal · pub_rs

${articleBaseLine}  
**Cliente:** ${client.name || client.brandName} (${client.id || 'default'})  
**Motor de Redação:** ${generatorName}  
**Data de Geração:** ${new Date().toLocaleString('pt-BR')}  
${editorialSection}
---

## 🖼️ Mídias Processadas por Rede

| Rede Social | Formato Recomendado | Dimensões | Arquivo Gerado |
| :--- | :--- | :--- | :--- |
| **Instagram Feed** | Retrato 4:5 | 1080 x 1350 px | \`images/instagram_feed_portrait_4x5.webp\` |
| **LinkedIn / X / Facebook** | Horizontal 16:9 | 1200 x 675 px | \`images/linkedin_twitter_facebook_16x9.webp\` |
| **Instagram Stories / Status** | Vertical 9:16 | 1080 x 1920 px | \`images/instagram_stories_reels_9x16.webp\` |
| **Threads / Feed Quadrado** | Quadrado 1:1 | 1080 x 1080 px | \`images/instagram_threads_square_1x1.webp\` |
${carouselSection}
---

## ⚡ Ganchos Alternativos (A/B Hooks)

* **Contrariano / Provocativo:**
  > ${copies.hooks?.contrarian || 'N/A'}
* **Baseado em Dados:**
  > ${copies.hooks?.dataDriven || 'N/A'}
* **Storytelling / Desafio:**
  > ${copies.hooks?.storytelling || 'N/A'}

---

## 💼 1. LinkedIn

\`\`\`text
${copies.linkedin.post}
\`\`\`

**Primeiro Comentário:**
> ${copies.linkedin.firstComment}

---

## 📸 2. Instagram (Feed)

\`\`\`text
${copies.instagram.post}
\`\`\`

**Primeiro Comentário:**
> ${copies.instagram.firstComment}

---

## ⚡ 3. Instagram Stories

\`\`\`text
${copies.stories.post}
\`\`\`

---

## 🐦 4. X (Twitter) - Fio / Thread

${copies.twitter.thread.map((t, idx) => `### Tweet ${idx + 1}\n\`\`\`text\n${t}\n\`\`\``).join('\n\n')}

---

## 🧵 5. Threads

\`\`\`text
${copies.threads.post}
\`\`\`

---

## 👥 6. Facebook

\`\`\`text
${copies.facebook.post}
\`\`\`

**Primeiro Comentário:**
> ${copies.facebook.firstComment || ''}
`;

  fs.writeFileSync(path.join(outputDir, 'PACOTE_REDES_SOCIAIS.md'), reportMd, 'utf8');

  // 3. Payload JSON consolidado (API / Webhook / Integrações)
  const payload = {
    client: client.id || 'default',
    brand: client.brandName || client.name,
    article: {
      title: article.title,
      description: article.description,
      url: article.isTopicMode ? null : (article.canonicalUrl || article.url || null),
      isTopicMode: Boolean(article.isTopicMode),
      slug: article.slug,
      siteName: article.siteName,
      visualPromptHint: article.visualPromptHint || '',
      visualStyle: article.visualStyle || client.visualIdentity?.style || 'dark-cinematic',
      designTemplate: article.designTemplate || 'editorial-dark',
      colorTheme: article.colorTheme || 'brand',
      archetype: article.archetype || '',
      dataAnchor: article.dataAnchor || ''
    },
    images,
    carousel: carousel || null,
    copies,
    generatedAt: new Date().toISOString()
  };

  fs.writeFileSync(path.join(outputDir, 'payload.json'), JSON.stringify(payload, null, 2), 'utf8');

  // 4. Se houver Webhook cadastrado (no cliente ou no .env), enviar automaticamente
  let webhookResult = null;
  const webhookUrl = client.webhookUrl || process.env.DEFAULT_WEBHOOK_URL;

  if (webhookUrl && webhookUrl.startsWith('http')) {
    try {
      console.log(`\n🌐 [DISPATCH] Enviando payload para webhook: ${webhookUrl}`);
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      webhookResult = { status: res.status, ok: res.ok };
      console.log(`   ✓ Webhook disparado com status ${res.status}`);
    } catch (err) {
      console.error(`   ⚠️ Falha no webhook (${webhookUrl}):`, err.message);
      webhookResult = { error: err.message };
    }
  }

  return {
    outputDir,
    copysDir,
    webhookResult
  };
}

module.exports = { exportAndDispatch };
