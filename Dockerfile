FROM node:20-alpine

WORKDIR /app

# Keine npm-Dependencies nötig (nur Node-Builtins), daher reicht das.
COPY package.json ./
COPY server.js ./

ENV PORT=3333
EXPOSE 3333

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3333/health || exit 1

CMD ["node", "server.js"]
