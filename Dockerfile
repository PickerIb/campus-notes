FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && install -d -o node -g node /app/data

COPY src/ ./src/
COPY public/ ./public/
COPY seed/ ./seed/

USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
