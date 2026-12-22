# syntax=docker/dockerfile:1
FROM node:20-slim
RUN apt-get update -y && apt-get install -y openssl tesseract-ocr tesseract-ocr-por poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm install
COPY . .
RUN npx prisma generate
ARG NEXT_PUBLIC_CRM_URL=http://147.93.35.189:3001
ENV NEXT_PUBLIC_CRM_URL=$NEXT_PUBLIC_CRM_URL
# v1492 — cache do Next entre builds (só recompila o que mudou): deploy bem mais rápido
RUN --mount=type=cache,target=/app/.next/cache npm run build
EXPOSE 3000
CMD ["sh", "-c", "npx prisma db push --skip-generate --accept-data-loss || true; node scripts/seed.mjs || true; node scripts/seedFpp.mjs || true; node scripts/fixFaixaPlano.mjs || true; node scripts/seedPeDireito.mjs || true; node scripts/seedPrestadores.mjs || true; node scripts/seedOpAnalise2026.mjs || true; node scripts/seedCostura202609.mjs || true; node scripts/seedCartelaStampLite.mjs || true; node scripts/seedCartelaSantanense.mjs || true; node scripts/seedCartelaNanete.mjs || true; node scripts/seedCartelas.mjs || true; node scripts/fixNomeCoresFpp.mjs || true; node scripts/fixNomeItensPedido.mjs || true; node scripts/fixGruposCoresFpp.mjs || true; node scripts/fixPapelDry.mjs || true; node scripts/fixPapelDry0748.mjs || true; npm start"]
