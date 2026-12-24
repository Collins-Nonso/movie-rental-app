# Build dependencies with the same Alpine ABI as the production runtime.
FROM node:24-alpine3.25 AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy Node, not npm/yarn/corepack or their bundled dependencies.
FROM alpine:3.25
WORKDIR /app
ENV NODE_ENV=production
RUN apk upgrade --no-cache \
    && apk add --no-cache libstdc++ libatomic ca-certificates 'ffmpeg>=9.1' \
    && addgroup -g 1000 node \
    && adduser -u 1000 -G node -s /bin/sh -D node \
    && mkdir -p /app/private-media \
    && chown node:node /app/private-media \
    && chmod 0700 /app/private-media
COPY --from=dependencies /usr/local/bin/node /usr/local/bin/node
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./package.json
COPY src ./src
USER node
EXPOSE 5000
CMD ["node","src/server.js"]
