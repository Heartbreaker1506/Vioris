FROM node:20-bookworm-slim

WORKDIR /app

# System libraries needed for Prisma OpenSSL & node-tls-client native TLS worker
RUN apt-get update && apt-get install -y --no-install-recommends \
  openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci --omit=dev

COPY prisma ./prisma
RUN npx prisma generate

COPY . .

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["sh", "-c", "npx prisma migrate deploy && node scripts/seedIfEmpty.js && npm start"]
