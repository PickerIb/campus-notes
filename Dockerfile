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

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
    CMD ["node", "-e", "fetch(\"http://127.0.0.1:3000/health\").then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server.js"]
