FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates openssl python3 make g++ pkg-config \
    libcairo2-dev libpango1.0-dev libjpeg62-turbo-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json schema.prisma ./
RUN npm ci
COPY . .
RUN npm run build

ENV NODE_ENV=production PORT=5000
RUN chown -R node:node /app
USER node
EXPOSE 5000
CMD ["node", "dist/server.js"]
