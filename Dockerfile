FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir -p /data && chown node:node /data
COPY bin ./bin
COPY public ./public
COPY src ./src
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4317 DATA_DIR=/data
USER node
EXPOSE 4317
CMD ["node", "bin/crearonda.mjs", "serve"]
