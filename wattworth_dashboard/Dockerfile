FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json server.js wattworth-app-bridge.js ./
COPY www/ ./www/
ENV NODE_ENV=production
CMD ["node", "server.js"]
