FROM node:20-slim

# Instalar dependências necessárias para sharp, ffmpeg, fontes tipográficas e utilitários
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl ffmpeg fontconfig fonts-dejavu-core fonts-liberation \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copiar arquivos de dependências
COPY package*.json ./

# Instalar apenas dependências de produção
RUN npm install --omit=dev

# Copiar código-fonte da aplicação
COPY . .

# Instalar fontes Google Fonts do projeto para renderização fiel em Sharp/SVG
RUN mkdir -p /usr/share/fonts/truetype/social360 \
    && cp /app/assets/fonts/*.ttf /usr/share/fonts/truetype/social360/ \
    && fc-cache -fv

# Garantir existência das pastas de persistência
RUN mkdir -p /app/data /app/output /app/config/clients

EXPOSE 3001

ENV PORT=3001
ENV NODE_ENV=production

CMD ["node", "server.js"]
